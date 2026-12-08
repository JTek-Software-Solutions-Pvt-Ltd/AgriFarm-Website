/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import { ActiveTab, NearestMandiRecord, NotificationItem } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  decodeJwtPayload,
  fetchCropList,
  resolveNumericUserId,
  selectAuthToken,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
} from '../../auth';
import { fetchNearestMandisApi } from '../../market';
import {
  fetchImdDistrictBundle,
  fetchWeatherAdvisory,
  getActiveImdWarningEntries,
  resolveProfileImdIds,
  selectWeatherAdvisoryUi,
  selectWeatherImdUi,
  selectWeatherUi,
} from '../../weather';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import {
  formatFullDisplayDate,
  formatLiveClockTime,
  useLiveNow,
} from '../../../shared/utils/dateTime';

interface NotificationsViewProps {
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenReportModal: () => void;
  onOpenScanModal: () => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  onNavigateTab,
  onOpenReportModal,
  onOpenScanModal,
}) => {
  const { t, language } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const token = useAppSelector(selectAuthToken);
  const { crops, cropsLoading, cropsLoaded, cropsError } = useAppSelector(selectCropOptionsUi);
  const { location, current, forecast } = useAppSelector(selectWeatherUi);
  const { advisory, advisoryCropStage } = useAppSelector(selectWeatherAdvisoryUi);
  const { warnings: imdWarnings, districtId: imdDistrictId } = useAppSelector(selectWeatherImdUi);
  const now = useLiveNow();

  const [readIds, setReadIds] = useState<string[]>([]);
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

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
  const activeCropId = user?.cropId && user.cropId > 0 ? user.cropId : (crops[0]?.id ?? 0);
  const activeCropName =
    crops.find((c) => c.id === activeCropId)?.label || user?.primaryCrop || 'Active Crop';

  const activeDistrict = useMemo(
    () => location.district || user?.district || location.label.split(',')[0].trim() || 'Regional',
    [location.district, location.label, user?.district]
  );

  // Sync live advisory & IMD warnings when viewing alerts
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

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    const { districtId: profileDistId } = resolveProfileImdIds(location, user);
    const effectiveDist = profileDistId || imdDistrictId;
    if (effectiveDist) {
      dispatch(fetchImdDistrictBundle({ districtId: effectiveDist }));
    }
  }, [dispatch, imdDistrictId, isAuthenticated, location, user]);

  const defaultStateName = (location.state || user?.state || '').trim() || undefined;
  const defaultDistrictName = (location.district || user?.district || '').trim() || undefined;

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
    if (!defaultStateName) {
      setResolvedStateId(undefined);
      return;
    }
    const controller = new AbortController();
    fetchStateListApi(1, controller.signal)
      .then((states) => {
        if (!controller.signal.aborted) {
          setResolvedStateId(matchLocationByName(states, defaultStateName)?.id);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolvedStateId(undefined);
      });
    return () => controller.abort();
  }, [defaultStateName, location.state, location.stateId, user?.stateId]);

  useEffect(() => {
    if (location.districtId && location.districtId > 0) {
      setResolvedDistrictId(location.districtId);
      return;
    }
    if (!location.district && user?.districtId && user.districtId > 0) {
      setResolvedDistrictId(user.districtId);
      return;
    }
    if (!resolvedStateId || !defaultDistrictName) {
      setResolvedDistrictId(undefined);
      return;
    }
    const controller = new AbortController();
    fetchDistrictListApi(resolvedStateId, controller.signal)
      .then((districts) => {
        if (!controller.signal.aborted) {
          setResolvedDistrictId(matchLocationByName(districts, defaultDistrictName)?.id);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setResolvedDistrictId(undefined);
      });
    return () => controller.abort();
  }, [defaultDistrictName, location.district, location.districtId, resolvedStateId, user?.districtId]);

  const [nearestMandis, setNearestMandis] = useState<NearestMandiRecord[]>([]);

  useEffect(() => {
    if (!activeCropId || activeCropId <= 0) {
      return;
    }
    const controller = new AbortController();
    fetchNearestMandisApi(
      {
        userId: resolvedAuthUserId ?? 3,
        cropId: activeCropId,
        ...(resolvedStateId ? { stateId: resolvedStateId } : {}),
        ...(resolvedDistrictId ? { districtId: resolvedDistrictId } : {}),
      },
      controller.signal
    )
      .then((res) => {
        if (!controller.signal.aborted && res.success) {
          setNearestMandis(res.data.slice(0, 3));
        }
      })
      .catch(() => {
        // Ignore transient mandi errors in alert feed
      });
    return () => controller.abort();
  }, [
    activeCropId,
    resolvedAuthUserId,
    resolvedDistrictId,
    resolvedStateId,
  ]);

  const rawGust = current?.wind_gusts_10m ?? forecast[0]?.wind_speed_10m_max;
  const liveGusts =
    typeof rawGust === 'number' && Number.isFinite(rawGust) ? Math.round(rawGust) : null;
  const rawRainProb = forecast[0]?.precipitation_probability_max;
  const liveRainProb =
    typeof rawRainProb === 'number' && Number.isFinite(rawRainProb) ? Math.round(rawRainProb) : null;

  const items = useMemo<NotificationItem[]>(() => {
    const liveList: NotificationItem[] = [];
    const clockTime = formatLiveClockTime(now);

    const activeImdList = getActiveImdWarningEntries(imdWarnings);
    if (activeImdList.length > 0) {
      activeImdList.forEach((w, idx) => {
        const id = `imd-warning-${w.day}-${idx}`;
        const read = readIds.includes(id);
        liveList.push({
          id,
          title: `${w.dayLabel}: ${w.label}`,
          description: [
            w.district ? `District: ${w.district}` : null,
            w.dateLabel ? `Issued: ${w.dateLabel}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
          category: 'weather',
          categoryLabel: 'IMD Official Warning',
          time: clockTime,
          group: 'today',
          isUnread: !read,
          read,
          severity: w.severity,
          actionUrlTab: 'weather',
          actionLabel: 'Open IMD Weather',
        });
      });
    }

    if (advisory?.advisory?.weather_alerts?.length) {
      advisory.advisory.weather_alerts.forEach((al, idx) => {
        const id = `advisory-alert-${idx}`;
        const read = readIds.includes(id);
        const sevRaw = String(al.severity || '').toLowerCase();
        liveList.push({
          id,
          title: al.type || 'AI Weather & Field Alert',
          description: al.farmer_action || al.description || '',
          category: 'weather',
          categoryLabel: 'AI Field Advisory',
          time: al.expected_time || clockTime,
          group: 'today',
          isUnread: !read,
          read,
          severity: sevRaw === 'high' || sevRaw === 'critical' ? 'high' : 'normal',
          actionUrlTab: 'weather',
          actionLabel: 'View Weather Advisory',
        });
      });
    }

    if (advisory?.farmer_action_plan?.immediate?.length) {
      advisory.farmer_action_plan.immediate.slice(0, 2).forEach((act, idx) => {
        const id = `advisory-action-${idx}`;
        const read = readIds.includes(id);
        liveList.push({
          id,
          title: act.reason || `Field Action (${advisoryCropStage})`,
          description: act.action,
          category: 'crops',
          categoryLabel: 'Crop Advisory',
          time: act.expected_time || clockTime,
          group: 'today',
          isUnread: !read,
          read,
          severity: act.priority === 'high' ? 'high' : 'normal',
          actionUrlTab: 'my-crops',
          actionLabel: 'Open My Crops',
        });
      });
    }

    if (nearestMandis.length > 0) {
      const top = nearestMandis[0];
      const id = `mandi-live-${top.mandi_id}-${top.crop_id}`;
      const read = readIds.includes(id);
      liveList.push({
        id,
        title: `${top.crop_name || activeCropName}: ₹${top.modal_price.toLocaleString('en-IN')}/${
          top.price_unit === 'Quintal' ? 'Qtl' : top.price_unit
        } at ${top.mandi_name}`,
        description: `District: ${top.district_name}, ${top.state_name} · Range ₹${top.min_price.toLocaleString(
          'en-IN'
        )} – ₹${top.max_price.toLocaleString('en-IN')} · Market date ${top.market_date || 'Latest'}.`,
        category: 'mandi',
        categoryLabel: 'Live Mandi Rate',
        time: top.market_date || clockTime,
        group: 'today',
        isUnread: !read,
        read,
        severity: 'normal',
        actionUrlTab: 'market-prices',
        actionLabel: 'View Nearest Mandis',
      });
    }

    const weatherId = 'live-weather-station-summary';
    const weatherRead = readIds.includes(weatherId);
    const isHighWindOrRain =
      (liveGusts !== null && liveGusts >= 35) || (liveRainProb !== null && liveRainProb >= 60);
    const telemetryParts = [
      current ? `${Math.round(current.temperature_2m)}°C` : null,
      current ? `RH ${current.relative_humidity_2m}%` : null,
      liveGusts !== null ? `wind gusts ${liveGusts} km/h` : null,
      liveRainProb !== null ? `rain prob ${liveRainProb}%` : null,
    ].filter(Boolean);
    liveList.push({
      id: weatherId,
      title: isHighWindOrRain
        ? `Heavy Rain & Wind Advisory for ${activeDistrict}`
        : `Live Microclimate Briefing for ${activeDistrict}`,
      description:
        telemetryParts.length > 0
          ? `Current conditions at ${location.label}: ${telemetryParts.join(', ')}.`
          : `Monitoring live weather conditions for ${location.label}.`,
      category: 'weather',
      categoryLabel: 'Weather Telemetry',
      time: clockTime,
      group: 'today',
      isUnread: !weatherRead,
      read: weatherRead,
      severity: isHighWindOrRain ? 'high' : 'normal',
      actionUrlTab: 'weather',
      actionLabel: 'View Weather Radar',
    });

    return liveList.filter((item) => !dismissedIds.includes(item.id));
  }, [
    activeCropName,
    activeDistrict,
    advisory?.farmer_action_plan?.immediate,
    advisory?.advisory?.weather_alerts,
    advisoryCropStage,
    current,
    dismissedIds,
    imdWarnings,
    liveGusts,
    liveRainProb,
    location.label,
    nearestMandis,
    now,
    readIds,
  ]);

  const isItemRead = (item: NotificationItem) =>
    item.read !== undefined ? item.read : !item.isUnread;
  const getItemText = (item: NotificationItem) => item.message || item.description || '';
  const getItemType = (item: NotificationItem) => item.type || item.category || 'general';
  const getItemSeverity = (item: NotificationItem) =>
    item.severity || (item.severityTag ? 'high' : 'normal');
  const getItemAction = (item: NotificationItem) => item.actionPath || item.actionUrlTab;

  const unreadCount = items.filter((n) => !isItemRead(n)).length;

  const markAllAsRead = () => {
    setReadIds(items.map((n) => n.id));
  };

  const markAsRead = (id: string) => {
    setReadIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const dismissNotification = (id: string) => {
    setDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
  };

  const filteredItems = items.filter((item) => {
    const isRead = isItemRead(item);
    const itemType = getItemType(item);
    if (activeFilter === 'unread' && isRead) return false;
    if (activeFilter !== 'all' && activeFilter !== 'unread') {
      if (activeFilter === 'crop' && (itemType === 'crops' || itemType === 'crop')) {
        // match
      } else if (itemType !== activeFilter) {
        return false;
      }
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return item.title.toLowerCase().includes(q) || getItemText(item).toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="flex-1 flex flex-col gap-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-slate-100">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 pb-1">
            <span>{t('nav.workspace')}</span>
            <span>/</span>
            <span className="text-[#113E2E] font-bold">{t('notif.title')}</span>
          </div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl sm:text-3xl font-serif font-bold text-[#113E2E]">
              {t('notif.title')}
            </h1>
            {unreadCount > 0 && (
              <span className="text-xs font-semibold text-red-700 tabular-nums">
                {unreadCount} {t('common.unread')}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllAsRead}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span
                className="material-symbols-outlined notranslate text-[18px] select-none"
                translate="no"
                aria-hidden="true"
              >
                done_all
              </span>
              <span>{t('notif.markAllRead')}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenReportModal}
            className="px-4 py-2 rounded-xl bg-[#113E2E] text-white hover:bg-[#0a291f] text-xs font-bold transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <span
              className="material-symbols-outlined notranslate text-[18px] text-[#E5B54F] select-none"
              translate="no"
              aria-hidden="true"
            >
              report_problem
            </span>
            <span>{t('notif.reportOutbreak')}</span>
          </button>
        </div>
      </div>

      {/* Filter Bar & Search */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scroll">
          {[
            { id: 'all', label: `${t('common.all')} (${items.length})` },
            { id: 'unread', label: `${t('common.unread')} (${unreadCount})` },
            { id: 'weather', label: t('notif.weatherFilter') },
            { id: 'crop', label: t('notif.cropsFilter') },
            { id: 'mandi', label: t('notif.mandiFilter') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeFilter === tab.id
                  ? 'bg-[#113E2E] text-white'
                  : 'bg-white border border-[#DFEBDE] text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80 shrink-0">
          <span
            className="material-symbols-outlined notranslate absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg select-none"
            translate="no"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search alerts by crop, district, or mandi..."
            className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white border border-[#DFEBDE] text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#113E2E]"
          />
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Live Notifications Feed */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="flex items-center justify-between pb-1">
            <span className="text-base font-bold text-slate-900">Live Alerts &amp; Updates</span>
            <span className="text-xs text-slate-500 notranslate" translate="no">
              {formatFullDisplayDate(now)}
            </span>
          </div>

          {filteredItems.map((item) => {
            const read = isItemRead(item);
            const type = getItemType(item);
            const text = getItemText(item);
            const sev = getItemSeverity(item);
            const act = getItemAction(item);

            return (
              <article
                key={item.id}
                onClick={() => markAsRead(item.id)}
                className={`p-4 rounded-xl border transition-all shadow-xs flex flex-col sm:flex-row gap-4 items-start cursor-pointer ${
                  !read
                    ? 'bg-white border-emerald-300'
                    : 'bg-[#F8FAF7] border-[#DFEBDE] opacity-90'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    sev === 'high'
                      ? 'bg-red-100 text-red-600'
                      : type === 'mandi'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-emerald-100 text-[#113E2E]'
                  }`}
                >
                  <span
                    className="material-symbols-outlined notranslate text-xl select-none"
                    translate="no"
                    aria-hidden="true"
                  >
                    {type === 'weather'
                      ? 'thunderstorm'
                      : type === 'mandi'
                        ? 'trending_up'
                        : 'spa'}
                  </span>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold ${
                          sev === 'high' ? 'text-red-700' : 'text-[#175638]'
                        }`}
                      >
                        {item.categoryLabel || type}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.time}</span>
                    </div>
                  </div>

                  <h3 className="font-bold text-sm text-slate-900 mt-1 leading-snug">
                    {item.title}
                  </h3>
                  {text && <p className="text-xs text-slate-600 mt-1 leading-relaxed">{text}</p>}

                  {item.id === 'live-weather-station-summary' &&
                    (liveGusts !== null || liveRainProb !== null) && (
                      <div className="mt-2.5 p-2.5 rounded-lg bg-[#F8FAF7] border border-[#E7EFE7] flex items-center justify-between gap-3 flex-wrap text-xs">
                        <span className="font-semibold text-slate-700 tabular-nums notranslate" translate="no">
                          {liveGusts !== null ? `Gust Velocity: ${liveGusts} km/h` : location.label}
                          {liveGusts !== null ? ` · ${location.label}` : ''}
                        </span>
                        {liveRainProb !== null && (
                          <span
                            className={`font-bold tabular-nums ${
                              liveRainProb >= 60 ? 'text-red-600' : 'text-emerald-700'
                            }`}
                          >
                            {liveRainProb}% Rain Chance
                          </span>
                        )}
                      </div>
                    )}

                  <div className="flex items-center gap-2 pt-3 flex-wrap">
                    {act && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateTab(act as ActiveTab);
                        }}
                        className="px-3 py-1 rounded-lg bg-[#113E2E] text-white text-xs font-bold hover:bg-[#0a291f] transition-colors cursor-pointer"
                      >
                        {item.actionLabel || 'View Details'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        dismissNotification(item.id);
                      }}
                      className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              </article>
            );
          })}

          {filteredItems.length === 0 && (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-200 p-8">
              <p className="font-bold text-slate-700 text-base">No alerts match your filter</p>
              <button
                type="button"
                onClick={() => {
                  setActiveFilter('all');
                  setSearchQuery('');
                }}
                className="mt-4 px-4 py-2 bg-[#113E2E] text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>

        {/* Right Rail: Live Advisory Overview & Official Helpline */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <div className="bg-white rounded-2xl p-6 shadow-sm border border-[#DFEBDE] space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900">Live Telemetry Summary</h3>
              <span className="text-xs text-[#175638] font-semibold">{location.label}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E7EFE7]">
                <span className="text-slate-500 block">Temperature</span>
                <span className="font-bold text-slate-900 mt-0.5 block tabular-nums notranslate" translate="no">
                  {current ? `${Math.round(current.temperature_2m * 10) / 10}°C` : 'Syncing...'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E7EFE7]">
                <span className="text-slate-500 block">Humidity</span>
                <span className="font-bold text-slate-900 mt-0.5 block tabular-nums notranslate" translate="no">
                  {current ? `${current.relative_humidity_2m}%` : 'Syncing...'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E7EFE7]">
                <span className="text-slate-500 block">Active Crop</span>
                <span className="font-bold text-[#113E2E] mt-0.5 block truncate">
                  {activeCropName}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E7EFE7]">
                <span className="text-slate-500 block">Growth Stage</span>
                <span className="font-bold text-slate-900 mt-0.5 block truncate">
                  {advisoryCropStage}
                </span>
              </div>
            </div>

            {advisory?.advisory?.weather_summary && (
              <p className="text-xs text-slate-600 leading-relaxed pt-1">
                {advisory.advisory.weather_summary}
              </p>
            )}
          </div>

          <div className="bg-[#F8FAF7] rounded-2xl p-6 border border-[#DFEBDE] space-y-3">
            <h3 className="font-bold text-sm text-slate-900 pb-2 border-b border-slate-200/60">
              24x7 Kisan Helplines
            </h3>

            <div className="p-3 rounded-xl bg-white border border-[#E7EFE7] text-xs">
              <p className="font-bold text-slate-800">National Kisan Call Centre (Toll-Free)</p>
              <a
                href="tel:18001801551"
                className="text-emerald-700 font-bold text-sm mt-0.5 block hover:underline"
              >
                1800-180-1551
              </a>
              <p className="text-[11px] text-slate-500">Multilingual agricultural guidance</p>
            </div>

            <div className="p-3 rounded-xl bg-white border border-[#E7EFE7] text-xs">
              <p className="font-bold text-slate-800">Disaster Management Emergency</p>
              <a
                href="tel:1070"
                className="text-red-700 font-bold text-sm mt-0.5 block hover:underline"
              >
                1070
              </a>
              <p className="text-[11px] text-slate-500">State emergency helpline</p>
            </div>

            <button
              type="button"
              onClick={onOpenScanModal}
              className="w-full py-2.5 rounded-xl bg-[#113E2E] text-white text-xs font-bold hover:bg-[#0a291f] transition-colors cursor-pointer"
            >
              Launch Quick Camera Scan
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
