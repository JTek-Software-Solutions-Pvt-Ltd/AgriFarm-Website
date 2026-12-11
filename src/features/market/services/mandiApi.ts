/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  API_BASE_URL,
  CROP_PRICE_COMPARE_API_PATH,
  DEFAULT_API_HEADERS,
  NEAREST_MANDIS_API_PATH,
  apiFetch,
} from '../../../shared/config/api';
import {
  CropPriceCompareRecord,
  CropPriceCompareResponse,
  CropPriceHistoryEntry,
  NearestMandiRecord,
  NearestMandisResponse,
  NearestMandisSearchType,
} from '../../../shared/types';
import { getAuthHeaders } from '../../auth';

export interface FetchNearestMandisParams {
  userId?: number;
  cropId: number;
  stateId?: number;
  districtId?: number;
  force?: boolean;
}

export interface FetchCropPriceCompareParams {
  cropId: number;
  days?: number;
  stateId?: number;
  districtId?: number;
  force?: boolean;
}

const MANDIS_CACHE_TTL_MS = 120_000;
const mandisCache = new Map<string, { data: NearestMandisResponse; fetchedAt: number }>();
const inFlightMandis = new Map<string, Promise<NearestMandisResponse>>();
const compareCache = new Map<string, { data: CropPriceCompareResponse; fetchedAt: number }>();
const inFlightCompare = new Map<string, Promise<CropPriceCompareResponse>>();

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

function toFiniteNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeSearchType(raw: unknown): NearestMandisSearchType {
  if (raw === 'district' || raw === 'state' || raw === 'nearest') {
    return raw;
  }
  return 'nearest';
}

function normalizeMandiRecord(raw: any): NearestMandiRecord | null {
  if (!raw || typeof raw !== 'object') return null;

  const mandiId = toFiniteNumber(raw.mandi_id);
  const mandiName = typeof raw.mandi_name === 'string' ? raw.mandi_name.trim() : '';
  if (!mandiId || !mandiName) return null;

  return {
    crop_id: toFiniteNumber(raw.crop_id) ?? 0,
    crop_name: typeof raw.crop_name === 'string' ? raw.crop_name.trim() : '',
    mandi_id: mandiId,
    mandi_name: mandiName,
    district_id: toFiniteNumber(raw.district_id) ?? 0,
    district_name: typeof raw.district_name === 'string' ? raw.district_name.trim() : '',
    state_id: toFiniteNumber(raw.state_id) ?? 0,
    state_name: typeof raw.state_name === 'string' ? raw.state_name.trim() : '',
    min_price: toFiniteNumber(raw.min_price) ?? 0,
    max_price: toFiniteNumber(raw.max_price) ?? 0,
    modal_price: toFiniteNumber(raw.modal_price) ?? 0,
    previous_modal_price: toFiniteNumber(
      raw.previous_modal_price ?? raw.prev_modal_price ?? raw.yesterday_price
    ),
    msp: toFiniteNumber(raw.msp ?? raw.msp_price),
    arrivals: toFiniteNumber(raw.arrivals ?? raw.arrivals_qtl ?? raw.arrival_quantity),
    trade_count: toFiniteNumber(raw.trade_count ?? raw.trades_count),
    market_date: typeof raw.market_date === 'string' ? raw.market_date.trim() : '',
    price_unit: typeof raw.price_unit === 'string' && raw.price_unit.trim() ? raw.price_unit.trim() : 'Quintal',
    latitude: toFiniteNumber(raw.latitude),
    longitude: toFiniteNumber(raw.longitude),
    distance_km: toFiniteNumber(raw.distance_km),
  };
}

/**
 * Fetches nearest mandi prices for a crop via GET /api/cropPrice/nearest-mandis.
 * Deduplicates concurrent identical requests and caches fresh responses briefly.
 */
