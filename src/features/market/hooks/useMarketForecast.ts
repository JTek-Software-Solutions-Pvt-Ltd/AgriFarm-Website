/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { MarketForecastPrediction, MarketForecastResponse } from '../../../shared/types';
import { fetchMarketForecastApi } from '../services/mandiApi';

export interface UseMarketForecastOptions {
  cropId?: number;
  mandiId?: number;
  forecastDays?: number;
  enabled?: boolean;
}

export interface UseMarketForecastResult {
  data: MarketForecastResponse | null;
  status: string | null;
  message: string | null;
  predictions: MarketForecastPrediction[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * Reusable hook for POST /ai/api/v1/market/forecast/predict-aggregated.
 * Only fetches when both valid cropId and mandiId are provided.
 */
export function useMarketForecast({
  cropId,
  mandiId,
  forecastDays = 7,
  enabled = true,
}: UseMarketForecastOptions): UseMarketForecastResult {
  const [data, setData] = useState<MarketForecastResponse | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [predictions, setPredictions] = useState<MarketForecastPrediction[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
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
    const validMandiId =
      typeof mandiId === 'number' && Number.isFinite(mandiId) && mandiId > 0
        ? Math.trunc(mandiId)
        : undefined;

    if (!enabled || !validCropId || !validMandiId) {
      setData(null);
      setStatus(null);
      setMessage(null);
      setPredictions([]);
      setLoading(false);
      setError(null);
      return;
    }

    const controller = new AbortController();
    const force = refreshTick > lastForceTickRef.current;
    if (force) {
      lastForceTickRef.current = refreshTick;
    }

    setLoading(true);
    setError(null);

    fetchMarketForecastApi(
      {
        cropId: validCropId,
        mandiId: validMandiId,
        forecastDays,
        force,
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setData(res);
        setStatus(res.status);
        setMessage(res.message);
        setPredictions(res.predictions);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setData(null);
        setStatus(null);
        setMessage(null);
        setPredictions([]);
        setError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to fetch price forecast right now.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [cropId, enabled, forecastDays, mandiId, refreshTick]);

  return {
    data,
    status,
    message,
    predictions,
    loading,
    error,
    refetch,
  };
}
