/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Layers, Loader2, Plus, Sprout, X } from 'lucide-react';
import { AddFarmingDetailPayload } from '../../../shared/types';
import {
  addDaysToIsoDate,
  getLocalTodayIso,
  sanitizeDigitsInput,
  sanitizeFarmHoldingInput,
  validateFromToDateRange,
} from '../../../shared/utils/dateTime';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { setActiveTab } from '../../../app/store/uiSlice';
import {
  addFarmingDetail,
  fetchCropList,
  fetchFarmingDetails,
  fetchFarms,
  openAuthModal,
  selectAuthUser,
  selectCropOptionsUi,
  selectFarmsUi,
  selectIsAuthenticated,
  selectProfileUi,
} from '../store/authSlice';
import {
  computeFarmCropAllocation,
  formatHoldingNumericString,
} from '../utils/farmingSync';
import {
  FARMING_TYPE_OPTIONS,
  IRRIGATION_METHOD_OPTIONS,
  SOIL_TYPE_OPTIONS,
  SOWING_METHOD_OPTIONS,
  WATER_SOURCE_OPTIONS,
} from './FarmingFormsSection';
import {
  createFarmLocationFromFarmer,
  FarmerDefaultLocation,
  FarmLocationFields,
  FarmLocationValue,
} from './FarmLocationFields';

interface AddFarmModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface AddCropModalDraft {
  farmId: number;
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
  location: FarmLocationValue;
}

function createInitialDraft(
  defaultFarmId: number,
  defaultCropId: number,
  defaultFarmerLocation?: FarmerDefaultLocation
): AddCropModalDraft {
  return {
    farmId: defaultFarmId > 0 ? defaultFarmId : 0,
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
    location: createFarmLocationFromFarmer(defaultFarmerLocation),
  };
}

