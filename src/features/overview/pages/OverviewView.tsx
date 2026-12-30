/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveTab } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { setAddFarmModalOpen } from '../../../app/store/uiSlice';
import {
  computeFarmHoldingSync,
  decodeJwtPayload,
  fetchCropList,
  formatHoldingNumericString,
  getExistingFarmerCrops,
  openAuthModal,
  resolveNumericUserId,
  resolvePrimaryCropId,
  selectAuthToken,
  selectAuthUser,
  selectCropOptionsUi,
  selectFarmsUi,
  selectIsAuthenticated,
  selectProfileUi,
} from '../../auth';
import {
  CropCatalogSection,
  CropRecommendationsSection,
  buildDefaultCropRecommendInput,
  useCropRecommendations,
} from '../../crops';
import { useNearestMandis } from '../../market/hooks/useNearestMandis';
import { useCropPriceCompare } from '../../market/hooks/useCropPriceCompare';
import {
  buildChronologicalSprayWindow,
  degreesToCompass,
  describeWmoCode,
  fetchWeatherBundle,
  formatCoords,
  formatForecastDate,
  formatIsoTimeShort,
  openLocationModal,
  resolveProfileImdIds,
  selectWeatherAdvisoryUi,
  selectWeatherUi,
} from '../../weather';
import { useWeatherAdvisorySync } from '../../weather/hooks/useWeatherAdvisorySync';
import { useResolvedLocationIds } from '../../../shared/hooks/useResolvedLocationIds';
import {
  formatFarmHoldingAcres,
  formatFullDisplayDate,
  formatMandiCompareRefLabel,
  formatMandiMarketDate,
  formatMandiUpdatedRelative,
  getCurrentAgriSeason,
  getGreetingEmoji,
  getGreetingKey,
  useLiveNow,
} from '../../../shared/utils/dateTime';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CloudRain,
  CloudSun,
  LogIn,
  MapPin,
  Plus,
  RefreshCw,
  Sparkles,
  Sprout,
  Thermometer,
  TrendingUp,
  UserCog,
  Wind,
} from 'lucide-react';

interface OverviewViewProps {
  setActiveTab?: (tab: ActiveTab) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  onOpenScanModal?: () => void;
  onOpenScanCrop?: () => void;
  onOpenAiChat?: () => void;
  onOpenDostAi?: () => void;
  onOpenReportOutbreak?: () => void;
}

const OverviewNextRainfallKpi = memo<{ onOpenWeather: () => void }>(({ onOpenWeather }) => {
  const { forecast, loading, location } = useAppSelector(selectWeatherUi);

  const rainSummary = useMemo(() => {
    if (forecast.length === 0) {
      return {
        value: loading ? '-- mm' : '0 mm',
        status: loading ? 'Syncing' : 'No Data',
        statusClass: 'text-slate-500',
        subtext: location.label,
      };
    }

    const rainyIdx = forecast.findIndex(
      (d) => d.precipitation_sum > 0.2 || d.precipitation_probability_max >= 40
    );

    if (rainyIdx === -1) {
      return {
        value: `${forecast[0].precipitation_sum} mm`,
        status: 'Dry Outlook',
        statusClass: 'text-[#175638]',
        subtext: 'No major rain in next 7 days',
      };
    }

    const target = forecast[rainyIdx];
    const sub =
      rainyIdx === 0
        ? `Today (${target.precipitation_probability_max}% prob)`
        : rainyIdx === 1
          ? `Expected tomorrow (${target.precipitation_probability_max}% prob)`
          : `Expected in ${rainyIdx} days (${target.precipitation_probability_max}% prob)`;

    return {
      value: `${Math.round(target.precipitation_sum * 10) / 10} mm`,
      status: `${target.precipitation_probability_max}% chance`,
      statusClass: 'text-blue-700',
      subtext: sub,
    };
  }, [forecast, loading, location.label]);

  return (
    <button
      type="button"
      onClick={onOpenWeather}
      className="bg-white p-4 rounded-2xl border border-[#e5ebe7] shadow-xs flex flex-col justify-between text-left hover:border-emerald-300 transition cursor-pointer"
    >
      <div className="flex items-center justify-between w-full gap-2">
        <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
          <CloudRain className="w-4 h-4" />
        </div>
        <span className={`text-[11px] font-semibold ${rainSummary.statusClass}`}>
          {rainSummary.status}
        </span>
      </div>
      <div className="mt-3 w-full">
        <span className="text-xs text-slate-500">Next rainfall</span>
        <div
          className="text-2xl font-bold text-slate-900 mt-0.5 tabular-nums notranslate"
          translate="no"
        >
          {rainSummary.value}
        </div>
        <span className="text-[11px] text-slate-500 mt-0.5 block truncate">
          {rainSummary.subtext}
        </span>
      </div>
    </button>
  );
});

