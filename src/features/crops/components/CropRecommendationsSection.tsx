/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Droplets,
  HelpCircle,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Sprout,
  TrendingUp,
} from 'lucide-react';
import {
  ActiveTab,
  CropRecommendRequest,
  CropRecommendationItem,
  CropRecommendResponse,
} from '../../../shared/types';
import {
  sanitizeDigitsInput,
  sanitizeFarmHoldingInput,
} from '../../../shared/utils/dateTime';

import {
  CROP_SEASON_OPTIONS,
  formatCropSeasonLabel,
} from '../../../shared/data/seasons';
const SOIL_OPTIONS = [
  'Alluvial',
  'Black Cotton',
  'Red',
  'Loamy',
  'Sandy',
  'Clay',
  'Laterite',
] as const;
const WATER_OPTIONS = [
  'Borewell',
  'Canal',
  'Drip / Controlled',
  'Open Well',
  'Rainfed',
  'Moderate',
  'Limited',
] as const;
const PREFERENCE_OPTIONS = [
  'Balanced yield & soil health',
  'Organic',
  'Natural Farming',
  'Low water requirement',
  'High market demand',
  'Short duration',
] as const;

function formatSuitabilityLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getSuitabilityTextClass(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower.includes('high') || lower.includes('strong') || lower.includes('ideal')) {
    return 'text-[#175638]';
  }
  if (lower.includes('moderate') || lower.includes('potential')) {
    return 'text-amber-700';
  }
  return 'text-slate-600';
}

interface RecommendationCardProps {
  item: CropRecommendationItem;
  compact: boolean;
  onCheckMarket?: () => void;
  onAskDostAi?: () => void;
}