export const AddFarmModal: React.FC<AddFarmModalProps> = memo(({ isOpen, onClose }) => {
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { crops: cropOptions, cropsLoaded, cropsLoading, cropsError } =
    useAppSelector(selectCropOptionsUi);
  const {
    farms,
    farmsLoaded,
    farmsLoading,
    farmsError,
    farmingDetailsLoaded,
    farmingDetailsLoading,
    farmingDetailsError,
  } = useAppSelector(selectFarmsUi);
  const { addingFarmingDetail } = useAppSelector(selectProfileUi);

  const farmingDetails = useMemo(
    () => (Array.isArray(user?.farmingDetails) ? user.farmingDetails : []),
    [user?.farmingDetails]
  );

  const farmAllocations = useMemo(
    () => farms.map((farm) => computeFarmCropAllocation(farm, farmingDetails)),
    [farmingDetails, farms]
  );

  const defaultFarmId = useMemo(() => {
    const withSpace = farmAllocations.find((a) => a.remainingAcres > 0);
    return withSpace?.farmId ?? farms[0]?.farm_id ?? 0;
  }, [farmAllocations, farms]);

  const defaultFarmerLocation = useMemo<FarmerDefaultLocation>(
    () => ({
      stateId: user?.stateId,
      stateName: user?.state,
      districtId: user?.districtId,
      districtName: user?.district,
      villageId: user?.villageId,
      villageName: user?.village,
      pincode: user?.pincode,
    }),
    [
      user?.district,
      user?.districtId,
      user?.pincode,
      user?.state,
      user?.stateId,
      user?.village,
      user?.villageId,
    ]
  );

  const [draft, setDraft] = useState<AddCropModalDraft>(() =>
    createInitialDraft(defaultFarmId, user?.cropId || cropOptions[0]?.id || 0, defaultFarmerLocation)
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
    if (!farmsLoaded && !farmsLoading && !farmsError) {
      dispatch(fetchFarms());
    }
    if (!farmingDetailsLoaded && !farmingDetailsLoading && !farmingDetailsError) {
      dispatch(fetchFarmingDetails());
    }
    const defaultCropId =
      user?.cropId && user.cropId > 0 ? user.cropId : cropOptions[0]?.id || 0;
    setDraft(createInitialDraft(defaultFarmId, defaultCropId, defaultFarmerLocation));
    setFormError(null);
  }, [
    isOpen,
    isAuthenticated,
    onClose,
    dispatch,
    cropsLoaded,
    cropsLoading,
    cropsError,
    farmsLoaded,
    farmsLoading,
    farmsError,
    farmingDetailsLoaded,
    farmingDetailsLoading,
    farmingDetailsError,
    defaultFarmId,
    user?.cropId,
    cropOptions,
    defaultFarmerLocation,
  ]);

  // Auto-select first farm once farms finish loading if draft.farmId wasn't set yet
  useEffect(() => {
    if (!isOpen || draft.farmId > 0 || defaultFarmId <= 0) return;
    setDraft((prev) => (prev.farmId > 0 ? prev : { ...prev, farmId: defaultFarmId }));
  }, [defaultFarmId, draft.farmId, isOpen]);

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

  const selectedFarm = useMemo(
    () => farms.find((f) => f.farm_id === draft.farmId) ?? null,
    [draft.farmId, farms]
  );

  const selectedFarmAlloc = useMemo(
    () => (selectedFarm ? computeFarmCropAllocation(selectedFarm, farmingDetails) : null),
    [farmingDetails, selectedFarm]
  );

  const updateField = useCallback(
    <K extends keyof AddCropModalDraft>(key: K, value: AddCropModalDraft[K]) => {
      setDraft((prev) => ({ ...prev, [key]: value }));
      setFormError(null);
    },
    []
  );

  const patchLocation = useCallback((patch: Partial<FarmLocationValue>) => {
    setDraft((prev) => ({
      ...prev,
      location: { ...prev.location, ...patch },
    }));
    setFormError(null);
  }, []);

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

  const handleGoToProfile = useCallback(() => {
    onClose();
    dispatch(setActiveTab('profile'));
  }, [dispatch, onClose]);

  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (addingFarmingDetail) return;

      if (!isAuthenticated) {
        onClose();
        dispatch(openAuthModal());
        return;
      }

      if (!draft.farmId || draft.farmId <= 0 || !selectedFarm || !selectedFarmAlloc) {
        setFormError('Please select a farm for this crop.');
        return;
      }

      if (selectedFarmAlloc.farmCapacity <= 0) {
        setFormError(
          `${selectedFarm.farm_name} has no farm holding assigned yet. Please add acreage to a farm in Profile first.`
        );
        return;
      }

      if (!draft.cropId || draft.cropId <= 0) {
        setFormError('Please select a crop.');
        return;
      }

      const cleanedHolding = sanitizeFarmHoldingInput(draft.farmHolding).trim();
      const parsedHolding = Number(cleanedHolding);
      if (!cleanedHolding || !Number.isFinite(parsedHolding) || parsedHolding <= 0) {
        setFormError('Please enter a valid positive number for Cultivated Area (Acres).');
        return;
      }

      if (selectedFarmAlloc.remainingAcres <= 0) {
        setFormError(
          `All ${formatHoldingNumericString(selectedFarmAlloc.farmCapacity) || selectedFarmAlloc.farmCapacity} acres on ${selectedFarm.farm_name} are already cultivated. Choose another farm.`
        );
        return;
      }

      if (parsedHolding > selectedFarmAlloc.remainingAcres + 0.009) {
        const remStr =
          formatHoldingNumericString(selectedFarmAlloc.remainingAcres) ||
          selectedFarmAlloc.remainingAcres;
        const capStr =
          formatHoldingNumericString(selectedFarmAlloc.farmCapacity) ||
          selectedFarmAlloc.farmCapacity;
        const usedStr =
          formatHoldingNumericString(selectedFarmAlloc.cultivatedAcres) || 0;
        setFormError(
          `You can cultivate at most ${remStr} acres on ${selectedFarm.farm_name} (${usedStr} of ${capStr} acres already cultivated).`
        );
        return;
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

      const trimmedPin = sanitizeDigitsInput(draft.location.pincode, 6);
      if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
        setFormError('Please enter a valid 6-digit Indian pincode for this crop location.');
        return;
      }

      setFormError(null);
      try {
        const payload: AddFarmingDetailPayload = {
          farm_id: draft.farmId,
          farm_name: selectedFarm.farm_name,
          crop_id: draft.cropId,
          ...(draft.location.stateId ? { state_id: draft.location.stateId } : {}),
          ...(draft.location.districtId ? { district_id: draft.location.districtId } : {}),
          ...(draft.location.villageId ? { village_id: draft.location.villageId } : {}),
          ...(trimmedPin ? { pincode: trimmedPin } : {}),
          ...(draft.location.stateName ? { state_name: draft.location.stateName } : {}),
          ...(draft.location.districtName ? { district_name: draft.location.districtName } : {}),
          ...(draft.location.villageName ? { village_name: draft.location.villageName } : {}),
          crop_variety: draft.cropVariety.trim(),
          ...(startDateTrimmed ? { cultivation_start_date: startDateTrimmed } : {}),
          ...(harvestDateTrimmed ? { expected_harvest_date: harvestDateTrimmed } : {}),
          farming_type: draft.farmingType.trim(),
          irrigation_method: draft.irrigationMethod.trim(),
          soil_type: draft.soilType.trim(),
          sowing_method: draft.sowingMethod.trim(),
          water_source: draft.waterSource.trim(),
          farm_holding: parsedHolding,
        };

        await dispatch(addFarmingDetail(payload)).unwrap();
        onClose();
      } catch (err) {
        setFormError(
          typeof err === 'string' && err
            ? err
            : err instanceof Error && err.message
              ? err.message
              : 'Unable to save crop.'
        );
      }
    },
    [
      addingFarmingDetail,
      dispatch,
      draft,
      isAuthenticated,
      onClose,
      selectedFarm,
      selectedFarmAlloc,
    ]
  );

  if (!isOpen) return null;

  const todayIso = getLocalTodayIso();
  const harvestMinDate = draft.cultivationStartDate
    ? addDaysToIsoDate(draft.cultivationStartDate, 1)
    : todayIso;

  const remainingStr = selectedFarmAlloc
    ? formatHoldingNumericString(selectedFarmAlloc.remainingAcres) || '0'
    : '0';
  const capacityStr = selectedFarmAlloc
    ? formatHoldingNumericString(selectedFarmAlloc.farmCapacity) || '0'
    : '0';
  const cultivatedStr = selectedFarmAlloc
    ? formatHoldingNumericString(selectedFarmAlloc.cultivatedAcres) || '0'
    : '0';

  return (
    <div
      aria-modal="true"
      role="dialog"
      aria-labelledby="add-crop-modal-title"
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
                id="add-crop-modal-title"
                className="font-bold font-serif text-base text-[#113e2e]"
              >
                Add Crop
              </h2>
              <p className="text-[11px] text-slate-500">
                Assign a cultivated crop and acreage to one of your farms.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={addingFarmingDetail}
            aria-label="Close Add Crop modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {farmsLoading && farms.length === 0 ? (
          <div className="p-6 text-center space-y-2 text-xs text-slate-600">
            <Loader2 className="w-5 h-5 animate-spin text-[#175638] mx-auto" />
            <p>Loading your farms...</p>
          </div>
        ) : farms.length === 0 ? (
          <div className="p-6 text-center space-y-3">
            <div className="w-11 h-11 rounded-xl bg-[#f0f7f2] text-[#175638] mx-auto flex items-center justify-center">
              <Layers className="w-5 h-5" />
            </div>
            <div className="space-y-1 max-w-sm mx-auto">
              <h3 className="text-sm font-bold text-[#14382d]">Add a Farm First</h3>
              <p className="text-xs text-slate-600">
                Set your Total Farm Holding and create at least one farm (e.g. Hyderabad Farm) in your Profile before cultivating crops.
              </p>
            </div>
            <div className="pt-1 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleGoToProfile}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition cursor-pointer"
              >
                <span>Go to Profile</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#e5b54f]" />
              </button>
            </div>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="p-4 sm:p-5 space-y-3.5 overflow-y-auto text-xs"
          >
            {/* Farm Capacity Banner */}
            {selectedFarm && selectedFarmAlloc && (
              <div className="rounded-xl border border-[#d5e7db] bg-[#f8faf7] p-3 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                <div className="text-xs text-slate-700">
                  <span className="font-bold text-[#14382d]">{selectedFarm.farm_name}</span>
                  {' · '}
                  <span>Total: {capacityStr} ac</span>
                  {' · '}
                  <span>Cultivated: {cultivatedStr} ac</span>
                  {' · '}
                  <span
                    className={`font-bold ${
                      selectedFarmAlloc.remainingAcres > 0 ? 'text-[#175638]' : 'text-red-700'
                    }`}
                  >
                    Available: {remainingStr} ac
                  </span>
                </div>
                {selectedFarmAlloc.remainingAcres > 0 && (
                  <button
                    type="button"
                    onClick={() => updateField('farmHolding', remainingStr)}
                    className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer shrink-0"
                  >
                    Use remaining ({remainingStr} ac)
                  </button>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label
                  htmlFor="modal-add-crop-farm"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Select Farm *
                </label>
                <select
                  id="modal-add-crop-farm"
                  required
                  value={draft.farmId || ''}
                  onChange={(e) =>
                    updateField('farmId', e.target.value ? Number(e.target.value) : 0)
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">Select farm</option>
                  {farmAllocations.map((alloc) => (
                    <option key={alloc.farmId} value={alloc.farmId}>
                      {alloc.farmName} (
                      {alloc.farmCapacity > 0
                        ? `${formatHoldingNumericString(alloc.remainingAcres) || '0'} / ${formatHoldingNumericString(alloc.farmCapacity)} ac free`
                        : 'holding unset'}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="modal-add-crop-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Crop *
                </label>
                <select
                  id="modal-add-crop-name"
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
                <label
                  htmlFor="modal-add-crop-holding"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Cultivated Area (Acres) *
                </label>
                <input
                  id="modal-add-crop-holding"
                  type="text"
                  inputMode="decimal"
                  required
                  maxLength={8}
                  value={draft.farmHolding}
                  onChange={(e) =>
                    updateField('farmHolding', sanitizeFarmHoldingInput(e.target.value))
                  }
                  placeholder={
                    selectedFarmAlloc && selectedFarmAlloc.remainingAcres > 0
                      ? `Max ${remainingStr} ac`
                      : 'e.g. 5'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-add-crop-variety"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Crop Variety
                </label>
                <input
                  id="modal-add-crop-variety"
                  type="text"
                  value={draft.cropVariety}
                  onChange={(e) => updateField('cropVariety', e.target.value)}
                  placeholder="e.g. Swarna / BPT 5204"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-add-crop-start-date"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Cultivation Start Date
                </label>
                <input
                  id="modal-add-crop-start-date"
                  type="date"
                  value={draft.cultivationStartDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="modal-add-crop-harvest-date"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Expected Harvest Date
                </label>
                <input
                  id="modal-add-crop-harvest-date"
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
                  htmlFor="modal-add-crop-type"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Farming Type
                </label>
                <select
                  id="modal-add-crop-type"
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
                  htmlFor="modal-add-crop-irrigation"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Irrigation Method
                </label>
                <select
                  id="modal-add-crop-irrigation"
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
                  htmlFor="modal-add-crop-soil"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Soil Type
                </label>
                <select
                  id="modal-add-crop-soil"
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
                  htmlFor="modal-add-crop-sowing"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Sowing Method
                </label>
                <select
                  id="modal-add-crop-sowing"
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
                  htmlFor="modal-add-crop-water"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Water Source
                </label>
                <select
                  id="modal-add-crop-water"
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

            <FarmLocationFields
              idPrefix="modal-add-crop"
              value={draft.location}
              defaultFarmerLocation={defaultFarmerLocation}
              onPatch={patchLocation}
              columns={2}
              inputClassName="bg-[#f8faf7]"
            />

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
                <span>{addingFarmingDetail ? 'Adding Crop...' : 'Save Crop'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
});
