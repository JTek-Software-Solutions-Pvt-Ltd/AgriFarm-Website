/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTab,
  LocationDistrictItem,
} from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { setActiveTab as setActiveTabAction } from '../../../app/store/uiSlice';
import {
  decodeJwtPayload,
  fetchCropList,
  fetchFarmingDetails,
  getExistingFarmerCrops,
  resolveNumericUserId,
  resolvePrimaryCropId,
  selectAuthToken,
  selectAuthUser,
  selectCropOptionsUi,
  selectFarmsUi,
  selectIsAuthenticated,
} from '../../auth';
import { selectWeatherUi } from '../../weather';
import { useNearestMandis } from '../hooks/useNearestMandis';
import { useCropPriceCompare } from '../hooks/useCropPriceCompare';
import { useMarketForecast } from '../hooks/useMarketForecast';
import {
  fetchCropPriceCompareApi,
  fetchNearestMandisApi,
} from '../services/mandiApi';
import {
  formatMandiCompareRefLabel,
  formatMandiMarketDate,
} from '../../../shared/utils/dateTime';
import {
  fetchDistrictListApi,
  getCachedDistricts,
} from '../../../shared/services/locationApi';
import { useResolvedLocationIds } from '../../../shared/hooks/useResolvedLocationIds';
import {
  AlertCircle,
  ArrowDownRight,
  ArrowUpRight,
  Minus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  TrendingUp,
} from 'lucide-react';

interface MarketPricesViewProps {
  setActiveTab?: (tab: ActiveTab) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  onOpenAiChat?: () => void;
  onOpenDostAi?: () => void;
}

const FREIGHT_COST_PER_KM_QTL = 1.8;

