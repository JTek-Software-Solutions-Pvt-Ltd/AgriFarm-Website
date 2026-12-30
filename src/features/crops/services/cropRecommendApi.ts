/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CROP_RECOMMEND_API_PATH,
  DEFAULT_API_HEADERS,
  apiFetch,
  getAiApiBaseUrl,
} from '../../../shared/config/api';
import {
  CropRecommendRequest,
  CropRecommendationItem,
  CropRecommendResponse,
  FarmingDetailRecord,
  UserProfile,
} from '../../../shared/types';

export interface FetchCropRecommendOptions {
  force?: boolean;
}

const CROP_RECOMMEND_CACHE_TTL_MS = 180_000;
const recommendCache = new Map<
  string,
  { data: CropRecommendResponse; fetchedAt: number }
>();
const inFlightRecommend = new Map<string, Promise<CropRecommendResponse>>();

function awaitWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function cleanOptionalText(val?: string | null): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed || trimmed.toLowerCase() === 'string') return undefined;
  return trimmed;
}

function cleanPositiveNum(val?: number | null): number | undefined {
  if (typeof val !== 'number' || !Number.isFinite(val) || val <= 0) return undefined;
  return Math.round(val * 100) / 100;
}

function dedupeStrings(items?: string[] | null): string[] | undefined {
  if (!Array.isArray(items) || items.length === 0) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = cleanOptionalText(item);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out.length > 0 ? out : undefined;
}

export function buildCropRecommendPayload(
  input: CropRecommendRequest
): Record<string, unknown> {
  const userId =
    typeof input.user_id === 'number' && Number.isFinite(input.user_id) && input.user_id > 0
      ? Math.trunc(input.user_id)
      : 1;
  const farmId =
    typeof input.farm_id === 'number' && Number.isFinite(input.farm_id) && input.farm_id > 0
      ? Math.trunc(input.farm_id)
      : undefined;
  const location = cleanOptionalText(input.location);
  const state = cleanOptionalText(input.state);
  const district = cleanOptionalText(input.district);
  const soilType = cleanOptionalText(input.soil_type);
  const season = cleanOptionalText(input.season);
  const cropPlan = cleanOptionalText(input.crop_plan);
  const waterAvailability = cleanOptionalText(input.water_availability);
  const landSizeAcres = cleanPositiveNum(input.land_size_acres);
  const budgetInr =
    typeof input.budget_inr === 'number' &&
    Number.isFinite(input.budget_inr) &&
    input.budget_inr > 0
      ? Math.trunc(input.budget_inr)
      : undefined;
  const previousCrops = dedupeStrings(input.previous_crops);
  const farmingPreferences = cleanOptionalText(input.farming_preferences);
  const additionalInformation = cleanOptionalText(input.additional_information);
  const language = cleanOptionalText(input.language)?.toLowerCase() || 'en';
  const topN =
    typeof input.top_n === 'number' && Number.isFinite(input.top_n) && input.top_n > 0
      ? Math.min(10, Math.max(1, Math.trunc(input.top_n)))
      : 5;

  return {
    user_id: userId,
    ...(farmId !== undefined ? { farm_id: farmId } : {}),
    ...(location ? { location } : {}),
    ...(state ? { state } : {}),
    ...(district ? { district } : {}),
    ...(soilType ? { soil_type: soilType } : {}),
    ...(season ? { season } : {}),
    ...(cropPlan ? { crop_plan: cropPlan } : {}),
    ...(waterAvailability ? { water_availability: waterAvailability } : {}),
    ...(landSizeAcres !== undefined ? { land_size_acres: landSizeAcres } : {}),
    ...(budgetInr !== undefined ? { budget_inr: budgetInr } : {}),
    ...(previousCrops ? { previous_crops: previousCrops } : {}),
    ...(farmingPreferences ? { farming_preferences: farmingPreferences } : {}),
    language,
    ...(additionalInformation ? { additional_information: additionalInformation } : {}),
    top_n: topN,
  };
}

