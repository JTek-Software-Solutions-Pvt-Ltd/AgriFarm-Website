/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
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
import { CropCatalogSection } from '../components/CropCatalogSection';
import { fetchNearestMandisApi } from '../../market';
import {
  CROP_STAGE_OPTIONS,
  describeWmoCode,
  fetchWeatherAdvisory,
  getActiveImdWarningEntries,
  selectWeatherAdvisoryUi,
  selectWeatherImdUi,
  selectWeatherUi,
  setAdvisoryCropStage,
} from '../../weather';
import {
  formatFarmHoldingAcres,
  formatWeekdayShortDateOffset,
  getCurrentAgriSeason,
  useLiveNow,
} from '../../../shared/utils/dateTime';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  LogIn,
  PhoneCall,
  Sparkles,
  Sprout,
  TrendingUp,
} from 'lucide-react';

interface MyCropsViewProps {
  setActiveTab?: (tab: ActiveTab) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  onOpenAiChat?: () => void;
  onOpenDostAi?: () => void;
  onOpenScanCrop?: () => void;
}

export const MyCropsView: React.FC<MyCropsViewProps> = ({
  setActiveTab: propSetActiveTab,
  onNavigateTab,
  onOpenAiChat: propOnOpenAiChat,
  onOpenDostAi,
}) => {
  const { t, language } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const token = useAppSelector(selectAuthToken);
  const { crops: cropOptions, cropsLoaded, cropsLoading, cropsError } =
    useAppSelector(selectCropOptionsUi);
  const { location, current, forecast } = useAppSelector(selectWeatherUi);
  const { advisory, advisoryLoading, advisoryCropStage } = useAppSelector(selectWeatherAdvisoryUi);
  const { warnings: imdWarnings } = useAppSelector(selectWeatherImdUi);
  const now = useLiveNow();

  const setActiveTab = onNavigateTab || propSetActiveTab || (() => {});
  const onOpenAiChat = onOpenDostAi || propOnOpenAiChat || (() => {});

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

  const [selectedCropId, setSelectedCropId] = useState<number>(() =>
    user?.cropId && user.cropId > 0 ? user.cropId : 0
  );

  useEffect(() => {
    if (isAuthenticated && user?.cropId && user.cropId > 0) {
      setSelectedCropId(user.cropId);
    } else if (cropOptions.length > 0 && selectedCropId <= 0) {
      setSelectedCropId(cropOptions[0].id);
    }
  }, [cropOptions, isAuthenticated, selectedCropId, user?.cropId]);

  const activeCropMeta = useMemo(() => {
    const found = cropOptions.find((c) => c.id === selectedCropId);
    if (found) return found;
    if (selectedCropId > 0 && selectedCropId === user?.cropId && user?.primaryCrop) {
      return { id: selectedCropId, label: user.primaryCrop, category: null, season: null };
    }
    return {
      id: selectedCropId,
      label: cropsLoading ? 'Loading...' : 'Selected Crop',
      category: null,
      season: null,
    };
  }, [cropOptions, cropsLoading, selectedCropId, user?.cropId, user?.primaryCrop]);

  const selectableCrops = useMemo(() => {
    if (cropOptions.length === 0) return selectedCropId > 0 ? [activeCropMeta] : [];
    return selectedCropId > 0 && !cropOptions.some((c) => c.id === selectedCropId)
      ? [activeCropMeta, ...cropOptions]
      : cropOptions;
  }, [activeCropMeta, cropOptions, selectedCropId]);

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

  const defaultState = (location.state || user?.state || '').trim() || undefined;
  const defaultDistrict = (location.district || user?.district || '').trim() || undefined;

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
        if (!controller.signal.aborted) {
          setResolvedStateId(matchLocationByName(states, defaultState)?.id);
        }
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
        if (!controller.signal.aborted) {
          setResolvedDistrictId(matchLocationByName(districts, defaultDistrict)?.id);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolvedDistrictId(undefined);
      });
    return () => controller.abort();
  }, [defaultDistrict, location.district, location.districtId, resolvedStateId, user?.districtId]);

  const [topMandi, setTopMandi] = useState<NearestMandiRecord | null>(null);
  const [mandiLoading, setMandiLoading] = useState(false);

  useEffect(() => {
    if (!selectedCropId || selectedCropId <= 0) {
      setTopMandi(null);
      return;
    }
    const controller = new AbortController();
    setMandiLoading(true);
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
        setTopMandi(res.success && res.data.length > 0 ? res.data[0] : null);
      })
      .catch(() => {
        if (!controller.signal.aborted) setTopMandi(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) setMandiLoading(false);
      });

    return () => controller.abort();
  }, [resolvedAuthUserId, resolvedDistrictId, resolvedStateId, selectedCropId]);

  const activeDistrict = useMemo(
    () => location.district || user?.district || location.label.split(',')[0].trim() || 'Regional',
    [location.district, location.label, user?.district]
  );

  const activeSeason = useMemo(() => getCurrentAgriSeason(now), [now]);

  const weatherHazard = useMemo(() => {
    const maxWind = Math.round(
      Math.max(current?.wind_speed_10m ?? 0, forecast[0]?.wind_speed_10m_max ?? 0)
    );
    const maxGust = Math.round(
      Math.max(current?.wind_gusts_10m ?? 0, forecast[0]?.wind_speed_10m_max ?? 0)
    );
    const rain48 =
      Math.round(forecast.slice(0, 2).reduce((sum, d) => sum + d.precipitation_sum, 0) * 10) / 10;
    const peakProb = Math.max(
      forecast[0]?.precipitation_probability_max ?? 0,
      forecast[1]?.precipitation_probability_max ?? 0
    );
    const isSevereStorm = maxGust >= 40 || rain48 >= 45;
    const wmo = current ? describeWmoCode(current.weather_code, current.is_day) : null;
    return {
      maxWind,
      maxGust,
      rain48,
      peakProb,
      isSevereStorm,
      wmo,
    };
  }, [current, forecast]);

  // Dynamic field preparedness checklist derived from live AI advisory recommendations
  const [checkedKeys, setCheckedKeys] = useState<Record<string, boolean>>({});
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const showNotice = (msg: string) => {
    setActionNotice(msg);
    setTimeout(() => setActionNotice(null), 4500);
  };

  const checklistItems = useMemo(() => {
    const list: Array<{ key: string; text: string; note: string }> = [];
    const seen = new Set<string>();
    const addItem = (text: string | undefined, note: string) => {
      const clean = (text || '').trim();
      if (!clean || seen.has(clean.toLowerCase())) return;
      seen.add(clean.toLowerCase());
      list.push({ key: clean, text: clean, note });
    };

    advisory?.advisory?.preventive_measures?.forEach((txt) => addItem(txt, 'Preventive measure'));
    advisory?.advisory?.crop_protection?.forEach((txt) => addItem(txt, 'Crop protection'));
    advisory?.advisory?.irrigation_recommendations?.forEach((txt) => addItem(txt, 'Irrigation schedule'));
    advisory?.advisory?.crop_care_recommendations?.forEach((txt) => addItem(txt, 'Crop care'));
    advisory?.farmer_action_plan?.next_3_7_days?.forEach((act) =>
      addItem(act.action, act.reason || '3–7 day plan')
    );

    return list.slice(0, 6);
  }, [advisory]);

  const toggleItem = (key: string) => {
    setCheckedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const completedCount = checklistItems.filter((i) => checkedKeys[i.key]).length;
  const progressPercent =
    checklistItems.length > 0 ? Math.round((completedCount / checklistItems.length) * 100) : 0;

  const liveAdvisories = useMemo(() => {
    const items: Array<{ title: string; detail: string; timeframe?: string }> = [];
    if (advisory?.farmer_action_plan?.immediate) {
      advisory.farmer_action_plan.immediate.slice(0, 3).forEach((act) => {
        items.push({
          title: act.reason || 'Immediate Field Action',
          detail: act.action,
          timeframe: act.expected_time || 'Immediate',
        });
      });
    }
    if (advisory?.farmer_action_plan?.next_24_hours) {
      advisory.farmer_action_plan.next_24_hours.slice(0, 2).forEach((act) => {
        items.push({
          title: act.reason || 'Next 24 Hours',
          detail: act.action,
          timeframe: act.expected_time || 'Next 24h',
        });
      });
    }
    if (items.length === 0 && advisory?.advisory?.crop_specific_recommendations?.weather_based_actions?.length) {
      advisory.advisory.crop_specific_recommendations.weather_based_actions
        .slice(0, 4)
        .forEach((act) => {
          items.push({
            title: act.trigger || 'Weather-Based Action',
            detail: act.action,
            timeframe: act.observed_value,
          });
        });
    }
    if (items.length === 0 && advisory?.advisory?.crop_protection?.length) {
      advisory.advisory.crop_protection.slice(0, 4).forEach((text) => {
        items.push({
          title: 'Crop Protection',
          detail: text,
        });
      });
    }
    if (items.length === 0 && advisory?.advisory?.irrigation_recommendations?.length) {
      advisory.advisory.irrigation_recommendations.slice(0, 4).forEach((text) => {
        items.push({
          title: 'Irrigation Guidance',
          detail: text,
        });
      });
    }
    return items;
  }, [advisory]);

  const activeImdWarnings = useMemo(
    () => getActiveImdWarningEntries(imdWarnings),
    [imdWarnings]
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Breadcrumb & Action Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-[#e5ebe7]">
        <div>
          <nav className="flex items-center gap-2 text-slate-500 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="hover:text-emerald-900 cursor-pointer"
            >
              {t('nav.workspace')}
            </button>
            <span>/</span>
            <span className="text-[#113e2e] font-bold">{t('nav.myCrops')}</span>
          </nav>
          <div className="flex flex-wrap items-center gap-3 mt-1">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#113e2e] tracking-tight">
              {t('myCrops.title')}
            </h1>
            <span
              className={`text-xs font-semibold ${
                weatherHazard.isSevereStorm ? 'text-red-700' : 'text-[#175638]'
              }`}
            >
              {weatherHazard.isSevereStorm
                ? `Severe Weather Watch · ${location.label}`
                : `Live Weather Monitor · ${location.label}`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="tel:18001801551"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#113e2e] text-white text-xs font-semibold shadow-xs hover:bg-[#0c2a1f] transition whitespace-nowrap shrink-0"
          >
            <PhoneCall className="w-4 h-4" />
            <span>{t('myCrops.helplineTitle')}</span>
          </a>
        </div>
      </div>

      {actionNotice && (
        <div className="rounded-xl bg-[#eef7f0] border border-[#bcd3c3] px-4 py-2.5 text-xs font-semibold text-[#113e2e]">
          {actionNotice}
        </div>
      )}

      {/* Dynamic Crop & Weather Protection Banner */}
      <section className="rounded-2xl bg-white border border-[#d2e5d7] p-6 md:p-7 shadow-xs space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-6 border-b border-[#e5ebe7] items-start">
          <div className="lg:col-span-7 space-y-2">
            <div className="text-xs font-semibold text-[#175638]">
              {activeSeason} · {location.label}
            </div>
            <h2 className="font-serif text-xl md:text-2xl font-bold text-[#113e2e] leading-snug">
              {isAuthenticated && user?.cropId === selectedCropId
                ? `Crop Protection & Advisory for ${activeCropMeta.label}`
                : `Crop Protection & Advisory (${activeCropMeta.label})`}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              {advisory?.advisory?.summary ||
                `Live field protection guidance for ${activeCropMeta.label} in ${activeDistrict} based on current weather telemetry.`}
            </p>
          </div>

          <div className="lg:col-span-5 grid grid-cols-3 gap-4 pt-1">
            <div className="flex flex-col space-y-1">
              <span className="text-[11px] font-semibold text-slate-500">Forecast</span>
              <span className="text-base font-bold text-slate-900">
                {weatherHazard.wmo?.label || 'Syncing'}
              </span>
              <span className="text-xs text-slate-500 notranslate" translate="no">
                {formatWeekdayShortDateOffset(0, now)}
              </span>
            </div>
            <div className="flex flex-col space-y-1">
              <span className="text-[11px] font-semibold text-slate-500">Wind Speed</span>
              <span className="text-base font-bold text-slate-900 tabular-nums notranslate" translate="no">
                {current ? `${Math.round(current.wind_speed_10m)} ` : '-- '}
                <span className="text-xs font-normal text-slate-600">km/h</span>
              </span>
              <span className="text-xs text-slate-500 tabular-nums notranslate" translate="no">
                Gusts {weatherHazard.maxGust} km/h
              </span>
            </div>
            <div className="flex flex-col space-y-1">
              <span className="text-[11px] font-semibold text-slate-500">48h Rainfall</span>
              <span className="text-base font-bold text-slate-900 tabular-nums notranslate" translate="no">
                {weatherHazard.rain48} <span className="text-xs font-normal text-slate-600">mm</span>
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                Peak {weatherHazard.peakProb}% chance
              </span>
            </div>
          </div>
        </div>

        {/* Dynamic Controls & Live Crop Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0">
                <Sprout className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#113e2e]">{activeCropMeta.label}</h3>
                <p className="text-xs text-slate-500">
                  Crop #{activeCropMeta.id}
                  {activeCropMeta.category ? ` · ${activeCropMeta.category}` : ''}
                  {activeCropMeta.season ? ` · ${activeCropMeta.season}` : ''}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="mycrops-crop-select"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Select Crop
                </label>
                <select
                  id="mycrops-crop-select"
                  value={selectedCropId || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (val > 0) setSelectedCropId(val);
                  }}
                  disabled={cropsLoading && selectableCrops.length === 0}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-semibold text-slate-900 cursor-pointer"
                >
                  {selectableCrops.length === 0 ? (
                    <option value="">
                      {cropsLoading ? 'Loading crops...' : 'No crops available'}
                    </option>
                  ) : (
                    selectableCrops.map((crop) => (
                      <option key={crop.id} value={crop.id}>
                        {crop.label}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label
                  htmlFor="mycrops-stage-select"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Growth Stage
                </label>
                <select
                  id="mycrops-stage-select"
                  value={advisoryCropStage}
                  onChange={(e) => dispatch(setAdvisoryCropStage(e.target.value))}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-semibold text-slate-900 cursor-pointer"
                >
                  {CROP_STAGE_OPTIONS.map((stage) => (
                    <option key={stage} value={stage}>
                      {stage}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Live Mandi Snapshot for Selected Crop */}
            <div className="p-4 rounded-xl bg-[#f8faf7] border border-[#e5ebe7] space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-600 inline-flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5 text-[#175638]" />
                  <span>Nearest Mandi Rate</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('market-prices')}
                  className="text-xs font-semibold text-[#175638] hover:underline cursor-pointer"
                >
                  View all →
                </button>
              </div>
              {mandiLoading ? (
                <p className="text-xs text-slate-500">Loading mandi price...</p>
              ) : topMandi ? (
                <div className="tabular-nums">
                  <div className="text-base font-bold text-[#14382d]">
                    ₹{topMandi.modal_price.toLocaleString('en-IN')}/
                    {topMandi.price_unit === 'Quintal' ? 'Qtl' : topMandi.price_unit}
                  </div>
                  <div className="text-xs text-slate-600">
                    {topMandi.mandi_name} · {topMandi.district_name}
                    {typeof topMandi.distance_km === 'number'
                      ? ` (${topMandi.distance_km.toFixed(1)} km)`
                      : ''}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  No nearby mandi quotes available for {activeCropMeta.label}.
                </p>
              )}
            </div>
          </div>

          {/* Right 7 Cols: Live AI Crop Advisory Actions */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-700">
                Live Field Actions ({advisoryCropStage})
              </h3>
              {advisoryLoading && (
                <span className="text-xs text-[#175638] font-medium">Updating...</span>
              )}
            </div>

            {advisory?.advisory?.crop_specific_recommendations?.note && (
              <div className="p-4 rounded-xl bg-[#f2f8f4] border border-[#cbe2d1] text-xs text-slate-700 leading-relaxed">
                <span className="font-semibold text-[#113e2e] block mb-1">
                  Stage Guidance
                </span>
                {advisory.advisory.crop_specific_recommendations.note}
              </div>
            )}

            {liveAdvisories.length > 0 ? (
              <div className="divide-y divide-slate-100 border border-[#e5ebe7] rounded-xl px-4">
                {liveAdvisories.map((item, idx) => (
                  <div key={idx} className="py-3 flex items-start gap-2.5 text-xs">
                    <CheckCircle2 className="w-4 h-4 text-[#175638] shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-slate-900">
                        {item.title}
                        {item.timeframe && (
                          <span className="text-slate-400 font-normal"> · {item.timeframe}</span>
                        )}
                      </div>
                      <p className="text-slate-600 mt-0.5">{item.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : advisoryLoading ? (
              <div className="space-y-2.5 animate-pulse">
                {Array.from({ length: 3 }).map((_, idx) => (
                  <div key={idx} className="h-14 bg-slate-100 rounded-xl" />
                ))}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-[#e5ebe7] bg-[#f8faf7] text-xs text-slate-600">
                {advisory?.advisory?.season_note ||
                  `No immediate weather-triggered field actions reported for ${activeCropMeta.label} at the ${advisoryCropStage} stage.`}
              </div>
            )}

            {activeImdWarnings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                <span className="font-semibold">
                  IMD Warning{activeImdWarnings[0].district ? ` (${activeImdWarnings[0].district})` : ''}:{' '}
                </span>
                {activeImdWarnings[0].dayLabel} · {activeImdWarnings[0].label}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="button"
                onClick={() => setActiveTab('weather')}
                className="text-xs font-semibold text-[#175638] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Open Full Weather &amp; IMD Advisory</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onOpenAiChat}
                className="text-xs font-semibold text-[#113e2e] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#d89c22]" />
                <span>Ask Dost AI about {activeCropMeta.label}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Live Field Checklist & Crop Advisory Profile Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-2xl shadow-xs border border-[#e5ebe7] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-3">
              <div>
                <h2 className="font-serif text-lg font-bold text-[#113e2e]">
                  {t('myCrops.checklistTitle')}
                </h2>
                <p className="text-xs text-slate-500">
                  Live recommendations for {activeCropMeta.label} ({advisoryCropStage})
                </p>
              </div>
              {checklistItems.length > 0 && (
                <span className="font-bold text-sm text-[#113e2e] tabular-nums">
                  {completedCount} / {checklistItems.length} {t('myCrops.itemsCompleted')}
                </span>
              )}
            </div>

            {checklistItems.length > 0 && (
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mb-5">
                <div
                  className="bg-[#113e2e] h-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
            )}

            {advisoryLoading && checklistItems.length === 0 ? (
              <div className="space-y-2.5 animate-pulse">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="h-14 bg-slate-100 rounded-xl" />
                ))}
              </div>
            ) : checklistItems.length > 0 ? (
              <div className="space-y-2.5">
                {checklistItems.map((item) => {
                  const isChecked = Boolean(checkedKeys[item.key]);
                  return (
                    <div
                      key={item.key}
                      onClick={() => toggleItem(item.key)}
                      className={`flex items-start gap-3 p-3.5 rounded-xl transition cursor-pointer select-none border ${
                        isChecked
                          ? 'bg-[#f5faf6] border-[#d4ead7]'
                          : 'bg-white hover:bg-slate-50 border-[#e5ebe7]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={() => {}}
                        className="mt-0.5 w-4 h-4 rounded text-[#113e2e] focus:ring-0 cursor-pointer"
                      />
                      <div className="flex-1">
                        <span
                          className={`text-xs font-semibold block ${
                            isChecked ? 'line-through text-slate-400' : 'text-slate-800'
                          }`}
                        >
                          {item.text}
                        </span>
                        <p className="text-[11px] text-slate-500 mt-0.5">{item.note}</p>
                      </div>
                      {isChecked && <Check className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl border border-[#e5ebe7] bg-[#f8faf7] text-xs text-slate-600">
                No preventive or crop care tasks returned for {location.label} right now.
              </div>
            )}
          </div>

          {checklistItems.length > 0 && (
            <div className="mt-5 pt-4 flex items-center justify-between border-t border-slate-100 text-xs">
              <span className="text-slate-500">Generated from live weather &amp; crop advisory</span>
              <button
                type="button"
                onClick={() => setCheckedKeys({})}
                className="font-semibold text-[#113e2e] hover:underline cursor-pointer"
              >
                Reset Checklist
              </button>
            </div>
          )}
        </div>

        {/* Right 5 cols: Live Crop Profile & Kisan Helpline */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          <div className="bg-white rounded-2xl shadow-xs border border-[#e5ebe7] p-6 space-y-4">
            <div>
              <h3 className="font-serif font-bold text-base text-[#113e2e]">
                Live Field &amp; Advisory Profile
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeSeason} · {location.label}
              </p>
            </div>

            {advisory?.crop_information && (
              <div className="grid grid-cols-2 gap-3 text-xs pt-1">
                <div className="p-3 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                  <span className="text-slate-500 block">Registered Crop</span>
                  <span className="font-bold text-slate-900 mt-0.5 block truncate">
                    {advisory.crop_information.crop_name || activeCropMeta.label}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                  <span className="text-slate-500 block">Advisory Confidence</span>
                  <span className="font-bold text-[#175638] mt-0.5 block capitalize">
                    {advisory.data_quality?.confidence || 'Live'}
                  </span>
                </div>
                {advisory.crop_information.soil_type && (
                  <div className="p-3 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                    <span className="text-slate-500 block">Soil Type</span>
                    <span className="font-bold text-slate-900 mt-0.5 block">
                      {advisory.crop_information.soil_type}
                    </span>
                  </div>
                )}
                {advisory.crop_information.soil_moisture !== null &&
                  advisory.crop_information.soil_moisture !== undefined && (
                    <div className="p-3 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                      <span className="text-slate-500 block">Soil Moisture</span>
                      <span className="font-bold text-slate-900 mt-0.5 block">
                        {String(advisory.crop_information.soil_moisture)}
                      </span>
                    </div>
                  )}
              </div>
            )}

            {isAuthenticated && user ? (
              <div className="p-3.5 rounded-xl bg-[#f5f8f6] border border-[#e5ebe7] text-xs text-slate-700 space-y-1">
                <div className="font-semibold text-slate-900">
                  {user.name}
                  {user.primaryCrop ? ` · ${user.primaryCrop}` : ''}
                  {formatFarmHoldingAcres(user.holding)
                    ? ` · ${formatFarmHoldingAcres(user.holding)}`
                    : ''}
                </div>
                <div className="text-slate-600">
                  {location.label ||
                    [user.village, user.district, user.state].filter(Boolean).join(', ') ||
                    user.location}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => dispatch(openAuthModal())}
                className="w-full py-2.5 px-4 rounded-xl bg-[#113e2e] hover:bg-[#0c2a1f] text-white text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-[#e5b54f]" />
                <span>{t('auth.signIn')}</span>
              </button>
            )}
          </div>

          <div className="bg-[#f2f8f4] border border-[#cbe2d1] rounded-2xl p-6 space-y-4">
            <div>
              <h4 className="font-serif font-bold text-base text-[#113e2e]">
                Kisan Call Centre Helpline
              </h4>
              <p className="text-xs text-slate-600 mt-1">
                Free toll-free agronomic assistance across India ({activeDistrict} region).
              </p>
            </div>
            <div className="flex items-center gap-3">
              <a
                href="tel:18001801551"
                className="flex-1 py-2.5 px-3 rounded-xl bg-white border border-[#cbe2d1] text-[#113e2e] text-xs font-bold text-center hover:bg-[#f8faf7] transition inline-flex items-center justify-center gap-1.5"
              >
                <PhoneCall className="w-4 h-4 text-emerald-700" />
                <span>1800-180-1551</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  onOpenAiChat();
                  showNotice(`Opened Dost AI for ${activeCropMeta.label} field guidance.`);
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[#175638] text-white text-xs font-bold text-center hover:bg-[#12452c] transition cursor-pointer"
              >
                Ask Dost AI
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Live Backend Supported Crops Directory */}
      <CropCatalogSection onNavigateTab={setActiveTab} initialLimit={24} />
    </div>
  );
};
