/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActiveTab,
  LocationDistrictItem,
  LocationStateItem,
  NearestMandiRecord,
  NearestMandisSearchType,
} from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { setActiveTab as setActiveTabAction } from '../../../app/store/uiSlice';
import {
  decodeJwtPayload,
  fetchCropList,
  resolveNumericUserId,
  selectAuthToken,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
} from '../../auth';
import { selectWeatherUi } from '../../weather';
import { fetchNearestMandisApi } from '../services/mandiApi';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import {
  AlertCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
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
  const { location } = useAppSelector(selectWeatherUi);

  const triggerAi = onOpenDostAi || onOpenAiChat || (() => {});
  const navigate =
    setActiveTab || onNavigateTab || ((tab: ActiveTab) => dispatch(setActiveTabAction(tab)));

  useEffect(() => {
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
  }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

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

  const cropOptions = useMemo(() => {
    const base = [...crops];
    if (user?.cropId && !base.some((c) => c.id === user.cropId)) {
      base.unshift({ id: user.cropId, label: user.primaryCrop || `Crop #${user.cropId}` });
    }
    return base;
  }, [crops, user?.cropId, user?.primaryCrop]);

  const quickCrops = useMemo(() => {
    if (cropOptions.length === 0) return [];
    const list = [...cropOptions];
    if (user?.cropId) {
      const idx = list.findIndex((c) => c.id === user.cropId);
      if (idx > 0) {
        const [owned] = list.splice(idx, 1);
        list.unshift(owned);
      }
    }
    return list.slice(0, 6);
  }, [cropOptions, user?.cropId]);

  const [selectedCropId, setSelectedCropId] = useState<number>(() =>
    user?.cropId && user.cropId > 0 ? user.cropId : 0
  );
  const hasManualCropSelectionRef = useRef(false);

  const [statesList, setStatesList] = useState<LocationStateItem[]>([]);
  const [statesLoading, setStatesLoading] = useState(false);
  const [districtsList, setDistrictsList] = useState<LocationDistrictItem[]>([]);
  const [districtsLoading, setDistrictsLoading] = useState(false);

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
    if (user?.cropId && user.cropId > 0) {
      setSelectedCropId(user.cropId);
    } else if (cropOptions.length > 0 && selectedCropId <= 0) {
      setSelectedCropId(cropOptions[0].id);
    }
  }, [cropOptions, selectedCropId, user?.cropId]);

  // Fetch live States from location API
  useEffect(() => {
    const controller = new AbortController();
    setStatesLoading(true);
    fetchStateListApi(1, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setStatesList(list);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatesList([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setStatesLoading(false);
      });
    return () => controller.abort();
  }, []);

  // Resolve weather/user default stateId automatically when not manually overridden
  const resolvedDefaultStateId = useMemo(() => {
    if (location.stateId && location.stateId > 0) return location.stateId;
    if (!location.state && user?.stateId && user.stateId > 0) return user.stateId;
    if (!userDefaultStateName || statesList.length === 0) return undefined;
    return matchLocationByName(statesList, userDefaultStateName)?.id;
  }, [location.state, location.stateId, statesList, user?.stateId, userDefaultStateName]);

  const effectiveStateId = hasManualLocation ? selectedStateId : resolvedDefaultStateId;

  // Fetch live Districts whenever effectiveStateId changes
  useEffect(() => {
    if (!effectiveStateId || effectiveStateId <= 0) {
      setDistrictsList([]);
      return;
    }
    const controller = new AbortController();
    setDistrictsLoading(true);
    fetchDistrictListApi(effectiveStateId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setDistrictsList(list);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDistrictsList([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDistrictsLoading(false);
      });
    return () => controller.abort();
  }, [effectiveStateId]);

  const resolvedDefaultDistrictId = useMemo(() => {
    if (location.districtId && location.districtId > 0) return location.districtId;
    if (!location.district && user?.districtId && user.districtId > 0) return user.districtId;
    if (!userDefaultDistrictName || districtsList.length === 0) return undefined;
    return matchLocationByName(districtsList, userDefaultDistrictName)?.id;
  }, [districtsList, location.district, location.districtId, user?.districtId, userDefaultDistrictName]);

  const effectiveDistrictId = hasManualLocation ? selectedDistrictId : resolvedDefaultDistrictId;

  useEffect(() => {
    if (!hasManualLocation) {
      setSelectedStateId(resolvedDefaultStateId);
      setSelectedDistrictId(resolvedDefaultDistrictId);
    }
  }, [hasManualLocation, resolvedDefaultDistrictId, resolvedDefaultStateId]);

  const [nearestMandis, setNearestMandis] = useState<NearestMandiRecord[]>([]);
  const [searchType, setSearchType] = useState<NearestMandisSearchType>('nearest');
  const [mandiMessage, setMandiMessage] = useState<string>('');
  const [mandisLoading, setMandisLoading] = useState<boolean>(false);
  const [mandisError, setMandisError] = useState<string | null>(null);
  const [mandisNotFound, setMandisNotFound] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);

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

  useEffect(() => {
    if (!selectedCropId || selectedCropId <= 0) {
      return;
    }
    const controller = new AbortController();
    setMandisLoading(true);
    setMandisError(null);
    setMandisNotFound(false);

    fetchNearestMandisApi(
      {
        userId: mandiUserId,
        cropId: selectedCropId,
        ...(effectiveStateId ? { stateId: effectiveStateId } : {}),
        ...(effectiveDistrictId ? { districtId: effectiveDistrictId } : {}),
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        if (!res.success || res.data.length === 0) {
          setNearestMandis([]);
          setSearchType(res.searchType || 'nearest');
          setMandiMessage(res.message);
          setMandisNotFound(true);
          return;
        }

        setNearestMandis(res.data);
        setSearchType(res.searchType);
        setMandiMessage(res.message);
        setMandisNotFound(false);
      })
      .catch((err) => {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        setNearestMandis([]);
        setMandisError(
          err instanceof Error && err.message ? err.message : 'Unable to load nearest mandis.'
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMandisLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [
    effectiveDistrictId,
    effectiveStateId,
    mandiUserId,
    refreshTick,
    selectedCropId,
  ]);

  const selectedCropName = useMemo(() => {
    return (
      nearestMandis[0]?.crop_name ||
      cropOptions.find((c) => c.id === selectedCropId)?.label ||
      (selectedCropId === user?.cropId ? user?.primaryCrop : undefined) ||
      'Selected Crop'
    );
  }, [cropOptions, nearestMandis, selectedCropId, user?.cropId, user?.primaryCrop]);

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
    <div className="space-y-6 animate-in fade-in duration-300">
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
      <section className="bg-white rounded-2xl p-6 border border-[#d6e5d8] space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="space-y-1 max-w-2xl">
            <h1 className="font-serif text-2xl font-bold text-[#113e2e] tracking-tight">
              {t('mandi.title')}
            </h1>
            <p className="text-sm text-slate-600">
              Compare live crop prices across your nearest mandis, adjusted for road freight (₹
              {FREIGHT_COST_PER_KM_QTL}/km per quintal).
            </p>
          </div>

          <button
            type="button"
            onClick={() => setRefreshTick((n) => n + 1)}
            disabled={mandisLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#d6e5d8] bg-[#f8faf7] hover:bg-[#edf5ef] text-xs font-semibold text-[#113e2e] transition cursor-pointer disabled:opacity-60 self-start shrink-0 whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${mandisLoading ? 'animate-spin' : ''}`} />
            <span>{mandisLoading ? 'Refreshing...' : 'Refresh Prices'}</span>
          </button>
        </div>

        {/* Simple 3-Field Filter Form */}
        <div className="pt-4 border-t border-[#eef4ee] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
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
              const isOwned = Boolean(isUsingAccountUserId && user?.cropId === item.id);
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
              onClick={() => setRefreshTick((n) => n + 1)}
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
                      ₹{item.modal_price.toLocaleString('en-IN')}/
                      {item.price_unit === 'Quintal' ? 'Qtl' : item.price_unit}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums whitespace-nowrap">
                      {item.market_date || '—'}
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

      {/* AI Selling Guidance Card */}
      <section className="bg-[#f2f8f4] rounded-2xl p-6 border border-[#cbe2d1] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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
