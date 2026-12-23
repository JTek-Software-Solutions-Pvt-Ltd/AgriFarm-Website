/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  API_BASE_URL,
  LOCATION_DISTRICT_LIST_PATH,
  LOCATION_STATE_LIST_PATH,
  LOCATION_VILLAGE_LIST_PATH,
  apiFetch,
} from '../config/api';
import {
  LocationDistrictItem,
  LocationStateItem,
  LocationVillageItem,
} from '../types';
import { getAuthHeaders } from '../../features/auth/utils/jwt';

export interface FetchVillageListParams {
  stateId?: number;
  districtId?: number;
  pincode?: string;
}

const statesCache = new Map<number, LocationStateItem[]>();
const districtsCache = new Map<number, LocationDistrictItem[]>();
const villagesCache = new Map<string, LocationVillageItem[]>();

const inFlightStates = new Map<number, Promise<LocationStateItem[]>>();
const inFlightDistricts = new Map<number, Promise<LocationDistrictItem[]>>();
const inFlightVillages = new Map<string, Promise<LocationVillageItem[]>>();

function normalizeVillageParams(districtIdOrParams: number | FetchVillageListParams): {
  stateId?: number;
  districtId?: number;
  pincode?: string;
} {
  if (typeof districtIdOrParams === 'number') {
    const validDist =
      Number.isFinite(districtIdOrParams) && districtIdOrParams > 0
        ? Math.trunc(districtIdOrParams)
        : undefined;
    return { districtId: validDist };
  }
  const stateId =
    typeof districtIdOrParams.stateId === 'number' &&
    Number.isFinite(districtIdOrParams.stateId) &&
    districtIdOrParams.stateId > 0
      ? Math.trunc(districtIdOrParams.stateId)
      : undefined;
  const districtId =
    typeof districtIdOrParams.districtId === 'number' &&
    Number.isFinite(districtIdOrParams.districtId) &&
    districtIdOrParams.districtId > 0
      ? Math.trunc(districtIdOrParams.districtId)
      : undefined;
  const rawPin = (districtIdOrParams.pincode || '').trim();
  const pincode = /^\d{6}$/.test(rawPin) ? rawPin : undefined;
  return { stateId, districtId, pincode };
}

function makeVillageCacheKey(params: {
  stateId?: number;
  districtId?: number;
  pincode?: string;
}): string {
  return `${params.stateId ?? 0}|${params.districtId ?? 0}|${params.pincode ?? ''}`;
}

export function getCachedStates(countryId = 1): LocationStateItem[] | undefined {
  return statesCache.get(countryId);
}

export function getCachedDistricts(stateId: number): LocationDistrictItem[] | undefined {
  return districtsCache.get(stateId);
}

export function getCachedVillages(
  districtIdOrParams: number | FetchVillageListParams
): LocationVillageItem[] | undefined {
  const normalized = normalizeVillageParams(districtIdOrParams);
  return villagesCache.get(makeVillageCacheKey(normalized));
}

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

