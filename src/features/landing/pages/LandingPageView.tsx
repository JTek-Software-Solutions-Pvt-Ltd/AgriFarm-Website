/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ActiveTab } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  PLATFORM_MODULES,
  PlatformModuleIconName,
} from '../../../app/config/platformModules';
import {
  decodeJwtPayload,
  fetchCropList,
  resolveNumericUserId,
  selectAuthToken,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
} from '../../auth';
import {
  describeWmoCode,
  getActiveImdWarningEntries,
  selectWeatherAdvisoryUi,
  selectWeatherImdUi,
  selectWeatherUi,
} from '../../weather';
import { useWeatherAdvisorySync } from '../../weather/hooks/useWeatherAdvisorySync';
import { useResolvedLocationIds } from '../../../shared/hooks/useResolvedLocationIds';
import { useNearestMandis } from '../../market/hooks/useNearestMandis';
import { useCropPriceCompare } from '../../market/hooks/useCropPriceCompare';
import {
  formatFarmHoldingAcres,
  formatMandiCompareRefLabel,
} from '../../../shared/utils/dateTime';
import heroFarmerImg from '../../../Assets/images/hero_farmer_previous.jpg';
import heroFarmlandFallbackImg from '../../../Assets/images/hero_indian_farmland_1796817621328.jpg';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Calendar,
  CheckCircle2,
  CloudSun,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  Mic,
  Sprout,
  TrendingUp,
  UserCog,
} from 'lucide-react';

interface LandingPageViewProps {
  onEnterWorkspace: (tab?: ActiveTab) => void;
  onOpenDostAi: () => void;
}

function renderModuleIcon(iconName: PlatformModuleIconName): React.ReactNode {
  switch (iconName) {
    case 'overview':
      return <LayoutDashboard className="w-5 h-5" />;
    case 'my-crops':
      return <Sprout className="w-5 h-5" />;
    case 'crop-calendar':
      return <Calendar className="w-5 h-5" />;
    case 'diseases-library':
      return <BookOpen className="w-5 h-5" />;
    case 'market-prices':
      return <TrendingUp className="w-5 h-5" />;
    case 'crop-doctor':
      return <Activity className="w-5 h-5" />;
    case 'weather':
      return <CloudSun className="w-5 h-5" />;
    case 'notifications':
      return <MessageSquare className="w-5 h-5" />;
    case 'profile':
      return <UserCog className="w-5 h-5" />;
  }
}