export async function fetchNearestMandisApi(
  params: FetchNearestMandisParams,
  signal?: AbortSignal
): Promise<NearestMandisResponse> {
  const query = new URLSearchParams({
    cropId: String(params.cropId),
  });

  if (typeof params.userId === 'number' && Number.isFinite(params.userId) && params.userId > 0) {
    query.set('userId', String(Math.trunc(params.userId)));
  }
  if (typeof params.stateId === 'number' && Number.isFinite(params.stateId) && params.stateId > 0) {
    query.set('stateId', String(Math.trunc(params.stateId)));
  }
  if (
    typeof params.districtId === 'number' &&
    Number.isFinite(params.districtId) &&
    params.districtId > 0
  ) {
    query.set('districtId', String(Math.trunc(params.districtId)));
  }

  const cacheKey = query.toString();

  if (!params.force) {
    const cached = mandisCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < MANDIS_CACHE_TTL_MS) {
      return awaitWithSignal(Promise.resolve(cached.data), signal);
    }
  } else {
    mandisCache.delete(cacheKey);
  }

  let pending = !params.force ? inFlightMandis.get(cacheKey) : undefined;
  if (!pending) {
    pending = (async () => {
      const response = await apiFetch(
        `${API_BASE_URL}${NEAREST_MANDIS_API_PATH}?${cacheKey}`,
        {
          method: 'GET',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
        },
        'api'
      );

      const json = await response.json().catch(() => null);
      const serverMsg = typeof json?.message === 'string' ? json.message : '';
      const isEmptyResult =
        response.status === 404 ||
        (json &&
          json.success === false &&
          (Number(json.statusCode) === 404 ||
            (response.ok && /no mandi/i.test(serverMsg))));

      let result: NearestMandisResponse;
      if (isEmptyResult) {
        result = {
          success: false,
          searchType: 'nearest',
          statusCode: Number(json?.statusCode) || response.status,
          message: serverMsg || 'No mandi prices found for this crop in the available location.',
          total: 0,
          data: [],
        };
      } else if (!response.ok || json?.success === false) {
        throw new Error(
          serverMsg || `Failed to fetch nearest mandis (HTTP ${response.status}).`
        );
      } else {
        const rows: NearestMandiRecord[] = Array.isArray(json?.data)
          ? json.data
              .map(normalizeMandiRecord)
              .filter((item: NearestMandiRecord | null): item is NearestMandiRecord => item !== null)
          : [];

        result = {
          success: true,
          searchType: normalizeSearchType(json?.searchType),
          message:
            typeof json?.message === 'string' && json.message
              ? json.message
              : 'Nearest mandis retrieved successfully.',
          total: typeof json?.total === 'number' ? json.total : rows.length,
          data: rows,
        };
      }

      mandisCache.set(cacheKey, { data: result, fetchedAt: Date.now() });
      return result;
    })().finally(() => {
      inFlightMandis.delete(cacheKey);
    });
    inFlightMandis.set(cacheKey, pending);
  }

  return awaitWithSignal(pending, signal);
}

function normalizePriceHistoryEntry(raw: any): CropPriceHistoryEntry | null {
  if (!raw || typeof raw !== 'object') return null;

  const modalPrice = toFiniteNumber(raw.modal_price);
  if (modalPrice === null) return null;

  const previousModalPrice = toFiniteNumber(raw.previous_modal_price);
  const explicitDiff = toFiniteNumber(raw.price_difference);
  const priceDifference =
    explicitDiff !== null
      ? explicitDiff
      : previousModalPrice !== null && previousModalPrice > 0
        ? Math.round((modalPrice - previousModalPrice) * 100) / 100
        : null;

  const explicitPct = toFiniteNumber(raw.price_change_percentage);
  const priceChangePercentage =
    explicitPct !== null
      ? explicitPct
      : previousModalPrice !== null && previousModalPrice > 0
        ? Math.round(((modalPrice - previousModalPrice) / previousModalPrice) * 10000) / 100
        : null;

  const rawTrend = typeof raw.price_trend === 'string' ? raw.price_trend.trim().toUpperCase() : '';
  const priceTrend =
    rawTrend ||
    (priceDifference === null
      ? 'NO_PREVIOUS_DATA'
      : priceDifference > 0
        ? 'INCREASED'
        : priceDifference < 0
          ? 'DECREASED'
          : 'UNCHANGED');

  return {
    market_date: typeof raw.market_date === 'string' ? raw.market_date.trim() : '',
    variety: typeof raw.variety === 'string' ? raw.variety.trim() : null,
    grade: typeof raw.grade === 'string' ? raw.grade.trim() : null,
    min_price: toFiniteNumber(raw.min_price) ?? modalPrice,
    max_price: toFiniteNumber(raw.max_price) ?? modalPrice,
    modal_price: modalPrice,
    arrival_quantity: toFiniteNumber(raw.arrival_quantity),
    price_unit:
      typeof raw.price_unit === 'string' && raw.price_unit.trim()
        ? raw.price_unit.trim()
        : 'Quintal',
    source_name: typeof raw.source_name === 'string' ? raw.source_name.trim() : null,
    previous_market_date:
      typeof raw.previous_market_date === 'string' && raw.previous_market_date.trim()
        ? raw.previous_market_date.trim()
        : null,
    previous_modal_price: previousModalPrice,
    price_difference: priceDifference,
    price_change_percentage: priceChangePercentage,
    price_trend: priceTrend,
  };
}

