/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CropPriceCompareRecord } from '../../../shared/types';
import { fetchCropPriceCompareApi } from '../services/mandiApi';

export interface UseCropPriceCompareOptions {
  cropId?: number;
  days?: number;
  stateId?: number;
  districtId?: number;
  enabled?: boolean;
  waitingForDeps?: boolean;
  fallbackToWiderWindow?: boolean;
}

export interface UseCropPriceCompareResult {
  comparisons: CropPriceCompareRecord[];
  compareByMandiId: Map<number, CropPriceCompareRecord>;
  effectiveDaysUsed: number;
  loading: boolean;
  error: string | null;
  infoMessage: string | null;
  refetch: () => void;
}

/**
 * Shared reusable hook for POST /api/cropPrice/compare.
 * Waits until dependent location/crop resolution settles before triggering requests.
 */
export function useCropPriceCompare({
  cropId,
  days = 2,
  stateId,
  districtId,
  enabled = true,
  waitingForDeps = false,
  fallbackToWiderWindow = false,
}: UseCropPriceCompareOptions): UseCropPriceCompareResult {
  const [comparisons, setComparisons] = useState<CropPriceCompareRecord[]>([]);
  const [effectiveDaysUsed, setEffectiveDaysUsed] = useState<number>(days);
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
      setComparisons([]);
      setEffectiveDaysUsed(days);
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

    const baseDays =
      typeof days === 'number' && Number.isFinite(days) && days > 0 ? Math.trunc(days) : 2;
    const validStateId =
      typeof stateId === 'number' && Number.isFinite(stateId) && stateId > 0
        ? Math.trunc(stateId)
        : undefined;
    const validDistrictId =
      typeof districtId === 'number' && Number.isFinite(districtId) && districtId > 0
        ? Math.trunc(districtId)
        : undefined;

    setLoading(true);
    setError(null);
    setInfoMessage(null);

    (async () => {
      const attempts: Array<{ days: number; stateId?: number; districtId?: number }> = [
        { days: baseDays, stateId: validStateId, districtId: validDistrictId },
      ];

      if (fallbackToWiderWindow) {
        if (baseDays < 7) {
          attempts.push({ days: 7, stateId: validStateId, districtId: validDistrictId });
        }
        if (baseDays < 30) {
          attempts.push({ days: 30, stateId: validStateId, districtId: validDistrictId });
        }
        if (validDistrictId && validStateId) {
          attempts.push({ days: 7, stateId: validStateId, districtId: undefined });
        }
      }

      const hasHistoricalComparison = (res: Awaited<ReturnType<typeof fetchCropPriceCompareApi>>) =>
        res.success &&
        res.data.some(
          (r) => r.previous_modal_price !== null && r.price_trend !== 'NO_PREVIOUS_DATA'
        );

      let bestAvailableRes = await fetchCropPriceCompareApi({
        cropId: validCropId,
        days: attempts[0].days,
        stateId: attempts[0].stateId,
        districtId: attempts[0].districtId,
        force,
      });
      let resolvedDays = attempts[0].days;

      for (let i = 1; i < attempts.length; i++) {
        if (cancelled || hasHistoricalComparison(bestAvailableRes)) break;
        const nextAttempt = attempts[i];
        const retryRes = await fetchCropPriceCompareApi({
          cropId: validCropId,
          days: nextAttempt.days,
          stateId: nextAttempt.stateId,
          districtId: nextAttempt.districtId,
          force,
        });
        if (
          hasHistoricalComparison(retryRes) ||
          (bestAvailableRes.data.length === 0 && retryRes.success && retryRes.data.length > 0)
        ) {
          bestAvailableRes = retryRes;
          resolvedDays = nextAttempt.days;
        }
      }

      if (cancelled) return;
      setComparisons(bestAvailableRes.data);
      setEffectiveDaysUsed(resolvedDays);
      if (!bestAvailableRes.success || bestAvailableRes.data.length === 0) {
        setInfoMessage(
          bestAvailableRes.message || 'No price comparison data available for the selected filters.'
        );
      }
    })()
      .catch((err) => {
        if (cancelled) return;
        setComparisons([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to fetch crop price comparison right now.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, waitingForDeps, cropId, days, stateId, districtId, fallbackToWiderWindow, refreshTick]);

  const compareByMandiId = useMemo(() => {
    const map = new Map<number, CropPriceCompareRecord>();
    for (const row of comparisons) {
      if (row.mandi_id > 0 && !map.has(row.mandi_id)) {
        map.set(row.mandi_id, row);
      }
    }
    return map;
  }, [comparisons]);

  return {
    comparisons,
    compareByMandiId,
    effectiveDaysUsed,
    loading,
    error,
    infoMessage,
    refetch,
  };
}
