/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Droplets,
  Layers,
  Loader2,
  Plus,
  Sprout,
  X,
} from 'lucide-react';
import {
  AddFarmingDetailPayload,
  CropOptionItem,
  FarmingDetailRecord,
} from '../../../shared/types';
import {
  addDaysToIsoDate,
  formatFarmHoldingAcres,
  formatMandiMarketDate,
  getLocalTodayIso,
  sanitizeFarmHoldingInput,
  validateFromToDateRange,
} from '../../../shared/utils/dateTime';
import {
  computeFarmHoldingSync,
  formatHoldingNumericString,
} from '../utils/farmingSync';

export const FARMING_TYPE_OPTIONS = [
  'Conventional',
  'Organic',
  'Natural Farming',
  'Integrated',
] as const;

export const IRRIGATION_METHOD_OPTIONS = [
  'Canal',
  'Drip',
  'Sprinkler',
  'Flood / Furrow',
  'Rainfed',
] as const;

export const SOIL_TYPE_OPTIONS = [
  'Alluvial',
  'Black Cotton',
  'Red',
  'Loamy',
  'Sandy',
  'Clay',
  'Laterite',
] as const;

export const SOWING_METHOD_OPTIONS = [
  'Direct seeding',
  'Transplanting',
  'Broadcasting',
  'Line sowing',
  'Dibbling',
] as const;

export const WATER_SOURCE_OPTIONS = [
  'Borewell',
  'Canal',
  'Open Well',
  'River / Lift',
  'Rainfed',
  'Tank / Pond',
] as const;

