/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Layers, Loader2, MapPin, Plus, Sprout, X } from 'lucide-react';
import {
  AddFarmingDetailPayload,
  FarmingDetailRecord,
  UpdateFarmingDetailPayload,
} from '../../../shared/types';
import {
  addDaysToIsoDate,
  getLocalTodayIso,
  sanitizeDigitsInput,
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
  updateFarmingDetail,
} from '../store/authSlice';
import {
  computeFarmCropAllocation,
  formatHoldingNumericString,
  isAcreUnit,
  parseHoldingAcres,
  roundHoldingAcres,
  splitHoldingParts,
} from '../utils/farmingSync';
import {
  CROP_CATEGORY_OPTIONS,
  FARMING_TYPE_OPTIONS,
  IRRIGATION_METHOD_OPTIONS,
  SOIL_TYPE_OPTIONS,
  SOWING_METHOD_OPTIONS,
  WATER_SOURCE_OPTIONS,
} from './FarmingFormsSection';
import {
  CROP_SEASON_OPTIONS,
  CROP_SEASON_VALUE_SET,
  formatCropSeasonLabel,
} from '../../../shared/data/seasons';

interface AddFarmModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingCrop?: FarmingDetailRecord | null;
}

interface AddCropModalDraft {
  farmId: number;
  cropId: number;
  farmHoldingWhole: string;
  farmHoldingDecimal: string;
  cropVariety: string;
  cultivationStartDate: string;
  expectedHarvestDate: string;
  farmingType: string;
  irrigationMethod: string;
  soilType: string;
  sowingMethod: string;
  waterSource: string;
  agricultureYear: string;
  season: string;
  cropCategory: string;
  isPrimaryCrop: boolean;
}

