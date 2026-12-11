/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { ActiveTab, FarmingDetailRecord } from '../../../shared/types';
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
  selectIsAuthenticated,
  selectProfileUi,
} from '../../auth';
import { CropRecommendationsSection } from '../components/CropRecommendationsSection';
import { useCropRecommendations } from '../hooks/useCropRecommendations';
import { buildDefaultCropRecommendInput } from '../services/cropRecommendApi';
import { useNearestMandis } from '../../market';
import {
  CROP_STAGE_OPTIONS,
  describeWmoCode,
  getActiveImdWarningEntries,
  selectWeatherAdvisoryUi,
  selectWeatherImdUi,
  selectWeatherUi,
  setAdvisoryCropStage,
  useWeatherAdvisorySync,
} from '../../weather';
import {
  formatFarmHoldingAcres,
  formatMandiMarketDate,
  formatWeekdayShortDateOffset,
  getCurrentAgriSeason,
  useLiveNow,
} from '../../../shared/utils/dateTime';
import { useResolvedLocationIds } from '../../../shared/hooks/useResolvedLocationIds';
import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Layers,
  LogIn,
  Plus,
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

export const MyCropsView: React.FC<MyCropsViewProps> = memo(({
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
  const { profileLoaded, profileError } = useAppSelector(selectProfileUi);
  const { crops: cropOptions, cropsLoaded, cropsLoading, cropsError } =
    useAppSelector(selectCropOptionsUi);
  const { location, current, forecast } = useAppSelector(selectWeatherUi);
  const { advisory, advisoryLoading, advisoryCropStage } = useAppSelector(selectWeatherAdvisoryUi);
  const { warnings: imdWarnings } = useAppSelector(selectWeatherImdUi);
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

  const farmingPlots = useMemo<FarmingDetailRecord[]>(
    () => (isAuthenticated && Array.isArray(user?.farmingDetails) ? user.farmingDetails : []),
    [isAuthenticated, user?.farmingDetails]
  );

  // Strictly build crop list from the authenticated user's own registered crops & farms
  const selectableCrops = useMemo(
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
    () => (isAuthenticated ? resolvePrimaryCropId(user, selectableCrops) : 0),
    [isAuthenticated, selectableCrops, user]
  );

  const [selectedPlotId, setSelectedPlotId] = useState<number | null>(() =>
    user?.farmingDetailsId ?? user?.farmingDetails?.[0]?.id ?? null
  );

  const [selectedCropId, setSelectedCropId] = useState<number>(() => resolvedPrimaryCropId);

  useEffect(() => {
    if (farmingPlots.length === 0) {
      setSelectedPlotId(null);
      return;
    }
    if (!selectedPlotId || !farmingPlots.some((p) => p.id === selectedPlotId)) {
      const preferred =
        (user?.farmingDetailsId &&
          farmingPlots.find((p) => p.id === user.farmingDetailsId)) ||
        farmingPlots[0];
      setSelectedPlotId(preferred.id);
    }
  }, [farmingPlots, selectedPlotId, user?.farmingDetailsId]);

  const activeFarmPlot = useMemo(
    () =>
      farmingPlots.find((p) => p.id === selectedPlotId) ?? farmingPlots[0] ?? null,
    [farmingPlots, selectedPlotId]
  );

  useEffect(() => {
    if (!isAuthenticated || selectableCrops.length === 0) {
      if (selectedCropId !== 0) setSelectedCropId(0);
      return;
    }
    if (!selectableCrops.some((c) => c.id === selectedCropId)) {
      const preferredId =
        resolvedPrimaryCropId > 0 &&
        selectableCrops.some((c) => c.id === resolvedPrimaryCropId)
          ? resolvedPrimaryCropId
          : selectableCrops[0].id;
      setSelectedCropId(preferredId);
    }
  }, [isAuthenticated, resolvedPrimaryCropId, selectableCrops, selectedCropId]);

  const handleSelectFarmPlot = useCallback((plot: FarmingDetailRecord) => {
    setSelectedPlotId(plot.id);
    if (plot.crop_id > 0) {
      setSelectedCropId(plot.crop_id);
    }
  }, []);

  const activeCropMeta = useMemo(() => {
    if (!isAuthenticated || selectedCropId <= 0) return null;
    return selectableCrops.find((c) => c.id === selectedCropId) ?? null;
  }, [isAuthenticated, selectableCrops, selectedCropId]);

  useWeatherAdvisorySync({ includeImdDistrict: false });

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

  const { mandis: nearestMandis, loading: mandiLoading } = useNearestMandis({
    userId: resolvedAuthUserId ?? 3,
    cropId: selectedCropId,
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    enabled: selectedCropId > 0,
    waitingForDeps: resolvingLocationIds || (isAuthenticated && resolvedAuthUserId === null),
  });

  const topMandi = nearestMandis[0] ?? null;

  const activeSeason = useMemo(() => getCurrentAgriSeason(now), [now]);

  const primaryRecommendPlot = useMemo(
    () =>
      (user?.farmingDetailsId &&
        farmingPlots.find((p) => p.id === user.farmingDetailsId)) ||
      farmingPlots[0] ||
      null,
    [farmingPlots, user?.farmingDetailsId]
  );

  const baseRecommendInput = useMemo(
    () =>
      buildDefaultCropRecommendInput({
        userId: resolvedAuthUserId,
        locationLabel: location.label,
        state: defaultState,
        district: defaultDistrict,
        user: isAuthenticated ? user : null,
        activeFarmPlot: activeFarmPlot ?? primaryRecommendPlot,
        soilTypeFallback: advisory?.crop_information?.soil_type || undefined,
        seasonLabel: activeSeason,
        language,
        topN: 5,
      }),
    [
      activeFarmPlot,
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
    (isAuthenticated && (resolvedAuthUserId === null || (!profileLoaded && !profileError)));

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

  const toggleItem = useCallback((key: string) => {
    setCheckedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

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
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* Top Breadcrumb & Action Row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-2 border-b border-[#e5ebe7]">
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
          <div className="flex flex-wrap items-center gap-2.5 mt-1">
            <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#113e2e] tracking-tight">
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

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => dispatch(setAddFarmModalOpen(true))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0c2a1f] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
              <span>Add Farm</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => dispatch(openAuthModal())}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0c2a1f] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5 text-[#e5b54f]" />
              <span>{t('auth.signIn')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact Multi-Farm Switcher from Profile */}
      {isAuthenticated && farmingPlots.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#d2e5d7] px-3.5 py-2.5 shadow-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Layers className="w-3.5 h-3.5 text-[#175638] shrink-0" />
              <h2 className="text-xs sm:text-sm font-bold text-[#113e2e] truncate">
                My Registered Farms ({farmingPlots.length})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => dispatch(setAddFarmModalOpen(true))}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#d5e7db] bg-[#f8faf7] hover:bg-[#edf5ee] text-[11px] font-semibold text-[#113e2e] transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Plus className="w-3 h-3 text-[#175638]" />
              <span>Add Farm</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2">
            {farmingPlots.map((plot, idx) => {
              const isSelected = activeFarmPlot?.id === plot.id;
              const plotCropName =
                plot.crop_name ||
                cropOptions.find((c) => c.id === plot.crop_id)?.label ||
                `Crop #${plot.crop_id}`;
              const plotHolding = formatFarmHoldingAcres(plot.farm_holding);
              const metaLine =
                [plot.crop_variety, plot.farming_type, plot.soil_type, plot.irrigation_method]
                  .filter(Boolean)
                  .slice(0, 2)
                  .join(' · ') ||
                (plot.cultivation_start_date || plot.expected_harvest_date
                  ? `${
                      plot.cultivation_start_date
                        ? formatMandiMarketDate(plot.cultivation_start_date)
                        : '—'
                    } → ${
                      plot.expected_harvest_date
                        ? formatMandiMarketDate(plot.expected_harvest_date)
                        : '—'
                    }`
                  : '');
              return (
                <button
                  key={`mycrops-plot-${plot.id}`}
                  type="button"
                  onClick={() => handleSelectFarmPlot(plot)}
                  className={`text-left px-2.5 py-1.5 rounded-xl border transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#f1f8f3] border-[#175638] shadow-xs'
                      : 'bg-[#f8faf7] hover:bg-white border-[#e2ece3]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[#14382d] truncate">
                      {plotCropName}
                    </span>
                    <span className="text-[10px] font-semibold text-[#175638] shrink-0 tabular-nums">
                      {plotHolding || `#${idx + 1}`}
                    </span>
                  </div>
                  {metaLine ? (
                    <div className="text-[10px] text-slate-500 truncate mt-0.5 tabular-nums">
                      {metaLine}
                    </div>
                  ) : (
                    (plot.cultivation_start_date || plot.expected_harvest_date) && (
                      <div className="flex items-center gap-1 text-[10px] text-slate-500 truncate mt-0.5 tabular-nums">
                        <Calendar className="w-2.5 h-2.5 text-[#175638] shrink-0" />
                        <span>
                          {plot.cultivation_start_date
                            ? formatMandiMarketDate(plot.cultivation_start_date)
                            : '—'}{' '}
                          →{' '}
                          {plot.expected_harvest_date
                            ? formatMandiMarketDate(plot.expected_harvest_date)
                            : '—'}
                        </span>
                      </div>
                    )
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Dynamic Crop & Weather Protection Banner */}
      <section className="rounded-2xl bg-white border border-[#d2e5d7] p-4 sm:p-5 shadow-xs space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pb-4 border-b border-[#e5ebe7] items-start">
          <div className="lg:col-span-7 space-y-1.5">
            <div className="text-xs font-semibold text-[#175638]">
              {activeSeason} · {location.label}
            </div>
            <h2 className="font-serif text-xl font-bold text-[#113e2e] leading-snug">
              {activeCropMeta
                ? `Crop Protection & Advisory for ${activeCropMeta.label}`
                : 'My Crop Protection & Advisory'}
            </h2>
            {(advisory?.advisory?.summary || advisory?.advisory?.weather_summary) && (
              <p className="text-sm text-slate-600 leading-relaxed">
                {advisory.advisory.summary || advisory.advisory.weather_summary}
              </p>
            )}
          </div>

          <div className="lg:col-span-5 grid grid-cols-3 gap-3 pt-1">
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-5 space-y-4">
            {activeCropMeta ? (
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
            ) : (
              <div className="p-3.5 rounded-xl bg-[#f8faf7] border border-[#e5ebe7] flex items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  {isAuthenticated
                    ? 'Add a farm to view crop-specific advisories and mandi prices.'
                    : 'Sign in to view your registered crops.'}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    isAuthenticated
                      ? dispatch(setAddFarmModalOpen(true))
                      : dispatch(openAuthModal())
                  }
                  className="px-3 py-1.5 rounded-lg bg-[#113e2e] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isAuthenticated ? 'Add Farm' : t('auth.signIn')}
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="mycrops-crop-select"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  My Crop
                </label>
                <select
                  id="mycrops-crop-select"
                  value={selectedCropId || ''}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (val > 0) setSelectedCropId(val);
                  }}
                  disabled={selectableCrops.length === 0}
                  className="w-full h-9 px-3 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-semibold text-slate-900 cursor-pointer disabled:opacity-60"
                >
                  {selectableCrops.length === 0 ? (
                    <option value="">
                      {isAuthenticated ? 'No crops added yet' : 'Sign in to load your crops'}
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
            {selectedCropId > 0 && (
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
                    No nearby mandi quotes available{activeCropMeta ? ` for ${activeCropMeta.label}` : ''}.
                  </p>
                )}
              </div>
            )}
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
            ) : advisory?.advisory?.season_note ? (
              <div className="p-4 rounded-xl border border-[#e5ebe7] bg-[#f8faf7] text-xs text-slate-600">
                {advisory.advisory.season_note}
              </div>
            ) : null}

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
                <span>Ask Dost AI{activeCropMeta ? ` about ${activeCropMeta.label}` : ''}</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Live Field Checklist & Crop Advisory Profile Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {(advisoryLoading || checklistItems.length > 0) && (
          <div className="lg:col-span-7 bg-white rounded-2xl shadow-xs border border-[#e5ebe7] p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="font-serif text-lg font-bold text-[#113e2e]">
                    {t('myCrops.checklistTitle')}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Live recommendations{activeCropMeta ? ` for ${activeCropMeta.label}` : ''} ({advisoryCropStage})
                  </p>
                </div>
              {checklistItems.length > 0 && (
                <span className="font-bold text-sm text-[#113e2e] tabular-nums">
                  {completedCount} / {checklistItems.length} {t('myCrops.itemsCompleted')}
                </span>
              )}
            </div>

            {checklistItems.length > 0 && (
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden mb-4">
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
            ) : (
              <div className="space-y-2">
                {checklistItems.map((item) => {
                  const isChecked = Boolean(checkedKeys[item.key]);
                  return (
                    <div
                      key={item.key}
                      onClick={() => toggleItem(item.key)}
                      className={`flex items-start gap-3 p-3 rounded-xl transition cursor-pointer select-none border ${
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
            )}
          </div>

          {checklistItems.length > 0 && (
            <div className="mt-4 pt-3 flex items-center justify-between border-t border-slate-100 text-xs">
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
        )}

        {/* Right: Live Crop Profile */}
        <div
          className={`${
            advisoryLoading || checklistItems.length > 0 ? 'lg:col-span-5' : 'lg:col-span-12'
          } flex flex-col gap-4`}
        >
          <div className="bg-white rounded-2xl shadow-xs border border-[#e5ebe7] p-4 sm:p-5 space-y-3">
            <div>
              <h3 className="font-serif font-bold text-base text-[#113e2e]">
                Live Field &amp; Advisory Profile
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {activeSeason} · {location.label}
              </p>
            </div>

            {advisory?.crop_information && (
              <div className="grid grid-cols-2 gap-2.5 text-xs pt-0.5">
                <div className="p-2.5 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                  <span className="text-slate-500 block">Registered Crop</span>
                  <span className="font-bold text-slate-900 mt-0.5 block truncate">
                    {advisory.crop_information.crop_name || activeCropMeta?.label || '—'}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                  <span className="text-slate-500 block">Advisory Confidence</span>
                  <span className="font-bold text-[#175638] mt-0.5 block capitalize">
                    {advisory.data_quality?.confidence || 'Live'}
                  </span>
                </div>
                {advisory.crop_information.soil_type && (
                  <div className="p-2.5 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                    <span className="text-slate-500 block">Soil Type</span>
                    <span className="font-bold text-slate-900 mt-0.5 block">
                      {advisory.crop_information.soil_type}
                    </span>
                  </div>
                )}
                {advisory.crop_information.soil_moisture !== null &&
                  advisory.crop_information.soil_moisture !== undefined && (
                    <div className="p-2.5 rounded-xl bg-[#f8faf7] border border-[#e5ebe7]">
                      <span className="text-slate-500 block">Soil Moisture</span>
                      <span className="font-bold text-slate-900 mt-0.5 block">
                        {String(advisory.crop_information.soil_moisture)}
                      </span>
                    </div>
                  )}
              </div>
            )}

            {isAuthenticated && user ? (
              <div className="p-3 rounded-xl bg-[#f5f8f6] border border-[#e5ebe7] text-xs text-slate-700 space-y-1">
                <div className="font-semibold text-slate-900">
                  {user.name}
                  {user.primaryCrop ? ` · ${user.primaryCrop}` : ''}
                  {(holdingSync.effectiveTotalHolding > 0 ||
                    formatFarmHoldingAcres(user.holding)) &&
                    ` · ${
                      holdingSync.effectiveTotalHolding > 0
                        ? `${formatHoldingNumericString(holdingSync.effectiveTotalHolding)} Acres`
                        : formatFarmHoldingAcres(user.holding)
                    }`}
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
        </div>
      </section>

      {/* AI Crop Recommendations Planner (POST /ai/api/v1/crops/recommend) */}
      <CropRecommendationsSection
        id="mycrops-ai-planner"
        variant="full"
        data={recommendData}
        loading={recommendLoading}
        error={recommendError}
        baseInput={baseRecommendInput}
        onSubmitCustom={submitRecommendations}
        onRefetch={refetchRecommendations}
        onNavigateTab={setActiveTab}
        onOpenAiChat={onOpenAiChat}
      />
    </div>
  );
});
