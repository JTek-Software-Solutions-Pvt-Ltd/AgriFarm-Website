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
 * Required params: userId and cropId.
 * Location filters use numeric stateId and districtId only.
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

  const response = await fetch(`${API_BASE_URL}${NEAREST_MANDIS_API_PATH}?${query.toString()}`, {
    method: 'GET',
    headers: {
      accept: '*/*',
      ...getAuthHeaders(),
    },
    signal,
  });

  const json = await response.json().catch(() => null);
  const serverMsg = typeof json?.message === 'string' ? json.message : '';
  const isEmptyResult =
    response.status === 404 ||
    (json &&
      json.success === false &&
      (Number(json.statusCode) === 404 ||
        (response.ok && /no mandi/i.test(serverMsg))));

  if (isEmptyResult) {
    return {
      success: false,
      searchType: 'nearest',
      statusCode: Number(json?.statusCode) || response.status,
      message: serverMsg || 'No mandi prices found for this crop in the available location.',
      total: 0,
      data: [],
    };
  }

  if (!response.ok || json?.success === false) {
    throw new Error(
      serverMsg || `Failed to fetch nearest mandis (HTTP ${response.status}).`
    );
  }

  const rows: NearestMandiRecord[] = Array.isArray(json?.data)
    ? json.data
        .map(normalizeMandiRecord)
        .filter((item: NearestMandiRecord | null): item is NearestMandiRecord => item !== null)
    : [];

  return {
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