function getDefaultAgriYear(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const startYear = month >= 6 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endShort}`;
}

function buildOptionsWithCurrent(base: readonly string[], current: string): string[] {
  const trimmed = current.trim();
  if (!trimmed || base.includes(trimmed)) return [...base];
  return [trimmed, ...base];
}

function createInitialDraft(
  defaultFarmId: number,
  defaultCropId: number,
  editingCrop?: FarmingDetailRecord | null
): AddCropModalDraft {
  if (editingCrop) {
    const parsedAcres = parseHoldingAcres(editingCrop.farm_holding);
    const parts = splitHoldingParts(parsedAcres);

    return {
      farmId: editingCrop.farm_id && editingCrop.farm_id > 0 ? editingCrop.farm_id : defaultFarmId,
      cropId: editingCrop.crop_id > 0 ? editingCrop.crop_id : defaultCropId,
      farmHoldingWhole: parsedAcres > 0 ? String(parts.farm_holding) : '',
      farmHoldingDecimal:
        typeof editingCrop.farm_holding_decimal === 'number' &&
        Number.isFinite(editingCrop.farm_holding_decimal)
          ? String(editingCrop.farm_holding_decimal)
          : parsedAcres > 0
            ? String(parts.farm_holding_decimal)
            : '0',
      cropVariety: editingCrop.crop_variety || '',
      cultivationStartDate: editingCrop.cultivation_start_date || '',
      expectedHarvestDate: editingCrop.expected_harvest_date || '',
      farmingType: editingCrop.farming_type || '',
      irrigationMethod: editingCrop.irrigation_method || '',
      soilType: editingCrop.soil_type || '',
      sowingMethod: editingCrop.sowing_method || '',
      waterSource: editingCrop.water_source || '',
      agricultureYear: editingCrop.agriculture_year || '',
      season: (editingCrop.season || '').trim().toLowerCase(),
      cropCategory: editingCrop.crop_category || '',
      isPrimaryCrop: editingCrop.primary_crop === 1,
    };
  }

  return {
    farmId: defaultFarmId > 0 ? defaultFarmId : 0,
    cropId: defaultCropId > 0 ? defaultCropId : 0,
    farmHoldingWhole: '',
    farmHoldingDecimal: '',
    cropVariety: '',
    cultivationStartDate: '',
    expectedHarvestDate: '',
    farmingType: '',
    irrigationMethod: '',
    soilType: '',
    sowingMethod: '',
    waterSource: '',
    agricultureYear: getDefaultAgriYear(),
    season: '',
    cropCategory: '',
    isPrimaryCrop: false,
  };
}

export const AddFarmModal: React.FC<AddFarmModalProps> = memo(
  ({ isOpen, onClose, editingCrop = null }) => {
    const isEditMode = Boolean(editingCrop);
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
    const { addingFarmingDetail, updatingFarmingDetailId } = useAppSelector(selectProfileUi);

    const isSubmitting = addingFarmingDetail || updatingFarmingDetailId !== null;

    const farmingDetails = useMemo(
      () => (Array.isArray(user?.farmingDetails) ? user.farmingDetails : []),
      [user?.farmingDetails]
    );

    const effectiveFarmingDetailsForQuota = useMemo(
      () =>
        editingCrop
          ? farmingDetails.filter((item) => item.id !== editingCrop.id)
          : farmingDetails,
      [editingCrop, farmingDetails]
    );

    const farmAllocations = useMemo(
      () => farms.map((farm) => computeFarmCropAllocation(farm, effectiveFarmingDetailsForQuota)),
      [effectiveFarmingDetailsForQuota, farms]
    );

    const defaultFarmId = useMemo(() => {
      if (editingCrop?.farm_id && editingCrop.farm_id > 0) {
        return editingCrop.farm_id;
      }
      const withSpace = farmAllocations.find((a) => a.remainingAcres > 0);
      return withSpace?.farmId ?? farms[0]?.farm_id ?? 0;
    }, [editingCrop?.farm_id, farmAllocations, farms]);

    const existingCropIds = useMemo(
      () => new Set(farmingDetails.map((d) => d.crop_id)),
      [farmingDetails]
    );

    const [draft, setDraft] = useState<AddCropModalDraft>(() =>
      createInitialDraft(defaultFarmId, 0, editingCrop)
    );
    const [formError, setFormError] = useState<string | null>(null);
    const wasOpenRef = useRef(false);
    const lastEditingIdRef = useRef<number | null>(null);

    useEffect(() => {
      if (!isOpen) {
        wasOpenRef.current = false;
        lastEditingIdRef.current = null;
        return;
      }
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

      const currentEditingId = editingCrop?.id ?? null;
      const shouldResetDraft =
        !wasOpenRef.current || lastEditingIdRef.current !== currentEditingId;

      if (shouldResetDraft) {
        wasOpenRef.current = true;
        lastEditingIdRef.current = currentEditingId;
        setDraft(createInitialDraft(defaultFarmId, 0, editingCrop));
        setFormError(null);
      }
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
      editingCrop,
    ]);

    // Auto-select first farm once farms finish loading if draft.farmId wasn't set yet
    useEffect(() => {
      if (!isOpen || isEditMode || draft.farmId > 0 || defaultFarmId <= 0) return;
      setDraft((prev) => (prev.farmId > 0 ? prev : { ...prev, farmId: defaultFarmId }));
    }, [defaultFarmId, draft.farmId, isEditMode, isOpen]);

    useEffect(() => {
      if (!isOpen) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape' && !isSubmitting) {
          onClose();
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => window.removeEventListener('keydown', handleKeyDown);
    }, [isOpen, onClose, isSubmitting]);

    const selectedFarm = useMemo(
      () => farms.find((f) => f.farm_id === draft.farmId) ?? null,
      [draft.farmId, farms]
    );

    const selectedFarmAlloc = useMemo(
      () =>
        selectedFarm
          ? computeFarmCropAllocation(selectedFarm, effectiveFarmingDetailsForQuota)
          : null,
      [effectiveFarmingDetailsForQuota, selectedFarm]
    );

    const updateField = useCallback(
      <K extends keyof AddCropModalDraft>(key: K, value: AddCropModalDraft[K]) => {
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

    const handleGoToProfile = useCallback(() => {
      onClose();
      dispatch(setActiveTab('my-crops'));
    }, [dispatch, onClose]);

    const handleSubmit = useCallback(
      async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSubmitting) return;

        if (!isAuthenticated) {
          onClose();
          dispatch(openAuthModal());
          return;
        }

        if (!isEditMode) {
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
        }

        const cleanWhole = sanitizeDigitsInput(draft.farmHoldingWhole, 6);
        const cleanDec = sanitizeDigitsInput(draft.farmHoldingDecimal, 2);
        const holdingWhole = cleanWhole ? Math.max(0, Math.trunc(Number(cleanWhole))) : 0;
        const holdingDecimal = cleanDec ? Math.min(99, Math.max(0, Math.trunc(Number(cleanDec)))) : 0;
        const parsedHolding = roundHoldingAcres(holdingWhole + holdingDecimal / 100);
        if ((!cleanWhole && !cleanDec) || !Number.isFinite(parsedHolding) || parsedHolding <= 0) {
          setFormError('Please enter a valid positive number for Cultivated Area (Acres).');
          return;
        }

        if (selectedFarm && selectedFarmAlloc && selectedFarmAlloc.farmCapacity > 0) {
          if (selectedFarmAlloc.remainingAcres <= 0) {
            setFormError(
              `All ${formatHoldingNumericString(selectedFarmAlloc.farmCapacity) || selectedFarmAlloc.farmCapacity} acres on ${selectedFarm.farm_name} are already cultivated${isEditMode ? ' by other crops' : ''}.`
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
              `You can cultivate at most ${remStr} acres on ${selectedFarm.farm_name} (${usedStr} of ${capStr} acres used${isEditMode ? ' by other crops' : ''}).`
            );
            return;
          }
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

        const trimmedAgriYear = draft.agricultureYear.trim();
        if (trimmedAgriYear && !/^\d{4}-\d{2}$/.test(trimmedAgriYear)) {
          setFormError('Agriculture Year must be in YYYY-YY format (e.g. 2026-27).');
          return;
        }

        const normalizedSeason = draft.season.trim().toLowerCase();
        if (normalizedSeason && !CROP_SEASON_VALUE_SET.has(normalizedSeason)) {
          setFormError('Please select a valid crop season.');
          return;
        }

        setFormError(null);
        try {
          if (editingCrop) {
            const updatePayload: UpdateFarmingDetailPayload = {
              id: editingCrop.id,
              farm_id: selectedFarm?.farm_id ?? editingCrop.farm_id,
              farm_name: selectedFarm?.farm_name ?? editingCrop.farm_name,
              crop_id: editingCrop.crop_id,
              crop_variety: draft.cropVariety.trim(),
              ...(startDateTrimmed ? { cultivation_start_date: startDateTrimmed } : {}),
              ...(harvestDateTrimmed ? { expected_harvest_date: harvestDateTrimmed } : {}),
              farming_type: draft.farmingType.trim(),
              irrigation_method: draft.irrigationMethod.trim(),
              soil_type: draft.soilType.trim(),
              sowing_method: draft.sowingMethod.trim(),
              water_source: draft.waterSource.trim(),
              farm_holding: holdingWhole,
              farm_holding_decimal: holdingDecimal,
              ...(trimmedAgriYear ? { agriculture_year: trimmedAgriYear } : {}),
              ...(normalizedSeason ? { season: normalizedSeason } : {}),
              primary_crop: draft.isPrimaryCrop ? 1 : 0,
              ...(draft.cropCategory.trim() ? { crop_category: draft.cropCategory.trim() } : {}),
            };
            await dispatch(updateFarmingDetail(updatePayload)).unwrap();
          } else {
            const addPayload: AddFarmingDetailPayload = {
              farm_id: draft.farmId,
              farm_name: selectedFarm!.farm_name,
              crop_id: draft.cropId,
              crop_variety: draft.cropVariety.trim(),
              ...(startDateTrimmed ? { cultivation_start_date: startDateTrimmed } : {}),
              ...(harvestDateTrimmed ? { expected_harvest_date: harvestDateTrimmed } : {}),
              farming_type: draft.farmingType.trim(),
              irrigation_method: draft.irrigationMethod.trim(),
              soil_type: draft.soilType.trim(),
              sowing_method: draft.sowingMethod.trim(),
              water_source: draft.waterSource.trim(),
              farm_holding: holdingWhole,
              farm_holding_decimal: holdingDecimal,
              ...(trimmedAgriYear ? { agriculture_year: trimmedAgriYear } : {}),
              ...(normalizedSeason ? { season: normalizedSeason } : {}),
              primary_crop: draft.isPrimaryCrop ? 1 : 0,
              ...(draft.cropCategory.trim() ? { crop_category: draft.cropCategory.trim() } : {}),
            };
            await dispatch(addFarmingDetail(addPayload)).unwrap();
          }
          onClose();
        } catch (err) {
          setFormError(
            typeof err === 'string' && err
              ? err
              : err instanceof Error && err.message
                ? err.message
                : isEditMode
                  ? 'Unable to update crop.'
                  : 'Unable to save crop.'
          );
        }
      },
      [
        dispatch,
        draft,
        editingCrop,
        isAuthenticated,
        isEditMode,
        isSubmitting,
        onClose,
        selectedFarm,
        selectedFarmAlloc,
      ]
    );

    const otherPrimaryCrop = useMemo(
      () =>
        farmingDetails.find(
          (item) =>
            item.primary_crop === 1 && (!editingCrop || item.id !== editingCrop.id)
        ) ?? null,
      [editingCrop, farmingDetails]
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

    const editingCropName = editingCrop
      ? editingCrop.crop_name ||
        cropOptions.find((c) => c.id === editingCrop.crop_id)?.label ||
        `Crop #${editingCrop.crop_id}`
      : '';

    const farmingTypeChoices = buildOptionsWithCurrent(FARMING_TYPE_OPTIONS, draft.farmingType);
    const irrigationChoices = buildOptionsWithCurrent(
      IRRIGATION_METHOD_OPTIONS,
      draft.irrigationMethod
    );
    const soilTypeChoices = buildOptionsWithCurrent(SOIL_TYPE_OPTIONS, draft.soilType);
    const sowingMethodChoices = buildOptionsWithCurrent(SOWING_METHOD_OPTIONS, draft.sowingMethod);
    const waterSourceChoices = buildOptionsWithCurrent(WATER_SOURCE_OPTIONS, draft.waterSource);
    const categoryChoices = buildOptionsWithCurrent(CROP_CATEGORY_OPTIONS, draft.cropCategory);
    const isSelectedCropAlreadyAdded =
      !isEditMode && draft.cropId > 0 && existingCropIds.has(draft.cropId);
    const selectedCropLabel =
      cropOptions.find((c) => c.id === draft.cropId)?.label || 'This crop';
    const otherPrimaryCropLabel = otherPrimaryCrop
      ? otherPrimaryCrop.crop_name ||
        cropOptions.find((c) => c.id === otherPrimaryCrop.crop_id)?.label ||
        `Crop #${otherPrimaryCrop.crop_id}`
      : '';

    return (
      <div
        aria-modal="true"
        role="dialog"
        aria-labelledby="add-crop-modal-title"
        onClick={() => {
          if (!isSubmitting) onClose();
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
                  {isEditMode ? `Edit Crop — ${editingCropName}` : 'Add Crop'}
                </h2>
                <p className="text-[11px] text-slate-500">
                  {isEditMode
                    ? `Update cultivation details and acreage${selectedFarm ? ` on ${selectedFarm.farm_name}` : ''}.`
                    : 'Assign a cultivated crop and acreage to one of your farms.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              aria-label={isEditMode ? 'Close Edit Crop modal' : 'Close Add Crop modal'}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {!isEditMode && farmsLoading && farms.length === 0 ? (
            <div className="p-6 text-center space-y-2 text-xs text-slate-600">
              <Loader2 className="w-5 h-5 animate-spin text-[#175638] mx-auto" />
              <p>Loading your farms...</p>
            </div>
          ) : !isEditMode && farms.length === 0 ? (
            <div className="p-6 text-center space-y-3">
              <div className="w-11 h-11 rounded-xl bg-[#f0f7f2] text-[#175638] mx-auto flex items-center justify-center">
                <Layers className="w-5 h-5" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h3 className="text-sm font-bold text-[#14382d]">Add a Farm First</h3>
                <p className="text-xs text-slate-600">
                  You cannot add a crop without a farm. Add a farm in My Crops (or Profile) first, then add your crops here.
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
                  <span>Go to Add Farm</span>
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
              {selectedFarm && selectedFarmAlloc && (() => {
                const selectedFarmLocation =
                  [selectedFarm.village, selectedFarm.district, selectedFarm.state]
                    .filter(Boolean)
                    .join(', ') ||
                  (selectedFarm.pincode ? `Pincode ${selectedFarm.pincode}` : '');
                return (
                  <div className="rounded-xl border border-[#d5e7db] bg-[#f8faf7] p-3 flex flex-wrap items-center justify-between gap-2 tabular-nums">
                    <div className="space-y-1">
                      <div className="text-xs text-slate-700">
                        <span className="font-bold text-[#14382d]">{selectedFarm.farm_name}</span>
                        {' · '}
                        <span>
                          Total:{' '}
                          {!isAcreUnit(selectedFarm.farm_holding_unit) && selectedFarm.farm_holding
                            ? `${selectedFarm.farm_holding} ${selectedFarm.farm_holding_unit} (≈ ${capacityStr} ac)`
                            : `${capacityStr} ac`}
                        </span>
                        {' · '}
                        <span>
                          {isEditMode ? 'Other Crops: ' : 'Cultivated: '}
                          {cultivatedStr} ac
                        </span>
                        {' · '}
                        <span
                          className={`font-bold ${
                            selectedFarmAlloc.remainingAcres > 0 ? 'text-[#175638]' : 'text-red-700'
                          }`}
                        >
                          {isEditMode ? 'Max for this crop: ' : 'Available: '}
                          {remainingStr} ac
                        </span>
                      </div>
                      {selectedFarmLocation && (
                        <div className="flex items-center gap-1 text-[11px] text-slate-600">
                          <MapPin className="w-3 h-3 text-[#175638] shrink-0" />
                          <span>{selectedFarmLocation}</span>
                        </div>
                      )}
                    </div>
                    {selectedFarmAlloc.remainingAcres > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const remParts = splitHoldingParts(selectedFarmAlloc.remainingAcres);
                          setDraft((prev) => ({
                            ...prev,
                            farmHoldingWhole: String(remParts.farm_holding),
                            farmHoldingDecimal: String(remParts.farm_holding_decimal),
                          }));
                          setFormError(null);
                        }}
                        className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer shrink-0"
                      >
                        {isEditMode ? `Use max (${remainingStr} ac)` : `Use remaining (${remainingStr} ac)`}
                      </button>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label
                    htmlFor="modal-add-crop-farm"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    {isEditMode ? 'Farm' : 'Select Farm *'}
                  </label>
                  <select
                    id="modal-add-crop-farm"
                    required={!isEditMode}
                    disabled={isEditMode}
                    value={draft.farmId || ''}
                    onChange={(e) =>
                      updateField('farmId', e.target.value ? Number(e.target.value) : 0)
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {isEditMode && !draft.farmId ? 'Unlinked Farm' : 'Select farm'}
                    </option>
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
                    {isEditMode ? 'Crop' : 'Crop *'}
                  </label>
                  <select
                    id="modal-add-crop-name"
                    required={!isEditMode}
                    value={draft.cropId || ''}
                    onChange={(e) =>
                      updateField('cropId', e.target.value ? Number(e.target.value) : 0)
                    }
                    disabled={isEditMode || (cropsLoading && cropOptions.length === 0)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
                  >
                    <option value="">
                      {cropsLoading ? 'Loading crops...' : 'Select crop'}
                    </option>
                    {editingCrop &&
                      editingCrop.crop_id > 0 &&
                      !cropOptions.some((c) => c.id === editingCrop.crop_id) && (
                        <option value={editingCrop.crop_id}>{editingCropName}</option>
                      )}
                    {cropOptions.map((crop) => {
                      const alreadyAdded = !isEditMode && existingCropIds.has(crop.id);
                      return (
                        <option key={crop.id} value={crop.id}>
                          {alreadyAdded ? `${crop.label} (Already added)` : crop.label}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="modal-add-crop-holding-whole"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Cultivated Area (Acres) *
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id="modal-add-crop-holding-whole"
                      type="text"
                      inputMode="numeric"
                      required
                      maxLength={6}
                      value={draft.farmHoldingWhole}
                      onChange={(e) =>
                        updateField('farmHoldingWhole', sanitizeDigitsInput(e.target.value, 6))
                      }
                      placeholder={
                        selectedFarmAlloc && selectedFarmAlloc.remainingAcres > 0
                          ? `Max ${Math.floor(selectedFarmAlloc.remainingAcres)}`
                          : 'e.g. 2'
                      }
                      aria-label="Cultivated area whole acres"
                      className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                    />
                    <span className="text-base font-bold text-slate-500 select-none">.</span>
                    <input
                      id="modal-add-crop-holding-decimal"
                      type="text"
                      inputMode="numeric"
                      maxLength={2}
                      value={draft.farmHoldingDecimal}
                      onChange={(e) =>
                        updateField('farmHoldingDecimal', sanitizeDigitsInput(e.target.value, 2))
                      }
                      placeholder="00"
                      aria-label="Cultivated area decimal acres"
                      className="w-16 shrink-0 px-2 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums text-center"
                    />
                  </div>
                  {(() => {
                    const wNum = Number(sanitizeDigitsInput(draft.farmHoldingWhole, 6) || '0');
                    const dNum = Math.min(99, Number(sanitizeDigitsInput(draft.farmHoldingDecimal, 2) || '0'));
                    const total = roundHoldingAcres(wNum + dNum / 100);
                    return (
                      <p className="text-[10px] text-slate-500 mt-1 tabular-nums">
                        {(draft.farmHoldingWhole !== '' || draft.farmHoldingDecimal !== '') && total > 0
                          ? `= ${wNum}.${String(dNum).padStart(2, '0')} Acres`
                          : 'Whole · Decimal (00–99)'}
                      </p>
                    );
                  })()}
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
                    placeholder="e.g. Swarna / Hybrid"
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
                    {farmingTypeChoices.map((opt) => (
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
                    {irrigationChoices.map((opt) => (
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
                    {soilTypeChoices.map((opt) => (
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
                    {sowingMethodChoices.map((opt) => (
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
                    {waterSourceChoices.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="modal-add-crop-season"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Season
                  </label>
                  <select
                    id="modal-add-crop-season"
                    value={draft.season}
                    onChange={(e) => updateField('season', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                  >
                    <option value="">Select season</option>
                    {draft.season && !CROP_SEASON_VALUE_SET.has(draft.season.trim().toLowerCase()) && (
                      <option value={draft.season}>{draft.season}</option>
                    )}
                    <optgroup label="Major Seasons">
                      {CROP_SEASON_OPTIONS.filter((opt) => opt.group === 'major').map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {formatCropSeasonLabel(opt)}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="General">
                      {CROP_SEASON_OPTIONS.filter((opt) => opt.group === 'general').map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {formatCropSeasonLabel(opt)}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Regional">
                      {CROP_SEASON_OPTIONS.filter((opt) => opt.group === 'regional').map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {formatCropSeasonLabel(opt)}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="modal-add-crop-agri-year"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Agriculture Year
                  </label>
                  <input
                    id="modal-add-crop-agri-year"
                    type="text"
                    maxLength={12}
                    value={draft.agricultureYear}
                    onChange={(e) => updateField('agricultureYear', e.target.value)}
                    placeholder="e.g. 2026-27"
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="modal-add-crop-category"
                    className="block text-xs font-semibold text-slate-700 mb-1"
                  >
                    Crop Category
                  </label>
                  <select
                    id="modal-add-crop-category"
                    value={draft.cropCategory}
                    onChange={(e) => updateField('cropCategory', e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                  >
                    <option value="">Select category</option>
                    {categoryChoices.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex flex-col justify-end gap-1 pb-1">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] w-full cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.isPrimaryCrop}
                      onChange={(e) => updateField('isPrimaryCrop', e.target.checked)}
                      className="w-4 h-4 rounded border-[#cbe1d2] text-[#113e2e] focus:ring-[#113e2e]"
                    />
                    <span className="text-xs font-semibold text-[#14382d]">
                      Set as Primary Crop
                    </span>
                  </label>
                  {draft.isPrimaryCrop && otherPrimaryCrop && (
                    <span className="text-[11px] text-amber-800 px-1">
                      Only 1 primary crop is allowed per user. This will replace{' '}
                      <strong>{otherPrimaryCropLabel}</strong> as your primary crop.
                    </span>
                  )}
                </div>
              </div>

              {isSelectedCropAlreadyAdded && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] font-medium text-amber-900">
                  {selectedCropLabel} is already in your cultivated crops. Saving here will update that existing crop record instead of creating a separate entry.
                </div>
              )}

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
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isSubmitting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : isEditMode ? (
                    <Check className="w-3.5 h-3.5 text-[#e5b54f]" />
                  ) : (
                    <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
                  )}
                  <span>
                    {isSubmitting
                      ? isEditMode
                        ? 'Updating Crop...'
                        : 'Adding Crop...'
                      : isEditMode
                        ? 'Update Crop'
                        : 'Save Crop'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    );
  }
);