function normalizeCompareRecord(raw: any): CropPriceCompareRecord | null {
  if (!raw || typeof raw !== 'object') return null;

  const mandiId = toFiniteNumber(raw.mandi_id);
  const mandiName = typeof raw.mandi_name === 'string' ? raw.mandi_name.trim() : '';
  if (!mandiId || !mandiName) return null;

  const rawHistory = Array.isArray(raw.price_history) ? raw.price_history : [];
  const priceHistory = rawHistory
    .map(normalizePriceHistoryEntry)
    .filter((entry: CropPriceHistoryEntry | null): entry is CropPriceHistoryEntry => entry !== null)
    .sort((a: CropPriceHistoryEntry, b: CropPriceHistoryEntry) =>
      b.market_date.localeCompare(a.market_date)
    );

  // Use nested latest price_history entry when present, else fall back to flat fields
  const latest = priceHistory[0] ?? normalizePriceHistoryEntry(raw);
  const second = priceHistory[1] ?? null;

  const modalPrice = latest?.modal_price ?? toFiniteNumber(raw.modal_price) ?? 0;
  const previousModalPrice =
    latest?.previous_modal_price ?? (second ? second.modal_price : null);
  const previousMarketDate =
    latest?.previous_market_date ?? (second ? second.market_date : null);

  let priceDifference = latest?.price_difference ?? null;
  if (priceDifference === null && previousModalPrice !== null && previousModalPrice > 0) {
    priceDifference = Math.round((modalPrice - previousModalPrice) * 100) / 100;
  }

  let priceChangePercentage = latest?.price_change_percentage ?? null;
  if (priceChangePercentage === null && previousModalPrice !== null && previousModalPrice > 0) {
    priceChangePercentage =
      Math.round(((modalPrice - previousModalPrice) / previousModalPrice) * 10000) / 100;
  }

  let priceTrend = latest?.price_trend || 'NO_PREVIOUS_DATA';
  if (
    (priceTrend === 'NO_PREVIOUS_DATA' || !priceTrend) &&
    priceDifference !== null &&
    previousModalPrice !== null
  ) {
    priceTrend =
      priceDifference > 0 ? 'INCREASED' : priceDifference < 0 ? 'DECREASED' : 'UNCHANGED';
  }

  return {
    crop_id: toFiniteNumber(raw.crop_id) ?? 0,
    crop_name: typeof raw.crop_name === 'string' ? raw.crop_name.trim() : '',
    mandi_id: mandiId,
    mandi_name: mandiName,
    district_id: toFiniteNumber(raw.district_id) ?? 0,
    district_name: typeof raw.district_name === 'string' ? raw.district_name.trim() : '',
    state_id: toFiniteNumber(raw.state_id) ?? 0,
    state_name: typeof raw.state_name === 'string' ? raw.state_name.trim() : '',
    market_date: latest?.market_date || (typeof raw.market_date === 'string' ? raw.market_date.trim() : ''),
    previous_market_date: previousMarketDate,
    variety: latest?.variety ?? null,
    grade: latest?.grade ?? null,
    price_unit: latest?.price_unit || 'Quintal',
    min_price: latest?.min_price ?? toFiniteNumber(raw.min_price) ?? modalPrice,
    max_price: latest?.max_price ?? toFiniteNumber(raw.max_price) ?? modalPrice,
    modal_price: modalPrice,
    previous_modal_price: previousModalPrice,
    price_difference: priceDifference,
    price_change_percentage: priceChangePercentage,
    price_trend: priceTrend,
    price_history: priceHistory.length > 0 ? priceHistory : latest ? [latest] : [],
  };
}