function normalizeRecommendationsList(raw: unknown): CropRecommendationItem[] {
  if (!Array.isArray(raw)) return [];
  const seenCropIds = new Set<number>();
  const normalized: CropRecommendationItem[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const cropId = Number(item.crop_id);
    const cropName = typeof item.crop_name === 'string' ? item.crop_name.trim() : '';
    if (!cropName) continue;
    const validCropId = Number.isFinite(cropId) && cropId > 0 ? Math.trunc(cropId) : -(i + 1);
    if (seenCropIds.has(validCropId)) continue;
    seenCropIds.add(validCropId);

    const rankRaw = Number(item.rank);
    const fitRaw = Number(item.fit_score);
    normalized.push({
      rank: Number.isFinite(rankRaw) && rankRaw > 0 ? Math.trunc(rankRaw) : normalized.length + 1,
      crop_id: validCropId,
      crop_name: cropName,
      suitability:
        typeof item.suitability === 'string' && item.suitability.trim()
          ? item.suitability.trim()
          : 'potentially_suitable',
      fit_score: Number.isFinite(fitRaw) ? Math.min(100, Math.max(0, Math.round(fitRaw))) : 70,
      reasons: Array.isArray(item.reasons)
        ? item.reasons.map((r: unknown) => String(r || '').trim()).filter(Boolean)
        : [],
      considerations: Array.isArray(item.considerations)
        ? item.considerations.map((c: unknown) => String(c || '').trim()).filter(Boolean)
        : [],
      water_and_soil_note:
        typeof item.water_and_soil_note === 'string' && item.water_and_soil_note.trim()
          ? item.water_and_soil_note.trim()
          : null,
      rotation_or_intercrop_tip:
        typeof item.rotation_or_intercrop_tip === 'string' &&
        item.rotation_or_intercrop_tip.trim()
          ? item.rotation_or_intercrop_tip.trim()
          : null,
      first_steps: Array.isArray(item.first_steps)
        ? item.first_steps.map((s: unknown) => String(s || '').trim()).filter(Boolean)
        : [],
    });
  }
  return normalized;
}

/**
 * Calls POST /ai/api/v1/crops/recommend with in-flight deduplication and short-lived caching
 * so navigating across tabs never fires duplicate crop recommendation calls.
 */
export async function fetchCropRecommendationsApi(
  input: CropRecommendRequest,
  options: FetchCropRecommendOptions = {},
  signal?: AbortSignal
): Promise<CropRecommendResponse> {
  const payload = buildCropRecommendPayload(input);
  const cacheKey = JSON.stringify(payload);

  if (!options.force) {
    const cached = recommendCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < CROP_RECOMMEND_CACHE_TTL_MS) {
      return awaitWithSignal(Promise.resolve(cached.data), signal);
    }
  } else {
    recommendCache.delete(cacheKey);
  }

  let pending = !options.force ? inFlightRecommend.get(cacheKey) : undefined;
  if (!pending) {
    pending = (async () => {
      const response = await apiFetch(
        `${getAiApiBaseUrl()}${CROP_RECOMMEND_API_PATH}`,
        {
          method: 'POST',
          headers: DEFAULT_API_HEADERS,
          body: JSON.stringify(payload),
        },
        'ai'
      );

      const json = await response.json().catch(() => null);
      if (!response.ok || !json || json.success === false || !json.recommendation) {
        const detailMsg = Array.isArray(json?.detail)
          ? json.detail
              .map((item: { msg?: string; loc?: Array<string | number> }) =>
                item?.msg ? `${item.loc?.slice(-1)[0] ?? 'field'}: ${item.msg}` : ''
              )
              .filter(Boolean)
              .join('; ')
          : typeof json?.detail === 'string'
            ? json.detail
            : '';
        throw new Error(
          detailMsg ||
            json?.message ||
            `Crop recommendation service returned status ${response.status}.`
        );
      }

      const rec = json.recommendation;
      const result: CropRecommendResponse = {
        ...json,
        recommendation: {
          summary: typeof rec.summary === 'string' ? rec.summary.trim() : '',
          recommendations: normalizeRecommendationsList(rec.recommendations),
          crops_to_avoid: Array.isArray(rec.crops_to_avoid) ? rec.crops_to_avoid : [],
          assumptions_made: Array.isArray(rec.assumptions_made) ? rec.assumptions_made : [],
          confidence: typeof rec.confidence === 'string' ? rec.confidence : 'medium',
          missing_information: Array.isArray(rec.missing_information)
            ? rec.missing_information
            : [],
          questions_for_farmer: Array.isArray(rec.questions_for_farmer)
            ? rec.questions_for_farmer
            : [],
          next_steps: Array.isArray(rec.next_steps) ? rec.next_steps : [],
          disclaimer: typeof rec.disclaimer === 'string' ? rec.disclaimer : undefined,
          model: typeof rec.model === 'string' ? rec.model : undefined,
          provider: typeof rec.provider === 'string' ? rec.provider : undefined,
        },
      };

      recommendCache.set(cacheKey, { data: result, fetchedAt: Date.now() });
      return result;
    })().finally(() => {
      inFlightRecommend.delete(cacheKey);
    });
    inFlightRecommend.set(cacheKey, pending);
  }

  return awaitWithSignal(pending, signal);
}

