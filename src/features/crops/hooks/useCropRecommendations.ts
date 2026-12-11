/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CropRecommendRequest, CropRecommendResponse } from '../../../shared/types';
import {
  buildCropRecommendPayload,
  fetchCropRecommendationsApi,
} from '../services/cropRecommendApi';

export interface UseCropRecommendationsOptions {
  baseInput: CropRecommendRequest;
  enabled?: boolean;
  waitingForDeps?: boolean;
}

export interface UseCropRecommendationsResult {
  data: CropRecommendResponse | null;
  loading: boolean;
  error: string | null;
  submitRecommendations: (
    overrideInput?: Partial<CropRecommendRequest>,
    force?: boolean
  ) => Promise<void>;
  refetch: () => void;
}

/**
 * Shared memoized hook for POST /ai/api/v1/crops/recommend.
 * Waits for dependent profile/location readiness and relies on service-level
 * in-flight + TTL caching so switching tabs never issues duplicate requests.
 */
export function useCropRecommendations({
  baseInput,
  enabled = true,
  waitingForDeps = false,
}: UseCropRecommendationsOptions): UseCropRecommendationsResult {
  const [data, setData] = useState<CropRecommendResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [customOverrides, setCustomOverrides] = useState<Partial<CropRecommendRequest> | null>(
    null
  );
  const [refreshTick, setRefreshTick] = useState<number>(0);
  const lastForceTickRef = useRef<number>(0);

  const effectiveInput = useMemo<CropRecommendRequest>(
    () => ({
      ...baseInput,
      ...(customOverrides || {}),
    }),
    [baseInput, customOverrides]
  );

  const stablePayloadKey = useMemo(
    () => JSON.stringify(buildCropRecommendPayload(effectiveInput)),
    [effectiveInput]
  );

  const refetch = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const submitRecommendations = useCallback(
    async (overrideInput?: Partial<CropRecommendRequest>, force = true) => {
      setCustomOverrides(overrideInput ?? null);
      if (force) {
        setRefreshTick((t) => t + 1);
      }
    },
    []
  );

  useEffect(() => {
    if (!enabled || waitingForDeps) {
      return;
    }

    let cancelled = false;
    const force = refreshTick > lastForceTickRef.current;
    if (force) {
      lastForceTickRef.current = refreshTick;
    }

    setLoading(true);
    setError(null);

    const parsedInput = JSON.parse(stablePayloadKey) as CropRecommendRequest;
    fetchCropRecommendationsApi(parsedInput, { force })
      .then((res) => {
        if (cancelled) return;
        setData(res);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to load AI crop recommendations right now.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, waitingForDeps, stablePayloadKey, refreshTick]);

  return {
    data,
    loading,
    error,
    submitRecommendations,
    refetch,
  };
}