/**
 * Fetches multi-day crop price comparison via POST /api/cropPrice/compare.
 * Deduplicates concurrent identical requests and caches fresh responses briefly.
 */
export async function fetchCropPriceCompareApi(
  params: FetchCropPriceCompareParams,
  signal?: AbortSignal
): Promise<CropPriceCompareResponse> {
  const cropId = Math.trunc(params.cropId);
  const days =
    typeof params.days === 'number' && Number.isFinite(params.days) && params.days > 0
      ? Math.trunc(params.days)
      : 2;
  const stateId =
    typeof params.stateId === 'number' && Number.isFinite(params.stateId) && params.stateId > 0
      ? Math.trunc(params.stateId)
      : undefined;
  const districtId =
    typeof params.districtId === 'number' &&
    Number.isFinite(params.districtId) &&
    params.districtId > 0
      ? Math.trunc(params.districtId)
      : undefined;

  const cacheKey = `${cropId}|${days}|${stateId ?? 0}|${districtId ?? 0}`;

  if (!params.force) {
    const cached = compareCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < MANDIS_CACHE_TTL_MS) {
      return awaitWithSignal(Promise.resolve(cached.data), signal);
    }
  } else {
    compareCache.delete(cacheKey);
  }

  let pending = !params.force ? inFlightCompare.get(cacheKey) : undefined;
  if (!pending) {
    pending = (async () => {
      const requestBody = {
        crop_id: cropId,
        days,
        ...(stateId ? { state_id: stateId } : {}),
        ...(districtId ? { district_id: districtId } : {}),
      };

      const response = await apiFetch(
        `${API_BASE_URL}${CROP_PRICE_COMPARE_API_PATH}`,
        {
          method: 'POST',
          headers: {
            ...DEFAULT_API_HEADERS,
            ...getAuthHeaders(),
          },
          body: JSON.stringify(requestBody),
        },
        'api'
      );

      const json = await response.json().catch(() => null);
      const serverMsg = typeof json?.message === 'string' ? json.message : '';
      const isEmptyResult =
        response.status === 404 ||
        (json &&
          json.success === false &&
          (Number(json.statusCode) === 404 ||
            (response.ok && /no (crop price|mandi|comparison|data)/i.test(serverMsg))));

      let result: CropPriceCompareResponse;
      if (isEmptyResult) {
        result = {
          success: false,
          statusCode: Number(json?.statusCode) || response.status,
          message:
            serverMsg || 'No crop price comparison records found for the selected filters.',
          filters: requestBody,
          total: 0,
          data: [],
        };
      } else if (!response.ok || json?.success === false) {
        throw new Error(
          serverMsg || `Failed to compare crop prices (HTTP ${response.status}).`
        );
      } else {
        const rows: CropPriceCompareRecord[] = Array.isArray(json?.data)
          ? json.data
              .map(normalizeCompareRecord)
              .filter(
                (item: CropPriceCompareRecord | null): item is CropPriceCompareRecord =>
                  item !== null
              )
          : [];

        result = {
          success: true,
          message:
            serverMsg || 'Crop price comparison retrieved successfully.',
          filters: json?.filters || requestBody,
          total:
            typeof json?.total_mandis === 'number'
              ? json.total_mandis
              : typeof json?.total === 'number'
                ? json.total
                : rows.length,
          data: rows,
        };
      }

      compareCache.set(cacheKey, { data: result, fetchedAt: Date.now() });
      return result;
    })().finally(() => {
      inFlightCompare.delete(cacheKey);
    });
    inFlightCompare.set(cacheKey, pending);
  }

  return awaitWithSignal(pending, signal);
}
