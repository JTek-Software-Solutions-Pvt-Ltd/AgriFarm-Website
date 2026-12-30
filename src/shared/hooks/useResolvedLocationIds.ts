/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo, useState } from 'react';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  getCachedDistricts,
  getCachedStates,
  matchLocationByName,
} from '../services/locationApi';
import { LocationDistrictItem, LocationStateItem } from '../types';

export interface UseResolvedLocationIdsParams {
  stateName?: string | null;
  districtName?: string | null;
  explicitStateId?: number | null;
  explicitDistrictId?: number | null;
  countryId?: number;
  enabled?: boolean;
}

export interface UseResolvedLocationIdsResult {
  stateId?: number;
  districtId?: number;
  statesList: LocationStateItem[];
  districtsList: LocationDistrictItem[];
  statesLoading: boolean;
  districtsLoading: boolean;
  resolving: boolean;
}

/**
 * Shared hook that resolves numeric state_id and district_id using cached/deduplicated
 * location APIs and reports `resolving: true` until IDs finish resolving so downstream
 * endpoints (like nearest-mandis) do not fire pre-resolution waterfall calls.
 */
export function useResolvedLocationIds({
  stateName,
  districtName,
  explicitStateId,
  explicitDistrictId,
  countryId = 1,
  enabled = true,
}: UseResolvedLocationIdsParams): UseResolvedLocationIdsResult {
  const [statesList, setStatesList] = useState<LocationStateItem[]>(
    () => getCachedStates(countryId) || []
  );
  const [districtsList, setDistrictsList] = useState<LocationDistrictItem[]>(() =>
    explicitStateId && explicitStateId > 0 ? getCachedDistricts(explicitStateId) || [] : []
  );
  const [statesLoading, setStatesLoading] = useState<boolean>(
    () => enabled && !getCachedStates(countryId)
  );
  const [districtsLoading, setDistrictsLoading] = useState<boolean>(false);
  const [statesFetchedForCountryId, setStatesFetchedForCountryId] = useState<number | null>(() =>
    getCachedStates(countryId) ? countryId : null
  );
  const [districtsFetchedForStateId, setDistrictsFetchedForStateId] = useState<number | null>(() =>
    explicitStateId && explicitStateId > 0 && getCachedDistricts(explicitStateId)
      ? Math.trunc(explicitStateId)
      : null
  );

  const normalizedExplicitStateId =
    typeof explicitStateId === 'number' && Number.isFinite(explicitStateId) && explicitStateId > 0
      ? Math.trunc(explicitStateId)
      : undefined;

  const normalizedExplicitDistrictId =
    typeof explicitDistrictId === 'number' &&
    Number.isFinite(explicitDistrictId) &&
    explicitDistrictId > 0
      ? Math.trunc(explicitDistrictId)
      : undefined;

  const matchedState = useMemo(() => {
    if (normalizedExplicitStateId) {
      return (
        statesList.find((s) => s.id === normalizedExplicitStateId) || {
          id: normalizedExplicitStateId,
          country_id: countryId,
          name: stateName || '',
        }
      );
    }
    return matchLocationByName(statesList, stateName);
  }, [normalizedExplicitStateId, statesList, stateName, countryId]);

  const resolvedStateId = matchedState?.id;

  useEffect(() => {
    if (!enabled) {
      setStatesLoading(false);
      return;
    }
    const cached = getCachedStates(countryId);
    if (cached) {
      setStatesList(cached);
      setStatesLoading(false);
      setStatesFetchedForCountryId(countryId);
      return;
    }
    let cancelled = false;
    setStatesLoading(true);
    fetchStateListApi(countryId)
      .then((list) => {
        if (!cancelled) {
          setStatesList(list);
        }
      })
      .catch(() => {
        // Keep empty fallback on network failure
      })
      .finally(() => {
        if (!cancelled) {
          setStatesLoading(false);
          setStatesFetchedForCountryId(countryId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [countryId, enabled]);

  useEffect(() => {
    if (!enabled || !resolvedStateId) {
      setDistrictsList([]);
      setDistrictsLoading(false);
      return;
    }
    const cached = getCachedDistricts(resolvedStateId);
    if (cached) {
      setDistrictsList(cached);
      setDistrictsLoading(false);
      setDistrictsFetchedForStateId(resolvedStateId);
      return;
    }
    let cancelled = false;
    setDistrictsLoading(true);
    fetchDistrictListApi(resolvedStateId)
      .then((list) => {
        if (!cancelled) {
          setDistrictsList(list);
        }
      })
      .catch(() => {
        if (!cancelled) setDistrictsList([]);
      })
      .finally(() => {
        if (!cancelled) {
          setDistrictsLoading(false);
          setDistrictsFetchedForStateId(resolvedStateId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedStateId, enabled]);

  const matchedDistrict = useMemo(() => {
    if (normalizedExplicitDistrictId) {
      return districtsList.find((d) => d.id === normalizedExplicitDistrictId);
    }
    return matchLocationByName(districtsList, districtName);
  }, [normalizedExplicitDistrictId, districtsList, districtName]);

  const resolvedDistrictId = normalizedExplicitDistrictId ?? matchedDistrict?.id;

  const statesSettled =
    statesFetchedForCountryId === countryId || Boolean(getCachedStates(countryId));
  const districtsSettled = Boolean(
    resolvedStateId &&
      (districtsFetchedForStateId === resolvedStateId ||
        Boolean(getCachedDistricts(resolvedStateId)))
  );

  const needsStateResolution = Boolean(
    enabled && !normalizedExplicitStateId && stateName?.trim() && (statesLoading || !statesSettled)
  );
  const needsDistrictResolution = Boolean(
    enabled &&
      resolvedStateId &&
      !normalizedExplicitDistrictId &&
      districtName?.trim() &&
      (districtsLoading || !districtsSettled)
  );

  return {
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    statesList,
    districtsList,
    statesLoading,
    districtsLoading,
    resolving: needsStateResolution || needsDistrictResolution,
  };
}
