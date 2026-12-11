/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, Sprout, X } from 'lucide-react';
import { AddFarmingDetailPayload } from '../../../shared/types';
import {
  addDaysToIsoDate,
  getLocalTodayIso,
  sanitizeFarmHoldingInput,
  validateFromToDateRange,
} from '../../../shared/utils/dateTime';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  addFarmingDetail,
  fetchCropList,
  openAuthModal,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
  selectProfileUi,
} from '../store/authSlice';
import {
  FARMING_TYPE_OPTIONS,
  IRRIGATION_METHOD_OPTIONS,
  SOIL_TYPE_OPTIONS,
  SOWING_METHOD_OPTIONS,
  WATER_SOURCE_OPTIONS,
} from './FarmingFormsSection';
import {
  computeFarmHoldingSync,
  formatHoldingNumericString,
} from '../utils/farmingSync';

interface AddFarmModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface AddFarmModalDraft {
  cropId: number;
  farmHolding: string;
  cropVariety: string;
  cultivationStartDate: string;
  expectedHarvestDate: string;
  farmingType: string;
  irrigationMethod: string;
  soilType: string;
  sowingMethod: string;
  waterSource: string;
}

function createInitialDraft(defaultCropId: number): AddFarmModalDraft {
  return {
    cropId: defaultCropId > 0 ? defaultCropId : 0,
    farmHolding: '',
    cropVariety: '',
    cultivationStartDate: '',
    expectedHarvestDate: '',
    farmingType: '',
    irrigationMethod: '',
    soilType: '',
    sowingMethod: '',
    waterSource: '',
  };
}

