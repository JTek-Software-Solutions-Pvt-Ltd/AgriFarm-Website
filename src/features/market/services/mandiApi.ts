/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_BASE_URL, NEAREST_MANDIS_API_PATH } from '../../../shared/config/api';
import {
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

const MANDIS_CACHE_TTL_MS = 120_000;
const mandisCache = new Map<string, { data: NearestMandisResponse; fetchedAt: number }>();
const inFlightMandis = new Map<string, Promise<NearestMandisResponse>>();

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
      const response = await fetch(`${API_BASE_URL}${NEAREST_MANDIS_API_PATH}?${cacheKey}`, {
        method: 'GET',
        headers: {
          accept: '*/*',
          ...getAuthHeaders(),
        },
      });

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