function normalizeName(raw?: string | null): string {
  return (raw || '')
    .trim()
    .toLowerCase()
    .replace(/\s*\(og\)\s*/g, ' ')
    .replace(/\b(district|dt\.?)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactName(raw?: string | null): string {
  return normalizeName(raw).replace(/[^a-z0-9]/g, '');
}

export function matchLocationByName<T extends { id: number; name: string }>(
  items: T[],
  name?: string | null
): T | undefined {
  const target = normalizeName(name);
  const targetCompact = compactName(name);
  if (!target || items.length === 0) return undefined;

  const exact = items.find((item) => normalizeName(item.name) === target);
  if (exact) return exact;

  if (targetCompact) {
    const exactCompact = items.find((item) => compactName(item.name) === targetCompact);
    if (exactCompact) return exactCompact;
  }

  return items.find((item) => {
    const candidate = normalizeName(item.name);
    const candidateCompact = compactName(item.name);
    return (
      candidate.includes(target) ||
      target.includes(candidate) ||
      (targetCompact.length >= 4 &&
        (candidateCompact.includes(targetCompact) || targetCompact.includes(candidateCompact)))
    );
  });
}

export async function fetchStateListApi(
  countryId = 1,
  signal?: AbortSignal
): Promise<LocationStateItem[]> {
  if (statesCache.has(countryId)) {
    return statesCache.get(countryId)!;
  }

  let pending = inFlightStates.get(countryId);
  if (!pending) {
    pending = (async () => {
      const query = new URLSearchParams({ country_id: String(countryId) });
      const response = await apiFetch(
        `${API_BASE_URL}${LOCATION_STATE_LIST_PATH}?${query.toString()}`,
        {
          method: 'GET',
          headers: { accept: '*/*', ...getAuthHeaders() },
        },
        'api'
      );

      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(
          typeof json?.message === 'string' && json.message
            ? json.message
            : `Failed to fetch states (HTTP ${response.status}).`
        );
      }

      const rawList = Array.isArray(json?.data) ? json.data : [];
      const items: LocationStateItem[] = rawList
        .map((item: any): LocationStateItem | null => {
          const id = Number(item?.id);
          const name = typeof item?.name === 'string' ? item.name.trim() : '';
          if (!Number.isFinite(id) || id <= 0 || !name) return null;
          return {
            id,
            country_id: Number(item?.country_id) || countryId,
            name,
            code: typeof item?.code === 'string' ? item.code.trim() : null,
            lgd_code: Number.isFinite(Number(item?.lgd_code)) ? Number(item.lgd_code) : null,
          };
        })
        .filter((item: LocationStateItem | null): item is LocationStateItem => item !== null)
        .sort((a: LocationStateItem, b: LocationStateItem) => a.name.localeCompare(b.name));

      statesCache.set(countryId, items);
      return items;
    })().finally(() => {
      inFlightStates.delete(countryId);
    });
    inFlightStates.set(countryId, pending);
  }

  return awaitWithSignal(pending, signal);
}

export async function fetchDistrictListApi(
  stateId: number,
  signal?: AbortSignal
): Promise<LocationDistrictItem[]> {
  if (!Number.isFinite(stateId) || stateId <= 0) return [];
  if (districtsCache.has(stateId)) {
    return districtsCache.get(stateId)!;
  }

  let pending = inFlightDistricts.get(stateId);
  if (!pending) {
    pending = (async () => {
      const query = new URLSearchParams({ state_id: String(stateId) });
      const response = await apiFetch(
        `${API_BASE_URL}${LOCATION_DISTRICT_LIST_PATH}?${query.toString()}`,
        {
          method: 'GET',
          headers: { accept: '*/*', ...getAuthHeaders() },
        },
        'api'
      );

      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(
          typeof json?.message === 'string' && json.message
            ? json.message
            : `Failed to fetch districts (HTTP ${response.status}).`
        );
      }

      const rawList = Array.isArray(json?.data) ? json.data : [];
      const items: LocationDistrictItem[] = rawList
        .map((item: any): LocationDistrictItem | null => {
          const id = Number(item?.id);
          const name = typeof item?.name === 'string' ? item.name.trim() : '';
          if (!Number.isFinite(id) || id <= 0 || !name) return null;
          return {
            id,
            state_id: Number(item?.state_id) || stateId,
            name,
            lgd_code: Number.isFinite(Number(item?.lgd_code)) ? Number(item.lgd_code) : null,
          };
        })
        .filter((item: LocationDistrictItem | null): item is LocationDistrictItem => item !== null)
        .sort((a: LocationDistrictItem, b: LocationDistrictItem) => a.name.localeCompare(b.name));

      districtsCache.set(stateId, items);
      return items;
    })().finally(() => {
      inFlightDistricts.delete(stateId);
    });
    inFlightDistricts.set(stateId, pending);
  }

  return awaitWithSignal(pending, signal);
}

