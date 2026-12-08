/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActiveTab, NearestMandiRecord } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  decodeJwtPayload,
  fetchCropList,
  openAuthModal,
  resolveNumericUserId,
  selectAuthToken,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
} from '../../auth';
import { CropCatalogSection } from '../../crops';
import { fetchNearestMandisApi } from '../../market';
import {
  buildChronologicalSprayWindow,
  degreesToCompass,
  describeWmoCode,
  fetchImdDistrictBundle,
  fetchWeatherAdvisory,
  fetchWeatherBundle,
  formatCoords,
  formatForecastDate,
  formatIsoTimeShort,
  getActiveImdWarningEntries,
  openLocationModal,
  resolveProfileImdIds,
  selectWeatherAdvisoryUi,
  selectWeatherImdUi,
  selectWeatherUi,
} from '../../weather';
import {
  formatFarmHoldingAcres,
  formatFullDisplayDate,
  formatMandiMarketDate,
  formatMandiUpdatedRelative,
  getCurrentAgriSeason,
  getGreetingKey,
  useLiveNow,
} from '../../../shared/utils/dateTime';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  CloudRain,
  LogIn,
  MapPin,
  RefreshCw,
  Search,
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
    <section className="bg-white rounded-2xl p-6 border border-[#e5ebe7] shadow-xs space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-gray-100 pb-5">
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