export const AddFarmModal: React.FC<AddFarmModalProps> = memo(({ isOpen, onClose }) => {
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { crops: cropOptions, cropsLoaded, cropsLoading, cropsError } =
    useAppSelector(selectCropOptionsUi);
  const { addingFarmingDetail } = useAppSelector(selectProfileUi);

  const holdingSync = React.useMemo(
    () => computeFarmHoldingSync(user?.holding, user?.farmingDetails ?? [], cropOptions),
    [cropOptions, user?.farmingDetails, user?.holding]
  );

  const [draft, setDraft] = useState<AddFarmModalDraft>(() =>
    createInitialDraft(user?.cropId || cropOptions[0]?.id || 0)
  );
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (!isAuthenticated) {
      onClose();
      dispatch(openAuthModal());
      return;
    }
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
    const defaultCropId =
      user?.cropId && user.cropId > 0 ? user.cropId : cropOptions[0]?.id || 0;
    setDraft(createInitialDraft(defaultCropId));
    setFormError(null);
  }, [
    isOpen,
    isAuthenticated,
    onClose,
    dispatch,
    cropsLoaded,
    cropsLoading,
    cropsError,
    user?.cropId,
    cropOptions,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !addingFarmingDetail) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, addingFarmingDetail]);

  const updateField = useCallback(
    <K extends keyof AddFarmModalDraft>(key: K, value: AddFarmModalDraft[K]) => {
      setDraft((prev) => ({ ...prev, [key]: value }));
      setFormError(null);
    },
    []
  );

  const handleStartDateChange = useCallback((val: string) => {
    setDraft((prev) => ({
      ...prev,
      cultivationStartDate: val,
      expectedHarvestDate:
        val && prev.expectedHarvestDate && prev.expectedHarvestDate <= val
          ? ''
          : prev.expectedHarvestDate,
    }));
    setFormError(null);
  }, []);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (addingFarmingDetail) return;

      if (!isAuthenticated) {
        onClose();
        dispatch(openAuthModal());
        return;
      }

      if (!draft.cropId || draft.cropId <= 0) {
        setFormError('Please select a crop for this farm.');
        return;
      }

      const cleanedHolding = sanitizeFarmHoldingInput(draft.farmHolding).trim();
      let numericHolding: number | undefined;
      if (cleanedHolding) {
        const parsed = Number(cleanedHolding);
        if (!Number.isFinite(parsed) || parsed <= 0) {
          setFormError('Please enter a valid positive number for Farm Holding (Acres).');
          return;
        }
        numericHolding = parsed;
      }

      const startDateTrimmed = draft.cultivationStartDate.trim();
      const harvestDateTrimmed = draft.expectedHarvestDate.trim();
      const dateErr = validateFromToDateRange({
        fromDate: startDateTrimmed,
        toDate: harvestDateTrimmed,
        allowPastFrom: true,
        allowPastTo: Boolean(startDateTrimmed),
        strictAfter: true,
        fromLabel: 'Cultivation Start Date',
        toLabel: 'Expected Harvest Date',
      });
      if (dateErr) {
        setFormError(dateErr);
        return;
      }

      setFormError(null);
      try {
        const payload: AddFarmingDetailPayload = {
          crop_id: draft.cropId,
          crop_variety: draft.cropVariety.trim(),
          ...(startDateTrimmed ? { cultivation_start_date: startDateTrimmed } : {}),
          ...(harvestDateTrimmed ? { expected_harvest_date: harvestDateTrimmed } : {}),
          farming_type: draft.farmingType.trim(),
          irrigation_method: draft.irrigationMethod.trim(),
          soil_type: draft.soilType.trim(),
          sowing_method: draft.sowingMethod.trim(),
          water_source: draft.waterSource.trim(),
          ...(numericHolding !== undefined ? { farm_holding: numericHolding } : {}),
        };

        await dispatch(addFarmingDetail(payload)).unwrap();
        onClose();
      } catch (err) {
        setFormError(
          typeof err === 'string' && err
            ? err
            : err instanceof Error && err.message
              ? err.message
              : 'Unable to save farm.'
        );
      }
    },
    [addingFarmingDetail, dispatch, draft, isAuthenticated, onClose]
  );

  if (!isOpen) return null;

  const todayIso = getLocalTodayIso();
  const harvestMinDate = draft.cultivationStartDate
    ? addDaysToIsoDate(draft.cultivationStartDate, 1)
    : todayIso;

  return (
    <div
      aria-modal="true"
      role="dialog"
      aria-labelledby="add-farm-modal-title"
      onClick={() => {
        if (!addingFarmingDetail) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-[#dce7de] overflow-hidden max-h-[92vh] flex flex-col"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0">
              <Sprout className="w-4 h-4" />
            </div>
            <div>
              <h2
                id="add-farm-modal-title"
                className="font-bold font-serif text-base text-[#113e2e]"
              >
                Add Farm
              </h2>
              <p className="text-[11px] text-slate-500">
                Save a farm and crop cultivation cycle directly to your profile.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={addingFarmingDetail}
            aria-label="Close Add Farm modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 sm:p-5 space-y-3.5 overflow-y-auto text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="modal-add-farm-crop"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Crop *
              </label>
              <select
                id="modal-add-farm-crop"
                required
                value={draft.cropId || ''}
                onChange={(e) =>
                  updateField('cropId', e.target.value ? Number(e.target.value) : 0)
                }
                disabled={cropsLoading && cropOptions.length === 0}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
              >
                <option value="">
                  {cropsLoading ? 'Loading crops...' : 'Select crop'}
                </option>
                {cropOptions.map((crop) => (
                  <option key={crop.id} value={crop.id}>
                    {crop.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label
                  htmlFor="modal-add-farm-holding"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Farm Holding (Acres)
                </label>
                {holdingSync.remainingUnallocated > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      updateField(
                        'farmHolding',
                        formatHoldingNumericString(holdingSync.remainingUnallocated)
                      )
                    }
                    className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer tabular-nums"
                  >
                    Use {formatHoldingNumericString(holdingSync.remainingUnallocated)} ac
                  </button>
                )}
              </div>
              <input
                id="modal-add-farm-holding"
                type="text"
                inputMode="decimal"
                maxLength={8}
                value={draft.farmHolding}
                onChange={(e) =>
                  updateField('farmHolding', sanitizeFarmHoldingInput(e.target.value))
                }
                placeholder={
                  holdingSync.remainingUnallocated > 0
                    ? `e.g. ${formatHoldingNumericString(holdingSync.remainingUnallocated)} remaining`
                    : 'e.g. 6.5'
                }
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-variety"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Crop Variety
              </label>
              <input
                id="modal-add-farm-variety"
                type="text"
                value={draft.cropVariety}
                onChange={(e) => updateField('cropVariety', e.target.value)}
                placeholder="e.g. Swarna / BPT 5204"
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-start-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Cultivation Start Date
              </label>
              <input
                id="modal-add-farm-start-date"
                type="date"
                value={draft.cultivationStartDate}
                onChange={(e) => handleStartDateChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-harvest-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Expected Harvest Date
              </label>
              <input
                id="modal-add-farm-harvest-date"
                type="date"
                min={harvestMinDate}
                value={draft.expectedHarvestDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (
                    val &&
                    draft.cultivationStartDate &&
                    val <= draft.cultivationStartDate
                  ) {
                    setFormError(
                      'Expected Harvest Date must be after Cultivation Start Date.'
                    );
                    return;
                  }
                  if (val && !draft.cultivationStartDate && val < todayIso) {
                    setFormError('Expected Harvest Date must be today or a future date.');
                    return;
                  }
                  updateField('expectedHarvestDate', val);
                }}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-type"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Farming Type
              </label>
              <select
                id="modal-add-farm-type"
                value={draft.farmingType}
                onChange={(e) => updateField('farmingType', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select farming type</option>
                {FARMING_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-irrigation"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Irrigation Method
              </label>
              <select
                id="modal-add-farm-irrigation"
                value={draft.irrigationMethod}
                onChange={(e) => updateField('irrigationMethod', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select irrigation method</option>
                {IRRIGATION_METHOD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-soil"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Soil Type
              </label>
              <select
                id="modal-add-farm-soil"
                value={draft.soilType}
                onChange={(e) => updateField('soilType', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select soil type</option>
                {SOIL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-sowing"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Sowing Method
              </label>
              <select
                id="modal-add-farm-sowing"
                value={draft.sowingMethod}
                onChange={(e) => updateField('sowingMethod', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select sowing method</option>
                {SOWING_METHOD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="modal-add-farm-water"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Water Source
              </label>
              <select
                id="modal-add-farm-water"
                value={draft.waterSource}
                onChange={(e) => updateField('waterSource', e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select water source</option>
                {WATER_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {formError && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
            >
              {formError}
            </div>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={addingFarmingDetail}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={addingFarmingDetail}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            >
              {addingFarmingDetail ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
              )}
              <span>{addingFarmingDetail ? 'Adding Farm...' : 'Save Farm'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
});