interface AddFarmDraftState {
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

function createEmptyDraft(defaultCropId: number): AddFarmDraftState {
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

interface FarmingFormCardProps {
  record: FarmingDetailRecord;
  index: number;
  cropName: string;
  isPrimary?: boolean;
  onSetPrimary?: (record: FarmingDetailRecord) => void;
  settingPrimary?: boolean;
}

const FarmingFormCard = memo<FarmingFormCardProps>(
  ({ record, index, cropName, isPrimary, onSetPrimary, settingPrimary }) => {
    const startLabel = record.cultivation_start_date
      ? formatMandiMarketDate(record.cultivation_start_date)
      : '';
    const harvestLabel = record.expected_harvest_date
      ? formatMandiMarketDate(record.expected_harvest_date)
      : '';
    const holdingText = formatFarmHoldingAcres(record.farm_holding);

    const detailItems = useMemo(
      () =>
        [
          { label: 'Variety', value: record.crop_variety },
          { label: 'Farming Type', value: record.farming_type },
          { label: 'Soil Type', value: record.soil_type },
          { label: 'Irrigation', value: record.irrigation_method },
          { label: 'Sowing', value: record.sowing_method },
          { label: 'Water Source', value: record.water_source },
        ].filter((entry) => Boolean(entry.value && entry.value.trim())),
      [
        record.crop_variety,
        record.farming_type,
        record.irrigation_method,
        record.soil_type,
        record.sowing_method,
        record.water_source,
      ]
    );

    return (
      <article className="rounded-xl border border-[#dce8df] bg-[#f8faf7] p-2.5 sm:p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-[#eef6f0] border border-[#d1e5d6] text-[#175638] flex items-center justify-center shrink-0">
              <Sprout className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-xs sm:text-sm font-bold text-[#14382d] truncate">
                  {cropName || `Crop #${record.crop_id}`}
                </h3>
                {isPrimary ? (
                  <span className="text-[10px] font-semibold text-[#175638] bg-[#e6f3ea] border border-[#c3dfc9] px-1.5 py-0.5 rounded">
                    Primary
                  </span>
                ) : (
                  onSetPrimary && (
                    <button
                      type="button"
                      disabled={settingPrimary}
                      onClick={() => onSetPrimary(record)}
                      className="text-[10px] font-semibold text-[#113e2e] hover:text-white bg-white hover:bg-[#175638] border border-[#c3dfc9] px-1.5 py-0.5 rounded transition cursor-pointer disabled:opacity-60"
                    >
                      Set Primary
                    </button>
                  )
                )}
              </div>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Farm #{index + 1}
                {holdingText ? ` · ${holdingText}` : ''}
              </p>
            </div>
          </div>

          {(startLabel || harvestLabel) && (
            <div className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 bg-white border border-[#e3ece5] px-2 py-0.5 rounded-md tabular-nums">
              <Calendar className="w-3 h-3 text-[#175638] shrink-0" />
              <span>
                {startLabel || '—'} → {harvestLabel || '—'}
              </span>
            </div>
          )}
        </div>

        {detailItems.length > 0 ? (
          <dl className="flex flex-wrap gap-1.5 text-[11px]">
            {detailItems.map((item) => (
              <div
                key={item.label}
                className="bg-white rounded-lg border border-[#e6eee7] px-2 py-1 inline-flex items-center gap-1 min-w-0"
              >
                <dt className="text-[10px] font-semibold text-slate-400 shrink-0">
                  {item.label}:
                </dt>
                <dd className="font-semibold text-slate-800 truncate">
                  {item.value}
                </dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-[11px] text-slate-500 flex items-center gap-1">
            <Droplets className="w-3 h-3 text-slate-400 shrink-0" />
            <span>Standard cultivation cycle</span>
          </p>
        )}
      </article>
    );
  }
);

interface FarmingFormsSectionProps {
  farmingDetails: FarmingDetailRecord[];
  primaryDetailsId?: number | null;
  primaryCropId?: number | null;
  totalProfileHolding?: string;
  defaultCropId?: number;
  cropOptions: CropOptionItem[];
  cropsLoading: boolean;
  submitting: boolean;
  settingPrimary?: boolean;
  onAddFarmingDetail: (payload: AddFarmingDetailPayload) => Promise<{ message?: string }>;
  onSetPrimaryFarm?: (record: FarmingDetailRecord) => void;
}

export const FarmingFormsSection: React.FC<FarmingFormsSectionProps> = memo(
  ({
    farmingDetails,
    primaryDetailsId,
    primaryCropId,
    totalProfileHolding,
    defaultCropId = 0,
    cropOptions,
    cropsLoading,
    submitting,
    settingPrimary = false,
    onAddFarmingDetail,
    onSetPrimaryFarm,
  }) => {
    const [showAddForm, setShowAddForm] = useState(false);
    const [draft, setDraft] = useState<AddFarmDraftState>(() =>
      createEmptyDraft(defaultCropId || cropOptions[0]?.id || 0)
    );
    const [formError, setFormError] = useState<string | null>(null);
    const [formSuccess, setFormSuccess] = useState<string | null>(null);

    const holdingSync = useMemo(
      () => computeFarmHoldingSync(totalProfileHolding, farmingDetails, cropOptions),
      [cropOptions, farmingDetails, totalProfileHolding]
    );

    const cropNameMap = useMemo(() => {
      const map = new Map<number, string>();
      for (const crop of cropOptions) {
        if (!map.has(crop.id)) {
          map.set(crop.id, crop.label);
        }
      }
      return map;
    }, [cropOptions]);

    const handleOpenAddForm = useCallback(() => {
      const initialCropId =
        defaultCropId > 0 ? defaultCropId : cropOptions[0]?.id ?? 0;
      setDraft(createEmptyDraft(initialCropId));
      setFormError(null);
      setFormSuccess(null);
      setShowAddForm(true);
    }, [cropOptions, defaultCropId]);

    const handleCancelAddForm = useCallback(() => {
      setShowAddForm(false);
      setFormError(null);
    }, []);

    const updateDraftField = useCallback(
      <K extends keyof AddFarmDraftState>(key: K, value: AddFarmDraftState[K]) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
        setFormError(null);
        setFormSuccess(null);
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
      setFormSuccess(null);
    }, []);

    const handleSubmitNewFarm = useCallback(
      async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;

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
        setFormSuccess(null);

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

          const result = await onAddFarmingDetail(payload);
          setFormSuccess(result.message || 'Farm added successfully.');
          setDraft(createEmptyDraft(defaultCropId || cropOptions[0]?.id || 0));
          setShowAddForm(false);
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
      [cropOptions, defaultCropId, draft, onAddFarmingDetail, submitting]
    );

    const todayIso = getLocalTodayIso();
    const harvestMinDate = draft.cultivationStartDate
      ? addDaysToIsoDate(draft.cultivationStartDate, 1)
      : todayIso;

    return (
      <section className="bg-white rounded-2xl border border-[#e2ece3] shadow-xs p-4 sm:p-5 space-y-4">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold font-serif text-[#14382d]">
                Registered Farms
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {farmingDetails.length > 0
                  ? `${farmingDetails.length} ${
                      farmingDetails.length === 1 ? 'farm' : 'farms'
                    } synced with your farmer profile${
                      holdingSync.cropsAllocatedHolding > 0
                        ? ` · ${formatHoldingNumericString(holdingSync.cropsAllocatedHolding)} Acres across crops`
                        : ''
                    }.`
                  : 'Add multiple farms and crop cultivation cycles to personalize advisories and crop planning.'}
              </p>
            </div>
          </div>

          {!showAddForm && (
            <button
              type="button"
              onClick={handleOpenAddForm}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
            >
              <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
              <span>Add Farm</span>
            </button>
          )}
        </div>

        {formSuccess && (
          <div
            role="status"
            className="p-3 rounded-xl bg-[#f0f7f2] border border-[#cbe1d2] text-xs font-medium text-[#113e2e] flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-[#175638] shrink-0" />
            <span>{formSuccess}</span>
          </div>
        )}

        {/* Add Farm Form */}
        {showAddForm && (
          <form
            onSubmit={handleSubmitNewFarm}
            className="rounded-2xl border border-[#c7dfd0] bg-[#f5faf6] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#14382d]">
                  Add Farm
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Save an additional farm or crop cultivation cycle under your account.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCancelAddForm}
                aria-label="Close Add Farm"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-white hover:text-slate-800 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
              <div>
                <label
                  htmlFor="add-farm-crop"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Crop *
                </label>
                <select
                  id="add-farm-crop"
                  required
                  value={draft.cropId || ''}
                  onChange={(e) =>
                    updateDraftField('cropId', e.target.value ? Number(e.target.value) : 0)
                  }
                  disabled={cropsLoading && cropOptions.length === 0}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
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
                    htmlFor="add-farm-holding"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Farm Holding (Acres)
                  </label>
                  {holdingSync.remainingUnallocated > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDraftField(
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
                  id="add-farm-holding"
                  type="text"
                  inputMode="decimal"
                  maxLength={8}
                  value={draft.farmHolding}
                  onChange={(e) =>
                    updateDraftField('farmHolding', sanitizeFarmHoldingInput(e.target.value))
                  }
                  placeholder={
                    holdingSync.remainingUnallocated > 0
                      ? `e.g. ${formatHoldingNumericString(holdingSync.remainingUnallocated)} remaining`
                      : 'e.g. 6.5'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="add-farm-variety"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Crop Variety
                </label>
                <input
                  id="add-farm-variety"
                  type="text"
                  value={draft.cropVariety}
                  onChange={(e) => updateDraftField('cropVariety', e.target.value)}
                  placeholder="e.g. Swarna / BPT 5204"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="add-farm-start-date"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Cultivation Start Date
                </label>
                <input
                  id="add-farm-start-date"
                  type="date"
                  value={draft.cultivationStartDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="add-farm-harvest-date"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Expected Harvest Date
                </label>
                <input
                  id="add-farm-harvest-date"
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
                    updateDraftField('expectedHarvestDate', val);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="add-farm-type"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Farming Type
                </label>
                <select
                  id="add-farm-type"
                  value={draft.farmingType}
                  onChange={(e) => updateDraftField('farmingType', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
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
                  htmlFor="add-farm-irrigation"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Irrigation Method
                </label>
                <select
                  id="add-farm-irrigation"
                  value={draft.irrigationMethod}
                  onChange={(e) => updateDraftField('irrigationMethod', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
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
                  htmlFor="add-farm-soil"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Soil Type
                </label>
                <select
                  id="add-farm-soil"
                  value={draft.soilType}
                  onChange={(e) => updateDraftField('soilType', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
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
                  htmlFor="add-farm-sowing"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Sowing Method
                </label>
                <select
                  id="add-farm-sowing"
                  value={draft.sowingMethod}
                  onChange={(e) => updateDraftField('sowingMethod', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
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
                  htmlFor="add-farm-water"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Water Source
                </label>
                <select
                  id="add-farm-water"
                  value={draft.waterSource}
                  onChange={(e) => updateDraftField('waterSource', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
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

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleCancelAddForm}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
                )}
                <span>{submitting ? 'Adding Farm...' : 'Save Farm'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Saved Farms List */}
        {farmingDetails.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {farmingDetails.map((record, index) => {
              const isPrimary = primaryDetailsId
                ? record.id === primaryDetailsId
                : primaryCropId && primaryCropId > 0
                  ? record.crop_id === primaryCropId &&
                    farmingDetails.findIndex((d) => d.crop_id === primaryCropId) === index
                  : index === 0;
              return (
                <FarmingFormCard
                  key={`farm-detail-${record.id}`}
                  record={record}
                  index={index}
                  cropName={
                    record.crop_name || cropNameMap.get(record.crop_id) || ''
                  }
                  isPrimary={isPrimary}
                  onSetPrimary={onSetPrimaryFarm}
                  settingPrimary={settingPrimary}
                />
              );
            })}
          </div>
        ) : (
          !showAddForm && (
            <div className="rounded-2xl border border-dashed border-[#cfe0d4] bg-[#f8faf7] p-5 text-center space-y-1.5">
              <p className="text-xs sm:text-sm font-semibold text-[#14382d]">
                No additional farms saved yet
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Click &ldquo;Add Farm&rdquo; above to add another crop, holding size, soil type, or cultivation cycle to your profile.
              </p>
            </div>
          )
        )}
      </section>
    );
  }
);