const OverviewWeatherSection = memo<{ onOpenWeather: () => void }>(({ onOpenWeather }) => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { location, meta, current, forecast, hourly, loading, error } =
    useAppSelector(selectWeatherUi);

  const rawUserId =
    isAuthenticated && user
      ? (user.rawId || user.id.replace(/^farmer-/, '')).trim() || undefined
      : undefined;

  const wmo = useMemo(
    () => (current ? describeWmoCode(current.weather_code, current.is_day) : describeWmoCode(0, 1)),
    [current]
  );

  const insights = useMemo(() => {
    const todayForecast = forecast[0];
    const { optimalSlots, daylightCount } = buildChronologicalSprayWindow(hourly);

    let sprayWindowLabel = 'Limited Today';
    let sprayStatus = 'Caution';
    let sprayNote = 'Monitor wind speed before spraying.';

    if (optimalSlots.length >= 2) {
      const start = formatIsoTimeShort(optimalSlots[0].time);
      const end = formatIsoTimeShort(optimalSlots[optimalSlots.length - 1].time);
      sprayWindowLabel = `${start} – ${end}`;
      sprayStatus = 'Open Today';
      sprayNote = `Calm wind (${Math.min(...optimalSlots.map((s) => s.wind_speed_10m))}–${Math.max(
        ...optimalSlots.map((s) => s.wind_speed_10m)
      )} km/h) with minimal drift risk.`;
    } else if (daylightCount > 0 && optimalSlots.length === 1) {
      sprayWindowLabel = `Around ${formatIsoTimeShort(optimalSlots[0].time)}`;
      sprayStatus = 'Narrow';
    }

    const nextRainIdx = forecast.findIndex(
      (d) => d.precipitation_sum >= 1 || d.precipitation_probability_max >= 45
    );
    const nextRainSummary =
      nextRainIdx === -1
        ? 'No significant rain forecast over the next 7 days.'
        : `Rain likely ${formatForecastDate(forecast[nextRainIdx].date, nextRainIdx).day} (${
            forecast[nextRainIdx].precipitation_probability_max
          }% · ${forecast[nextRainIdx].precipitation_sum} mm).`;

    return {
      todayProb: todayForecast?.precipitation_probability_max ?? 0,
      sprayWindowLabel,
      sprayStatus,
      sprayNote,
      nextRainSummary,
    };
  }, [forecast, hourly]);

  const handleRefresh = () => {
    const { stationId } = resolveProfileImdIds(location, isAuthenticated ? user : null);
    dispatch(
      fetchWeatherBundle({
        userId: rawUserId,
        latitude: location.latitude,
        longitude: location.longitude,
        stationId,
        force: true,
      })
    );
  };

  return (
    <section
      id="overview-weather"
      className="scroll-mt-24 bg-white rounded-2xl p-4 sm:p-5 border border-[#e5ebe7] shadow-xs space-y-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-gray-100 pb-3.5">
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined notranslate text-[28px]" translate="no">
              {wmo.icon}
            </span>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="font-semibold text-[#175638]">Live Ag-Weather Center</span>
              {meta && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="notranslate" translate="no">
                    {meta.timezone_abbreviation} · Elev {meta.elevation}m
                  </span>
                </>
              )}
              {loading && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#175638] font-semibold">Syncing...</span>
                </>
              )}
            </div>
            <h2 className="text-xl font-bold font-serif text-[#14382d] mt-1">
              Weekly Agricultural Weather Intelligence
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 font-semibold text-[#113E2E]">
                <MapPin className="w-3.5 h-3.5 text-[#175638]" />
                <span>{t('weather.showingWeatherFor')}:</span>
                <strong key={location.label}>{location.label}</strong>
              </span>
              <span
                className="text-[11px] font-mono text-slate-500 tabular-nums notranslate"
                translate="no"
              >
                ({formatCoords(location.latitude, location.longitude)})
              </span>
              <button
                type="button"
                onClick={() => dispatch(openLocationModal())}
                className="px-2.5 py-0.5 rounded-lg bg-[#f0f7f2] hover:bg-[#e1efe6] border border-[#cbe1d2] text-[11px] font-bold text-[#113e2e] transition cursor-pointer"
              >
                {t('weather.changeLocation')}
              </button>
              <button
                type="button"
                onClick={handleRefresh}
                disabled={loading}
                aria-label="Refresh weather data"
                className="p-1 rounded-lg bg-[#f8faf7] hover:bg-[#e1efe6] border border-[#e5ebe7] text-[#113e2e] transition cursor-pointer disabled:opacity-60"
                title="Refresh weather"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 bg-[#f4faf6] border border-[#d6e7da] px-4 py-3 rounded-2xl">
          <div className="flex items-center gap-2.5">
            <span
              className="text-3xl font-extrabold text-[#14382d] tabular-nums notranslate"
              translate="no"
            >
              {current ? `${Math.round(current.temperature_2m * 10) / 10}°C` : '--°C'}
            </span>
            <div className="text-left leading-tight">
              <span className="text-xs font-semibold text-slate-800 block">{wmo.label}</span>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {current ? `Feels like ${Math.round(current.apparent_temperature)}°C` : 'Loading...'}
              </span>
            </div>
          </div>
          <div className="h-8 w-[1px] bg-[#cfe2d4] hidden sm:block" />
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
            <div>
              <span className="text-slate-500 block text-[10px]">Humidity</span>
              <span className="font-bold text-slate-800 tabular-nums notranslate" translate="no">
                {current ? `${current.relative_humidity_2m}%` : '--'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px]">Wind Speed</span>
              <span className="font-bold text-slate-800 tabular-nums notranslate" translate="no">
                {current
                  ? `${current.wind_speed_10m} km/h ${degreesToCompass(current.wind_direction_10m)}`
                  : '--'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px]">Rain Prob.</span>
              <span className="font-bold text-blue-700 tabular-nums notranslate" translate="no">
                {forecast.length > 0 ? `${insights.todayProb}%` : '--'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px]">Cloud Cover</span>
              <span className="font-bold text-amber-700 tabular-nums notranslate" translate="no">
                {current ? `${current.cloud_cover}%` : '--'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {error && !loading && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex flex-wrap items-center justify-between gap-2"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={handleRefresh}
            className="px-3 py-1 rounded-lg bg-white border border-red-200 font-bold text-red-800 hover:bg-red-100 transition cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Dynamic Spray Window Bar */}
      <div className="p-4 rounded-xl bg-[#fbf8ee] border border-[#ebdcad] flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-amber-950">
            Spray Window &amp; Field Suitability ({insights.sprayStatus})
          </div>
          <p className="text-xs text-amber-900/90 mt-0.5">
            <strong className="notranslate" translate="no">
              {insights.sprayWindowLabel}
            </strong>{' '}
            · {insights.sprayNote} {insights.nextRainSummary}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenWeather}
          className="px-3.5 py-2 rounded-lg bg-white border border-amber-300 text-amber-950 text-xs font-semibold hover:bg-amber-50 self-start md:self-auto shrink-0 cursor-pointer"
        >
          Detailed Spray Guide
        </button>
      </div>

      {/* 7-Day Live Forecast Strip */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h3 className="text-xs font-bold text-slate-900">
            7-Day Agricultural Forecast &amp; Field Suitability
          </h3>
          <span className="text-[11px] font-semibold text-[#175638]">
            {insights.nextRainSummary}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {forecast.length > 0
            ? forecast.slice(0, 7).map((item, idx) => {
                const { day, date } = formatForecastDate(item.date, idx);
                const dayWmo = describeWmoCode(item.weather_code, 1);
                const isToday = idx === 0;
                const highRain =
                  item.precipitation_probability_max >= 55 || item.precipitation_sum >= 5;
                const highWind = item.wind_speed_10m_max >= 20;

                let tag = 'Normal Fieldwork';
                let tagClass = 'text-[#175638]';
                if (highRain) {
                  tag = 'Avoid Spraying';
                  tagClass = 'text-red-700';
                } else if (highWind) {
                  tag = 'Monitor Wind';
                  tagClass = 'text-amber-800';
                } else if (item.wind_speed_10m_max <= 12 && item.precipitation_probability_max <= 20) {
                  tag = 'Ideal for Spraying';
                  tagClass = 'text-[#113e2e] font-bold';
                }

                return (
                  <button
                    key={item.date}
                    type="button"
                    onClick={onOpenWeather}
                    className={`rounded-xl p-3 text-center flex flex-col justify-between transition cursor-pointer ${
                      isToday
                        ? 'bg-[#f1f8f3] border border-[#2f855a]'
                        : highRain
                          ? 'bg-blue-50/40 border border-blue-200 hover:border-blue-400'
                          : 'bg-white border border-gray-100 hover:border-emerald-300'
                    }`}
                  >
                    <span className="text-xs font-bold text-slate-800">
                      {isToday ? 'Today' : day}
                    </span>
                    <span className="text-[10px] text-slate-500 notranslate" translate="no">
                      {date}
                    </span>
                    <div className="my-2 flex justify-center text-amber-600">
                      <span
                        className="material-symbols-outlined notranslate text-[26px]"
                        translate="no"
                      >
                        {dayWmo.icon}
                      </span>
                    </div>
                    <div
                      className="text-sm font-bold text-slate-900 tabular-nums notranslate"
                      translate="no"
                    >
                      {Math.round(item.temperature_2m_max)}°{' '}
                      <span className="text-xs font-normal text-slate-400">
                        / {Math.round(item.temperature_2m_min)}°
                      </span>
                    </div>
                    <div
                      className="mt-1 text-[10px] text-blue-700 font-semibold tabular-nums notranslate"
                      translate="no"
                    >
                      {item.precipitation_probability_max}% · {item.precipitation_sum} mm
                    </div>
                    <span className={`mt-1.5 text-[10px] font-semibold leading-tight ${tagClass}`}>
                      {tag}
                    </span>
                  </button>
                );
              })
            : Array.from({ length: 7 }).map((_, idx) => (
                <div
                  key={idx}
                  className="bg-slate-50 border border-gray-100 rounded-xl p-3 h-36 animate-pulse flex flex-col justify-between items-center"
                >
                  <div className="w-12 h-3 bg-slate-200 rounded" />
                  <div className="w-8 h-8 bg-slate-200 rounded-full" />
                  <div className="w-14 h-3 bg-slate-200 rounded" />
                  <div className="w-full h-4 bg-slate-200 rounded" />
                </div>
              ))}
        </div>
      </div>
    </section>
  );
});

export const OverviewView: React.FC<OverviewViewProps> = memo(({
  setActiveTab: propSetActiveTab,
  onNavigateTab,
  onOpenScanModal: propOnOpenScanModal,
  onOpenScanCrop,
  onOpenAiChat: propOnOpenAiChat,
  onOpenDostAi,
  onOpenReportOutbreak,
}) => {
  const { t, language } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const token = useAppSelector(selectAuthToken);
  const { profileLoaded, profileError } = useAppSelector(selectProfileUi);
  const { farmingDetailsLoaded, farmingDetailsError } = useAppSelector(selectFarmsUi);
  const { crops: cropOptions, cropsLoading, cropsLoaded, cropsError } =
    useAppSelector(selectCropOptionsUi);
  const { location, current, forecast, hourly, loading } = useAppSelector(selectWeatherUi);
  const { advisory, advisoryLoading } = useAppSelector(selectWeatherAdvisoryUi);
  const now = useLiveNow();

  const setActiveTab = useCallback(
    (tab: ActiveTab) => {
      if (onNavigateTab) {
        onNavigateTab(tab);
      } else if (propSetActiveTab) {
        propSetActiveTab(tab);
      }
    },
    [onNavigateTab, propSetActiveTab]
  );
  const onOpenAiChat = useCallback(() => {
    if (onOpenDostAi) {
      onOpenDostAi();
    } else if (propOnOpenAiChat) {
      propOnOpenAiChat();
    }
  }, [onOpenDostAi, propOnOpenAiChat]);
  void onOpenScanCrop;
  void propOnOpenScanModal;
  void onOpenReportOutbreak;

  // Ensure supported crop directory is loaded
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

  const farmingPlots = useMemo(
    () => (isAuthenticated && Array.isArray(user?.farmingDetails) ? user.farmingDetails : []),
    [isAuthenticated, user?.farmingDetails]
  );

  // Incorporate primary crop with the farmer's existing registered crops
  const overviewCropOptions = useMemo(
    () => (isAuthenticated ? getExistingFarmerCrops(user, cropOptions) : []),
    [cropOptions, isAuthenticated, user]
  );

  const holdingSync = useMemo(
    () =>
      computeFarmHoldingSync(
        isAuthenticated ? user?.holding : '',
        farmingPlots,
        cropOptions
      ),
    [cropOptions, farmingPlots, isAuthenticated, user?.holding]
  );

  const resolvedPrimaryCropId = useMemo(
    () => (isAuthenticated ? resolvePrimaryCropId(user, overviewCropOptions) : 0),
    [isAuthenticated, overviewCropOptions, user]
  );

  // Dynamic selected crop for My Crop Overview & live Mandi feed (strictly from user's own crops)
  const [selectedCropId, setSelectedCropId] = useState<number>(() => resolvedPrimaryCropId);
  const hasManualCropRef = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) {
      hasManualCropRef.current = false;
      if (selectedCropId !== 0) setSelectedCropId(0);
      return;
    }
    if (overviewCropOptions.length === 0) {
      if (selectedCropId !== 0) setSelectedCropId(0);
      return;
    }
    if (
      !hasManualCropRef.current ||
      !overviewCropOptions.some((c) => c.id === selectedCropId)
    ) {
      const preferredId =
        resolvedPrimaryCropId > 0 &&
        overviewCropOptions.some((c) => c.id === resolvedPrimaryCropId)
          ? resolvedPrimaryCropId
          : overviewCropOptions[0].id;
      if (selectedCropId !== preferredId) {
        setSelectedCropId(preferredId);
      }
    }
  }, [isAuthenticated, overviewCropOptions, resolvedPrimaryCropId, selectedCropId]);

  const handleSelectOverviewCrop = useCallback((cropId: number) => {
    hasManualCropRef.current = true;
    setSelectedCropId(cropId);
  }, []);

  const resolvedCropMeta = useMemo(() => {
    if (!isAuthenticated || selectedCropId <= 0) return null;
    return overviewCropOptions.find((c) => c.id === selectedCropId) ?? null;
  }, [isAuthenticated, overviewCropOptions, selectedCropId]);

  // Shared deduplicated weather advisory sync (waits for profile/location readiness)
  useWeatherAdvisorySync({ includeImdDistrict: false });

  // Fetch live nearest mandis using cached location ID resolution (prevents waterfall cancellations)
  const defaultState = useMemo(
    () => (location.state || user?.state || '').trim() || undefined,
    [location.state, user?.state]
  );
  const defaultDistrict = useMemo(
    () => (location.district || user?.district || '').trim() || undefined,
    [location.district, user?.district]
  );

  const {
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    resolving: resolvingLocationIds,
  } = useResolvedLocationIds({
    stateName: defaultState,
    districtName: defaultDistrict,
    explicitStateId: location.stateId ?? (!location.state ? user?.stateId : undefined),
    explicitDistrictId: location.districtId ?? (!location.district ? user?.districtId : undefined),
  });

  const isViewingRegisteredCrop = Boolean(
    isAuthenticated && resolvedAuthUserId !== null && user?.cropId && selectedCropId === user.cropId
  );

  const {
    mandis: nearestMandis,
    loading: mandisLoading,
    error: mandisHookError,
    infoMessage: mandisInfoMessage,
    refetch: refetchMandis,
  } = useNearestMandis({
    userId: resolvedAuthUserId ?? 3,
    cropId: selectedCropId,
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    enabled: selectedCropId > 0,
    waitingForDeps:
      resolvingLocationIds ||
      (isAuthenticated &&
        (resolvedAuthUserId === null || (!profileLoaded && !profileError))),
  });

  const bestMandi = useMemo(() => {
    if (nearestMandis.length === 0) return null;
    const row = nearestMandis[0];
    return {
      ...row,
      hasDistance:
        typeof row.distance_km === 'number' &&
        Number.isFinite(row.distance_km) &&
        row.distance_km >= 0,
    };
  }, [nearestMandis]);

  const waitingForCompareDeps =
    resolvingLocationIds ||
    (isAuthenticated && resolvedAuthUserId === null) ||
    ((!resolvedStateId || !resolvedDistrictId) && mandisLoading);

  const {
    comparisons: priceComparisons,
    compareByMandiId,
    loading: compareLoading,
    refetch: refetchCompare,
  } = useCropPriceCompare({
    cropId: selectedCropId,
    days: 2,
    stateId: resolvedStateId ?? bestMandi?.state_id,
    districtId: resolvedDistrictId ?? bestMandi?.district_id,
    enabled: selectedCropId > 0,
    waitingForDeps: waitingForCompareDeps,
    fallbackToWiderWindow: true,
  });

  const mandisError = mandisHookError || mandisInfoMessage;

  const bestMandiMeta = useMemo(() => {
    if (!bestMandi) return null;
    const unitLabel = bestMandi.price_unit === 'Quintal' ? 'Qtl' : bestMandi.price_unit;
    const formattedDate = formatMandiMarketDate(bestMandi.market_date);
    const relativeUpdated = formatMandiUpdatedRelative(bestMandi.market_date, now);
    const distanceLabel = bestMandi.hasDistance
      ? `${bestMandi.distance_km!.toFixed(1)} km away`
      : null;

    const matchedCompare =
      compareByMandiId.get(bestMandi.mandi_id) ??
      priceComparisons.find(
        (c) => c.previous_modal_price !== null && c.price_trend !== 'NO_PREVIOUS_DATA'
      ) ??
      priceComparisons[0] ??
      null;

    const hasMatchedHistory = Boolean(
      matchedCompare &&
        matchedCompare.previous_modal_price !== null &&
        matchedCompare.price_difference !== null &&
        matchedCompare.price_trend !== 'NO_PREVIOUS_DATA'
    );

    let trendDirection: 'up' | 'down' | 'flat' | null = null;
    let trendBadge: string | null = null;
    let trendBasis: string | null = null;
    let trendLabel: string | null = null;
    let previousRateLine: string | null = null;

    if (matchedCompare && hasMatchedHistory) {
      const diff = Math.round(matchedCompare.price_difference ?? 0);
      const pct = matchedCompare.price_change_percentage ?? 0;
      const pctText =
        pct !== 0 ? ` (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%)` : ' (0.0%)';
      trendDirection =
        matchedCompare.price_trend === 'INCREASED' || diff > 0
          ? 'up'
          : matchedCompare.price_trend === 'DECREASED' || diff < 0
            ? 'down'
            : 'flat';
      trendBadge =
        trendDirection === 'up'
          ? `↑ +₹${Math.abs(diff).toLocaleString('en-IN')}${pctText}`
          : trendDirection === 'down'
            ? `↓ -₹${Math.abs(diff).toLocaleString('en-IN')}${pctText}`
            : `⇄ ₹0${pctText}`;
      trendBasis = formatMandiCompareRefLabel(
        matchedCompare.market_date,
        matchedCompare.previous_market_date
      );
      trendLabel = `${trendBadge} ${trendBasis}`;

      const prevDateFmt = matchedCompare.previous_market_date
        ? formatMandiMarketDate(matchedCompare.previous_market_date)
        : null;
      const mandiNote =
        matchedCompare.mandi_id !== bestMandi.mandi_id
          ? ` · ${matchedCompare.mandi_name}`
          : '';
      const varietyNote = matchedCompare.variety
        ? ` · ${matchedCompare.variety}${matchedCompare.grade ? ` (${matchedCompare.grade})` : ''}`
        : '';
      previousRateLine = `Prev: ₹${matchedCompare.previous_modal_price!.toLocaleString('en-IN')}/${unitLabel}${
        prevDateFmt && prevDateFmt !== '—' ? ` (${prevDateFmt})` : ''
      }${mandiNote || varietyNote}`;
    } else if (
      typeof bestMandi.previous_modal_price === 'number' &&
      Number.isFinite(bestMandi.previous_modal_price) &&
      bestMandi.previous_modal_price > 0
    ) {
      const diff = Math.round(bestMandi.modal_price - bestMandi.previous_modal_price);
      const pct =
        bestMandi.previous_modal_price > 0
          ? ((bestMandi.modal_price - bestMandi.previous_modal_price) /
              bestMandi.previous_modal_price) *
            100
          : 0;
      const pctText = ` (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%)`;
      trendDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
      trendBadge =
        diff > 0
          ? `↑ +₹${diff.toLocaleString('en-IN')}${pctText}`
          : diff < 0
            ? `↓ -₹${Math.abs(diff).toLocaleString('en-IN')}${pctText}`
            : `⇄ ₹0 (0.0%)`;
      trendBasis = 'vs yesterday';
      trendLabel = `${trendBadge} ${trendBasis}`;
      previousRateLine = `Prev: ₹${bestMandi.previous_modal_price.toLocaleString('en-IN')}/${unitLabel} (yesterday)`;
    } else if (nearestMandis.length > 1) {
      const avgModal =
        nearestMandis.reduce((sum, m) => sum + m.modal_price, 0) / nearestMandis.length;
      const diff = Math.round(bestMandi.modal_price - avgModal);
      const pct = avgModal > 0 ? ((bestMandi.modal_price - avgModal) / avgModal) * 100 : 0;
      const pctText = pct !== 0 ? ` (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%)` : '';
      trendDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
      trendBadge =
        diff > 0
          ? `↑ +₹${diff.toLocaleString('en-IN')}${pctText}`
          : diff < 0
            ? `↓ -₹${Math.abs(diff).toLocaleString('en-IN')}${pctText}`
            : '⇄ At area avg';
      trendBasis = diff !== 0 ? 'vs area avg' : '';
      trendLabel = trendBasis ? `${trendBadge} ${trendBasis}` : trendBadge;
      previousRateLine = `Area avg (${nearestMandis.length} mandis): ₹${Math.round(avgModal).toLocaleString('en-IN')}/${unitLabel}`;
    } else {
      previousRateLine = matchedCompare?.variety
        ? `Variety: ${matchedCompare.variety}${matchedCompare.grade ? ` (${matchedCompare.grade})` : ''} · No prior quote`
        : 'Prior day quote not yet reported';
    }

    const mspLabel =
      typeof bestMandi.msp === 'number' &&
      Number.isFinite(bestMandi.msp) &&
      bestMandi.msp > 0
        ? `MSP ₹${bestMandi.msp.toLocaleString('en-IN')}`
        : null;

    const tradeOrRangeLabel =
      typeof bestMandi.trade_count === 'number' && bestMandi.trade_count === 1
        ? 'Single trade reported'
        : typeof bestMandi.trade_count === 'number' && bestMandi.trade_count > 1
          ? `${bestMandi.trade_count} trades reported`
          : bestMandi.min_price === bestMandi.max_price
            ? 'Single rate reported'
            : `Range: ₹${bestMandi.min_price.toLocaleString('en-IN')}–₹${bestMandi.max_price.toLocaleString('en-IN')}`;

    const arrivalsLabel =
      typeof bestMandi.arrivals === 'number' &&
      Number.isFinite(bestMandi.arrivals) &&
      bestMandi.arrivals > 0
        ? `Arrivals: ${bestMandi.arrivals.toLocaleString('en-IN')} ${unitLabel}`
        : null;

    const spreadLine = [tradeOrRangeLabel, arrivalsLabel, mspLabel].filter(Boolean).join(' · ');
    const rangeAndMspLine = [
      bestMandi.min_price !== bestMandi.max_price
        ? `Range: ₹${bestMandi.min_price.toLocaleString('en-IN')}–₹${bestMandi.max_price.toLocaleString('en-IN')}`
        : 'Single rate reported',
      mspLabel,
    ]
      .filter(Boolean)
      .join(' · ');
    const footerMetaLine = [
      distanceLabel,
      formattedDate !== '—' ? formattedDate : null,
      relativeUpdated,
    ]
      .filter(Boolean)
      .join(' · ');

    return {
      unitLabel,
      formattedDate,
      relativeUpdated,
      distanceLabel,
      matchedCompare,
      trendDirection,
      trendBadge,
      trendBasis,
      trendLabel,
      previousRateLine,
      mspLabel,
      spreadLine,
      rangeAndMspLine,
      footerMetaLine,
    };
  }, [bestMandi, compareByMandiId, nearestMandis, now, priceComparisons]);

  const activeDistrict = useMemo(
    () => location.district || user?.district || location.label.split(',')[0].trim() || 'Regional',
    [location.district, location.label, user?.district]
  );

  const activeSeason = useMemo(() => getCurrentAgriSeason(now), [now]);

  const primaryRecommendPlot = useMemo(
    () =>
      (user?.farmingDetailsId &&
        farmingPlots.find((p) => p.id === user.farmingDetailsId)) ||
      farmingPlots[0] ||
      null,
    [farmingPlots, user?.farmingDetailsId]
  );

  const matchedActivePlot = useMemo(
    () => farmingPlots.find((p) => p.crop_id === selectedCropId) ?? primaryRecommendPlot,
    [farmingPlots, primaryRecommendPlot, selectedCropId]
  );

  const baseRecommendInput = useMemo(
    () =>
      buildDefaultCropRecommendInput({
        userId: resolvedAuthUserId,
        farmId: primaryRecommendPlot?.farm_id ?? null,
        locationLabel: location.label,
        state: defaultState,
        district: defaultDistrict,
        user: isAuthenticated ? user : null,
        activeFarmPlot: primaryRecommendPlot,
        soilTypeFallback: advisory?.crop_information?.soil_type || undefined,
        seasonLabel: activeSeason,
        language,
        topN: 5,
      }),
    [
      activeSeason,
      advisory?.crop_information?.soil_type,
      defaultDistrict,
      defaultState,
      isAuthenticated,
      language,
      location.label,
      primaryRecommendPlot,
      resolvedAuthUserId,
      user,
    ]
  );

  const waitingForRecommendDeps =
    resolvingLocationIds ||
    (advisoryLoading && !advisory) ||
    (isAuthenticated &&
      (resolvedAuthUserId === null ||
        (!profileLoaded && !profileError) ||
        (!farmingDetailsLoaded && !farmingDetailsError)));

  const {
    data: recommendData,
    loading: recommendLoading,
    error: recommendError,
    submitRecommendations,
    refetch: refetchRecommendations,
  } = useCropRecommendations({
    baseInput: baseRecommendInput,
    enabled: true,
    waitingForDeps: waitingForRecommendDeps,
  });

  const weatherOverview = useMemo(() => {
    const next48Rain = forecast.slice(0, 2).reduce((acc, d) => acc + d.precipitation_sum, 0);
    const maxWindGust = Math.max(
      current?.wind_gusts_10m ?? 0,
      forecast[0]?.wind_speed_10m_max ?? 0
    );
    const severeWeather =
      (current && (current.wind_gusts_10m >= 40 || current.wind_speed_10m >= 30)) ||
      forecast.slice(0, 2).some((d) => d.precipitation_sum >= 35 || d.precipitation_probability_max >= 85);

    const { optimalSlots: calmSlots, daylightCount } = buildChronologicalSprayWindow(hourly);

    const sprayStatusLabel =
      calmSlots.length >= 2
        ? 'Optimal'
        : calmSlots.length === 1
          ? 'Limited'
          : daylightCount > 0
            ? 'Hold Spray'
            : loading
              ? 'Syncing'
              : 'Normal';

    const sprayWindowText =
      calmSlots.length >= 2
        ? `${formatIsoTimeShort(calmSlots[0].time)} – ${formatIsoTimeShort(
            calmSlots[calmSlots.length - 1].time
          )}`
        : calmSlots.length === 1
          ? `Around ${formatIsoTimeShort(calmSlots[0].time)}`
          : current
            ? `Wind ${Math.round(current.wind_speed_10m)} km/h`
            : location.label;

    const wmo = current ? describeWmoCode(current.weather_code, current.is_day) : null;

    return {
      next48Rain: Math.round(next48Rain * 10) / 10,
      maxWindGust: Math.round(maxWindGust),
      severeWeather,
      sprayStatusLabel,
      sprayWindowText,
      wmo,
    };
  }, [current, forecast, hourly, loading, location.label]);

  const scrollToOverviewSection = useCallback((anchorId: string) => {
    const el = document.getElementById(anchorId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const overviewQuickJumps = useMemo(
    () => [
      {
        id: 'overview-telemetry',
        label: 'Live Telemetry',
        category: 'Snapshot',
        icon: Activity,
      },
      {
        id: 'overview-my-crop',
        label: 'My Crop',
        category: 'Farm Profile',
        icon: Sprout,
      },
      {
        id: 'overview-weather',
        label: 'Weather',
        category: 'Forecast',
        icon: CloudSun,
      },
      {
        id: 'overview-crop-recommendations',
        label: 'Crop Planner',
        category: 'AI Picks',
        icon: Sparkles,
      },
    ],
    []
  );

  const activeGuidanceText = useMemo(() => {
    if (advisory?.farmer_action_plan?.immediate?.[0]?.action) {
      return advisory.farmer_action_plan.immediate[0].action;
    }
    if (advisory?.advisory?.crop_specific_recommendations?.note) {
      return advisory.advisory.crop_specific_recommendations.note;
    }
    if (advisory?.advisory?.summary) {
      return advisory.advisory.summary;
    }
    if (advisory?.advisory?.weather_summary) {
      return advisory.advisory.weather_summary;
    }
    if (advisory?.advisory?.season_note) {
      return advisory.advisory.season_note;
    }
    return null;
  }, [advisory]);

  const activeCropDisplayName =
    bestMandi?.crop_name || resolvedCropMeta?.label || (cropsLoading ? 'Loading...' : '');

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* Top Greeting & Search / Action Row */}
      <div className="space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-500">
              <span className="notranslate" translate="no">
                {formatFullDisplayDate(now)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="text-[#175638] font-semibold">{activeSeason}</span>
              <span aria-hidden="true">·</span>
              <span>{location.label}</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 mt-1">
              <h1 className="text-2xl sm:text-3xl font-bold font-serif text-[#14382d] flex items-center gap-1.5">
                <span>{t(getGreetingKey(now))},</span>
                <span key={isAuthenticated ? 'auth-name' : 'guest-name'}>
                  {isAuthenticated && user ? user.name.split(' ')[0] : 'Farmer'}
                </span>
                <span
                  aria-hidden="true"
                  className="text-2xl sm:text-[1.75rem] leading-none select-none ml-0.5"
                >
                  {getGreetingEmoji(now)}
                </span>
              </h1>
              {isAuthenticated && user && (
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#f0f7f2] hover:bg-[#e1efe6] border border-[#cbe1d2] text-xs font-semibold text-[#113e2e] transition cursor-pointer whitespace-nowrap"
                >
                  <UserCog className="w-3.5 h-3.5 text-[#175638]" />
                  <span>{t('nav.profile')}</span>
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5">{t('nav.askDostAiSub')}</p>
          </div>
        </div>

        {/* Category Quick-Jump Boxes for Dashboard Sections */}
        <nav
          aria-label="Dashboard quick navigation"
          className="grid grid-cols-2 sm:grid-cols-4 gap-2.5"
        >
          {overviewQuickJumps.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToOverviewSection(item.id)}
                className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-white hover:bg-[#f0f7f2] border border-[#dce7de] hover:border-[#175638]/40 text-left transition cursor-pointer shadow-xs group"
              >
                <div className="w-7 h-7 rounded-lg bg-[#f0f7f2] group-hover:bg-white text-[#175638] flex items-center justify-center shrink-0 transition">
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-slate-500 block leading-tight truncate">
                    {item.category}
                  </span>
                  <span className="text-xs font-semibold text-[#113e2e] block leading-tight truncate">
                    {item.label}
                  </span>
                </div>
              </button>
            );
          })}
        </nav>

        {/* Live Weather & Advisory Status Banner */}
        {weatherOverview.severeWeather ? (
          <div className="w-full p-3.5 sm:p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-red-800">
                  Severe Weather Watch · {location.label} · Gusts up to{' '}
                  {weatherOverview.maxWindGust} km/h · {weatherOverview.next48Rain} mm / 48h
                </div>
                <p className="text-xs font-semibold text-slate-900 leading-snug">
                  {advisory?.advisory?.weather_summary ||
                    advisory?.advisory?.summary ||
                    `Elevated wind or rainfall detected in forecast for ${location.label}. Review crop drainage and spray pause steps.`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('my-crops')}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold text-xs px-4 py-2 rounded-xl transition shrink-0 self-start md:self-center cursor-pointer"
            >
              {t('overview.openMitigation')} →
            </button>
          </div>
        ) : (
          <div className="w-full p-3.5 sm:p-4 rounded-2xl bg-[#f1f8f3] border border-[#cbe1d2] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-[#175638] text-white flex items-center justify-center shrink-0">
                <span
                  className="material-symbols-outlined notranslate text-xl text-[#e5b54f]"
                  translate="no"
                >
                  {weatherOverview.wmo?.icon || 'partly_cloudy_day'}
                </span>
              </div>
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-[#113e2e]">
                  Live Field Briefing · {location.label}
                  {current && (
                    <span className="tabular-nums notranslate" translate="no">
                      {' '}
                      · {Math.round(current.temperature_2m)}°C · {weatherOverview.wmo?.label} ·
                      Wind {current.wind_speed_10m} km/h
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-700 leading-snug">
                  {advisory?.advisory?.weather_summary ||
                    advisory?.advisory?.summary ||
                    (current
                      ? `${activeSeason} conditions in ${activeDistrict}. Next 48h rainfall outlook: ${weatherOverview.next48Rain} mm.`
                      : `Syncing live weather telemetry for ${location.label}...`)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0 self-start md:self-center">
              <button
                type="button"
                onClick={() => setActiveTab('my-crops')}
                className="bg-white hover:bg-emerald-50 text-[#113e2e] border border-[#cbe1d2] font-semibold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer"
              >
                Crop Protection
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('weather')}
                className="bg-[#175638] hover:bg-[#12452c] text-white font-semibold text-xs px-3.5 py-2 rounded-xl transition cursor-pointer"
              >
                Weather Hub →
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4 Live KPI Cards */}
      <div id="overview-telemetry" className="scroll-mt-24 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: Live Temperature & Humidity */}
        <button
          type="button"
          onClick={() => setActiveTab('weather')}
          className="bg-white p-4 rounded-2xl border border-[#e5ebe7] shadow-xs flex flex-col justify-between text-left hover:border-emerald-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between w-full gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#175638] flex items-center justify-center shrink-0">
              <Thermometer className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold text-[#175638] truncate">
              {weatherOverview.wmo?.label || (loading ? 'Syncing' : 'Live')}
            </span>
          </div>
          <div className="mt-3 w-full">
            <span className="text-xs text-slate-500">Live air temperature</span>
            <div
              className="text-2xl font-bold text-slate-900 mt-0.5 tabular-nums notranslate"
              translate="no"
            >
              {current ? `${Math.round(current.temperature_2m * 10) / 10}°C` : '--°C'}
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block truncate">
              {current
                ? `RH ${current.relative_humidity_2m}% · ${activeDistrict}`
                : `Syncing ${location.label}`}
            </span>
          </div>
        </button>

        {/* KPI 2: Live Rainfall Outlook */}
        <OverviewNextRainfallKpi onOpenWeather={() => setActiveTab('weather')} />

        {/* KPI 3: Live Nearest Mandi Rate + Detailed Price Compare */}
        <button
          type="button"
          onClick={() => setActiveTab('market-prices')}
          className="bg-white p-4 rounded-2xl border border-[#e5ebe7] shadow-xs flex flex-col justify-between text-left hover:border-emerald-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between w-full gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <TrendingUp className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold text-[#175638] truncate">
              {mandisLoading || compareLoading
                ? 'Syncing...'
                : [
                    bestMandiMeta?.distanceLabel,
                    bestMandiMeta && bestMandiMeta.formattedDate !== '—'
                      ? bestMandiMeta.formattedDate
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'Live Mandi'}
            </span>
          </div>
          <div className="mt-3 w-full">
            <span className="text-xs text-slate-500 truncate block">
              {activeCropDisplayName ? `${activeCropDisplayName} rate` : 'Nearest mandi rate'}
            </span>
            <div className="flex flex-wrap items-baseline gap-2 mt-0.5">
              <div className="text-2xl font-bold text-[#14382d] tabular-nums notranslate">
                {bestMandi
                  ? `₹${bestMandi.modal_price.toLocaleString('en-IN')}`
                  : mandisLoading
                    ? '₹...'
                    : '—'}
                {bestMandi && (
                  <span className="text-xs font-medium text-slate-500">
                    /{bestMandiMeta?.unitLabel || 'Qtl'}
                  </span>
                )}
              </div>
              {bestMandiMeta?.trendLabel && (
                <span
                  className={`text-[11px] font-semibold tabular-nums ${
                    bestMandiMeta.trendDirection === 'up'
                      ? 'text-[#175638]'
                      : bestMandiMeta.trendDirection === 'down'
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {bestMandiMeta.trendLabel}
                </span>
              )}
            </div>
            {bestMandi && bestMandiMeta && (
              <div className="mt-2 pt-2 border-t border-[#eef4ee] space-y-0.5 text-[11px] text-slate-600 tabular-nums">
                {bestMandiMeta.previousRateLine && (
                  <div className="truncate font-medium text-slate-700">
                    {bestMandiMeta.previousRateLine}
                  </div>
                )}
                <div className="truncate text-slate-500">
                  {bestMandiMeta.rangeAndMspLine}
                </div>
              </div>
            )}
            <span className="text-[11px] text-slate-500 mt-1 block truncate">
              {bestMandi
                ? [bestMandi.mandi_name, bestMandiMeta?.relativeUpdated]
                    .filter(Boolean)
                    .join(' · ')
                : 'Open Market Prices'}
            </span>
          </div>
        </button>

        {/* KPI 4: Live Spray & Field Suitability */}
        <button
          type="button"
          onClick={() => setActiveTab('weather')}
          className="bg-white p-4 rounded-2xl border border-[#e5ebe7] shadow-xs flex flex-col justify-between text-left hover:border-emerald-300 transition cursor-pointer"
        >
          <div className="flex items-center justify-between w-full gap-2">
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-[#175638] flex items-center justify-center shrink-0">
              <Wind className="w-4 h-4" />
            </div>
            <span className="text-[11px] font-semibold text-slate-600 truncate">
              {advisory?.crop_information?.growth_stage || weatherOverview.wmo?.label || 'Live'}
            </span>
          </div>
          <div className="mt-3 w-full">
            <span className="text-xs text-slate-500">Spray suitability</span>
            <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-0.5 truncate">
              {weatherOverview.sprayStatusLabel}
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block truncate tabular-nums">
              {weatherOverview.sprayWindowText}
            </span>
          </div>
        </button>
      </div>

      {/* Dynamic My Crop Overview (100% API-driven) */}
      <section
        id="overview-my-crop"
        className="scroll-mt-24 bg-white rounded-2xl p-4 sm:p-5 border border-[#d6e5d8] space-y-4"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-[#eef4ee]">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0">
              <Sprout className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-bold text-[#14382d]">
                My Crop Overview
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {activeCropDisplayName
                  ? isViewingRegisteredCrop
                    ? `Live crop, mandi, and weather telemetry for ${activeCropDisplayName}.`
                    : `Live market and advisory telemetry for ${activeCropDisplayName} in ${
                        defaultDistrict || activeDistrict
                      }.`
                  : `Syncing crop directory for ${defaultDistrict || activeDistrict}...`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2.5">
            {isAuthenticated && (
              <div className="min-w-[200px]">
                <label
                  htmlFor="overview-crop-select"
                  className="block text-[11px] font-semibold text-slate-600 mb-1"
                >
                  My Crop
                </label>
                <select
                  id="overview-crop-select"
                  value={selectedCropId || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (val > 0) handleSelectOverviewCrop(val);
                  }}
                  disabled={overviewCropOptions.length === 0}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-semibold text-slate-900 cursor-pointer disabled:opacity-60"
                >
                  {overviewCropOptions.length === 0 ? (
                    <option value="">No crops added yet</option>
                  ) : (
                    overviewCropOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))
                  )}
                </select>
              </div>
            )}

            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => dispatch(setAddFarmModalOpen(true))}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
                <span>Add Crop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => dispatch(openAuthModal())}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#e5b54f]" />
                <span>{t('auth.signIn')}</span>
              </button>
            )}
          </div>
        </div>

        {/* 3 Live Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 lg:gap-5 divide-y lg:divide-y-0 lg:divide-x divide-[#eef4ee]">
          {/* Column 1: Live Crop & Farm Profile */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-slate-500">
              Crop &amp; Farm Profile
            </div>
            {cropsLoading && !resolvedCropMeta ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-5 w-36 bg-slate-200 rounded" />
                <div className="h-3.5 w-48 bg-slate-100 rounded" />
              </div>
            ) : resolvedCropMeta ? (
              <>
                <div>
                  <div className="text-lg font-bold text-[#14382d]">
                    {resolvedCropMeta.label}
                  </div>
                  {(resolvedCropMeta.category ||
                    advisory?.crop_information?.current_season ||
                    resolvedCropMeta.season) && (
                    <div className="text-xs text-slate-600 mt-1 space-x-2">
                      {resolvedCropMeta.category && <span>{resolvedCropMeta.category}</span>}
                      {resolvedCropMeta.category &&
                        (advisory?.crop_information?.current_season || resolvedCropMeta.season) && (
                          <span aria-hidden="true">·</span>
                        )}
                      {(advisory?.crop_information?.current_season || resolvedCropMeta.season) && (
                        <span>
                          {advisory?.crop_information?.current_season || resolvedCropMeta.season}
                        </span>
                      )}
                    </div>
                  )}
                </div>
                <div className="text-xs text-slate-600 space-y-1">
                  {isAuthenticated &&
                    (matchedActivePlot?.farm_holding ||
                      holdingSync.effectiveTotalHolding > 0 ||
                      user?.holding) && (
                      <div>
                        <span className="text-slate-500">Farm Holding: </span>
                        <span className="font-semibold text-slate-800">
                          {matchedActivePlot?.farm_holding
                            ? `${formatFarmHoldingAcres(matchedActivePlot.farm_holding)}${
                                holdingSync.effectiveTotalHolding > 0 &&
                                holdingSync.totalFarmsCount > 1
                                  ? ` (Total: ${formatHoldingNumericString(
                                      holdingSync.effectiveTotalHolding
                                    )} Acres)`
                                  : ''
                              }`
                            : formatFarmHoldingAcres(
                                holdingSync.effectiveTotalHolding > 0
                                  ? holdingSync.effectiveTotalHolding
                                  : user?.holding
                              )}
                        </span>
                      </div>
                    )}
                  {isAuthenticated && matchedActivePlot?.crop_variety && (
                    <div>
                      <span className="text-slate-500">Variety: </span>
                      <span className="font-semibold text-slate-800">
                        {matchedActivePlot.crop_variety}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500">Location: </span>
                    <span className="font-semibold text-slate-800">
                      {[defaultDistrict, defaultState].filter(Boolean).join(', ') || location.label}
                    </span>
                  </div>
                  {(matchedActivePlot?.soil_type ||
                    user?.soilType ||
                    advisory?.crop_information?.soil_type) && (
                    <div>
                      <span className="text-slate-500">Soil Type: </span>
                      <span className="font-semibold text-slate-800">
                        {matchedActivePlot?.soil_type ||
                          user?.soilType ||
                          advisory?.crop_information?.soil_type}
                      </span>
                    </div>
                  )}
                  {(matchedActivePlot?.irrigation_method || matchedActivePlot?.farming_type) && (
                    <div>
                      <span className="text-slate-500">Practice: </span>
                      <span className="font-semibold text-slate-800">
                        {[matchedActivePlot.farming_type, matchedActivePlot.irrigation_method]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </div>
                  )}
                  {advisory?.crop_information?.soil_moisture !== null &&
                    advisory?.crop_information?.soil_moisture !== undefined && (
                      <div>
                        <span className="text-slate-500">Soil Moisture: </span>
                        <span className="font-semibold text-slate-800">
                          {String(advisory.crop_information.soil_moisture)}
                        </span>
                      </div>
                    )}
                  {isAuthenticated && farmingPlots.length > 1 && (
                    <div>
                      <span className="text-slate-500">Registered Farms: </span>
                      <span className="font-semibold text-[#175638]">
                        {farmingPlots.length} farms
                      </span>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                {cropsError || 'No crop selected.'}
              </p>
            )}
            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  isAuthenticated ? setActiveTab('profile') : dispatch(openAuthModal())
                }
                className="text-xs font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>
                  {isAuthenticated
                    ? farmingPlots.length > 0
                      ? 'Manage farms in profile'
                      : 'Update primary crop in profile'
                    : 'Sign in to load your crop'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Column 2: Live Mandi Price for Active Crop */}
          <div className="pt-3 lg:pt-0 lg:pl-5 space-y-2.5">
            {mandisLoading && !bestMandi ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-6 w-32 bg-slate-200 rounded" />
                <div className="h-3.5 w-48 bg-slate-100 rounded" />
              </div>
            ) : bestMandi && bestMandiMeta ? (
              <>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-2xl font-bold text-[#14382d] tabular-nums">
                      ₹{bestMandi.modal_price.toLocaleString('en-IN')}{' '}
                      <span className="text-xs font-medium text-slate-500">
                        / {bestMandiMeta.unitLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        refetchMandis();
                        refetchCompare();
                      }}
                      disabled={mandisLoading}
                      className="text-[11px] font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      <RefreshCw className={`w-3 h-3 ${mandisLoading ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="text-xs font-semibold text-slate-800">
                      {bestMandi.mandi_name} ({bestMandi.district_name})
                    </div>
                    {bestMandiMeta.trendLabel && (
                      <span
                        className={`text-[11px] font-semibold tabular-nums ${
                          bestMandiMeta.trendDirection === 'up'
                            ? 'text-[#175638]'
                            : bestMandiMeta.trendDirection === 'down'
                              ? 'text-red-700'
                              : 'text-slate-500'
                        }`}
                      >
                        {bestMandiMeta.trendLabel}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-xs text-slate-600 space-y-1 tabular-nums">
                  {bestMandiMeta.previousRateLine && (
                    <div className="font-medium text-slate-700">{bestMandiMeta.previousRateLine}</div>
                  )}
                  {bestMandiMeta.spreadLine && <div>{bestMandiMeta.spreadLine}</div>}
                  {bestMandiMeta.footerMetaLine && <div>{bestMandiMeta.footerMetaLine}</div>}
                </div>
              </>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500">Nearest Mandi Rate</span>
                  <button
                    type="button"
                    onClick={() => {
                      refetchMandis();
                      refetchCompare();
                    }}
                    disabled={mandisLoading}
                    className="text-[11px] font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <RefreshCw className={`w-3 h-3 ${mandisLoading ? 'animate-spin' : ''}`} />
                    <span>Refresh</span>
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  {mandisError ||
                    (activeCropDisplayName
                      ? `No nearby mandi quotes available for ${activeCropDisplayName}.`
                      : 'No nearby mandi quotes available.')}
                </p>
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('market-prices')}
                className="text-xs font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Compare nearest mandis</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Column 3: Live Weather & AI Crop Guidance */}
          <div className="pt-3 lg:pt-0 lg:pl-5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-500">
                {advisory?.crop_information?.growth_stage
                  ? `Live Advisory · ${advisory.crop_information.growth_stage}`
                  : 'Live Crop Advisory'}
              </span>
              {advisoryLoading && (
                <span className="text-[11px] font-medium text-[#175638]">Updating...</span>
              )}
            </div>

            {advisoryLoading && !activeGuidanceText ? (
              <div className="space-y-2 animate-pulse">
                <div className="h-3.5 w-full bg-slate-200 rounded" />
                <div className="h-3.5 w-5/6 bg-slate-100 rounded" />
                <div className="h-3.5 w-2/3 bg-slate-100 rounded" />
              </div>
            ) : activeGuidanceText ? (
              <p className="text-xs text-slate-700 leading-relaxed">{activeGuidanceText}</p>
            ) : (
              <p className="text-xs text-slate-500">
                No advisory returned for {location.label} yet.
              </p>
            )}

            <div className="pt-1 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('weather')}
                className="text-xs font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Full Weather Advisory</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenAiChat}
                className="text-xs font-semibold text-[#113e2e] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#d89c22]" />
                <span>Ask Dost AI</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* AI Crop Recommendations Preview (POST /ai/api/v1/crops/recommend) */}
      <CropRecommendationsSection
        id="overview-crop-recommendations"
        variant="compact"
        data={recommendData}
        loading={recommendLoading}
        error={recommendError}
        baseInput={baseRecommendInput}
        onSubmitCustom={submitRecommendations}
        onRefetch={refetchRecommendations}
        onNavigateTab={setActiveTab}
        onOpenAiChat={onOpenAiChat}
      />

      {/* Live Weekly Agricultural Weather Intelligence Panel */}
      <OverviewWeatherSection onOpenWeather={() => setActiveTab('weather')} />

      {/* Supported Crops Catalog */}
      <CropCatalogSection
        id="overview-crops"
        onNavigateTab={setActiveTab}
        initialLimit={18}
      />
    </div>
  );
});
