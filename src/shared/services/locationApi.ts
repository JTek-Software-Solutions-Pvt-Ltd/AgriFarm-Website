/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  API_BASE_URL,
  LOCATION_DISTRICT_LIST_PATH,
  LOCATION_STATE_LIST_PATH,
  LOCATION_VILLAGE_LIST_PATH,
} from '../config/api';
import {
  LocationDistrictItem,
  LocationStateItem,
  LocationVillageItem,
} from '../types';

const statesCache = new Map<number, LocationStateItem[]>();
const districtsCache = new Map<number, LocationDistrictItem[]>();
const villagesCache = new Map<number, LocationVillageItem[]>();

const inFlightStates = new Map<number, Promise<LocationStateItem[]>>();
const inFlightDistricts = new Map<number, Promise<LocationDistrictItem[]>>();
const inFlightVillages = new Map<number, Promise<LocationVillageItem[]>>();

export function getCachedStates(countryId = 1): LocationStateItem[] | undefined {
  return statesCache.get(countryId);
}

export function getCachedDistricts(stateId: number): LocationDistrictItem[] | undefined {
  return districtsCache.get(stateId);
}

export function getCachedVillages(districtId: number): LocationVillageItem[] | undefined {
  return villagesCache.get(districtId);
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
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function matchLocationByName<T extends { id: number; name: string }>(
  items: T[],
  name?: string | null
): T | undefined {
  const target = normalizeName(name);
  if (!target || items.length === 0) return undefined;

  const exact = items.find((item) => normalizeName(item.name) === target);
  if (exact) return exact;

  return items.find((item) => {
    const candidate = normalizeName(item.name);
    return candidate.includes(target) || target.includes(candidate);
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
      const response = await fetch(
        `${API_BASE_URL}${LOCATION_STATE_LIST_PATH}?${query.toString()}`,
        {
          method: 'GET',
          headers: { accept: '*/*' },
        }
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
      const response = await fetch(
        `${API_BASE_URL}${LOCATION_DISTRICT_LIST_PATH}?${query.toString()}`,
        {
          method: 'GET',
          headers: { accept: '*/*' },
        }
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

export async function fetchVillageListApi(
  districtId: number,
  signal?: AbortSignal
): Promise<LocationVillageItem[]> {
  if (!Number.isFinite(districtId) || districtId <= 0) return [];
  if (villagesCache.has(districtId)) {
    return villagesCache.get(districtId)!;
  }

  let pending = inFlightVillages.get(districtId);
  if (!pending) {
    pending = (async () => {
      const query = new URLSearchParams({ district_id: String(districtId) });
      const response = await fetch(
        `${API_BASE_URL}${LOCATION_VILLAGE_LIST_PATH}?${query.toString()}`,
        {
          method: 'GET',
          headers: { accept: '*/*' },
        }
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
      const items: LocationVillageItem[] = rawList
        .map((item: any): LocationVillageItem | null => {
          const id = Number(item?.id);
          const name = typeof item?.name === 'string' ? item.name.trim() : '';
          if (!Number.isFinite(id) || id <= 0 || !name) return null;
          return {
            id,
            district_id: Number(item?.district_id) || districtId,
            name,
          };
        })
        .filter((item: LocationVillageItem | null): item is LocationVillageItem => item !== null)
        .sort((a: LocationVillageItem, b: LocationVillageItem) => a.name.localeCompare(b.name));

      villagesCache.set(districtId, items);
      return items;
    })().finally(() => {
      inFlightVillages.delete(districtId);
    });
    inFlightVillages.set(districtId, pending);
  }

  return awaitWithSignal(pending, signal);
}
