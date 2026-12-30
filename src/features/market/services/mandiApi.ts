/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  API_BASE_URL,
  BACKEND_ORIGIN,
  CROP_PRICE_COMPARE_API_PATH,
  DEFAULT_API_HEADERS,
  MARKET_FORECAST_PREDICT_API_PATH,
  NEAREST_MANDIS_API_PATH,
  apiFetch,
} from '../../../shared/config/api';
import {
  CropPriceCompareRecord,
  CropPriceCompareResponse,
  CropPriceHistoryEntry,
  MarketForecastPrediction,
  MarketForecastResponse,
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

export interface FetchMarketForecastParams {
  cropId: number;
  mandiId: number;
  forecastDays?: number;
  force?: boolean;
}

const MANDIS_CACHE_TTL_MS = 120_000;
const mandisCache = new Map<string, { data: NearestMandisResponse; fetchedAt: number }>();
const inFlightMandis = new Map<string, Promise<NearestMandisResponse>>();
const compareCache = new Map<string, { data: CropPriceCompareResponse; fetchedAt: number }>();
const inFlightCompare = new Map<string, Promise<CropPriceCompareResponse>>();
const forecastCache = new Map<string, { data: MarketForecastResponse; fetchedAt: number }>();
const inFlightForecast = new Map<string, Promise<MarketForecastResponse>>();
// ksheerabdidairy.com allows CORS from http://localhost:3000; on localhost prefer the direct
// Swagger URL first so DevTools never logs a 404 if the local /ai proxy routes to Azure APIM.
let forecastProxyUnavailable =
  typeof window !== 'undefined' &&
  /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);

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

function normalizeForecastConfidence(raw: unknown): string | number | null {
  if (typeof raw === 'string' && raw.trim()) return raw.trim().toLowerCase();
  return toFiniteNumber(raw);
}

function normalizeForecastPrediction(raw: any): MarketForecastPrediction | null {
  if (!raw || typeof raw !== 'object') return null;

  const dateStr =
    typeof raw.forecast_date === 'string' && raw.forecast_date.trim()
      ? raw.forecast_date.trim()
      : typeof raw.date === 'string' && raw.date.trim()
        ? raw.date.trim()
        : typeof raw.market_date === 'string' && raw.market_date.trim()
          ? raw.market_date.trim()
          : '';

  const predictedPrice = toFiniteNumber(
    raw.predicted_modal_price ??
      raw.predicted_price ??
      raw.price ??
      raw.modal_price ??
      raw.forecast_price ??
      raw.yhat
  );
  if (!dateStr || predictedPrice === null) return null;

  return {
    date: dateStr,
    forecast_step: toFiniteNumber(raw.forecast_step),
    predicted_price: predictedPrice,
    lower_bound: toFiniteNumber(raw.lower_bound ?? raw.min_price ?? raw.yhat_lower ?? raw.low),
    upper_bound: toFiniteNumber(raw.upper_bound ?? raw.max_price ?? raw.yhat_upper ?? raw.high),
    confidence: normalizeForecastConfidence(raw.confidence ?? raw.confidence_score),
    advisory_recommendation:
      typeof raw.advisory_recommendation === 'string' && raw.advisory_recommendation.trim()
        ? raw.advisory_recommendation.trim()
        : null,
    advisory_eligible:
      typeof raw.advisory_eligible === 'boolean' ? raw.advisory_eligible : null,
  };
}

/**
 * Fetches aggregated price forecast via POST /ai/api/v1/market/forecast/predict-aggregated.
 * Deduplicates concurrent identical requests and caches responses briefly.
 */