export const OverviewView: React.FC<OverviewViewProps> = ({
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
  const { crops: cropOptions, cropsLoading, cropsLoaded, cropsError } =
    useAppSelector(selectCropOptionsUi);
  const { location, current, forecast, hourly, loading } = useAppSelector(selectWeatherUi);
  const { advisory, advisoryLoading, advisoryCropStage } = useAppSelector(selectWeatherAdvisoryUi);
  const { warnings: imdWarnings, districtId: imdDistrictId } = useAppSelector(selectWeatherImdUi);
  const now = useLiveNow();

  const setActiveTab = onNavigateTab || propSetActiveTab || (() => {});
  const onOpenScanModal = onOpenScanCrop || propOnOpenScanModal || (() => {});
  const onOpenAiChat = onOpenDostAi || propOnOpenAiChat || (() => {});
  void onOpenReportOutbreak;

  const [searchQuery, setSearchQuery] = useState('');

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
  const rawUserIdStr = resolvedAuthUserId ? String(resolvedAuthUserId) : undefined;

  // Dynamic selected crop for My Crop Overview & live Mandi feed (defaults to farmer's registered crop or first live crop)
  const [selectedCropId, setSelectedCropId] = useState<number>(() =>
    user?.cropId && user.cropId > 0 ? user.cropId : 0
  );
  const hasManualCropRef = useRef(false);

  useEffect(() => {
    if (hasManualCropRef.current) return;
    if (isAuthenticated && user?.cropId && user.cropId > 0) {
      setSelectedCropId(user.cropId);
    } else if (cropOptions.length > 0 && selectedCropId <= 0) {
      setSelectedCropId(cropOptions[0].id);
    }
  }, [cropOptions, isAuthenticated, selectedCropId, user?.cropId]);

  const handleSelectOverviewCrop = useCallback((cropId: number) => {
    hasManualCropRef.current = true;
    setSelectedCropId(cropId);
  }, []);

  const resolvedCropMeta = useMemo(() => {
    const found = cropOptions.find((c) => c.id === selectedCropId);
    if (found) return found;
    if (selectedCropId > 0 && selectedCropId === user?.cropId && user?.primaryCrop) {
      return { id: selectedCropId, label: user.primaryCrop, category: null, season: null };
    }
    return null;
  }, [cropOptions, selectedCropId, user?.cropId, user?.primaryCrop]);

  const overviewCropOptions = useMemo(() => {
    if (cropOptions.length === 0) {
      return resolvedCropMeta ? [resolvedCropMeta] : [];
    }
    if (resolvedCropMeta && !cropOptions.some((c) => c.id === resolvedCropMeta.id)) {
      return [resolvedCropMeta, ...cropOptions];
    }
    return cropOptions;
  }, [cropOptions, resolvedCropMeta]);

  // Keep live Weather Advisory synced for current location & stage
  useEffect(() => {
    dispatch(
      fetchWeatherAdvisory({
        userId: rawUserIdStr,
        latitude: location.latitude,
        longitude: location.longitude,
        cropStage: advisoryCropStage,
        language,
        forecastDays: 7,
      })
    );
  }, [
    dispatch,
    rawUserIdStr,
    location.latitude,
    location.longitude,
    advisoryCropStage,
    language,
  ]);

  // Keep IMD warnings synced when authenticated user has a district ID
  useEffect(() => {
    if (!isAuthenticated || !user) return;
    const { districtId: profileDistId } = resolveProfileImdIds(location, user);
    const effectiveDist = profileDistId || imdDistrictId;
    if (effectiveDist) {
      dispatch(fetchImdDistrictBundle({ districtId: effectiveDist }));
    }
  }, [dispatch, imdDistrictId, isAuthenticated, location, user]);

  // Fetch live nearest mandis for the active crop using current active location's state & district
  const defaultState = useMemo(
    () => (location.state || user?.state || '').trim() || undefined,
    [location.state, user?.state]
  );
  const defaultDistrict = useMemo(
    () => (location.district || user?.district || '').trim() || undefined,
    [location.district, user?.district]
  );

  const [resolvedStateId, setResolvedStateId] = useState<number | undefined>(
    () => location.stateId ?? user?.stateId
  );
  const [resolvedDistrictId, setResolvedDistrictId] = useState<number | undefined>(
    () => location.districtId ?? user?.districtId
  );

  useEffect(() => {
    if (location.stateId && location.stateId > 0) {
      setResolvedStateId(location.stateId);
      return;
    }
    if (!location.state && user?.stateId && user.stateId > 0) {
      setResolvedStateId(user.stateId);
      return;
    }
    if (!defaultState) {
      setResolvedStateId(undefined);
      return;
    }
    const controller = new AbortController();
    fetchStateListApi(1, controller.signal)
      .then((states) => {
        if (controller.signal.aborted) return;
        setResolvedStateId(matchLocationByName(states, defaultState)?.id);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolvedStateId(undefined);
      });
    return () => controller.abort();
  }, [defaultState, location.state, location.stateId, user?.stateId]);

  useEffect(() => {
    if (location.districtId && location.districtId > 0) {
      setResolvedDistrictId(location.districtId);
      return;
    }
    if (!location.district && user?.districtId && user.districtId > 0) {
      setResolvedDistrictId(user.districtId);
      return;
    }
    if (!resolvedStateId || !defaultDistrict) {
      setResolvedDistrictId(undefined);
      return;
    }
    const controller = new AbortController();
    fetchDistrictListApi(resolvedStateId, controller.signal)
      .then((districts) => {
        if (controller.signal.aborted) return;
        setResolvedDistrictId(matchLocationByName(districts, defaultDistrict)?.id);
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolvedDistrictId(undefined);
      });
    return () => controller.abort();
  }, [defaultDistrict, location.district, location.districtId, resolvedStateId, user?.districtId]);

  const [nearestMandis, setNearestMandis] = useState<NearestMandiRecord[]>([]);
  const [mandisLoading, setMandisLoading] = useState(false);
  const [mandisError, setMandisError] = useState<string | null>(null);
  const [mandiRefreshTick, setMandiRefreshTick] = useState(0);

  const isViewingRegisteredCrop = Boolean(
    isAuthenticated && resolvedAuthUserId !== null && user?.cropId && selectedCropId === user.cropId
  );

  useEffect(() => {
    if (!selectedCropId || selectedCropId <= 0) {
      setNearestMandis([]);
      return;
    }
    const controller = new AbortController();
    setMandisLoading(true);
    setMandisError(null);

    fetchNearestMandisApi(
      {
        userId: resolvedAuthUserId ?? 3,
        cropId: selectedCropId,
        ...(resolvedStateId ? { stateId: resolvedStateId } : {}),
        ...(resolvedDistrictId ? { districtId: resolvedDistrictId } : {}),
      },
      controller.signal
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        if (!res.success || res.data.length === 0) {
          setNearestMandis([]);
          if (res.message) setMandisError(res.message);
          return;
        }
        setNearestMandis(res.data);
      })
      .catch((err) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === 'AbortError')
        ) {
          return;
        }
        setNearestMandis([]);
        setMandisError(
          err instanceof Error && err.message ? err.message : 'Unable to fetch mandi prices.'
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
    mandiRefreshTick,
    resolvedAuthUserId,
    resolvedDistrictId,
    resolvedStateId,
    selectedCropId,
  ]);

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

  const bestMandiMeta = useMemo(() => {
    if (!bestMandi) return null;
    const unitLabel = bestMandi.price_unit === 'Quintal' ? 'Qtl' : bestMandi.price_unit;
    const formattedDate = formatMandiMarketDate(bestMandi.market_date);
    const relativeUpdated = formatMandiUpdatedRelative(bestMandi.market_date, now);
    const distanceLabel = bestMandi.hasDistance
      ? `${bestMandi.distance_km!.toFixed(1)} km away`
      : null;

    let trendDirection: 'up' | 'down' | 'flat' | null = null;
    let trendLabel: string | null = null;
    if (
      typeof bestMandi.previous_modal_price === 'number' &&
      Number.isFinite(bestMandi.previous_modal_price) &&
      bestMandi.previous_modal_price > 0
    ) {
      const diff = Math.round(bestMandi.modal_price - bestMandi.previous_modal_price);
      trendDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
      trendLabel =
        diff > 0
          ? `↑ ₹${diff.toLocaleString('en-IN')} vs yesterday`
          : diff < 0
            ? `↓ ₹${Math.abs(diff).toLocaleString('en-IN')} vs yesterday`
            : '— No change vs yesterday';
    } else if (nearestMandis.length > 1) {
      const avgModal =
        nearestMandis.reduce((sum, m) => sum + m.modal_price, 0) / nearestMandis.length;
      const diff = Math.round(bestMandi.modal_price - avgModal);
      trendDirection = diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat';
      trendLabel =
        diff > 0
          ? `↑ ₹${diff.toLocaleString('en-IN')} vs area avg`
          : diff < 0
            ? `↓ ₹${Math.abs(diff).toLocaleString('en-IN')} vs area avg`
            : '— At area avg';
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
            : `Range: ₹${bestMandi.min_price.toLocaleString('en-IN')} – ₹${bestMandi.max_price.toLocaleString('en-IN')}`;

    const arrivalsLabel =
      typeof bestMandi.arrivals === 'number' &&
      Number.isFinite(bestMandi.arrivals) &&
      bestMandi.arrivals > 0
        ? `Arrivals: ${bestMandi.arrivals.toLocaleString('en-IN')} ${unitLabel}`
        : null;

    const spreadLine = [tradeOrRangeLabel, arrivalsLabel, mspLabel].filter(Boolean).join(' · ');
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
      trendDirection,
      trendLabel,
      mspLabel,
      spreadLine,
      footerMetaLine,
    };
  }, [bestMandi, nearestMandis, now]);

  const activeDistrict = useMemo(
    () => location.district || user?.district || location.label.split(',')[0].trim() || 'Regional',
    [location.district, location.label, user?.district]
  );

  const activeSeason = useMemo(() => getCurrentAgriSeason(now), [now]);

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

  // Live alerts from IMD warnings + AI Weather Advisory + current forecast
  const liveFieldAlerts = useMemo(() => {
    const alerts: Array<{
      id: string;
      title: string;
      description: string;
      source: string;
      severity: 'high' | 'medium' | 'normal';
      targetTab: ActiveTab;
    }> = [];

    const activeImdList = getActiveImdWarningEntries(imdWarnings);
    if (activeImdList.length > 0) {
      activeImdList.slice(0, 3).forEach((w, idx) => {
        alerts.push({
          id: `imd-warn-${w.day}-${idx}`,
          title: `${w.dayLabel}: ${w.label}`,
          description: [
            w.district ? `District: ${w.district}` : null,
            w.dateLabel ? `Issued: ${w.dateLabel}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          source: 'IMD Official Warning',
          severity: w.severity,
          targetTab: 'weather',
        });
      });
    }

    if (advisory?.advisory?.weather_alerts?.length) {
      advisory.advisory.weather_alerts.slice(0, 3).forEach((al, idx) => {
        const sevRaw = String(al.severity || '').toLowerCase();
        alerts.push({
          id: `adv-alert-${idx}`,
          title: al.type || 'AI Field Advisory Alert',
          description: al.farmer_action || al.description || '',
          source: 'AI Weather Advisory',
          severity: sevRaw === 'high' || sevRaw === 'critical' ? 'high' : 'medium',
          targetTab: 'weather',
        });
      });
    }

    if (alerts.length === 0 && current) {
      alerts.push({
        id: 'live-field-status',
        title: weatherOverview.severeWeather
          ? `High Wind / Rain Watch in ${activeDistrict}`
          : `Normal Microclimate in ${activeDistrict}`,
        description: `Temp ${Math.round(current.temperature_2m)}°C · Humidity ${
          current.relative_humidity_2m
        }% · Gusts ${weatherOverview.maxWindGust} km/h · 48h Rain ${weatherOverview.next48Rain} mm.`,
        source: 'Live Weather Station',
        severity: weatherOverview.severeWeather ? 'high' : 'normal',
        targetTab: 'weather',
      });
    }

    const q = searchQuery.trim().toLowerCase();
    if (!q) return alerts.slice(0, 4);
    return alerts
      .filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.source.toLowerCase().includes(q)
      )
      .slice(0, 4);
  }, [
    activeDistrict,
    advisory?.advisory?.weather_alerts,
    current,
    imdWarnings,
    searchQuery,
    weatherOverview.maxWindGust,
    weatherOverview.next48Rain,
    weatherOverview.severeWeather,
  ]);

  const filteredMandisPreview = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? nearestMandis.filter(
          (m) =>
            m.mandi_name.toLowerCase().includes(q) ||
            m.district_name.toLowerCase().includes(q) ||
            m.state_name.toLowerCase().includes(q)
        )
      : nearestMandis;
    return list.slice(0, 5);
  }, [nearestMandis, searchQuery]);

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
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Greeting & Search / Action Row */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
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
              <h1 className="text-2xl sm:text-3xl font-bold font-serif text-[#14382d] flex items-baseline gap-1.5">
                <span>{t(getGreetingKey(now))},</span>
                <span key={isAuthenticated ? 'auth-name' : 'guest-name'}>
                  {isAuthenticated && user ? user.name.split(' ')[0] : 'Farmer'}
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

          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3 w-full md:w-auto">
            <div className="relative flex-1 min-w-[160px] sm:flex-none">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter mandis & alerts..."
                className="pl-9 pr-4 py-2 bg-white border border-[#e5ebe7] rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-[#175638] w-full sm:w-60 shadow-xs"
              />
            </div>

            <button
              type="button"
              onClick={onOpenScanModal}
              className="flex items-center gap-2 bg-[#175638] hover:bg-[#12452c] text-white text-xs font-semibold px-4 py-2 rounded-xl shadow-xs transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>{t('overview.scanAction')}</span>
            </button>
          </div>
        </div>

        {/* Live Weather & Advisory Status Banner */}
        {weatherOverview.severeWeather ? (
          <div className="w-full p-4 sm:p-5 rounded-2xl bg-red-50 border border-red-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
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
          <div className="w-full p-4 sm:p-5 rounded-2xl bg-[#f1f8f3] border border-[#cbe1d2] flex flex-col md:flex-row md:items-center justify-between gap-4">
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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

        {/* KPI 3: Live Nearest Mandi Rate */}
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
              {mandisLoading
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
                        : 'text-slate-500'
                  }`}
                >
                  {bestMandiMeta.trendLabel}
                </span>
              )}
            </div>
            <span className="text-[11px] text-slate-500 mt-0.5 block truncate">
              {bestMandi
                ? [
                    bestMandi.mandi_name,
                    bestMandiMeta?.mspLabel ||
                      (bestMandi.min_price !== bestMandi.max_price
                        ? `₹${bestMandi.min_price.toLocaleString('en-IN')}–₹${bestMandi.max_price.toLocaleString('en-IN')}`
                        : bestMandiMeta?.relativeUpdated),
                  ]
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
      <section className="bg-white rounded-2xl p-6 border border-[#d6e5d8] space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[#eef4ee]">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0">
              <Sprout className="w-5 h-5" />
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

          <div className="flex flex-wrap items-center gap-3">
            <div className="min-w-[210px]">
              <label
                htmlFor="overview-crop-select"
                className="block text-[11px] font-semibold text-slate-600 mb-1"
              >
                Active Crop
              </label>
              <select
                id="overview-crop-select"
                value={selectedCropId || ''}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (val > 0) handleSelectOverviewCrop(val);
                }}
                disabled={cropsLoading && overviewCropOptions.length === 0}
                className="w-full h-9 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-semibold text-slate-900 cursor-pointer"
              >
                {overviewCropOptions.length === 0 ? (
                  <option value="">
                    {cropsLoading ? 'Loading crops...' : 'No crops available'}
                  </option>
                ) : (
                  overviewCropOptions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))
                )}
              </select>
            </div>

            {!isAuthenticated && (
              <button
                type="button"
                onClick={() => dispatch(openAuthModal())}
                className="mt-4 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-[#e5b54f]" />
                <span>{t('auth.signIn')}</span>
              </button>
            )}
          </div>
        </div>

        {/* 3 Live Columns */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 divide-y lg:divide-y-0 lg:divide-x divide-[#eef4ee]">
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
                  {isAuthenticated && formatFarmHoldingAcres(user?.holding) && (
                    <div>
                      <span className="text-slate-500">Farm Holding: </span>
                      <span className="font-semibold text-slate-800">
                        {formatFarmHoldingAcres(user?.holding)}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-slate-500">Location: </span>
                    <span className="font-semibold text-slate-800">
                      {[defaultDistrict, defaultState].filter(Boolean).join(', ') || location.label}
                    </span>
                  </div>
                  {advisory?.crop_information?.soil_type && (
                    <div>
                      <span className="text-slate-500">Soil Type: </span>
                      <span className="font-semibold text-slate-800">
                        {advisory.crop_information.soil_type}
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
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">
                {cropsError || 'No crop selected.'}
              </p>
            )}
            <div className="pt-1">
              <button
                type="button"
                onClick={() =>
                  isAuthenticated ? setActiveTab('profile') : dispatch(openAuthModal())
                }
                className="text-xs font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>
                  {isAuthenticated ? 'Update primary crop in profile' : 'Sign in to load your crop'}
                </span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Column 2: Live Mandi Price for Active Crop */}
          <div className="pt-4 lg:pt-0 lg:pl-6 space-y-3">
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
                      onClick={() => setMandiRefreshTick((n) => n + 1)}
                      disabled={mandisLoading}
                      className="text-[11px] font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      <RefreshCw className={`w-3 h-3 ${mandisLoading ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>
                  <div className="text-xs font-semibold text-slate-800">
                    {bestMandi.mandi_name} ({bestMandi.district_name})
                  </div>
                </div>
                <div className="text-xs text-slate-600 space-y-1 tabular-nums">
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
                    onClick={() => setMandiRefreshTick((n) => n + 1)}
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
          <div className="pt-4 lg:pt-0 lg:pl-6 space-y-3">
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

      {/* Live Weekly Agricultural Weather Intelligence Panel */}
      <OverviewWeatherSection onOpenWeather={() => setActiveTab('weather')} />

      {/* Live API Supported Crops Catalog */}
      <CropCatalogSection onNavigateTab={setActiveTab} initialLimit={18} />

      {/* 2-Column Live Intelligence Row: Nearest Mandis + Live Field Alerts & Crop Doctor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Live Nearest Mandis Table */}
        <section className="lg:col-span-7 bg-white rounded-2xl p-5 border border-[#e5ebe7] shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Nearest Mandis{activeCropDisplayName ? ` — ${activeCropDisplayName}` : ''}
              </h3>
              <p className="text-xs text-slate-500">
                Live rates near {[defaultDistrict, defaultState].filter(Boolean).join(', ') || location.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('market-prices')}
              className="text-xs font-semibold text-[#175638] hover:underline flex items-center gap-1 cursor-pointer"
            >
              <span>View all mandis</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {mandisLoading && nearestMandis.length === 0 ? (
            <div className="space-y-3 animate-pulse">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 bg-slate-100 rounded-lg" />
              ))}
            </div>
          ) : filteredMandisPreview.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-[11px] text-slate-500 font-semibold border-b border-slate-100">
                    <th className="pb-2 pr-3">Mandi</th>
                    <th className="pb-2 pr-3">Distance</th>
                    <th className="pb-2 pr-3">Min – Max</th>
                    <th className="pb-2 text-right">Modal Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredMandisPreview.map((item) => (
                    <tr
                      key={`${item.mandi_id}-${item.crop_id}`}
                      onClick={() => setActiveTab('market-prices')}
                      className="hover:bg-[#f8faf7] transition cursor-pointer"
                    >
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-[#113e2e]">{item.mandi_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.district_name}, {item.state_name}
                        </div>
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap text-slate-600">
                        {typeof item.distance_km === 'number' && Number.isFinite(item.distance_km)
                          ? `${item.distance_km.toFixed(1)} km`
                          : 'Regional'}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap text-slate-600">
                        ₹{item.min_price.toLocaleString('en-IN')} – ₹
                        {item.max_price.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 text-right font-bold text-[#14382d] tabular-nums whitespace-nowrap">
                        ₹{item.modal_price.toLocaleString('en-IN')}/
                        {item.price_unit === 'Quintal' ? 'Qtl' : item.price_unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-slate-500">
              {mandisError ||
                (activeCropDisplayName
                  ? `No mandi rates found for ${activeCropDisplayName}.`
                  : 'No mandi rates found.')}
            </div>
          )}
        </section>

        {/* Right: Live Weather & Field Alerts + Crop Doctor Quick Launch */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <section className="bg-white rounded-2xl p-5 border border-[#e5ebe7] shadow-xs flex-1 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900">Live Field &amp; Weather Alerts</h3>
              <button
                type="button"
                onClick={() => setActiveTab('weather')}
                className="text-xs font-semibold text-[#175638] hover:underline cursor-pointer"
              >
                Open Weather →
              </button>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {liveFieldAlerts.map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  onClick={() => setActiveTab(alert.targetTab)}
                  className="w-full text-left py-2.5 hover:bg-slate-50 px-1 rounded-lg transition cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        alert.severity === 'high' ? 'text-red-700' : 'text-slate-900'
                      }`}
                    >
                      {alert.title}
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">{alert.source}</span>
                  </div>
                  {alert.description && (
                    <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                      {alert.description}
                    </p>
                  )}
                </button>
              ))}
            </div>
          </section>

          <section className="bg-[#f4faf6] rounded-2xl p-5 border border-[#cfe2d4] flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-serif text-base font-bold text-[#14382d]">Crop Doctor</h3>
              <p className="text-xs text-slate-600">
                Scan a leaf photo for instant disease identification and spray checks.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenScanModal}
              className="px-4 py-2.5 rounded-xl bg-[#175638] hover:bg-[#12452c] text-white text-xs font-semibold inline-flex items-center gap-2 shrink-0 transition cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              <span>Scan Crop</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