async function fetchVillageListRaw(params: {
  stateId?: number;
  districtId?: number;
  pincode?: string;
}): Promise<LocationVillageItem[]> {
  const query = new URLSearchParams();
  if (params.stateId) query.set('state_id', String(params.stateId));
  if (params.districtId) query.set('district_id', String(params.districtId));
  if (params.pincode) query.set('pincode', params.pincode);

  const response = await apiFetch(
    `${API_BASE_URL}${LOCATION_VILLAGE_LIST_PATH}?${query.toString()}`,
    {
      method: 'GET',
      headers: { accept: '*/*', ...getAuthHeaders() },
    },
    'api'
  );

  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new Error(
      typeof json?.message === 'string' && json.message
        ? json.message
        : `Failed to fetch villages (HTTP ${response.status}).`
    );
  }

  const rawList = Array.isArray(json?.data) ? json.data : [];
  return rawList
    .map((item: any): LocationVillageItem | null => {
      const id = Number(item?.id);
      const villageName =
        typeof item?.village_name === 'string' && item.village_name.trim()
          ? item.village_name.trim()
          : typeof item?.name === 'string'
            ? item.name.trim()
            : '';
      if (!Number.isFinite(id) || id <= 0 || !villageName) return null;

      const rawStateId = item?.state_id ?? item?.stateId;
      const parsedStateId =
        rawStateId !== null && rawStateId !== undefined && rawStateId !== ''
          ? Number(rawStateId)
          : NaN;
      const rawDistrictId = item?.district_id ?? item?.districtId;
      const parsedDistrictId =
        rawDistrictId !== null && rawDistrictId !== undefined && rawDistrictId !== ''
          ? Number(rawDistrictId)
          : NaN;
      const stateName =
        typeof item?.state_name === 'string' && item.state_name.trim()
          ? item.state_name.trim()
          : typeof item?.state === 'string' && item.state.trim()
            ? item.state.trim()
            : null;
      const districtName =
        typeof item?.district_name === 'string' && item.district_name.trim()
          ? item.district_name.trim()
          : typeof item?.district === 'string' && item.district.trim()
            ? item.district.trim()
            : null;

      return {
        id,
        district_id:
          Number.isFinite(parsedDistrictId) && parsedDistrictId > 0
            ? Math.trunc(parsedDistrictId)
            : params.districtId || 0,
        state_id:
          Number.isFinite(parsedStateId) && parsedStateId > 0
            ? Math.trunc(parsedStateId)
            : params.stateId,
        name: villageName,
        village_name: villageName,
        village_lgd_code: Number.isFinite(Number(item?.village_lgd_code))
          ? Number(item.village_lgd_code)
          : null,
        subdistrict_lgd_code: Number.isFinite(Number(item?.subdistrict_lgd_code))
          ? Number(item.subdistrict_lgd_code)
          : null,
        subdistrict_name:
          typeof item?.subdistrict_name === 'string' ? item.subdistrict_name.trim() : null,
        pincode:
          item?.pincode !== null && item?.pincode !== undefined
            ? String(item.pincode).trim() || null
            : null,
        district_name: districtName,
        state_name: stateName,
      };
    })
    .filter((item: LocationVillageItem | null): item is LocationVillageItem => item !== null)
    .sort((a: LocationVillageItem, b: LocationVillageItem) => a.name.localeCompare(b.name));
}

export async function fetchVillageListApi(
  districtIdOrParams: number | FetchVillageListParams,
  signal?: AbortSignal
): Promise<LocationVillageItem[]> {
  const params = normalizeVillageParams(districtIdOrParams);
  if (!params.districtId && !params.pincode) return [];

  const cacheKey = makeVillageCacheKey(params);
  if (villagesCache.has(cacheKey)) {
    return villagesCache.get(cacheKey)!;
  }

  let pending = inFlightVillages.get(cacheKey);
  if (!pending) {
    pending = (async () => {
      let items = await fetchVillageListRaw(params);
      if (items.length === 0 && params.pincode && params.districtId) {
        const withoutPinParams = { stateId: params.stateId, districtId: params.districtId };
        const fallbackKey = makeVillageCacheKey(withoutPinParams);
        items =
          villagesCache.get(fallbackKey) ?? (await fetchVillageListRaw(withoutPinParams));
        villagesCache.set(fallbackKey, items);
      }
      villagesCache.set(cacheKey, items);
      return items;
    })().finally(() => {
      inFlightVillages.delete(cacheKey);
    });
    inFlightVillages.set(cacheKey, pending);
  }

  return awaitWithSignal(pending, signal);
}