export const MarketPricesView: React.FC<MarketPricesViewProps> = ({
  setActiveTab,
  onNavigateTab,
  onOpenAiChat,
  onOpenDostAi,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const token = useAppSelector(selectAuthToken);
  const { crops, cropsLoading, cropsLoaded, cropsError } = useAppSelector(selectCropOptionsUi);
  const { farmingDetailsLoaded, farmingDetailsLoading, farmingDetailsError } =
    useAppSelector(selectFarmsUi);
  const { location } = useAppSelector(selectWeatherUi);

  const triggerAi = onOpenDostAi || onOpenAiChat || (() => {});
  const navigate =
    setActiveTab || onNavigateTab || ((tab: ActiveTab) => dispatch(setActiveTabAction(tab)));

  useEffect(() => {
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
  }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

  useEffect(() => {
    if (
      isAuthenticated &&
      !farmingDetailsLoaded &&
      !farmingDetailsLoading &&
      !farmingDetailsError
    ) {
      dispatch(fetchFarmingDetails());
    }
  }, [
    dispatch,
    farmingDetailsError,
    farmingDetailsLoaded,
    farmingDetailsLoading,
    isAuthenticated,
  ]);

  const decodedJwt = useMemo(() => (token ? decodeJwtPayload(token) : null), [token]);
  const resolvedAuthUserId = useMemo(() => {
    const raw = resolveNumericUserId(user, decodedJwt);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
  }, [decodedJwt, user]);
  const isUsingAccountUserId = isAuthenticated && resolvedAuthUserId !== null;

  const userDefaultStateName = useMemo(
    () => (location.state || user?.state || '').trim(),
    [location.state, user?.state]
  );
  const userDefaultDistrictName = useMemo(
    () => (location.district || user?.district || '').trim(),
    [location.district, user?.district]
  );

  const farmerCrops = useMemo(
    () => (isAuthenticated ? getExistingFarmerCrops(user, crops) : []),
    [crops, isAuthenticated, user]
  );

  const primaryCropId = useMemo(
    () => (isAuthenticated ? resolvePrimaryCropId(user, farmerCrops) : 0),
    [farmerCrops, isAuthenticated, user]
  );

  const primaryCropLabel = useMemo(() => {
    if (!primaryCropId) return '';
    return (
      farmerCrops.find((c) => c.id === primaryCropId)?.label ||
      crops.find((c) => c.id === primaryCropId)?.label ||
      user?.primaryCrop ||
      `Crop #${primaryCropId}`
    );
  }, [crops, farmerCrops, primaryCropId, user?.primaryCrop]);

  const cropOptions = useMemo(() => {
    const base = [...crops];
    if (primaryCropId > 0 && !base.some((c) => c.id === primaryCropId)) {
      base.unshift({ id: primaryCropId, label: primaryCropLabel || `Crop #${primaryCropId}` });
    }
    return base;
  }, [crops, primaryCropId, primaryCropLabel]);

  const quickCrops = useMemo(() => {
    if (cropOptions.length === 0) return [];
    const list = [...cropOptions];
    if (primaryCropId > 0) {
      const idx = list.findIndex((c) => c.id === primaryCropId);
      if (idx > 0) {
        const [owned] = list.splice(idx, 1);
        list.unshift(owned);
      }
    }
    return list.slice(0, 6);
  }, [cropOptions, primaryCropId]);

  const [selectedCropId, setSelectedCropId] = useState<number>(() =>
    primaryCropId > 0 ? primaryCropId : 0
  );
  const [compareDays, setCompareDays] = useState<number>(2);
  const [forecastDays, setForecastDays] = useState<number>(7);
  const [selectedForecastMandiId, setSelectedForecastMandiId] = useState<number>(0);
  const hasManualCropSelectionRef = useRef(false);
  const hasManualForecastMandiRef = useRef(false);

  const [manualDistrictsList, setManualDistrictsList] = useState<LocationDistrictItem[]>([]);
  const [manualDistrictsLoading, setManualDistrictsLoading] = useState(false);

  const [hasManualLocation, setHasManualLocation] = useState(false);
  const [selectedStateId, setSelectedStateId] = useState<number | undefined>(
    () => location.stateId ?? user?.stateId
  );
  const [selectedDistrictId, setSelectedDistrictId] = useState<number | undefined>(
    () => location.districtId ?? user?.districtId
  );

  const prevGlobalLocKeyRef = useRef(
    `${location.stateId ?? ''}|${location.districtId ?? ''}|${location.state ?? ''}|${location.district ?? ''}`
  );
  useEffect(() => {
    const nextKey = `${location.stateId ?? ''}|${location.districtId ?? ''}|${location.state ?? ''}|${location.district ?? ''}`;
    if (prevGlobalLocKeyRef.current !== nextKey) {
      prevGlobalLocKeyRef.current = nextKey;
      setHasManualLocation(false);
    }
  }, [location.district, location.districtId, location.state, location.stateId]);

  useEffect(() => {
    if (hasManualCropSelectionRef.current) return;
    if (primaryCropId > 0) {
      setSelectedCropId(primaryCropId);
    } else if (cropOptions.length > 0 && selectedCropId <= 0) {
      setSelectedCropId(cropOptions[0].id);
    }
  }, [cropOptions, primaryCropId, selectedCropId]);

  // Reset forecast mandi selection when active crop changes
  useEffect(() => {
    hasManualForecastMandiRef.current = false;
    setSelectedForecastMandiId(0);
  }, [selectedCropId]);

  const {
    stateId: resolvedDefaultStateId,
    districtId: resolvedDefaultDistrictId,
    statesList,
    districtsList: defaultDistrictsList,
    statesLoading,
    districtsLoading: defaultDistrictsLoading,
    resolving: resolvingDefaultLocation,
  } = useResolvedLocationIds({
    stateName: userDefaultStateName || undefined,
    districtName: userDefaultDistrictName || undefined,
    explicitStateId: location.stateId ?? (!location.state ? user?.stateId : undefined),
    explicitDistrictId: location.districtId ?? (!location.district ? user?.districtId : undefined),
  });

  const effectiveStateId = hasManualLocation ? selectedStateId : resolvedDefaultStateId;

  // Fetch live Districts when manually overriding state to a different state ID
  useEffect(() => {
    if (!hasManualLocation || !selectedStateId || selectedStateId <= 0) {
      setManualDistrictsList([]);
      setManualDistrictsLoading(false);
      return;
    }
    if (selectedStateId === resolvedDefaultStateId && defaultDistrictsList.length > 0) {
      setManualDistrictsList(defaultDistrictsList);
      setManualDistrictsLoading(false);
      return;
    }
    const cached = getCachedDistricts(selectedStateId);
    if (cached) {
      setManualDistrictsList(cached);
      setManualDistrictsLoading(false);
      return;
    }
    let cancelled = false;
    setManualDistrictsLoading(true);
    fetchDistrictListApi(selectedStateId)
      .then((list) => {
        if (!cancelled) {
          setManualDistrictsList(list);
        }
      })
      .catch(() => {
        if (!cancelled) setManualDistrictsList([]);
      })
      .finally(() => {
        if (!cancelled) setManualDistrictsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [defaultDistrictsList, hasManualLocation, resolvedDefaultStateId, selectedStateId]);

  const districtsList = hasManualLocation ? manualDistrictsList : defaultDistrictsList;
  const districtsLoading = hasManualLocation ? manualDistrictsLoading : defaultDistrictsLoading;

  const effectiveDistrictId = hasManualLocation ? selectedDistrictId : resolvedDefaultDistrictId;

  useEffect(() => {
    if (!hasManualLocation) {
      setSelectedStateId(resolvedDefaultStateId);
      setSelectedDistrictId(resolvedDefaultDistrictId);
    }
  }, [hasManualLocation, resolvedDefaultDistrictId, resolvedDefaultStateId]);

  const effectiveStateName = useMemo(() => {
    if (effectiveStateId) {
      const found = statesList.find((s) => s.id === effectiveStateId);
      if (found) return found.name;
    }
    return hasManualLocation ? undefined : userDefaultStateName || undefined;
  }, [effectiveStateId, hasManualLocation, statesList, userDefaultStateName]);

  const effectiveDistrictName = useMemo(() => {
    if (effectiveDistrictId) {
      const found = districtsList.find((d) => d.id === effectiveDistrictId);
      if (found) return found.name;
    }
    return hasManualLocation ? undefined : userDefaultDistrictName || undefined;
  }, [districtsList, effectiveDistrictId, hasManualLocation, userDefaultDistrictName]);

  const mandiUserId = resolvedAuthUserId ?? 3;
  const waitingForProfileOrLocation =
    (!hasManualLocation && resolvingDefaultLocation) ||
    (isAuthenticated &&
      (resolvedAuthUserId === null || (!farmingDetailsLoaded && !farmingDetailsError)));

  const {
    mandis: nearestMandis,
    searchType,
    loading: mandisLoading,
    error: mandisError,
    infoMessage: mandiInfoMessage,
    refetch: refetchMandis,
  } = useNearestMandis({
    userId: mandiUserId,
    cropId: selectedCropId,
    stateId: effectiveStateId,
    districtId: effectiveDistrictId,
    enabled: selectedCropId > 0,
    waitingForDeps: waitingForProfileOrLocation,
  });

  const {
    comparisons: priceComparisons,
    compareByMandiId,
    loading: compareLoading,
    error: compareError,
    infoMessage: compareInfoMessage,
    refetch: refetchCompare,
  } = useCropPriceCompare({
    cropId: selectedCropId,
    days: compareDays,
    stateId: effectiveStateId,
    districtId: effectiveDistrictId,
    enabled: selectedCropId > 0,
    waitingForDeps: waitingForProfileOrLocation,
  });

  const mandisNotFound = !mandisLoading && !mandisError && nearestMandis.length === 0;
  const mandiMessage = mandiInfoMessage || '';

  const selectedCropName = useMemo(() => {
    return (
      nearestMandis[0]?.crop_name ||
      cropOptions.find((c) => c.id === selectedCropId)?.label ||
      (selectedCropId === primaryCropId ? primaryCropLabel : undefined) ||
      'Selected Crop'
    );
  }, [cropOptions, nearestMandis, primaryCropId, primaryCropLabel, selectedCropId]);

  const enrichedNearestMandis = useMemo(() => {
    if (nearestMandis.length === 0) return [];
    const rows = nearestMandis.map((row) => {
      const hasDistance =
        typeof row.distance_km === 'number' &&
        Number.isFinite(row.distance_km) &&
        row.distance_km >= 0;
      const freightCost = hasDistance ? Math.round(row.distance_km! * FREIGHT_COST_PER_KM_QTL) : 0;
      const netReturn = Math.max(0, Math.round(row.modal_price - freightCost));
      return {
        ...row,
        hasDistance,
        freightCost,
        netReturn,
      };
    });
    const maxNetReturn = Math.max(...rows.map((r) => r.netReturn));
    const bestMandiId = rows.find((r) => r.netReturn === maxNetReturn)?.mandi_id;
    return rows.map((r) => ({
      ...r,
      isBestNet: r.mandi_id === bestMandiId,
      netDiff: r.netReturn - maxNetReturn,
    }));
  }, [nearestMandis]);

  const summaryStats = useMemo(() => {
    if (enrichedNearestMandis.length === 0) {
      return null;
    }
    const bestRow =
      enrichedNearestMandis.find((r) => r.isBestNet) || enrichedNearestMandis[0];
    const minRate = Math.min(...enrichedNearestMandis.map((r) => r.min_price));
    const maxRate = Math.max(...enrichedNearestMandis.map((r) => r.max_price));
    const withDist = enrichedNearestMandis.filter((r) => r.hasDistance);
    const closestRow =
      withDist.length > 0
        ? withDist.reduce((a, b) => ((a.distance_km ?? Infinity) <= (b.distance_km ?? Infinity) ? a : b))
        : null;
    const latestDate = enrichedNearestMandis[0]?.market_date || '—';

    return {
      bestRow,
      minRate,
      maxRate,
      closestRow,
      latestDate,
    };
  }, [enrichedNearestMandis]);

  interface ForecastMandiOption {
    mandi_id: number;
    mandi_name: string;
    district_name: string;
    state_name?: string;
    modal_price: number;
    price_unit: string;
    market_date?: string;
    isFallback?: boolean;
  }

  const localForecastMandiOptions = useMemo<ForecastMandiOption[]>(() => {
    const byId = new Map<number, ForecastMandiOption>();
    // Put recent compare mandis first so forecast starts with fresh active market data
    const sortedComparisons = [...priceComparisons].sort((a, b) =>
      (b.market_date || '').localeCompare(a.market_date || '')
    );
    for (const cmp of sortedComparisons) {
      if (cmp.mandi_id > 0 && !byId.has(cmp.mandi_id)) {
        byId.set(cmp.mandi_id, {
          mandi_id: cmp.mandi_id,
          mandi_name: cmp.mandi_name,
          district_name: cmp.district_name,
          state_name: cmp.state_name,
          modal_price: cmp.modal_price,
          price_unit: cmp.price_unit,
          market_date: cmp.market_date,
        });
      }
    }
    for (const row of enrichedNearestMandis) {
      if (row.mandi_id > 0 && !byId.has(row.mandi_id)) {
        byId.set(row.mandi_id, {
          mandi_id: row.mandi_id,
          mandi_name: row.mandi_name,
          district_name: row.district_name,
          state_name: row.state_name,
          modal_price: row.modal_price,
          price_unit: row.price_unit,
          market_date: row.market_date,
        });
      }
    }
    return Array.from(byId.values());
  }, [enrichedNearestMandis, priceComparisons]);

  // Fallback discovery: when the user's district/state has no quotes for their primary/selected crop
  // (e.g. Alasande gram in Telangana), fetch active national mandis so the forecast API still runs.
  const [fallbackForecastMandis, setFallbackForecastMandis] = useState<ForecastMandiOption[]>([]);
  const [fallbackMandisLoading, setFallbackMandisLoading] = useState<boolean>(false);
  const localQueryKey = `${selectedCropId}|${effectiveStateId ?? 0}|${effectiveDistrictId ?? 0}|${compareDays}`;
  const sawLoadingForKeyRef = useRef<string>('');
  const [fallbackReadyKey, setFallbackReadyKey] = useState<string>('');
  useEffect(() => {
    if (mandisLoading || compareLoading) {
      sawLoadingForKeyRef.current = localQueryKey;
      return;
    }
    if (
      !waitingForProfileOrLocation &&
      selectedCropId > 0 &&
      sawLoadingForKeyRef.current === localQueryKey
    ) {
      setFallbackReadyKey(localQueryKey);
    }
  }, [compareLoading, localQueryKey, mandisLoading, selectedCropId, waitingForProfileOrLocation]);

  const waitingForLocalMandis =
    waitingForProfileOrLocation ||
    mandisLoading ||
    compareLoading ||
    fallbackReadyKey !== localQueryKey;

  useEffect(() => {
    if (selectedCropId <= 0 || localForecastMandiOptions.length > 0) {
      setFallbackForecastMandis([]);
      setFallbackMandisLoading(false);
      return;
    }
    if (waitingForLocalMandis) {
      return;
    }

    let cancelled = false;
    setFallbackMandisLoading(true);

    (async () => {
      const byId = new Map<number, ForecastMandiOption>();
      try {
        const cmpRes = await fetchCropPriceCompareApi({ cropId: selectedCropId, days: 7 });
        if (Array.isArray(cmpRes.data)) {
          const sortedCmp = [...cmpRes.data].sort((a, b) =>
            (b.market_date || '').localeCompare(a.market_date || '')
          );
          for (const cmp of sortedCmp) {
            if (cmp.mandi_id > 0 && !byId.has(cmp.mandi_id)) {
              byId.set(cmp.mandi_id, {
                mandi_id: cmp.mandi_id,
                mandi_name: cmp.mandi_name,
                district_name: cmp.district_name,
                state_name: cmp.state_name,
                modal_price: cmp.modal_price,
                price_unit: cmp.price_unit,
                market_date: cmp.market_date,
                isFallback: true,
              });
            }
          }
        }
      } catch {
        // Ignore compare fallback error and try nearest-mandis below
      }

      if (!cancelled && byId.size === 0) {
        try {
          const nearRes = await fetchNearestMandisApi({
            userId: mandiUserId,
            cropId: selectedCropId,
          });
          if (Array.isArray(nearRes.data)) {
            for (const row of nearRes.data) {
              if (row.mandi_id > 0 && !byId.has(row.mandi_id)) {
                byId.set(row.mandi_id, {
                  mandi_id: row.mandi_id,
                  mandi_name: row.mandi_name,
                  district_name: row.district_name,
                  state_name: row.state_name,
                  modal_price: row.modal_price,
                  price_unit: row.price_unit,
                  market_date: row.market_date,
                  isFallback: true,
                });
              }
            }
          }
        } catch {
          // Leave empty if both national fallbacks fail
        }
      }

      if (!cancelled) {
        setFallbackForecastMandis(Array.from(byId.values()));
      }
    })().finally(() => {
      if (!cancelled) setFallbackMandisLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [localForecastMandiOptions.length, mandiUserId, selectedCropId, waitingForLocalMandis]);

  const forecastMandiOptions =
    localForecastMandiOptions.length > 0 ? localForecastMandiOptions : fallbackForecastMandis;

  const effectiveForecastMandiId = useMemo(() => {
    if (
      selectedForecastMandiId > 0 &&
      forecastMandiOptions.some((m) => m.mandi_id === selectedForecastMandiId)
    ) {
      return selectedForecastMandiId;
    }
    return forecastMandiOptions[0]?.mandi_id || 0;
  }, [forecastMandiOptions, selectedForecastMandiId]);

  const activeForecastMandi = useMemo(
    () => forecastMandiOptions.find((m) => m.mandi_id === effectiveForecastMandiId) || null,
    [effectiveForecastMandiId, forecastMandiOptions]
  );

  const {
    data: forecastData,
    status: forecastStatus,
    message: forecastMessage,
    predictions: forecastPredictions,
    loading: forecastLoading,
    error: forecastError,
    refetch: refetchForecast,
  } = useMarketForecast({
    cropId: selectedCropId,
    mandiId: effectiveForecastMandiId,
    forecastDays,
    enabled: selectedCropId > 0 && effectiveForecastMandiId > 0,
  });

  // Bounded auto-advance: if the initially auto-selected mandi returns stale_history or no_data,
  // try up to 2 alternative candidate mandis automatically (only when user hasn't picked one manually).
  const autoTriedMandisRef = useRef<{ cropId: number; ids: number[] }>({ cropId: 0, ids: [] });
  useEffect(() => {
    if (autoTriedMandisRef.current.cropId !== selectedCropId) {
      autoTriedMandisRef.current = { cropId: selectedCropId, ids: [] };
    }
    if (
      hasManualForecastMandiRef.current ||
      forecastLoading ||
      effectiveForecastMandiId <= 0 ||
      forecastPredictions.length > 0
    ) {
      return;
    }
    if (forecastStatus !== 'stale_history' && forecastStatus !== 'no_data') {
      return;
    }
    const tried = autoTriedMandisRef.current.ids;
    if (!tried.includes(effectiveForecastMandiId)) {
      tried.push(effectiveForecastMandiId);
    }
    if (tried.length >= 3) return;
    const nextCandidate = forecastMandiOptions.find((m) => !tried.includes(m.mandi_id));
    if (nextCandidate) {
      setSelectedForecastMandiId(nextCandidate.mandi_id);
    }
  }, [
    effectiveForecastMandiId,
    forecastLoading,
    forecastMandiOptions,
    forecastPredictions.length,
    forecastStatus,
    selectedCropId,
  ]);

  const forecastHasRange = useMemo(
    () =>
      forecastPredictions.some(
        (p) =>
          (typeof p.lower_bound === 'number' && Number.isFinite(p.lower_bound)) ||
          (typeof p.upper_bound === 'number' && Number.isFinite(p.upper_bound))
      ),
    [forecastPredictions]
  );

  const forecastHasConfidence = useMemo(
    () =>
      forecastPredictions.some(
        (p) =>
          (typeof p.confidence === 'string' && p.confidence.trim().length > 0) ||
          (typeof p.confidence === 'number' && Number.isFinite(p.confidence))
      ),
    [forecastPredictions]
  );

  const forecastUnitLabel =
    (forecastData?.price_unit || activeForecastMandi?.price_unit) === 'Quintal'
      ? 'Qtl'
      : forecastData?.price_unit || activeForecastMandi?.price_unit || 'Qtl';

  const forecastBaseModal =
    typeof forecastData?.latest_actual_modal_price === 'number' &&
    forecastData.latest_actual_modal_price > 0
      ? forecastData.latest_actual_modal_price
      : activeForecastMandi?.modal_price ?? 0;

  const forecastSummary = useMemo(() => {
    if (forecastPredictions.length === 0) return null;
    const prices = forecastPredictions.map((p) => p.predicted_price);
    const minP = Math.min(...prices);
    const maxP = Math.max(...prices);
    const avgP = prices.reduce((acc, v) => acc + v, 0) / prices.length;
    const firstP = prices[0];
    const isFlat = Math.abs(maxP - minP) < 0.01;
    const delta = forecastBaseModal > 0 ? avgP - forecastBaseModal : null;
    const deltaPct =
      delta !== null && forecastBaseModal > 0 ? (delta / forecastBaseModal) * 100 : null;
    return {
      minP,
      maxP,
      avgP,
      firstP,
      isFlat,
      delta,
      deltaPct,
    };
  }, [forecastBaseModal, forecastPredictions]);

  const formatForecastPrice = (val: number) =>
    val.toLocaleString('en-IN', {
      minimumFractionDigits: Number.isInteger(val) ? 0 : 2,
      maximumFractionDigits: 2,
    });

  const formatConfidenceDisplay = (raw: string | number | null | undefined) => {
    if (typeof raw === 'string' && raw.trim()) {
      const lower = raw.trim().toLowerCase();
      const label = lower.charAt(0).toUpperCase() + lower.slice(1);
      const tone =
        lower === 'high'
          ? 'text-[#175638]'
          : lower === 'medium' || lower === 'moderate'
            ? 'text-amber-700'
            : lower === 'low'
              ? 'text-red-700'
              : 'text-slate-700';
      return { label, tone };
    }
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      const pct = raw <= 1 ? raw * 100 : raw;
      const tone =
        pct >= 75 ? 'text-[#175638]' : pct >= 50 ? 'text-amber-700' : 'text-red-700';
      return { label: `${pct.toFixed(0)}%`, tone };
    }
    return null;
  };

  const availableStates = statesList;
  const availableDistricts = districtsList;

  const handleSelectCropId = useCallback((cropId: number) => {
    hasManualCropSelectionRef.current = true;
    setSelectedCropId(cropId);
  }, []);

  const handleResetLocation = useCallback(() => {
    setHasManualLocation(false);
    setSelectedStateId(resolvedDefaultStateId);
    setSelectedDistrictId(resolvedDefaultDistrictId);
  }, [resolvedDefaultDistrictId, resolvedDefaultStateId]);

  const searchModeLabel =
    searchType === 'nearest'
      ? 'Nearest by GPS'
      : searchType === 'district'
        ? 'District results'
        : 'State results';

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-slate-500 text-xs pb-2 border-b border-[#e5ebe7]">
        <button
          type="button"
          onClick={() => navigate('overview')}
          className="hover:text-[#113e2e] cursor-pointer"
        >
          {t('nav.workspace')}
        </button>
        <span aria-hidden="true">/</span>
        <span className="text-[#113e2e] font-semibold">{t('mandi.title')}</span>
      </nav>

      {/* Header & Single Clean Filter Form */}
      <section className="bg-white rounded-2xl p-4 sm:p-5 border border-[#d6e5d8] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1 max-w-2xl">
            <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#113e2e] tracking-tight">
              {t('mandi.title')}
            </h1>
            <p className="text-sm text-slate-600">
              Compare live crop prices across your nearest mandis, adjusted for road freight (₹
              {FREIGHT_COST_PER_KM_QTL}/km per quintal).
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              refetchMandis();
              refetchCompare();
              if (effectiveForecastMandiId > 0) refetchForecast();
            }}
            disabled={mandisLoading || compareLoading || forecastLoading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#d6e5d8] bg-[#f8faf7] hover:bg-[#edf5ef] text-xs font-semibold text-[#113e2e] transition cursor-pointer disabled:opacity-60 self-start shrink-0 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${
                mandisLoading || compareLoading || forecastLoading ? 'animate-spin' : ''
              }`}
            />
            <span>
              {mandisLoading || compareLoading || forecastLoading
                ? 'Refreshing...'
                : 'Refresh Prices'}
            </span>
          </button>
        </div>

        {/* Simple 3-Field Filter Form */}
        <div className="pt-3.5 border-t border-[#eef4ee] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label
              htmlFor="mandi-crop-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Crop
            </label>
            <select
              id="mandi-crop-select"
              value={selectedCropId || ''}
              onChange={(e) => {
                const val = Number(e.target.value);
                if (val > 0) handleSelectCropId(val);
              }}
              disabled={cropsLoading && cropOptions.length === 0}
              className="w-full h-10 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-sm font-medium text-slate-900 cursor-pointer"
            >
              {cropOptions.length === 0 ? (
                <option value="">
                  {cropsLoading ? 'Loading crops...' : 'No crops available'}
                </option>
              ) : (
                cropOptions.map((crop) => (
                  <option key={crop.id} value={crop.id}>
                    {crop.label}
                    {isAuthenticated && primaryCropId === crop.id ? ' (Primary)' : ''}
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label
              htmlFor="mandi-state-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              State
            </label>
            <select
              id="mandi-state-select"
              value={effectiveStateId ?? ''}
              disabled={statesLoading && availableStates.length === 0}
              onChange={(e) => {
                setHasManualLocation(true);
                const nextState = e.target.value ? Number(e.target.value) : undefined;
                setSelectedStateId(nextState);
                setSelectedDistrictId(undefined);
              }}
              className="w-full h-10 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-sm font-medium text-slate-900 cursor-pointer"
            >
              <option value="">
                {statesLoading
                  ? 'Loading states...'
                  : !hasManualLocation && userDefaultStateName
                    ? `${userDefaultStateName} (Default)`
                    : 'All States'}
              </option>
              {availableStates.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="mandi-district-select"
                className="block text-xs font-semibold text-slate-700"
              >
                District
              </label>
              {hasManualLocation && (
                <button
                  type="button"
                  onClick={handleResetLocation}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#113e2e] hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
              )}
            </div>
            <select
              id="mandi-district-select"
              value={effectiveDistrictId ?? ''}
              disabled={!effectiveStateId || districtsLoading}
              onChange={(e) => {
                setHasManualLocation(true);
                setSelectedDistrictId(e.target.value ? Number(e.target.value) : undefined);
              }}
              className="w-full h-10 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-sm font-medium text-slate-900 cursor-pointer disabled:opacity-60"
            >
              <option value="">
                {districtsLoading
                  ? 'Loading districts...'
                  : !effectiveStateId
                    ? 'Select state first'
                    : !hasManualLocation && userDefaultDistrictName
                      ? `${userDefaultDistrictName} (Default)`
                      : 'All Districts'}
              </option>
              {availableDistricts.map((dist) => (
                <option key={dist.id} value={dist.id}>
                  {dist.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick-select crops from live directory */}
        {quickCrops.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-medium mr-1">Quick select:</span>
            {quickCrops.map((item) => {
              const active = selectedCropId === item.id;
              const isOwned = Boolean(isUsingAccountUserId && primaryCropId === item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (isOwned) {
                      setHasManualLocation(false);
                      setSelectedStateId(resolvedDefaultStateId);
                      setSelectedDistrictId(resolvedDefaultDistrictId);
                    }
                    handleSelectCropId(item.id);
                  }}
                  className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer ${
                    active
                      ? 'bg-[#113e2e] text-white'
                      : 'bg-[#f4f7f5] text-slate-700 hover:bg-[#e6efe9]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Clean 4-Metric Summary Strip */}
      {summaryStats && (
        <section className="bg-white rounded-2xl border border-[#d6e5d8] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#eef4ee]">
          <div className="p-5">
            <span className="text-xs text-slate-500 block">Best Net Mandi</span>
            <p className="text-base font-bold text-[#113e2e] mt-1 truncate">
              {summaryStats.bestRow.mandi_name}
            </p>
            <span className="text-xs text-slate-600 tabular-nums">
              ₹{summaryStats.bestRow.netReturn.toLocaleString('en-IN')} / Qtl net
            </span>
          </div>

          <div className="p-5">
            <span className="text-xs text-slate-500 block">Price Range ({selectedCropName})</span>
            <p className="text-base font-bold text-slate-900 mt-1 tabular-nums">
              ₹{summaryStats.minRate.toLocaleString('en-IN')} – ₹
              {summaryStats.maxRate.toLocaleString('en-IN')}
            </p>
            <span className="text-xs text-slate-600">Across {enrichedNearestMandis.length} mandis</span>
          </div>

          <div className="p-5">
            <span className="text-xs text-slate-500 block">Closest Market</span>
            <p className="text-base font-bold text-slate-900 mt-1 tabular-nums truncate">
              {summaryStats.closestRow
                ? `${summaryStats.closestRow.distance_km!.toFixed(1)} km`
                : effectiveDistrictName || effectiveStateName || 'Regional'}
            </p>
            <span className="text-xs text-slate-600 truncate block">
              {summaryStats.closestRow
                ? summaryStats.closestRow.mandi_name
                : searchModeLabel}
            </span>
          </div>

          <div className="p-5">
            <span className="text-xs text-slate-500 block">Latest Market Date</span>
            <p className="text-base font-bold text-slate-900 mt-1 tabular-nums">
              {summaryStats.latestDate}
            </p>
            <span className="text-xs text-slate-600">
              {location.label || user?.location || searchModeLabel}
            </span>
          </div>
        </section>
      )}

      {/* Nearest Mandi Prices Table */}
      <section className="bg-white rounded-2xl border border-[#d6e5d8] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#eef4ee] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-serif font-bold text-lg text-[#113e2e]">
              Nearest Mandi Prices — {selectedCropName}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {searchModeLabel}
              {effectiveDistrictName || effectiveStateName
                ? ` · ${[effectiveDistrictName, effectiveStateName].filter(Boolean).join(', ')}`
                : ''}
              {!isUsingAccountUserId && ' · Sign in to use your farm coordinates'}
            </p>
          </div>
          {mandiMessage && !mandisNotFound && (
            <span className="text-xs text-slate-500">{mandiMessage}</span>
          )}
        </div>

        {mandisError && (
          <div
            role="alert"
            className="m-4 p-4 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3 text-xs text-red-700"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{mandisError}</span>
            </div>
            <button
              type="button"
              onClick={refetchMandis}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-200 font-semibold text-red-800 hover:bg-red-100/50 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div className="overflow-x-auto custom-scroll">
          <table className="w-full text-left border-collapse min-w-[760px]">
            <thead>
              <tr className="bg-[#f6faf7] text-slate-600 font-semibold text-xs border-b border-[#e5ebe7]">
                <th className="py-3 px-5">Mandi &amp; Location</th>
                <th className="py-3 px-4">Distance</th>
                <th className="py-3 px-4">Min – Max (₹)</th>
                <th className="py-3 px-4">Modal Price</th>
                <th className="py-3 px-4">Market Date</th>
                <th className="py-3 px-5 text-right">Net Return (after freight)</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-[#eef4ee] text-sm text-slate-700 transition-opacity ${
                mandisLoading && enrichedNearestMandis.length > 0 ? 'opacity-60' : ''
              }`}
            >
              {mandisLoading && enrichedNearestMandis.length === 0 ? (
                Array.from({ length: 5 }).map((_, idx) => (
                  <tr key={`skeleton-${idx}`} className="animate-pulse">
                    <td className="py-4 px-5">
                      <div className="h-3.5 w-48 bg-slate-200 rounded" />
                      <div className="h-2.5 w-28 bg-slate-100 rounded mt-2" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-3 w-14 bg-slate-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-3 w-24 bg-slate-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-3.5 w-20 bg-slate-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-3 w-20 bg-slate-200 rounded" />
                    </td>
                    <td className="py-4 px-5 text-right">
                      <div className="h-4 w-16 bg-slate-200 rounded ml-auto" />
                    </td>
                  </tr>
                ))
              ) : mandisNotFound || enrichedNearestMandis.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-6 text-center space-y-3">
                    <p className="text-sm font-semibold text-slate-800">
                      {mandiMessage || `No mandi prices found for ${selectedCropName}.`}
                    </p>
                    <p className="text-xs text-slate-500">
                      Select another crop above or reset location filters to view nearby markets.
                    </p>
                  </td>
                </tr>
              ) : (
                enrichedNearestMandis.map((item) => (
                  <tr
                    key={`${item.mandi_id}-${item.crop_id}`}
                    className={`hover:bg-[#f9fcf9] transition ${
                      item.isBestNet ? 'bg-[#f4faf6]' : ''
                    }`}
                  >
                    <td className="py-3.5 px-5">
                      <div className="font-semibold text-[#113e2e]">{item.mandi_name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setHasManualLocation(true);
                            if (item.state_id > 0) setSelectedStateId(item.state_id);
                            if (item.district_id > 0) setSelectedDistrictId(item.district_id);
                          }}
                          className="hover:text-[#113e2e] hover:underline cursor-pointer"
                        >
                          {item.district_name}
                        </button>
                        <span>, </span>
                        <button
                          type="button"
                          onClick={() => {
                            setHasManualLocation(true);
                            if (item.state_id > 0) setSelectedStateId(item.state_id);
                            setSelectedDistrictId(undefined);
                          }}
                          className="hover:text-[#113e2e] hover:underline cursor-pointer"
                        >
                          {item.state_name}
                        </button>
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">
                      {item.hasDistance
                        ? `${item.distance_km!.toFixed(1)} km`
                        : searchType === 'district'
                          ? 'In District'
                          : 'In State'}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      ₹{item.min_price.toLocaleString('en-IN')} – ₹
                      {item.max_price.toLocaleString('en-IN')}
                    </td>
                    <td className="py-3.5 px-4 font-bold text-slate-900 tabular-nums whitespace-nowrap">
                      <div>
                        ₹{item.modal_price.toLocaleString('en-IN')}/
                        {item.price_unit === 'Quintal' ? 'Qtl' : item.price_unit}
                      </div>
                      {(() => {
                        const cmp = compareByMandiId.get(item.mandi_id);
                        if (
                          !cmp ||
                          cmp.price_difference === null ||
                          cmp.price_trend === 'NO_PREVIOUS_DATA'
                        ) {
                          return null;
                        }
                        const diff = cmp.price_difference;
                        const pct = cmp.price_change_percentage ?? 0;
                        const isUp = cmp.price_trend === 'INCREASED' || diff > 0;
                        const isDown = cmp.price_trend === 'DECREASED' || diff < 0;
                        const basis = formatMandiCompareRefLabel(
                          cmp.market_date,
                          cmp.previous_market_date
                        );
                        return (
                          <div
                            className={`text-[11px] font-semibold mt-0.5 ${
                              isUp ? 'text-[#175638]' : isDown ? 'text-red-700' : 'text-slate-500'
                            }`}
                          >
                            {isUp ? '↑' : isDown ? '↓' : '⇄'}{' '}
                            {diff > 0 ? '+' : diff < 0 ? '-' : ''}₹
                            {Math.abs(diff).toLocaleString('en-IN')} (
                            {pct > 0 ? '+' : ''}
                            {pct.toFixed(2)}%) {basis}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {formatMandiMarketDate(item.market_date)}
                    </td>
                    <td className="py-3.5 px-5 text-right tabular-nums whitespace-nowrap">
                      <div
                        className={`font-serif font-bold text-base ${
                          item.isBestNet ? 'text-[#113e2e]' : 'text-slate-900'
                        }`}
                      >
                        ₹{item.netReturn.toLocaleString('en-IN')}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          item.isBestNet ? 'text-emerald-700' : 'text-slate-500'
                        }`}
                      >
                        {item.isBestNet
                          ? 'Best net return'
                          : item.hasDistance
                            ? `${item.netDiff.toLocaleString('en-IN')} vs best (₹${item.freightCost} freight)`
                            : `${item.netDiff.toLocaleString('en-IN')} vs best`}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Multi-Day Crop Price Comparison (POST /api/cropPrice/compare) */}
      <section className="bg-white rounded-2xl border border-[#d6e5d8] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#eef4ee] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-serif font-bold text-lg text-[#113e2e]">
              Price Movement &amp; Comparison — {selectedCropName}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare modal rates against previous market day ({compareDays}-day lookback window)
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {[2, 7, 14, 30].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setCompareDays(d)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer tabular-nums ${
                  compareDays === d
                    ? 'bg-[#113e2e] text-white'
                    : 'bg-[#f4f7f5] text-slate-700 hover:bg-[#e6efe9]'
                }`}
              >
                {d} Days
              </button>
            ))}
          </div>
        </div>

        {compareError && (
          <div
            role="alert"
            className="m-4 p-4 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3 text-xs text-red-700"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{compareError}</span>
            </div>
            <button
              type="button"
              onClick={refetchCompare}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-200 font-semibold text-red-800 hover:bg-red-100/50 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        <div className="overflow-x-auto custom-scroll">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="bg-[#f6faf7] text-slate-600 font-semibold text-xs border-b border-[#e5ebe7]">
                <th className="py-3 px-5">Mandi &amp; District</th>
                <th className="py-3 px-4">Previous Rate</th>
                <th className="py-3 px-4">Current Modal Rate</th>
                <th className="py-3 px-4">Min – Max (₹)</th>
                <th className="py-3 px-5 text-right">Price Change &amp; Trend</th>
              </tr>
            </thead>
            <tbody
              className={`divide-y divide-[#eef4ee] text-sm text-slate-700 transition-opacity ${
                compareLoading && priceComparisons.length > 0 ? 'opacity-60' : ''
              }`}
            >
              {compareLoading && priceComparisons.length === 0 ? (
                Array.from({ length: 3 }).map((_, idx) => (
                  <tr key={`cmp-skeleton-${idx}`} className="animate-pulse">
                    <td className="py-4 px-5">
                      <div className="h-3.5 w-44 bg-slate-200 rounded" />
                      <div className="h-2.5 w-28 bg-slate-100 rounded mt-2" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-3.5 w-20 bg-slate-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-3.5 w-20 bg-slate-200 rounded" />
                    </td>
                    <td className="py-4 px-4">
                      <div className="h-3 w-24 bg-slate-200 rounded" />
                    </td>
                    <td className="py-4 px-5 text-right">
                      <div className="h-4 w-24 bg-slate-200 rounded ml-auto" />
                    </td>
                  </tr>
                ))
              ) : priceComparisons.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 px-6 text-center text-xs text-slate-500">
                    {compareInfoMessage ||
                      `No ${compareDays}-day price comparison data available for ${selectedCropName}.`}
                  </td>
                </tr>
              ) : (
                priceComparisons.map((cmp) => {
                  const hasPrev =
                    cmp.previous_modal_price !== null &&
                    cmp.price_difference !== null &&
                    cmp.price_trend !== 'NO_PREVIOUS_DATA';
                  const diff = cmp.price_difference ?? 0;
                  const pct = cmp.price_change_percentage ?? 0;
                  const isUp = hasPrev && (cmp.price_trend === 'INCREASED' || diff > 0);
                  const isDown = hasPrev && (cmp.price_trend === 'DECREASED' || diff < 0);
                  const unitLabel = cmp.price_unit === 'Quintal' ? 'Qtl' : cmp.price_unit || 'Qtl';
                  return (
                    <tr
                      key={`cmp-${cmp.mandi_id}-${cmp.crop_id}-${cmp.market_date}`}
                      className="hover:bg-[#f9fcf9] transition"
                    >
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#113e2e]">{cmp.mandi_name}</div>
                        <div className="text-xs text-slate-500 mt-0.5">
                          {[
                            cmp.district_name,
                            cmp.state_name,
                            cmp.variety
                              ? `${cmp.variety}${cmp.grade ? ` (${cmp.grade})` : ''}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(', ')}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 tabular-nums whitespace-nowrap">
                        {cmp.previous_modal_price !== null ? (
                          <>
                            <div className="font-semibold text-slate-700">
                              ₹{cmp.previous_modal_price.toLocaleString('en-IN')}/{unitLabel}
                            </div>
                            <div className="text-[11px] text-slate-500">
                              {cmp.previous_market_date
                                ? formatMandiMarketDate(cmp.previous_market_date)
                                : 'Previous day'}
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">No prior quote</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 tabular-nums whitespace-nowrap">
                        <div className="font-bold text-[#113e2e]">
                          ₹{cmp.modal_price.toLocaleString('en-IN')}/{unitLabel}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatMandiMarketDate(cmp.market_date)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                        ₹{cmp.min_price.toLocaleString('en-IN')} – ₹
                        {cmp.max_price.toLocaleString('en-IN')}
                      </td>
                      <td className="py-3.5 px-5 text-right tabular-nums whitespace-nowrap">
                        {hasPrev ? (
                          <>
                            <div
                              className={`inline-flex items-center gap-1 font-bold text-sm ${
                                isUp ? 'text-[#175638]' : isDown ? 'text-red-700' : 'text-slate-600'
                              }`}
                            >
                              {isUp ? (
                                <ArrowUpRight className="w-4 h-4 shrink-0" />
                              ) : isDown ? (
                                <ArrowDownRight className="w-4 h-4 shrink-0" />
                              ) : (
                                <Minus className="w-4 h-4 shrink-0" />
                              )}
                              <span>
                                {diff > 0 ? '+' : diff < 0 ? '-' : ''}₹
                                {Math.abs(diff).toLocaleString('en-IN')}
                              </span>
                              <span className="text-xs font-semibold">
                                ({pct > 0 ? '+' : ''}
                                {pct.toFixed(2)}%)
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 capitalize">
                              {cmp.price_trend.replace(/_/g, ' ').toLowerCase()}
                            </div>
                          </>
                        ) : (
                          <span className="text-xs text-slate-400">First quote in window</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Aggregated Market Price Forecast (POST /ai/api/v1/market/forecast/predict-aggregated) */}
      <section className="bg-white rounded-2xl border border-[#d6e5d8] overflow-hidden">
        <div className="px-6 py-4 border-b border-[#eef4ee] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#113e2e] shrink-0" />
              <h2 className="font-serif font-bold text-lg text-[#113e2e]">
                Price Forecast — {selectedCropName}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Projected mandi price trend over the next {forecastDays} days
              {activeForecastMandi ? ` for ${activeForecastMandi.mandi_name}` : ''}
              {activeForecastMandi?.isFallback
                ? ` (${[activeForecastMandi.district_name, activeForecastMandi.state_name]
                    .filter(Boolean)
                    .join(', ')} — nearest active market with quotes)`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {forecastMandiOptions.length > 0 && (
              <select
                aria-label="Select mandi for price forecast"
                value={effectiveForecastMandiId || ''}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val > 0) {
                    hasManualForecastMandiRef.current = true;
                    setSelectedForecastMandiId(val);
                  }
                }}
                className="h-9 px-3 rounded-lg border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer max-w-[220px]"
              >
                {forecastMandiOptions.map((m) => (
                  <option key={`fc-opt-${m.mandi_id}`} value={m.mandi_id}>
                    {m.mandi_name}
                    {m.district_name ? ` (${m.district_name})` : ''}
                  </option>
                ))}
              </select>
            )}

            <div className="flex items-center gap-1.5">
              {[7, 14, 30].map((d) => (
                <button
                  key={`fc-days-${d}`}
                  type="button"
                  onClick={() => setForecastDays(d)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer tabular-nums ${
                    forecastDays === d
                      ? 'bg-[#113e2e] text-white'
                      : 'bg-[#f4f7f5] text-slate-700 hover:bg-[#e6efe9]'
                  }`}
                >
                  {d} Days
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={refetchForecast}
              disabled={forecastLoading || effectiveForecastMandiId <= 0}
              className="h-9 px-3 rounded-lg border border-[#d6e5d8] bg-[#f8faf7] hover:bg-[#edf5ef] text-xs font-semibold text-[#113e2e] inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${forecastLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {forecastError && (
          <div
            role="alert"
            className="m-4 p-4 rounded-xl bg-red-50 border border-red-200 flex flex-wrap items-center justify-between gap-3 text-xs text-red-700"
          >
            <div className="flex items-center gap-2 font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{forecastError}</span>
            </div>
            <button
              type="button"
              onClick={refetchForecast}
              className="px-3 py-1.5 rounded-lg bg-white border border-red-200 font-semibold text-red-800 hover:bg-red-100/50 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {effectiveForecastMandiId <= 0 ? (
          fallbackMandisLoading || waitingForLocalMandis ? (
            <div className="p-5 space-y-3 animate-pulse">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={`fc-find-skel-${idx}`} className="flex items-center justify-between gap-4">
                  <div className="h-3.5 w-32 bg-slate-200 rounded" />
                  <div className="h-3.5 w-24 bg-slate-200 rounded" />
                  <div className="h-3.5 w-20 bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 px-6 text-center text-xs text-slate-500">
              No active mandis with price data found for {selectedCropName} right now.
            </div>
          )
        ) : forecastLoading && forecastPredictions.length === 0 ? (
          <div className="p-5 space-y-3 animate-pulse">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={`fc-skel-${idx}`} className="flex items-center justify-between gap-4">
                <div className="h-3.5 w-28 bg-slate-200 rounded" />
                <div className="h-3.5 w-24 bg-slate-200 rounded" />
                <div className="h-3.5 w-20 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
        ) : forecastPredictions.length === 0 ? (
          <div className="py-8 px-6 text-center space-y-1.5">
            <p className="text-sm font-semibold text-slate-800">
              {forecastMessage || 'No historical aggregated price data found.'}
            </p>
            <p className="text-xs text-slate-500">
              {forecastStatus === 'no_data'
                ? 'Try selecting another mandi or check back once more daily market quotes are recorded.'
                : forecastStatus === 'stale_history'
                  ? 'Recent market prices for this mandi are outdated. Select another mandi to view an active forecast.'
                  : `No ${forecastDays}-day forecast is available for ${selectedCropName} right now.`}
            </p>
          </div>
        ) : (
          <>
            {(forecastData?.advisory_eligible === false ||
              forecastData?.advisory_recommendation === 'suppress') && (
              <div className="px-5 py-2.5 bg-amber-50/90 border-b border-amber-200 flex items-center gap-2 text-xs text-amber-900">
                <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
                <span>
                  Low-confidence forecast — shown for reference only. Confirm with local mandi rates before selling.
                </span>
              </div>
            )}

            {/* Forecast Summary Strip */}
            {forecastSummary && (
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#eef4ee] border-b border-[#eef4ee] bg-[#fafcfa]">
                <div className="px-5 py-3.5">
                  <span className="text-[11px] font-medium text-slate-500 block">
                    Latest Actual Modal
                  </span>
                  <p className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                    {forecastBaseModal > 0
                      ? `₹${formatForecastPrice(forecastBaseModal)} / ${forecastUnitLabel}`
                      : '—'}
                  </p>
                  <span className="text-[11px] text-slate-500">
                    {forecastData?.latest_market_date
                      ? formatMandiMarketDate(forecastData.latest_market_date)
                      : activeForecastMandi?.mandi_name || 'Current quote'}
                  </span>
                </div>

                <div className="px-5 py-3.5">
                  <span className="text-[11px] font-medium text-slate-500 block">
                    {forecastSummary.isFlat
                      ? `Projected (${forecastDays}d flat)`
                      : `Projected Range (${forecastDays}d)`}
                  </span>
                  <p className="text-sm font-bold text-[#113e2e] mt-0.5 tabular-nums">
                    {forecastSummary.isFlat
                      ? `₹${formatForecastPrice(forecastSummary.firstP)} / ${forecastUnitLabel}`
                      : `₹${formatForecastPrice(forecastSummary.minP)} – ₹${formatForecastPrice(
                          forecastSummary.maxP
                        )}`}
                  </p>
                  {forecastSummary.delta !== null && forecastSummary.deltaPct !== null ? (
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        forecastSummary.delta > 0.005
                          ? 'text-[#175638]'
                          : forecastSummary.delta < -0.005
                            ? 'text-red-700'
                            : 'text-slate-500'
                      }`}
                    >
                      {forecastSummary.delta > 0 ? '+' : forecastSummary.delta < 0 ? '-' : ''}₹
                      {formatForecastPrice(Math.abs(forecastSummary.delta))} (
                      {forecastSummary.deltaPct > 0 ? '+' : ''}
                      {forecastSummary.deltaPct.toFixed(2)}%) vs latest
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      {forecastSummary.isFlat ? 'Steady expected rate' : `Avg ₹${formatForecastPrice(forecastSummary.avgP)}`}
                    </span>
                  )}
                </div>

                <div className="px-5 py-3.5">
                  <span className="text-[11px] font-medium text-slate-500 block">Confidence</span>
                  {(() => {
                    const conf = formatConfidenceDisplay(
                      forecastData?.confidence ?? forecastPredictions[0]?.confidence
                    );
                    return (
                      <p className={`text-sm font-bold mt-0.5 ${conf?.tone || 'text-slate-900'}`}>
                        {conf ? conf.label : 'Standard'}
                      </p>
                    );
                  })()}
                  <span className="text-[11px] text-slate-500">
                    {forecastData?.advisory_eligible === false
                      ? 'Reference only'
                      : forecastData?.advisory_recommendation === 'present'
                        ? 'Eligible for advisory'
                        : 'Aggregated trend'}
                  </span>
                </div>

                <div className="px-5 py-3.5">
                  <span className="text-[11px] font-medium text-slate-500 block">
                    Model &amp; Accuracy
                  </span>
                  <p className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                    {typeof forecastData?.wape === 'number'
                      ? `±${forecastData.wape.toFixed(1)}% error`
                      : forecastData?.model || '—'}
                  </p>
                  <span className="text-[11px] text-slate-500 tabular-nums">
                    {[
                      typeof forecastData?.history_count === 'number'
                        ? `${forecastData.history_count} days`
                        : null,
                      typeof forecastData?.mae === 'number'
                        ? `MAE ₹${Math.round(forecastData.mae).toLocaleString('en-IN')}`
                        : null,
                      forecastData?.model || null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'Historical backtest'}
                  </span>
                </div>
              </div>
            )}

            <div className="overflow-x-auto custom-scroll">
              <table className="w-full text-left border-collapse min-w-[600px]">
                <thead>
                  <tr className="bg-[#f6faf7] text-slate-600 font-semibold text-xs border-b border-[#e5ebe7]">
                    <th className="py-3 px-5">Forecast Date</th>
                    <th className="py-3 px-4">Predicted Price</th>
                    {forecastHasRange && <th className="py-3 px-4">Expected Range</th>}
                    <th className="py-3 px-4">vs Latest Actual</th>
                    {forecastHasConfidence && (
                      <th className="py-3 px-5 text-right">Confidence</th>
                    )}
                  </tr>
                </thead>
                <tbody
                  className={`divide-y divide-[#eef4ee] text-sm text-slate-700 transition-opacity ${
                    forecastLoading ? 'opacity-60' : ''
                  }`}
                >
                  {forecastPredictions.map((pred, idx) => {
                    const hasDelta = forecastBaseModal > 0;
                    const delta = hasDelta ? pred.predicted_price - forecastBaseModal : 0;
                    const deltaPct = hasDelta ? (delta / forecastBaseModal) * 100 : 0;
                    const isUp = hasDelta && delta > 0.005;
                    const isDown = hasDelta && delta < -0.005;
                    const hasLower =
                      typeof pred.lower_bound === 'number' && Number.isFinite(pred.lower_bound);
                    const hasUpper =
                      typeof pred.upper_bound === 'number' && Number.isFinite(pred.upper_bound);
                    const confInfo = formatConfidenceDisplay(pred.confidence);

                    return (
                      <tr
                        key={`fc-row-${pred.date}-${idx}`}
                        className="hover:bg-[#f9fcf9] transition"
                      >
                        <td className="py-3 px-5 text-xs font-medium text-slate-700 tabular-nums whitespace-nowrap">
                          <span>{formatMandiMarketDate(pred.date)}</span>
                          {typeof pred.forecast_step === 'number' && (
                            <span className="ml-2 text-[11px] text-slate-400">
                              Day {pred.forecast_step}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-[#113e2e] tabular-nums whitespace-nowrap">
                          ₹{formatForecastPrice(pred.predicted_price)}/{forecastUnitLabel}
                        </td>
                        {forecastHasRange && (
                          <td className="py-3 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                            {hasLower && hasUpper
                              ? `₹${formatForecastPrice(pred.lower_bound!)} – ₹${formatForecastPrice(
                                  pred.upper_bound!
                                )}`
                              : hasLower
                                ? `From ₹${formatForecastPrice(pred.lower_bound!)}`
                                : hasUpper
                                  ? `Up to ₹${formatForecastPrice(pred.upper_bound!)}`
                                  : '—'}
                          </td>
                        )}
                        <td className="py-3 px-4 text-xs font-semibold tabular-nums whitespace-nowrap">
                          {hasDelta ? (
                            <span
                              className={`inline-flex items-center gap-1 ${
                                isUp ? 'text-[#175638]' : isDown ? 'text-red-700' : 'text-slate-500'
                              }`}
                            >
                              {isUp ? (
                                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                              ) : isDown ? (
                                <ArrowDownRight className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Minus className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {delta > 0 ? '+' : delta < 0 ? '-' : ''}₹
                                {formatForecastPrice(Math.abs(delta))} (
                                {deltaPct > 0 ? '+' : ''}
                                {deltaPct.toFixed(2)}%)
                              </span>
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        {forecastHasConfidence && (
                          <td className="py-3 px-5 text-right text-xs font-semibold whitespace-nowrap">
                            {confInfo ? (
                              <span className={confInfo.tone}>{confInfo.label}</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {forecastData && (forecastData.source_record_count || forecastData.evaluation_points) && (
              <div className="px-5 py-2.5 border-t border-[#eef4ee] bg-[#fafcfa] text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                <span>
                  {forecastData.crop_name && forecastData.mandi_name
                    ? `${forecastData.crop_name} at ${forecastData.mandi_name}`
                    : ''}
                  {forecastData.source_record_count
                    ? ` · Based on ${forecastData.source_record_count.toLocaleString('en-IN')} market records`
                    : ''}
                </span>
                {typeof forecastData.evaluation_points === 'number' &&
                  typeof forecastData.validation_origins === 'number' && (
                    <span className="tabular-nums">
                      Validated on {forecastData.evaluation_points} points across{' '}
                      {forecastData.validation_origins} origins
                    </span>
                  )}
              </div>
            )}
          </>
        )}
      </section>

      {/* AI Selling Guidance Card */}
      <section className="bg-[#f2f8f4] rounded-2xl p-4 sm:p-5 border border-[#cbe2d1] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-serif font-bold text-base text-[#113e2e]">
            Need selling guidance for {selectedCropName}?
          </h3>
          <p className="text-xs text-slate-600">
            Ask SiraHub AI when to sell or hold {selectedCropName} based on live mandi rates and transport net returns.
          </p>
        </div>
        <button
          type="button"
          onClick={triggerAi}
          className="h-10 px-5 rounded-xl bg-[#113e2e] hover:bg-[#0c2a1f] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Sparkles className="w-4 h-4 text-[#e5b54f]" />
          <span>Ask Dost AI</span>
        </button>
      </section>
    </div>
  );
};