export const LandingPageView: React.FC<LandingPageViewProps> = ({
  onEnterWorkspace,
  onOpenDostAi,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const [heroSrc, setHeroSrc] = useState(heroFarmerImg);
  const [heroImageFailed, setHeroImageFailed] = useState(false);

  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const token = useAppSelector(selectAuthToken);
  const { crops, cropsLoaded, cropsLoading, cropsError } = useAppSelector(selectCropOptionsUi);
  const { location, current, forecast, loading: weatherLoading } = useAppSelector(selectWeatherUi);
  const { advisory } = useAppSelector(selectWeatherAdvisoryUi);
  const { warnings: imdWarnings } = useAppSelector(selectWeatherImdUi);

  useEffect(() => {
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
  }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

  useWeatherAdvisorySync({ includeImdDistrict: true });

  const decodedJwt = useMemo(() => (token ? decodeJwtPayload(token) : null), [token]);
  const resolvedAuthUserId = useMemo(() => {
    const raw = resolveNumericUserId(user, decodedJwt);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
  }, [decodedJwt, user]);

  const activeCropId = useMemo(() => {
    if (isAuthenticated && user?.cropId && user.cropId > 0) return user.cropId;
    return crops[0]?.id ?? 0;
  }, [crops, isAuthenticated, user?.cropId]);

  const activeCropName = useMemo(() => {
    const match = crops.find((c) => c.id === activeCropId);
    if (match) return match.label;
    if (user?.primaryCrop) return user.primaryCrop;
    return '';
  }, [crops, activeCropId, user?.primaryCrop]);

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

  const { mandis: nearestMandis, loading: mandisLoading } = useNearestMandis({
    userId: resolvedAuthUserId ?? 3,
    cropId: activeCropId,
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    enabled: activeCropId > 0,
    waitingForDeps: resolvingLocationIds || (isAuthenticated && resolvedAuthUserId === null),
  });

  const { comparisons: priceComparisons, compareByMandiId } = useCropPriceCompare({
    cropId: activeCropId,
    days: 2,
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    enabled: activeCropId > 0,
    waitingForDeps: resolvingLocationIds || (isAuthenticated && resolvedAuthUserId === null),
    fallbackToWiderWindow: true,
  });

  const topMandi = nearestMandis[0] ?? null;
  const topCompare =
    (topMandi ? compareByMandiId.get(topMandi.mandi_id) : undefined) ??
    priceComparisons[0] ??
    null;
  const activeImdWarnings = useMemo(() => getActiveImdWarningEntries(imdWarnings), [imdWarnings]);
  const topWeatherAlert = advisory?.advisory?.weather_alerts?.[0] ?? null;
  const advisoryAlertsCount = advisory?.advisory?.weather_alerts?.length ?? 0;
  const totalLiveAlerts = activeImdWarnings.length + advisoryAlertsCount;

  const activeDistrict = useMemo(
    () => defaultDistrict || location.label.split(',')[0].trim() || 'Regional',
    [defaultDistrict, location.label]
  );

  const currentWmo = useMemo(
    () => (current ? describeWmoCode(current.weather_code, current.is_day) : null),
    [current]
  );

  const next48Rain = useMemo(
    () =>
      Math.round(
        forecast.slice(0, 2).reduce((sum, item) => sum + item.precipitation_sum, 0) * 10
      ) / 10,
    [forecast]
  );

  const isRiskElevated = Boolean(
    activeImdWarnings.length > 0 ||
      topWeatherAlert ||
      (current &&
        (current.relative_humidity_2m >= 75 ||
          current.wind_gusts_10m >= 30 ||
          current.rain > 0))
  );

  const getModuleLiveMeta = useMemo(() => {
    return (id: ActiveTab): string | null => {
      switch (id) {
        case 'overview':
          return location.label;
        case 'my-crops':
          if (activeCropName) return activeCropName;
          return crops.length > 0 ? `${crops.length} crops synced` : null;
        case 'market-prices':
          if (topMandi) {
            const unit = topMandi.price_unit === 'Quintal' ? 'Qtl' : topMandi.price_unit;
            return `₹${topMandi.modal_price.toLocaleString('en-IN')}/${unit} · ${topMandi.mandi_name}`;
          }
          return mandisLoading ? 'Syncing rates...' : null;
        case 'weather':
          if (current) {
            return `${Math.round(current.temperature_2m)}°C · ${currentWmo?.label || 'Live'} · ${location.label}`;
          }
          return weatherLoading ? 'Syncing telemetry...' : location.label;
        case 'notifications':
          return totalLiveAlerts > 0
            ? `${totalLiveAlerts} active ${totalLiveAlerts === 1 ? 'advisory' : 'advisories'}`
            : `Monitoring ${location.label}`;
        case 'profile':
          return isAuthenticated && user
            ? `${user.name} · ${user.district || user.state || 'Verified'}`
            : 'Farmer account & plot sync';
        default:
          return null;
      }
    };
  }, [
    activeCropName,
    crops.length,
    current,
    currentWmo?.label,
    isAuthenticated,
    location.label,
    mandisLoading,
    topMandi,
    totalLiveAlerts,
    user,
    weatherLoading,
  ]);

  return (
    <div className="flex-1 w-full bg-[#F3F6F1]">
      {/* Hero Section: Real-Time Regional Overview */}
      <section className="pt-5 pb-8 lg:pt-8 lg:pb-10">
        <div className="max-w-[1560px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
            {/* Left Column: Core Proposition & Actions */}
            <div className="lg:col-span-6 flex flex-col justify-center space-y-4 text-left">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
                <span className="font-semibold text-[#175638]">India Agricultural Workspace</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-[#175638]" />
                  <span>{location.label}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{PLATFORM_MODULES.length} Workspace Modules</span>
              </div>

              <h1 className="text-4xl sm:text-5xl font-serif font-bold text-[#113E2E] tracking-tight leading-[1.12] [text-wrap:balance]">
                {t('landing.heroTitle')}
              </h1>

              <p className="text-base text-slate-700 leading-relaxed max-w-xl">
                {t('landing.heroSub')}
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onEnterWorkspace('overview')}
                  className="inline-flex items-center gap-2 bg-[#113E2E] hover:bg-[#0a291f] text-white text-sm font-semibold px-6 py-3 rounded-xl transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <span>{t('landing.launchWorkspace')}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenDostAi}
                  className="inline-flex items-center gap-2 bg-white hover:bg-slate-50 text-[#113E2E] border border-[#dce7de] font-semibold text-sm px-5 py-3 rounded-xl transition cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Mic className="w-4 h-4 text-[#175638]" />
                  <span>{t('landing.askDostAiDemo')}</span>
                </button>
              </div>
            </div>

            {/* Right Column: Farmer Showcase Card Matching Reference Frame with 100% Live Data */}
            <div className="lg:col-span-6 flex items-center justify-center py-6 sm:py-8 px-2 sm:px-6">
              <div className="relative w-full max-w-md lg:max-w-[500px] bg-white rounded-[28px] p-3 border-[4px] border-[#d3f5df] shadow-xl">
                <div className="rounded-[20px] overflow-hidden bg-[#062319]">
                  {!heroImageFailed ? (
                    <img
                      src={heroSrc}
                      alt={`Indian farmer monitoring field telemetry in ${activeDistrict}`}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        if (heroSrc !== heroFarmlandFallbackImg) {
                          setHeroSrc(heroFarmlandFallbackImg);
                        } else {
                          setHeroImageFailed(true);
                        }
                      }}
                      className="w-full h-[280px] sm:h-[325px] object-cover object-top block"
                    />
                  ) : (
                    <div
                      aria-hidden="true"
                      className="w-full h-[280px] sm:h-[325px] bg-gradient-to-br from-[#175638] via-[#113E2E] to-[#062319]"
                    />
                  )}

                  {/* Dark Emerald Bottom Caption Strip */}
                  <div className="bg-[#062319] px-5 pt-4 pb-12 sm:pb-11">
                    <p className="text-sm font-bold text-[#34d399]">
                      Real-Time Agronomic Advisory
                    </p>
                    <p className="text-xs text-slate-200 mt-1 line-clamp-1">
                      {advisory?.advisory?.summary ||
                        advisory?.advisory?.weather_summary ||
                        `Live crop, weather & mandi directives in ${activeDistrict}`}
                    </p>
                  </div>
                </div>

                {/* Floating Box 1 (Top-Left): Live Weather & Crop Status */}
                <button
                  type="button"
                  onClick={() => onEnterWorkspace('weather')}
                  className="absolute -top-5 -left-2 sm:-left-7 bg-white rounded-2xl p-3 sm:p-3.5 shadow-lg border border-[#d8efe0] flex items-center gap-3 text-left max-w-[255px] sm:max-w-[285px] hover:border-[#175638]/50 transition cursor-pointer z-20"
                >
                  <span className="w-9 h-9 rounded-xl bg-[#e6f6ec] text-[#115e3b] flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="text-xs sm:text-sm font-bold text-[#113E2E] truncate tabular-nums notranslate"
                        translate="no"
                      >
                        {current
                          ? `${Math.round(current.temperature_2m * 10) / 10}°C · ${
                              currentWmo?.label || 'Live'
                            }`
                          : weatherLoading
                            ? 'Syncing Weather...'
                            : activeCropName || 'Live Telemetry'}
                      </span>
                      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    </div>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5 tabular-nums">
                      {activeCropName
                        ? `${activeCropName}${
                            user?.holding ? ` · ${formatFarmHoldingAcres(user.holding)}` : ''
                          } · ${activeDistrict}`
                        : `${location.label}${
                            current ? ` · RH ${current.relative_humidity_2m}%` : ''
                          }`}
                    </p>
                  </div>
                </button>

                {/* Floating Box 2 (Mid-Right): Real Weather / Risk Warning */}
                <button
                  type="button"
                  onClick={() =>
                    onEnterWorkspace(totalLiveAlerts > 0 ? 'notifications' : 'weather')
                  }
                  className="flex absolute top-[42%] right-0 sm:-right-7 bg-white rounded-2xl p-3 sm:p-3.5 shadow-lg border border-slate-100 items-start gap-2.5 sm:gap-3 text-left max-w-[215px] sm:max-w-[265px] hover:border-[#175638]/40 transition cursor-pointer z-20"
                >
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isRiskElevated
                        ? 'bg-red-50 text-red-600'
                        : 'bg-[#e6f6ec] text-[#115e3b]'
                    }`}
                  >
                    {isRiskElevated ? (
                      <AlertTriangle className="w-5 h-5" />
                    ) : (
                      <CloudSun className="w-5 h-5" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <div
                      className={`text-xs font-bold truncate ${
                        isRiskElevated ? 'text-red-800' : 'text-[#113E2E]'
                      }`}
                    >
                      {activeImdWarnings.length > 0
                        ? `IMD Alert · ${activeImdWarnings[0].dayLabel}`
                        : topWeatherAlert
                          ? topWeatherAlert.type.replace(/_/g, ' ')
                          : current && current.relative_humidity_2m >= 75
                            ? 'High Humidity Risk'
                            : 'Field Weather Outlook'}
                    </div>
                    <p className="text-[11px] text-slate-600 leading-snug mt-0.5 line-clamp-2">
                      {activeImdWarnings.length > 0
                        ? `${activeImdWarnings[0].label}${
                            activeImdWarnings[0].district
                              ? ` · ${activeImdWarnings[0].district}`
                              : ''
                          }`
                        : topWeatherAlert
                          ? topWeatherAlert.farmer_action || topWeatherAlert.description
                          : current
                            ? `RH ${current.relative_humidity_2m}% · Wind ${Math.round(
                                current.wind_speed_10m
                              )} km/h · 48h rain ${next48Rain} mm`
                            : `Monitoring alerts across ${activeDistrict}`}
                    </p>
                  </div>
                </button>

                {/* Floating Box 3 (Bottom-Left): Live Nearest Mandi Rate */}
                <button
                  type="button"
                  onClick={() => onEnterWorkspace('market-prices')}
                  className="absolute -bottom-5 -left-2 sm:-left-6 bg-white rounded-2xl p-3 sm:p-3.5 shadow-lg border border-[#f5ecd4] flex items-center gap-3 text-left max-w-[275px] sm:max-w-[315px] hover:border-amber-300 transition cursor-pointer z-20"
                >
                  <span className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                    <TrendingUp className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[#113E2E] truncate">
                        {topMandi
                          ? topMandi.crop_name || activeCropName || 'Nearest Mandi'
                          : topCompare?.crop_name || 'Mandi Price Live'}
                      </span>
                      <span
                        className="bg-[#e6f6ec] text-[#115e3b] px-1.5 py-0.5 rounded-md text-[11px] font-bold tabular-nums shrink-0 notranslate"
                        translate="no"
                      >
                        {topMandi
                          ? `₹${topMandi.modal_price.toLocaleString('en-IN')}/${
                              topMandi.price_unit === 'Quintal' ? 'qtl' : topMandi.price_unit
                            }`
                          : topCompare
                            ? `₹${topCompare.modal_price.toLocaleString('en-IN')}/qtl`
                            : mandisLoading
                              ? 'Syncing...'
                              : 'Compare'}
                      </span>
                      {topCompare &&
                        topCompare.price_difference !== null &&
                        topCompare.price_trend !== 'NO_PREVIOUS_DATA' && (
                          <span
                            className={`text-[10px] font-bold tabular-nums shrink-0 ${
                              topCompare.price_trend === 'INCREASED' || topCompare.price_difference > 0
                                ? 'text-[#175638]'
                                : topCompare.price_trend === 'DECREASED' || topCompare.price_difference < 0
                                  ? 'text-red-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {topCompare.price_difference > 0
                              ? '↑ +'
                              : topCompare.price_difference < 0
                                ? '↓ -'
                                : '⇄ '}
                            ₹{Math.abs(topCompare.price_difference).toLocaleString('en-IN')}{' '}
                            {formatMandiCompareRefLabel(
                              topCompare.market_date,
                              topCompare.previous_market_date
                            )}
                          </span>
                        )}
                    </div>
                    <p className="text-[11px] text-slate-600 truncate mt-0.5">
                      {topMandi
                        ? `${topMandi.mandi_name} · ${topMandi.district_name}${
                            topMandi.market_date ? ` (${topMandi.market_date})` : ''
                          }`
                        : topCompare
                          ? `${topCompare.mandi_name} · ${topCompare.district_name} (${topCompare.market_date})`
                          : `Live APMC rates near ${activeDistrict}`}
                    </p>
                  </div>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dynamic Workspace Modules Showcase (automatically reflects PLATFORM_MODULES registry) */}
      <section className="py-8 sm:py-10 bg-white border-y border-[#dce7de]">
        <div className="max-w-[1560px] mx-auto px-4 sm:px-6">
          <div className="max-w-3xl mb-6 space-y-1.5">
            <div className="text-xs font-semibold text-[#175638]">
              Workspace Architecture · {PLATFORM_MODULES.length} Integrated Modules
            </div>
            <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#113E2E] [text-wrap:balance]">
              {t('landing.featuresHeading')}
            </h2>
            <p className="text-sm text-slate-600">{t('landing.featuresSub')}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PLATFORM_MODULES.map((mod) => {
              const liveMeta = getModuleLiveMeta(mod.id);
              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => onEnterWorkspace(mod.id)}
                  className="bg-[#F8FAF7] border border-[#dce7de] rounded-2xl p-4 hover:bg-white hover:border-[#175638]/50 transition text-left cursor-pointer group flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                      <span className="font-medium text-[#175638]">{mod.category}</span>
                      <span className="w-8 h-8 rounded-xl bg-white border border-[#dce7de] text-[#113E2E] flex items-center justify-center shrink-0">
                        {renderModuleIcon(mod.iconName)}
                      </span>
                    </div>
                    <h3 className="font-bold text-base text-[#113E2E]">
                      {t(mod.translationKey)}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{mod.summary}</p>
                  </div>

                  <div className="pt-3 border-t border-slate-200/70 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 truncate tabular-nums">
                      {liveMeta || mod.ctaLabel}
                    </span>
                    <span className="font-semibold text-[#113E2E] group-hover:text-[#175638] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <span>{mod.ctaLabel}</span>
                      <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </button>
              );
            })}

            {/* Live AI Assistant Module Card */}
            <button
              type="button"
              onClick={onOpenDostAi}
              className="bg-[#F2F8F4] border border-[#cbe2d1] rounded-2xl p-4 hover:bg-white hover:border-[#175638]/50 transition text-left cursor-pointer group flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-medium text-[#175638]">Conversational AI</span>
                  <span className="w-8 h-8 rounded-xl bg-[#113E2E] text-[#E5B54F] flex items-center justify-center shrink-0">
                    <Mic className="w-5 h-5" />
                  </span>
                </div>
                <h3 className="font-bold text-base text-[#113E2E]">Dost AI Voice &amp; Chat</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Multilingual agricultural assistant with automatic voice language detection for Telugu, Hindi, and English.
                </p>
              </div>

              <div className="pt-3 border-t border-[#d8e9dc] flex items-center justify-between gap-2 text-xs">
                <span className="text-slate-600 truncate">Auto language detection</span>
                <span className="font-semibold text-[#113E2E] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                  <span>{t('nav.startChat')}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                </span>
              </div>
            </button>
          </div>
        </div>
      </section>

      {/* Live Real-Data Telemetry Strip (Replaces static impact counters) */}
      <section className="py-8 bg-[#113E2E] text-white">
        <div className="max-w-[1560px] mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="space-y-1">
              <p className="text-3xl sm:text-4xl font-bold font-serif text-[#E5B54F] tabular-nums">
                {PLATFORM_MODULES.length}
              </p>
              <p className="text-xs text-emerald-100 font-medium">Active Workspace Modules</p>
            </div>
            <div className="space-y-1">
              <p className="text-3xl sm:text-4xl font-bold font-serif text-[#E5B54F] tabular-nums">
                {cropsLoaded ? crops.length : cropsLoading ? '...' : '—'}
              </p>
              <p className="text-xs text-emerald-100 font-medium">Synced Directory Crops</p>
            </div>
            <div className="space-y-1">
              <p className="text-3xl sm:text-4xl font-bold font-serif text-[#E5B54F] tabular-nums notranslate" translate="no">
                {current ? `${Math.round(current.temperature_2m)}°C` : '--°C'}
              </p>
              <p className="text-xs text-emerald-100 font-medium truncate">
                Live Temp · {location.label}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-3xl sm:text-4xl font-bold font-serif text-[#E5B54F] tabular-nums notranslate" translate="no">
                {topMandi
                  ? `₹${topMandi.modal_price.toLocaleString('en-IN')}`
                  : `${totalLiveAlerts}`}
              </p>
              <p className="text-xs text-emerald-100 font-medium truncate">
                {topMandi
                  ? `${topMandi.crop_name || activeCropName} / ${topMandi.price_unit === 'Quintal' ? 'Qtl' : topMandi.price_unit} (${topMandi.mandi_name})`
                  : 'Active Field Advisories'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="py-8 bg-white border-t border-[#dce7de]">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="space-y-1.5 text-center md:text-left">
            <h2 className="text-2xl sm:text-3xl font-serif font-bold text-[#113E2E]">
              {t('landing.ctaHeading')}
            </h2>
            <p className="text-sm text-slate-600 max-w-xl">{t('landing.ctaSub')}</p>
          </div>
          <button
            type="button"
            onClick={() => onEnterWorkspace('overview')}
            className="px-6 py-3.5 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] text-white font-semibold text-sm transition cursor-pointer inline-flex items-center gap-2 whitespace-nowrap shrink-0"
          >
            <span>{t('landing.enterWorkspace')}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
};