const RecommendationCard = memo<RecommendationCardProps>(
  ({ item, compact, onCheckMarket, onAskDostAi }) => {
    const score = Math.min(100, Math.max(0, Math.round(item.fit_score)));
    const suitabilityLabel = useMemo(
      () => formatSuitabilityLabel(item.suitability),
      [item.suitability]
    );
    const suitabilityClass = useMemo(
      () => getSuitabilityTextClass(item.suitability),
      [item.suitability]
    );

    const visibleReasons = useMemo(
      () => (compact ? item.reasons.slice(0, 2) : item.reasons.slice(0, 4)),
      [compact, item.reasons]
    );

    return (
      <article className="rounded-2xl border border-[#dce8df] bg-[#f8faf7] p-4 flex flex-col justify-between space-y-3.5">
        <div className="space-y-3">
          {/* Header Row */}
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-7 h-7 rounded-lg bg-[#113e2e] text-white text-xs font-bold flex items-center justify-center shrink-0 tabular-nums">
                #{item.rank}
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[#14382d] truncate">
                  {item.crop_name}
                </h3>
                <span className={`text-[11px] font-semibold block ${suitabilityClass}`}>
                  {suitabilityLabel}
                </span>
              </div>
            </div>

            <div className="text-right shrink-0 tabular-nums">
              <div className="text-sm font-extrabold text-[#113e2e]">{score}%</div>
              <div className="text-[10px] text-slate-500">Fit Score</div>
            </div>
          </div>

          {/* Fit Bar */}
          <div className="w-full h-1.5 rounded-full bg-[#e3ece5] overflow-hidden">
            <div
              className="h-full bg-[#175638] rounded-full transition-all duration-300"
              style={{ width: `${score}%` }}
            />
          </div>

          {/* Reasons */}
          {visibleReasons.length > 0 && (
            <ul className="space-y-1.5 text-xs text-slate-700">
              {visibleReasons.map((reason, idx) => (
                <li
                  key={`rec-${item.crop_id}-reason-${idx}`}
                  className="flex items-start gap-2"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#175638] shrink-0 mt-0.5" />
                  <span className={compact ? 'line-clamp-2' : ''}>{reason}</span>
                </li>
              ))}
            </ul>
          )}

          {/* Water & Soil / Rotation Notes */}
          {!compact && (item.water_and_soil_note || item.rotation_or_intercrop_tip) && (
            <div className="space-y-2 pt-1">
              {item.water_and_soil_note && (
                <div className="p-2.5 rounded-xl bg-white border border-[#e5ebe7] text-[11px] text-slate-700 flex items-start gap-2">
                  <Droplets className="w-3.5 h-3.5 text-[#175638] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-[#14382d]">Soil &amp; Water: </span>
                    {item.water_and_soil_note}
                  </div>
                </div>
              )}
              {item.rotation_or_intercrop_tip && (
                <div className="p-2.5 rounded-xl bg-white border border-[#e5ebe7] text-[11px] text-slate-700 flex items-start gap-2">
                  <Sprout className="w-3.5 h-3.5 text-[#175638] shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold text-[#14382d]">Rotation Tip: </span>
                    {item.rotation_or_intercrop_tip}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Considerations & First Steps */}
          {!compact && item.considerations.length > 0 && (
            <div className="text-[11px] text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5 space-y-1">
              <div className="font-semibold flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Considerations</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 text-amber-950/90">
                {item.considerations.slice(0, 3).map((note, idx) => (
                  <li key={`rec-${item.crop_id}-cons-${idx}`}>{note}</li>
                ))}
              </ul>
            </div>
          )}

          {!compact && item.first_steps.length > 0 && (
            <div className="text-[11px] text-slate-700 bg-white border border-[#e5ebe7] rounded-xl p-2.5 space-y-1">
              <div className="font-semibold text-[#14382d]">First Steps</div>
              <ol className="list-decimal list-inside space-y-0.5">
                {item.first_steps.slice(0, 3).map((step, idx) => (
                  <li key={`rec-${item.crop_id}-step-${idx}`}>{step}</li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {/* Card Footer */}
        {(onCheckMarket || onAskDostAi) && (
          <div className="pt-2 border-t border-[#e3ece5] flex items-center justify-between gap-2 text-[11px] font-semibold">
            {onCheckMarket ? (
              <button
                type="button"
                onClick={onCheckMarket}
                className="inline-flex items-center gap-1 text-[#175638] hover:underline cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Mandi Prices</span>
              </button>
            ) : (
              <span />
            )}
            {onAskDostAi && (
              <button
                type="button"
                onClick={onAskDostAi}
                className="inline-flex items-center gap-1 text-[#113e2e] hover:underline cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#d89c22]" />
                <span>Ask Dost AI</span>
              </button>
            )}
          </div>
        )}
      </article>
    );
  }
);

interface PlannerDraft {
  season: string;
  soilType: string;
  waterAvailability: string;
  cropPlan: string;
  landSizeAcres: string;
  budgetInr: string;
  previousCropsText: string;
  farmingPreferences: string;
  additionalInformation: string;
  topN: number;
}

function buildDraftFromInput(input: CropRecommendRequest): PlannerDraft {
  return {
    season: input.season || '',
    soilType: input.soil_type || '',
    waterAvailability: input.water_availability || '',
    cropPlan: input.crop_plan || '',
    landSizeAcres:
      typeof input.land_size_acres === 'number' && input.land_size_acres > 0
        ? String(input.land_size_acres)
        : '',
    budgetInr:
      typeof input.budget_inr === 'number' && input.budget_inr > 0
        ? String(input.budget_inr)
        : '',
    previousCropsText: Array.isArray(input.previous_crops)
      ? input.previous_crops.join(', ')
      : '',
    farmingPreferences: input.farming_preferences || '',
    additionalInformation: input.additional_information || '',
    topN: input.top_n || 5,
  };
}

export interface CropRecommendationsSectionProps {
  id?: string;
  variant?: 'full' | 'compact';
  data: CropRecommendResponse | null;
  loading: boolean;
  error: string | null;
  baseInput: CropRecommendRequest;
  onSubmitCustom: (
    overrideInput?: Partial<CropRecommendRequest>,
    force?: boolean
  ) => Promise<void>;
  onRefetch: () => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  onOpenAiChat?: () => void;
}

export const CropRecommendationsSection: React.FC<CropRecommendationsSectionProps> = memo(
  ({
    id,
    variant = 'full',
    data,
    loading,
    error,
    baseInput,
    onSubmitCustom,
    onRefetch,
    onNavigateTab,
    onOpenAiChat,
  }) => {
    const compact = variant === 'compact';
    const [showPlannerForm, setShowPlannerForm] = useState(false);
    const [draft, setDraft] = useState<PlannerDraft>(() => buildDraftFromInput(baseInput));
    const [hasCustomSubmit, setHasCustomSubmit] = useState(false);

    useEffect(() => {
      if (!hasCustomSubmit) {
        setDraft(buildDraftFromInput(baseInput));
      }
    }, [baseInput, hasCustomSubmit]);

    const updateDraftField = useCallback(
      <K extends keyof PlannerDraft>(key: K, value: PlannerDraft[K]) => {
        setDraft((prev) => ({ ...prev, [key]: value }));
      },
      []
    );

    const handleOpenMarket = useCallback(() => {
      onNavigateTab?.('market-prices');
    }, [onNavigateTab]);

    const handleOpenMyCrops = useCallback(() => {
      onNavigateTab?.('my-crops');
    }, [onNavigateTab]);

    const handleSubmitPlanner = useCallback(
      async (e: React.FormEvent) => {
        e.preventDefault();
        const landNum = draft.landSizeAcres.trim() ? Number(draft.landSizeAcres.trim()) : NaN;
        const budgetNum = draft.budgetInr.trim() ? Number(draft.budgetInr.trim()) : NaN;
        const prevCrops = draft.previousCropsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

        setHasCustomSubmit(true);
        await onSubmitCustom(
          {
            season: draft.season.trim() || null,
            soil_type: draft.soilType.trim() || null,
            water_availability: draft.waterAvailability.trim() || null,
            crop_plan: draft.cropPlan.trim() || null,
            land_size_acres:
              Number.isFinite(landNum) && landNum > 0 ? landNum : null,
            budget_inr:
              Number.isFinite(budgetNum) && budgetNum > 0 ? Math.trunc(budgetNum) : null,
            previous_crops: prevCrops,
            farming_preferences: draft.farmingPreferences.trim() || null,
            additional_information: draft.additionalInformation.trim() || null,
            top_n: draft.topN,
          },
          true
        );
        setShowPlannerForm(false);
      },
      [draft, onSubmitCustom]
    );

    const handleResetPlanner = useCallback(async () => {
      setHasCustomSubmit(false);
      setDraft(buildDraftFromInput(baseInput));
      await onSubmitCustom(undefined, true);
      setShowPlannerForm(false);
    }, [baseInput, onSubmitCustom]);

    const recommendations = useMemo(() => {
      const list = data?.recommendation?.recommendations ?? [];
      return compact ? list.slice(0, 3) : list;
    }, [compact, data?.recommendation?.recommendations]);

    const cropsToAvoid = useMemo(() => {
      const raw = data?.recommendation?.crops_to_avoid ?? [];
      return raw
        .map((entry) => {
          if (typeof entry === 'string') return { name: entry.trim(), reason: '' };
          if (entry && typeof entry === 'object') {
            return {
              name: (entry.crop_name || entry.name || '').trim(),
              reason: (entry.reason || '').trim(),
            };
          }
          return { name: '', reason: '' };
        })
        .filter((item) => Boolean(item.name));
    }, [data?.recommendation?.crops_to_avoid]);

    const resolvedSeasonLabel =
      data?.season_resolution?.resolved_season || data?.season_used || baseInput.season || '';

    return (
      <section
        id={id}
        className="scroll-mt-24 bg-white rounded-2xl border border-[#d6e5d8] shadow-xs p-4 sm:p-5 space-y-4"
      >
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#eef4ee]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#d89c22]" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                <span className="font-semibold text-[#175638]">AI Crop Planner</span>
                {resolvedSeasonLabel && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Season: {resolvedSeasonLabel}</span>
                  </>
                )}
                {data?.recommendation?.confidence && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">
                      {data.recommendation.confidence} confidence
                    </span>
                  </>
                )}
              </div>
              <h2 className="font-serif text-lg sm:text-xl font-bold text-[#14382d] mt-0.5">
                Recommended Crops for Next Cultivation
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {data?.recommendation?.summary ||
                  `Tailored crop matches for ${
                    baseInput.district || baseInput.location || 'your farm'
                  } based on soil, water, season, and previous crop history.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0 self-start sm:self-center">
            {!compact && (
              <button
                type="button"
                onClick={() => setShowPlannerForm((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] hover:bg-[#edf5ee] text-xs font-semibold text-[#113e2e] transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-[#175638]" />
                <span>{showPlannerForm ? 'Hide Filters' : 'Customize Criteria'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefetch}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] disabled:opacity-60 text-xs font-semibold text-[#113e2e] transition cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#175638] ${loading ? 'animate-spin' : ''}`}
              />
              <span>{loading ? 'Analyzing...' : 'Refresh'}</span>
            </button>

            {compact && onNavigateTab && (
              <button
                type="button"
                onClick={handleOpenMyCrops}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition cursor-pointer"
              >
                <span>Open Planner</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Custom Criteria Planner Form (Full mode) */}
        {!compact && showPlannerForm && (
          <form
            onSubmit={handleSubmitPlanner}
            className="rounded-2xl border border-[#c7dfd0] bg-[#f5faf6] p-4 sm:p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label
                  htmlFor="rec-season"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Target Season
                </label>
                <select
                  id="rec-season"
                  value={draft.season}
                  onChange={(e) => updateDraftField('season', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">Auto-detect from date &amp; crop</option>
                  {draft.season &&
                    !CROP_SEASON_OPTIONS.some(
                      (s) => s.name.toLowerCase() === draft.season.trim().toLowerCase()
                    ) && <option value={draft.season}>{draft.season}</option>}
                  <optgroup label="Major Seasons">
                    {CROP_SEASON_OPTIONS.filter((opt) => opt.group === 'major').map((opt) => (
                      <option key={opt.value} value={opt.name}>
                        {formatCropSeasonLabel(opt)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="General">
                    {CROP_SEASON_OPTIONS.filter((opt) => opt.group === 'general').map((opt) => (
                      <option key={opt.value} value={opt.name}>
                        {formatCropSeasonLabel(opt)}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Regional">
                    {CROP_SEASON_OPTIONS.filter((opt) => opt.group === 'regional').map((opt) => (
                      <option key={opt.value} value={opt.name}>
                        {formatCropSeasonLabel(opt)}
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>

              <div>
                <label
                  htmlFor="rec-soil"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Soil Type
                </label>
                <select
                  id="rec-soil"
                  value={draft.soilType}
                  onChange={(e) => updateDraftField('soilType', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">Any / Auto from profile</option>
                  {draft.soilType &&
                    !SOIL_OPTIONS.some((s) => s === draft.soilType) && (
                      <option value={draft.soilType}>{draft.soilType}</option>
                    )}
                  {SOIL_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rec-water"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Water Availability
                </label>
                <select
                  id="rec-water"
                  value={draft.waterAvailability}
                  onChange={(e) => updateDraftField('waterAvailability', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">Any / Auto from profile</option>
                  {draft.waterAvailability &&
                    !WATER_OPTIONS.some((w) => w === draft.waterAvailability) && (
                      <option value={draft.waterAvailability}>
                        {draft.waterAvailability}
                      </option>
                    )}
                  {WATER_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rec-land-acres"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Land Size (Acres)
                </label>
                <input
                  id="rec-land-acres"
                  type="text"
                  inputMode="decimal"
                  maxLength={8}
                  value={draft.landSizeAcres}
                  onChange={(e) =>
                    updateDraftField('landSizeAcres', sanitizeFarmHoldingInput(e.target.value))
                  }
                  placeholder="e.g. 5.5"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-budget"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Budget (INR ₹)
                </label>
                <input
                  id="rec-budget"
                  type="text"
                  inputMode="numeric"
                  maxLength={9}
                  value={draft.budgetInr}
                  onChange={(e) =>
                    updateDraftField('budgetInr', sanitizeDigitsInput(e.target.value, 9))
                  }
                  placeholder="e.g. 50000"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-preferences"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Farming Preference
                </label>
                <select
                  id="rec-preferences"
                  value={draft.farmingPreferences}
                  onChange={(e) => updateDraftField('farmingPreferences', e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">No preference</option>
                  {draft.farmingPreferences &&
                    !PREFERENCE_OPTIONS.some((p) => p === draft.farmingPreferences) && (
                      <option value={draft.farmingPreferences}>
                        {draft.farmingPreferences}
                      </option>
                    )}
                  {PREFERENCE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="rec-crop-plan"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Crop Plan / Goal
                </label>
                <input
                  id="rec-crop-plan"
                  type="text"
                  value={draft.cropPlan}
                  onChange={(e) => updateDraftField('cropPlan', e.target.value)}
                  placeholder="e.g. Next season short duration"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-prev-crops"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Previous Crops (comma separated)
                </label>
                <input
                  id="rec-prev-crops"
                  type="text"
                  value={draft.previousCropsText}
                  onChange={(e) => updateDraftField('previousCropsText', e.target.value)}
                  placeholder="e.g. Rice, Potato"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
                />
              </div>

              <div>
                <label
                  htmlFor="rec-top-n"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Number of Crops
                </label>
                <select
                  id="rec-top-n"
                  value={draft.topN}
                  onChange={(e) => updateDraftField('topN', Number(e.target.value) || 5)}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value={3}>Top 3 crops</option>
                  <option value={5}>Top 5 crops</option>
                  <option value={8}>Top 8 crops</option>
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="rec-extra-info"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Additional Notes
              </label>
              <input
                id="rec-extra-info"
                type="text"
                value={draft.additionalInformation}
                onChange={(e) => updateDraftField('additionalInformation', e.target.value)}
                placeholder="Any local market demand, drainage issues, or labor constraints"
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
              />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleResetPlanner}
                disabled={loading}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                Reset to Profile Defaults
              </button>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#e5b54f]" />
                )}
                <span>{loading ? 'Updating...' : 'Get Recommendations'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Error State */}
        {error && !loading && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex flex-wrap items-center justify-between gap-2"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={onRefetch}
              className="px-3 py-1 rounded-lg bg-white border border-red-200 font-bold text-red-800 hover:bg-red-100 transition cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Loading Skeleton */}
        {loading && recommendations.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 animate-pulse">
            {Array.from({ length: compact ? 3 : 3 }).map((_, idx) => (
              <div
                key={`rec-skel-${idx}`}
                className="h-44 rounded-2xl bg-slate-100 border border-[#e5ebe7]"
              />
            ))}
          </div>
        ) : recommendations.length > 0 ? (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {recommendations.map((item) => (
                <RecommendationCard
                  key={`rec-card-${item.crop_id}-${item.rank}`}
                  item={item}
                  compact={compact}
                  onCheckMarket={onNavigateTab ? handleOpenMarket : undefined}
                  onAskDostAi={onOpenAiChat}
                />
              ))}
            </div>

            {/* Extended Advisory Metadata (Full view only) */}
            {!compact &&
              (cropsToAvoid.length > 0 ||
                (data?.recommendation?.questions_for_farmer?.length ?? 0) > 0 ||
                (data?.recommendation?.next_steps?.length ?? 0) > 0) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
                  {cropsToAvoid.length > 0 && (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2">
                      <h3 className="text-xs font-bold text-amber-950 flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                        <span>Crops to Avoid / Pause</span>
                      </h3>
                      <ul className="space-y-1.5 text-xs text-amber-950">
                        {cropsToAvoid.map((avoid, idx) => (
                          <li key={`avoid-${idx}-${avoid.name}`}>
                            <span className="font-semibold">{avoid.name}</span>
                            {avoid.reason ? ` — ${avoid.reason}` : ''}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {((data?.recommendation?.next_steps?.length ?? 0) > 0 ||
                    (data?.recommendation?.questions_for_farmer?.length ?? 0) > 0) && (
                    <div className="rounded-2xl border border-[#e2ece3] bg-[#f8faf7] p-4 space-y-3 text-xs">
                      {(data?.recommendation?.next_steps?.length ?? 0) > 0 && (
                        <div className="space-y-1.5">
                          <h3 className="font-bold text-[#14382d]">Recommended Next Steps</h3>
                          <ul className="space-y-1 text-slate-700 list-disc list-inside">
                            {data!.recommendation.next_steps.slice(0, 4).map((step, idx) => (
                              <li key={`rec-next-${idx}`}>{step}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {(data?.recommendation?.questions_for_farmer?.length ?? 0) > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-[#e5ebe7]">
                          <h4 className="font-bold text-[#14382d] flex items-center gap-1.5">
                            <HelpCircle className="w-3.5 h-3.5 text-[#175638]" />
                            <span>Refine Inputs For Better Accuracy</span>
                          </h4>
                          <ul className="space-y-1 text-slate-600 list-disc list-inside">
                            {data!.recommendation.questions_for_farmer
                              .slice(0, 3)
                              .map((q, idx) => (
                                <li key={`rec-q-${idx}`}>{q}</li>
                              ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

            {!compact && data?.recommendation?.disclaimer && (
              <p className="text-[11px] text-slate-500 pt-1">
                {data.recommendation.disclaimer}
              </p>
            )}
          </>
        ) : (
          !error && (
            <div className="rounded-2xl border border-[#e5ebe7] bg-[#f8faf7] p-6 text-center text-xs text-slate-500">
              No crop recommendations returned for these inputs yet. Click Refresh or customize criteria above.
            </div>
          )
        )}
      </section>
    );
  }
);