export async function fetchMarketForecastApi(
  params: FetchMarketForecastParams,
  signal?: AbortSignal
): Promise<MarketForecastResponse> {
  const cropId = Math.trunc(params.cropId);
  const mandiId = Math.trunc(params.mandiId);
  const forecastDays =
    typeof params.forecastDays === 'number' &&
    Number.isFinite(params.forecastDays) &&
    params.forecastDays > 0
      ? Math.min(90, Math.trunc(params.forecastDays))
      : 7;

  const cacheKey = `${cropId}|${mandiId}|${forecastDays}`;

  if (!params.force) {
    const cached = forecastCache.get(cacheKey);
    if (cached && Date.now() - cached.fetchedAt < MANDIS_CACHE_TTL_MS) {
      return awaitWithSignal(Promise.resolve(cached.data), signal);
    }
  } else {
    forecastCache.delete(cacheKey);
  }

  let pending = !params.force ? inFlightForecast.get(cacheKey) : undefined;
  if (!pending) {
    pending = (async () => {
      const requestInit: RequestInit = {
        method: 'POST',
        headers: {
          ...DEFAULT_API_HEADERS,
        },
        body: JSON.stringify({
          crop_id: cropId,
          mandi_id: mandiId,
          forecast_days: forecastDays,
        }),
      };

      const directForecastUrl = `${BACKEND_ORIGIN}${MARKET_FORECAST_PREDICT_API_PATH}`;
      const proxyForecastUrl = `${API_BASE_URL}${MARKET_FORECAST_PREDICT_API_PATH}`;

      let response: Response | null = null;
      let json: any = null;

      // Prefer same-origin proxy first (works on AI Studio / preview domains without CORS).
      if (!forecastProxyUnavailable) {
        response = await apiFetch(proxyForecastUrl, requestInit, 'api').catch(() => null);
        json = response ? await response.json().catch(() => null) : null;
      }

      // If the local proxy returns 404 (e.g. an older server routing /ai/* to Azure APIM) or non-JSON,
      // call the real Swagger endpoint on ksheerabdidairy.com directly (CORS allows http://localhost:3000).
      if (
        forecastProxyUnavailable ||
        !response ||
        response.status === 404 ||
        json === null
      ) {
        if (proxyForecastUrl !== directForecastUrl) {
          const directResponse = await fetch(directForecastUrl, {
            ...requestInit,
            cache: 'no-store',
          }).catch(() => null);
          const directJson = directResponse
            ? await directResponse.json().catch(() => null)
            : null;
          if (directResponse && (!response || directResponse.ok || directJson !== null)) {
            if (response && response.status === 404 && directResponse.ok) {
              forecastProxyUnavailable = true;
            }
            response = directResponse;
            json = directJson;
          }
        }
      }

      if (!response) {
        throw new Error('Unable to reach market price forecast service.');
      }

      if (!response.ok) {
        const rawMsg =
          typeof json?.message === 'string' && json.message.trim()
            ? json.message.trim()
            : typeof json?.detail === 'string' && json.detail.trim()
              ? json.detail.trim()
              : '';
        const errMsg =
          rawMsg || `Failed to fetch market price forecast (HTTP ${response.status}).`;
        throw new Error(errMsg);
      }

      const rawPredictions = Array.isArray(json?.predictions)
        ? json.predictions
        : Array.isArray(json?.data?.predictions)
          ? json.data.predictions
          : [];
      const predictions: MarketForecastPrediction[] = rawPredictions
        .map(normalizeForecastPrediction)
        .filter(
          (item: MarketForecastPrediction | null): item is MarketForecastPrediction => item !== null
        );

      const status =
        typeof json?.status === 'string' && json.status.trim()
          ? json.status.trim()
          : predictions.length > 0
            ? 'success'
            : 'no_data';

      const message =
        typeof json?.message === 'string' && json.message.trim()
          ? json.message.trim()
          : predictions.length === 0
            ? 'No historical aggregated price data found.'
            : 'Price forecast retrieved successfully.';

      const result: MarketForecastResponse = {
        status,
        message,
        predictions,
        crop_id: toFiniteNumber(json?.crop_id),
        crop_name:
          typeof json?.crop_name === 'string' && json.crop_name.trim()
            ? json.crop_name.trim()
            : null,
        mandi_id: toFiniteNumber(json?.mandi_id),
        mandi_name:
          typeof json?.mandi_name === 'string' && json.mandi_name.trim()
            ? json.mandi_name.trim()
            : null,
        price_unit:
          typeof json?.price_unit === 'string' && json.price_unit.trim()
            ? json.price_unit.trim()
            : null,
        forecast_days: toFiniteNumber(json?.forecast_days),
        forecast_type:
          typeof json?.forecast_type === 'string' && json.forecast_type.trim()
            ? json.forecast_type.trim()
            : null,
        aggregation_method:
          typeof json?.aggregation_method === 'string' && json.aggregation_method.trim()
            ? json.aggregation_method.trim()
            : null,
        latest_actual_modal_price: toFiniteNumber(json?.latest_actual_modal_price),
        latest_market_date:
          typeof json?.latest_market_date === 'string' && json.latest_market_date.trim()
            ? json.latest_market_date.trim()
            : null,
        history_count: toFiniteNumber(json?.history_count),
        source_record_count: toFiniteNumber(json?.source_record_count),
        model:
          typeof json?.model === 'string' && json.model.trim() ? json.model.trim() : null,
        mae: toFiniteNumber(json?.mae),
        rmse: toFiniteNumber(json?.rmse),
        smape: toFiniteNumber(json?.smape),
        wape: toFiniteNumber(json?.wape),
        evaluation_points: toFiniteNumber(json?.evaluation_points),
        validation_origins: toFiniteNumber(json?.validation_origins),
        confidence: normalizeForecastConfidence(json?.confidence),
        advisory_recommendation:
          typeof json?.advisory_recommendation === 'string' && json.advisory_recommendation.trim()
            ? json.advisory_recommendation.trim()
            : null,
        advisory_eligible:
          typeof json?.advisory_eligible === 'boolean' ? json.advisory_eligible : null,
      };

      forecastCache.set(cacheKey, { data: result, fetchedAt: Date.now() });
      return result;
    })().finally(() => {
      inFlightForecast.delete(cacheKey);
    });
    inFlightForecast.set(cacheKey, pending);
  }

  return awaitWithSignal(pending, signal);
}