export function buildDefaultCropRecommendInput(params: {
  userId: number | null;
  farmId?: number | null;
  locationLabel?: string;
  state?: string;
  district?: string;
  user?: UserProfile | null;
  activeFarmPlot?: FarmingDetailRecord | null;
  soilTypeFallback?: string;
  seasonLabel?: string;
  language: string;
  topN?: number;
}): CropRecommendRequest {
  const {
    userId,
    farmId,
    locationLabel,
    state,
    district,
    user,
    activeFarmPlot,
    soilTypeFallback,
    seasonLabel,
    language,
    topN = 5,
  } = params;

  const resolvedState = (state || user?.state || '').trim() || undefined;
  const resolvedDistrict = (district || user?.district || '').trim() || undefined;
  const resolvedLocation =
    (locationLabel || '').trim() ||
    [resolvedDistrict, resolvedState].filter(Boolean).join(', ') ||
    (user?.location || '').trim() ||
    undefined;

  const holdingRaw = (activeFarmPlot?.farm_holding || user?.holding || '').trim();
  const holdingParsed = holdingRaw ? Number(holdingRaw.replace(/[^\d.]/g, '')) : NaN;
  const landSizeAcres =
    Number.isFinite(holdingParsed) && holdingParsed > 0 ? holdingParsed : undefined;

  const prevCropsSet = new Map<string, string>();
  if (Array.isArray(user?.farmingDetails)) {
    for (const detail of user.farmingDetails) {
      const name = (detail.crop_name || '').trim();
      if (name && !prevCropsSet.has(name.toLowerCase())) {
        prevCropsSet.set(name.toLowerCase(), name);
      }
    }
  }
  if (user?.primaryCrop?.trim()) {
    const pName = user.primaryCrop.trim();
    if (!prevCropsSet.has(pName.toLowerCase())) {
      prevCropsSet.set(pName.toLowerCase(), pName);
    }
  }
  const previousCrops = Array.from(prevCropsSet.values());

  const resolvedSeason = seasonLabel ? seasonLabel.trim().split(/\s+/)[0] : undefined;

  const resolvedFarmIdCandidate =
    activeFarmPlot?.farm_id ??
    farmId ??
    user?.farmingDetails?.find((d) => typeof d.farm_id === 'number' && d.farm_id > 0)?.farm_id;
  const resolvedFarmId =
    typeof resolvedFarmIdCandidate === 'number' &&
    Number.isFinite(resolvedFarmIdCandidate) &&
    resolvedFarmIdCandidate > 0
      ? Math.trunc(resolvedFarmIdCandidate)
      : undefined;

  return {
    user_id: userId && userId > 0 ? Math.trunc(userId) : 1,
    ...(resolvedFarmId !== undefined ? { farm_id: resolvedFarmId } : {}),
    ...(resolvedLocation ? { location: resolvedLocation } : {}),
    ...(resolvedState ? { state: resolvedState } : {}),
    ...(resolvedDistrict ? { district: resolvedDistrict } : {}),
    ...((activeFarmPlot?.soil_type || user?.soilType || soilTypeFallback || '').trim()
      ? {
          soil_type: (activeFarmPlot?.soil_type || user?.soilType || soilTypeFallback || '').trim(),
        }
      : {}),
    ...(resolvedSeason ? { season: resolvedSeason } : {}),
    ...((
      activeFarmPlot?.water_source ||
      user?.waterSource ||
      activeFarmPlot?.irrigation_method ||
      user?.irrigationMethod ||
      ''
    ).trim()
      ? {
          water_availability: (
            activeFarmPlot?.water_source ||
            user?.waterSource ||
            activeFarmPlot?.irrigation_method ||
            user?.irrigationMethod ||
            ''
          ).trim(),
        }
      : {}),
    ...(landSizeAcres !== undefined ? { land_size_acres: landSizeAcres } : {}),
    ...(previousCrops.length > 0 ? { previous_crops: previousCrops } : {}),
    ...((activeFarmPlot?.farming_type || user?.farmingType || '').trim()
      ? { farming_preferences: (activeFarmPlot?.farming_type || user?.farmingType || '').trim() }
      : {}),
    language: (language || 'en').trim() || 'en',
    top_n: topN,
  };
}

