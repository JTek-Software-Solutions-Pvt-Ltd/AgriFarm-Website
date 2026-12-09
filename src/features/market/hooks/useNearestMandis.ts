/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { NearestMandiRecord, NearestMandisSearchType } from '../../../shared/types';
import { fetchNearestMandisApi } from '../services/mandiApi';

export interface UseNearestMandisOptions {
  userId?: number;
  cropId?: number;
  stateId?: number;
  districtId?: number;
  enabled?: boolean;
  waitingForDeps?: boolean;
}

export interface UseNearestMandisResult {
  mandis: NearestMandiRecord[];
  searchType: NearestMandisSearchType;
  loading: boolean;
  error: string | null;
  infoMessage: string | null;
  refetch: () => void;
}

/**
 * Shared reusable hook for GET /api/cropPrice/nearest-mandis.
 * Waits until dependent location/profile resolution settles before triggering fetches,
 * avoiding cancelled waterfall requests across views.
 */
export function useNearestMandis({
  userId,
  cropId,
  stateId,
  districtId,
  enabled = true,
  waitingForDeps = false,
}: UseNearestMandisOptions): UseNearestMandisResult {
  const [mandis, setMandis] = useState<NearestMandiRecord[]>([]);
  const [searchType, setSearchType] = useState<NearestMandisSearchType>('nearest');
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const lastForceTickRef = useRef<number>(0);

  const refetch = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const validCropId =
      typeof cropId === 'number' && Number.isFinite(cropId) && cropId > 0
        ? Math.trunc(cropId)
        : undefined;

    if (!enabled || !validCropId) {
      setMandis([]);
      setLoading(false);
      setError(null);
      setInfoMessage(null);
      return;
    }

    if (waitingForDeps) {
      return;
    }

    let cancelled = false;
    const force = refreshTick > lastForceTickRef.current;
    if (force) {
      lastForceTickRef.current = refreshTick;
    }

    setLoading(true);
    setError(null);
    setInfoMessage(null);

    fetchNearestMandisApi({
      userId:
        typeof userId === 'number' && Number.isFinite(userId) && userId > 0
          ? Math.trunc(userId)
          : undefined,
      cropId: validCropId,
      stateId:
        typeof stateId === 'number' && Number.isFinite(stateId) && stateId > 0
          ? Math.trunc(stateId)
          : undefined,
      districtId:
        typeof districtId === 'number' && Number.isFinite(districtId) && districtId > 0
          ? Math.trunc(districtId)
          : undefined,
      force,
    })
      .then((res) => {
        if (cancelled) return;
        setSearchType(res.searchType);
        setMandis(res.data);
        if (!res.success || res.data.length === 0) {
          setInfoMessage(
            res.message || 'No mandi prices found for this crop in your available location.'
          );
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setMandis([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to fetch live mandi prices right now.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, waitingForDeps, userId, cropId, stateId, districtId, refreshTick]);

  return {
    mandis,
    searchType,
    loading,
    error,
    infoMessage,
    refetch,
  };
}
