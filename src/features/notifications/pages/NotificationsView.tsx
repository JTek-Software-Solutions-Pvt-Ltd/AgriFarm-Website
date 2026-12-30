/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActiveTab,
  ApiNotificationRecord,
  NotificationItem,
  NotificationsListQuery,
} from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { normalizeActiveTab } from '../../../app/store/uiSlice';
import {
  decodeJwtPayload,
  fetchCropList,
  resolveNumericUserId,
  selectAuthToken,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
} from '../../auth';
import { useNearestMandis } from '../../market';
import {
  getActiveImdWarningEntries,
  selectWeatherAdvisoryUi,
  selectWeatherImdUi,
  selectWeatherUi,
  useWeatherAdvisorySync,
} from '../../weather';
import { useResolvedLocationIds } from '../../../shared/hooks/useResolvedLocationIds';
import {
  formatFullDisplayDate,
  formatLiveClockTime,
  useLiveNow,
} from '../../../shared/utils/dateTime';
import {
  dismissNotificationItem,
  fetchNotificationsList,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
  selectNotificationsUi,
} from '../store/notificationsSlice';

interface NotificationsViewProps {
  onNavigateTab: (tab: ActiveTab) => void;
  onOpenReportModal: () => void;
  onOpenScanModal: () => void;
}

const PAGE_LIMIT = 20;

const CATEGORY_ICON_MAP: Record<string, string> = {
  weather: 'thunderstorm',
  crops: 'spa',
  crop: 'spa',
  mandi: 'trending_up',
  market: 'trending_up',
  disease: 'bug_report',
  calendar: 'event_note',
  system: 'notifications',
  govt: 'account_balance',
};

const CATEGORY_LABEL_MAP: Record<string, string> = {
  weather: 'Weather',
  crops: 'Crops',
  crop: 'Crops',
  mandi: 'Mandi',
  market: 'Market',
  disease: 'Disease',
  calendar: 'Calendar',
  system: 'System',
  govt: 'Govt Scheme',
};

function formatNotificationTime(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const now = new Date();
  const diffMs = now.getTime() - dt.getTime();
  if (diffMs >= 0 && diffMs < 60 * 1000) return 'Just now';
  if (diffMs >= 0 && diffMs < 60 * 60 * 1000) {
    return `${Math.floor(diffMs / 60000)}m ago`;
  }
  const isToday =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  if (isToday) {
    return dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  }
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: dt.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

function formatFullTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDueDateMeta(metadata?: Record<string, unknown> | null): string | null {
  if (!metadata) return null;
  const rawDate = typeof metadata.due_date === 'string' ? metadata.due_date : null;
  const rawTime = typeof metadata.due_time === 'string' ? metadata.due_time : null;
  if (!rawDate && !rawTime) return null;

  let datePart = '';
  if (rawDate) {
    const dt = new Date(rawDate);
    datePart = Number.isNaN(dt.getTime())
      ? rawDate.slice(0, 10)
      : dt.toLocaleDateString('en-IN', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });
  }

  let timePart = '';
  if (rawTime) {
    const m = /^(\d{1,2}):(\d{2})/.exec(rawTime.trim());
    if (m) {
      const h = Number(m[1]);
      const min = m[2];
      const suffix = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      timePart = `${h12}:${min} ${suffix}`;
    } else {
      timePart = rawTime;
    }
  }

  return [datePart, timePart].filter(Boolean).join(' · ');
}

function formatActionLabel(actionUrl?: string | null, tab?: ActiveTab | null): string {
  if (tab === 'crop-calendar') return 'Open Calendar';
  if (tab === 'my-crops') return 'Open My Crops';
  if (tab === 'weather') return 'Open Weather';
  if (tab === 'market-prices') return 'Open Mandi Prices';
  if (tab === 'crop-doctor') return 'Open Crop Doctor';
  if (tab === 'diseases-library') return 'Open Diseases Library';
  if (tab === 'profile') return 'Open Profile';
  if (actionUrl) return 'View Details';
  return 'Open';
}

function sanitizeNotificationMessage(message: string): string {
  if (!message) return '';
  return message.replace(
    /\b[A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{4}\s+\d{2}:\d{2}:\d{2}\s+GMT[+-]\d{4}\s*\([^)]+\)/g,
    (matched) => {
      const parsed = new Date(matched);
      if (Number.isNaN(parsed.getTime())) return matched;
      return parsed.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
  );
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  onNavigateTab,
  onOpenReportModal,
  onOpenScanModal,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const token = useAppSelector(selectAuthToken);
  const { crops, cropsLoading, cropsLoaded, cropsError } = useAppSelector(selectCropOptionsUi);
  const { location, current, forecast } = useAppSelector(selectWeatherUi);
  const { advisory, advisoryCropStage } = useAppSelector(selectWeatherAdvisoryUi);
  const { warnings: imdWarnings } = useAppSelector(selectWeatherImdUi);
  const {
    items: serverItems,
    total: serverTotal,
    page: serverPage,
    totalPages: serverTotalPages,
    loading: serverLoading,
    loaded: serverLoaded,
    error: serverError,
    unreadCount: serverUnreadCount,
    markingReadIds,
    markingAllRead,
    dismissingIds,
    actionError,
  } = useAppSelector(selectNotificationsUi);
  const now = useLiveNow();

  const [localReadIds, setLocalReadIds] = useState<string[]>([]);
  const [localDismissedIds, setLocalDismissedIds] = useState<string[]>([]);
  const [activeFilter, setActiveFilter] = useState<string>('all');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [selectedServerNotif, setSelectedServerNotif] = useState<ApiNotificationRecord | null>(null);
  const [selectedLiveNotif, setSelectedLiveNotif] = useState<NotificationItem | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const next = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== next) {
          setPage(1);
        }
        return next;
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!selectedServerNotif && !selectedLiveNotif) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelectedServerNotif(null);
        setSelectedLiveNotif(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedLiveNotif, selectedServerNotif]);

  useEffect(() => {
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
  }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

  const apiQuery = useMemo<NotificationsListQuery>(() => {
    const q: NotificationsListQuery = {
      page,
      limit: PAGE_LIMIT,
    };
    if (activeFilter === 'unread') {
      q.unread = true;
    } else if (activeFilter !== 'all') {
      q.category = activeFilter;
    }
    if (debouncedSearch) {
      q.search = debouncedSearch;
    }
    return q;
  }, [activeFilter, debouncedSearch, page]);

  // Fetch notifications list only when authenticated & viewing this tab, deduplicated by query key
  useEffect(() => {
    if (!isAuthenticated) return;
    dispatch(fetchNotificationsList({ query: apiQuery }));
  }, [apiQuery, dispatch, isAuthenticated]);

  const handleRefresh = useCallback(() => {
    if (!isAuthenticated) return;
    dispatch(fetchNotificationsList({ query: apiQuery, force: true }));
    dispatch(fetchUnreadNotificationCount({ force: true }));
  }, [apiQuery, dispatch, isAuthenticated]);

  const handleFilterChange = useCallback((nextFilter: string) => {
    setActiveFilter(nextFilter);
    setPage(1);
  }, []);

  const handleResetFilters = useCallback(() => {
    setActiveFilter('all');
    setSearchInput('');
    setDebouncedSearch('');
    setPage(1);
  }, []);

  const handleOpenServerNotif = useCallback(
    (item: ApiNotificationRecord) => {
      setSelectedLiveNotif(null);
      setSelectedServerNotif(item);
      if (!item.is_read) {
        dispatch(markNotificationRead(item.id));
        setSelectedServerNotif({
          ...item,
          is_read: true,
          read_at: item.read_at || new Date().toISOString(),
        });
      }
    },
    [dispatch]
  );

  const handleDismissServer = useCallback(
    (id: string) => {
      dispatch(dismissNotificationItem(id));
      setSelectedServerNotif((prev) => (prev?.id === id ? null : prev));
    },
    [dispatch]
  );

  const decodedJwt = useMemo(() => (token ? decodeJwtPayload(token) : null), [token]);
  const resolvedAuthUserId = useMemo(() => {
    const raw = resolveNumericUserId(user, decodedJwt);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : null;
  }, [decodedJwt, user]);

  const activeCropId = user?.cropId && user.cropId > 0 ? user.cropId : (crops[0]?.id ?? 0);
  const activeCropName =
    crops.find((c) => c.id === activeCropId)?.label || user?.primaryCrop || 'Active Crop';

  const activeDistrict = useMemo(
    () => location.district || user?.district || location.label.split(',')[0].trim() || 'Regional',
    [location.district, location.label, user?.district]
  );

  // Sync live advisory & IMD warnings when viewing alerts
  useWeatherAdvisorySync({ includeImdDistrict: true });

  const defaultStateName = (location.state || user?.state || '').trim() || undefined;
  const defaultDistrictName = (location.district || user?.district || '').trim() || undefined;

  const {
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    resolving: resolvingLocationIds,
  } = useResolvedLocationIds({
    stateName: defaultStateName,
    districtName: defaultDistrictName,
    explicitStateId: location.stateId ?? (!location.state ? user?.stateId : undefined),
    explicitDistrictId: location.districtId ?? (!location.district ? user?.districtId : undefined),
  });

  const { mandis: fetchedNearestMandis } = useNearestMandis({
    userId: resolvedAuthUserId ?? 3,
    cropId: activeCropId,
    stateId: resolvedStateId,
    districtId: resolvedDistrictId,
    enabled: activeCropId > 0,
    waitingForDeps: resolvingLocationIds || (isAuthenticated && resolvedAuthUserId === null),
  });

  const nearestMandis = useMemo(() => fetchedNearestMandis.slice(0, 3), [fetchedNearestMandis]);

  const rawGust = current?.wind_gusts_10m ?? forecast[0]?.wind_speed_10m_max;
  const liveGusts =
    typeof rawGust === 'number' && Number.isFinite(rawGust) ? Math.round(rawGust) : null;
  const rawRainProb = forecast[0]?.precipitation_probability_max;
  const liveRainProb =
    typeof rawRainProb === 'number' && Number.isFinite(rawRainProb) ? Math.round(rawRainProb) : null;

  const liveItems = useMemo<NotificationItem[]>(() => {
    const liveList: NotificationItem[] = [];
    const clockTime = formatLiveClockTime(now);

    const activeImdList = getActiveImdWarningEntries(imdWarnings);
    if (activeImdList.length > 0) {
      activeImdList.forEach((w, idx) => {
        const id = `imd-warning-${w.day}-${idx}`;
        const read = localReadIds.includes(id);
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
        const read = localReadIds.includes(id);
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
        const read = localReadIds.includes(id);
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
      const read = localReadIds.includes(id);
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
    const weatherRead = localReadIds.includes(weatherId);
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

    return liveList.filter((item) => !localDismissedIds.includes(item.id));
  }, [
    activeCropName,
    activeDistrict,
    advisory?.farmer_action_plan?.immediate,
    advisory?.advisory?.weather_alerts,
    advisoryCropStage,
    current,
    imdWarnings,
    liveGusts,
    liveRainProb,
    localDismissedIds,
    localReadIds,
    location.label,
    nearestMandis,
    now,
  ]);

  const handleMarkAllRead = useCallback(() => {
    if (isAuthenticated) {
      dispatch(markAllNotificationsRead());
    } else {
      setLocalReadIds(liveItems.map((n) => n.id));
    }
  }, [dispatch, isAuthenticated, liveItems]);

  const handleOpenLiveNotif = useCallback((item: NotificationItem) => {
    setSelectedServerNotif(null);
    setSelectedLiveNotif(item);
    setLocalReadIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
  }, []);

  const isLocalItemRead = (item: NotificationItem) =>
    item.read !== undefined ? item.read : !item.isUnread;
  const getLocalItemText = (item: NotificationItem) => item.message || item.description || '';
  const getLocalItemType = (item: NotificationItem) => item.type || item.category || 'general';
  const getLocalItemSeverity = (item: NotificationItem) =>
    item.severity || (item.severityTag ? 'high' : 'normal');
  const getLocalItemAction = (item: NotificationItem) => item.actionPath || item.actionUrlTab;

  const filteredLiveItems = useMemo(() => {
    if (activeFilter === 'calendar' || activeFilter === 'system' || activeFilter === 'disease') {
      return [];
    }
    return liveItems.filter((item) => {
      const isRead = isLocalItemRead(item);
      const itemType = getLocalItemType(item);
      if (isAuthenticated && activeFilter === 'unread') return false;
      if (activeFilter === 'unread' && isRead) return false;
      if (activeFilter !== 'all' && activeFilter !== 'unread' && itemType !== activeFilter) {
        return false;
      }
      if (searchInput.trim()) {
        const q = searchInput.toLowerCase();
        return (
          item.title.toLowerCase().includes(q) || getLocalItemText(item).toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [activeFilter, isAuthenticated, liveItems, searchInput]);

  const displayedUnreadCount = isAuthenticated
    ? serverUnreadCount
    : liveItems.filter((n) => !isLocalItemRead(n)).length;

  const showLiveFeedSection = !isAuthenticated || activeFilter !== 'unread';

  // Exact backend category query values: weather, crops, mandi, disease, calendar, system
  const filterTabs = useMemo(
    () => [
      {
        id: 'all',
        label: isAuthenticated && serverLoaded ? `${t('common.all')}` : `${t('common.all')} (${liveItems.length})`,
      },
      {
        id: 'unread',
        label: `${t('common.unread')}${displayedUnreadCount > 0 ? ` (${displayedUnreadCount})` : ''}`,
      },
      { id: 'weather', label: t('notif.weatherFilter') },
      { id: 'crops', label: t('notif.cropsFilter') },
      { id: 'mandi', label: t('notif.mandiFilter') },
      { id: 'disease', label: 'Disease' },
      { id: 'calendar', label: 'Calendar' },
      { id: 'system', label: t('notif.systemFilter') },
    ],
    [displayedUnreadCount, isAuthenticated, liveItems.length, serverLoaded, t]
  );

  // Resolve latest Redux state for the currently opened server notification
  const activeServerDetail = useMemo(() => {
    if (!selectedServerNotif) return null;
    const latest = serverItems.find((i) => i.id === selectedServerNotif.id);
    return latest || selectedServerNotif;
  }, [selectedServerNotif, serverItems]);

  const activeServerTargetTab = activeServerDetail
    ? normalizeActiveTab(activeServerDetail.action_url)
    : null;
  const activeServerDueMeta = activeServerDetail
    ? formatDueDateMeta(activeServerDetail.metadata)
    : null;

  return (
    <div className="flex-1 flex flex-col gap-4">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-100">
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
            {displayedUnreadCount > 0 && (
              <span className="text-xs font-semibold text-red-700 tabular-nums">
                {displayedUnreadCount} {t('common.unread')}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {isAuthenticated && (
            <button
              type="button"
              onClick={handleRefresh}
              disabled={serverLoading}
              className="px-3 py-2 rounded-xl bg-white border border-[#DFEBDE] hover:bg-[#F8FAF7] disabled:opacity-60 text-slate-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span
                className={`material-symbols-outlined notranslate text-[17px] select-none ${
                  serverLoading ? 'animate-spin' : ''
                }`}
                translate="no"
                aria-hidden="true"
              >
                refresh
              </span>
              <span>Refresh</span>
            </button>
          )}
          {displayedUnreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              disabled={markingAllRead}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span
                className="material-symbols-outlined notranslate text-[18px] select-none"
                translate="no"
                aria-hidden="true"
              >
                done_all
              </span>
              <span>{markingAllRead ? 'Updating...' : t('notif.markAllRead')}</span>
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
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleFilterChange(tab.id)}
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

        <div className="relative w-full lg:w-72 shrink-0">
          <span
            className="material-symbols-outlined notranslate absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-lg select-none"
            translate="no"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search alerts..."
            className="w-full pl-9 pr-8 py-1.5 rounded-xl bg-white border border-[#DFEBDE] text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-[#113E2E]"
          />
          {searchInput && (
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <span
                className="material-symbols-outlined notranslate text-[16px] select-none"
                translate="no"
                aria-hidden="true"
              >
                close
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-8 flex flex-col gap-5">
          {/* Server Notifications List (Compact 2-3 Line Rows) */}
          {isAuthenticated && (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between pb-0.5">
                <span className="text-sm font-bold text-slate-900">
                  Notifications{serverLoaded ? ` (${serverTotal})` : ''}
                </span>
                <span className="text-xs text-slate-500 notranslate" translate="no">
                  {formatFullDisplayDate(now)}
                </span>
              </div>

              {(serverError || actionError) && (
                <div
                  role="alert"
                  className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 font-medium flex items-center justify-between gap-3"
                >
                  <span>{actionError || serverError}</span>
                  {serverError && (
                    <button
                      type="button"
                      onClick={handleRefresh}
                      className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-red-700 font-bold hover:bg-red-100 cursor-pointer shrink-0"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {serverLoading && !serverLoaded && (
                <div className="p-6 rounded-xl bg-white border border-[#DFEBDE] text-center text-xs text-slate-500">
                  Loading notifications...
                </div>
              )}

              {serverItems.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#DFEBDE] divide-y divide-slate-100 overflow-hidden shadow-xs">
                  {serverItems.map((item) => {
                    const isHigh = item.priority === 'high' || item.priority === 'critical';
                    const iconName = CATEGORY_ICON_MAP[item.category] || 'notifications';
                    const categoryLabel =
                      CATEGORY_LABEL_MAP[item.category] || item.category || 'Alert';
                    const isDismissing = dismissingIds.includes(item.id);
                    const cleanMsg = sanitizeNotificationMessage(item.message);

                    return (
                      <div
                        key={item.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => handleOpenServerNotif(item)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleOpenServerNotif(item);
                          }
                        }}
                        className={`px-3.5 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                          !item.is_read
                            ? 'bg-[#F4FBF6] hover:bg-[#EAF6EE]'
                            : 'bg-white hover:bg-[#F8FAF7]'
                        }`}
                      >
                        <div
                          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                            isHigh
                              ? 'bg-red-100 text-red-600'
                              : item.category === 'mandi' || item.category === 'market'
                                ? 'bg-amber-100 text-amber-700'
                                : 'bg-emerald-100 text-[#113E2E]'
                          }`}
                        >
                          <span
                            className="material-symbols-outlined notranslate text-[18px] select-none"
                            translate="no"
                            aria-hidden="true"
                          >
                            {iconName}
                          </span>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {!item.is_read && (
                                <span
                                  className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                                  aria-label="Unread"
                                />
                              )}
                              <h3
                                className={`text-xs sm:text-[13px] truncate ${
                                  !item.is_read
                                    ? 'font-bold text-slate-900'
                                    : 'font-semibold text-slate-700'
                                }`}
                              >
                                {item.title}
                              </h3>
                            </div>
                            <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0 tabular-nums">
                              {formatNotificationTime(item.created_at)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 mt-0.5 min-w-0 text-[11px] text-slate-500">
                            <span
                              className={`font-semibold shrink-0 ${
                                isHigh ? 'text-red-700' : 'text-[#175638]'
                              }`}
                            >
                              {categoryLabel}
                            </span>
                            {cleanMsg && (
                              <>
                                <span aria-hidden="true" className="shrink-0">
                                  ·
                                </span>
                                <span className="truncate">{cleanMsg}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isDismissing}
                          aria-label="Dismiss notification"
                          title="Dismiss"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDismissServer(item.id);
                          }}
                          className="p-1 rounded-lg text-slate-300 hover:text-slate-600 hover:bg-slate-100 disabled:opacity-50 transition-colors shrink-0 cursor-pointer"
                        >
                          <span
                            className="material-symbols-outlined notranslate text-[16px] select-none"
                            translate="no"
                            aria-hidden="true"
                          >
                            close
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {serverLoaded && !serverLoading && serverItems.length === 0 && !serverError && (
                <div className="text-center py-8 bg-white rounded-2xl border border-dashed border-slate-200 px-6">
                  <p className="font-bold text-slate-700 text-sm">
                    {activeFilter === 'unread'
                      ? 'You are all caught up — no unread notifications.'
                      : 'No notifications match your filter.'}
                  </p>
                  {(activeFilter !== 'all' || searchInput.trim()) && (
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="mt-3 px-4 py-1.5 bg-[#113E2E] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      Reset Filters
                    </button>
                  )}
                </div>
              )}

              {serverTotalPages > 1 && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs text-slate-500 tabular-nums">
                    Page {serverPage} of {serverTotalPages} ({serverTotal} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={serverPage <= 1 || serverLoading}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#DFEBDE] text-xs font-semibold text-slate-700 disabled:opacity-50 hover:bg-slate-50 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={serverPage >= serverTotalPages || serverLoading}
                      onClick={() => setPage((p) => Math.min(serverTotalPages, p + 1))}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#DFEBDE] text-xs font-semibold text-slate-700 disabled:opacity-50 hover:bg-slate-50 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Live Alerts & Briefings (Compact 2-3 Line Rows) */}
          {showLiveFeedSection && filteredLiveItems.length > 0 && (
            <section className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between pb-0.5">
                <span className="text-sm font-bold text-slate-900">Live Alerts &amp; Updates</span>
                {!isAuthenticated && (
                  <span className="text-xs text-slate-500 notranslate" translate="no">
                    {formatFullDisplayDate(now)}
                  </span>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-[#DFEBDE] divide-y divide-slate-100 overflow-hidden shadow-xs">
                {filteredLiveItems.map((item) => {
                  const read = isLocalItemRead(item);
                  const type = getLocalItemType(item);
                  const text = getLocalItemText(item);
                  const sev = getLocalItemSeverity(item);

                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenLiveNotif(item)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleOpenLiveNotif(item);
                        }
                      }}
                      className={`px-3.5 py-2.5 flex items-center gap-3 transition-colors cursor-pointer ${
                        !read
                          ? 'bg-[#F4FBF6] hover:bg-[#EAF6EE]'
                          : 'bg-white hover:bg-[#F8FAF7]'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          sev === 'high'
                            ? 'bg-red-100 text-red-600'
                            : type === 'mandi'
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-emerald-100 text-[#113E2E]'
                        }`}
                      >
                        <span
                          className="material-symbols-outlined notranslate text-[18px] select-none"
                          translate="no"
                          aria-hidden="true"
                        >
                          {CATEGORY_ICON_MAP[type] || 'spa'}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {!read && (
                              <span
                                className="w-2 h-2 rounded-full bg-emerald-600 shrink-0"
                                aria-label="Unread"
                              />
                            )}
                            <h3
                              className={`text-xs sm:text-[13px] truncate ${
                                !read
                                  ? 'font-bold text-slate-900'
                                  : 'font-semibold text-slate-700'
                              }`}
                            >
                              {item.title}
                            </h3>
                          </div>
                          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
                            {item.time}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 mt-0.5 min-w-0 text-[11px] text-slate-500">
                          <span
                            className={`font-semibold shrink-0 ${
                              sev === 'high' ? 'text-red-700' : 'text-[#175638]'
                            }`}
                          >
                            {item.categoryLabel || type}
                          </span>
                          {text && (
                            <>
                              <span aria-hidden="true" className="shrink-0">
                                ·
                              </span>
                              <span className="truncate">{text}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-label="Dismiss alert"
                        title="Dismiss"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLocalDismissedIds((prev) =>
                            prev.includes(item.id) ? prev : [...prev, item.id]
                          );
                          setSelectedLiveNotif((prev) => (prev?.id === item.id ? null : prev));
                        }}
                        className="p-1 rounded-lg text-slate-300 hover:text-slate-600 hover:bg-slate-100 transition-colors shrink-0 cursor-pointer"
                      >
                        <span
                          className="material-symbols-outlined notranslate text-[16px] select-none"
                          translate="no"
                          aria-hidden="true"
                        >
                          close
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {!isAuthenticated && filteredLiveItems.length === 0 && (
            <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-200 p-8">
              <p className="font-bold text-slate-700 text-base">No alerts match your filter</p>
              <button
                type="button"
                onClick={handleResetFilters}
                className="mt-4 px-4 py-2 bg-[#113E2E] text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Reset Filters
              </button>
            </div>
          )}
        </div>

        {/* Right Rail: Live Advisory Overview & Official Helpline */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          <div className="bg-white rounded-2xl p-4 sm:p-5 shadow-sm border border-[#DFEBDE] space-y-3">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-bold text-sm text-slate-900">Live Telemetry Summary</h3>
              <span className="text-xs text-[#175638] font-semibold">{location.label}</span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs pt-1">
              <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E7EFE7]">
                <span className="text-slate-500 block">Temperature</span>
                <span
                  className="font-bold text-slate-900 mt-0.5 block tabular-nums notranslate"
                  translate="no"
                >
                  {current ? `${Math.round(current.temperature_2m * 10) / 10}°C` : 'Syncing...'}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E7EFE7]">
                <span className="text-slate-500 block">Humidity</span>
                <span
                  className="font-bold text-slate-900 mt-0.5 block tabular-nums notranslate"
                  translate="no"
                >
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

          <div className="bg-[#F8FAF7] rounded-2xl p-4 sm:p-5 border border-[#DFEBDE] space-y-3">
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

      {/* Notification Details Modal (Server) */}
      {activeServerDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="notif-detail-title"
          onClick={() => setSelectedServerNotif(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl border border-[#DFEBDE]"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    activeServerDetail.priority === 'high' ||
                    activeServerDetail.priority === 'critical'
                      ? 'bg-red-100 text-red-600'
                      : activeServerDetail.category === 'mandi'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-emerald-100 text-[#113E2E]'
                  }`}
                >
                  <span
                    className="material-symbols-outlined notranslate text-xl select-none"
                    translate="no"
                    aria-hidden="true"
                  >
                    {CATEGORY_ICON_MAP[activeServerDetail.category] || 'notifications'}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500 flex-wrap">
                    <span className="font-semibold text-[#175638]">
                      {CATEGORY_LABEL_MAP[activeServerDetail.category] ||
                        activeServerDetail.category}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{activeServerDetail.priority} priority</span>
                  </div>
                  <h2
                    id="notif-detail-title"
                    className="text-base font-bold text-slate-900 mt-0.5 leading-snug"
                  >
                    {activeServerDetail.title}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedServerNotif(null)}
                aria-label="Close notification details"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <span
                  className="material-symbols-outlined notranslate text-[20px] select-none"
                  translate="no"
                  aria-hidden="true"
                >
                  close
                </span>
              </button>
            </div>

            <div className="px-5 py-4 space-y-3 text-xs sm:text-sm text-slate-700">
              {activeServerDetail.message && (
                <p className="leading-relaxed">
                  {sanitizeNotificationMessage(activeServerDetail.message)}
                </p>
              )}

              {activeServerDueMeta && (
                <div className="p-3 rounded-xl bg-[#F0F7F2] border border-[#DFEBDE] text-xs font-semibold text-[#113E2E] flex items-center gap-2">
                  <span
                    className="material-symbols-outlined notranslate text-[16px] select-none"
                    translate="no"
                    aria-hidden="true"
                  >
                    schedule
                  </span>
                  <span>Due: {activeServerDueMeta}</span>
                </div>
              )}

              <div className="text-[11px] text-slate-500 pt-1 flex items-center justify-between gap-2 flex-wrap">
                <span>Received: {formatFullTimestamp(activeServerDetail.created_at)}</span>
                <span className="font-semibold text-emerald-700">
                  {markingReadIds.includes(activeServerDetail.id) ? 'Marking read...' : 'Marked as read'}
                </span>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAF7] border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                disabled={dismissingIds.includes(activeServerDetail.id)}
                onClick={() => handleDismissServer(activeServerDetail.id)}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 disabled:opacity-60 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
              >
                {dismissingIds.includes(activeServerDetail.id) ? 'Dismissing...' : 'Dismiss'}
              </button>
              <div className="flex items-center gap-2">
                {activeServerTargetTab && (
                  <button
                    type="button"
                    onClick={() => {
                      const tab = activeServerTargetTab;
                      setSelectedServerNotif(null);
                      onNavigateTab(tab);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {formatActionLabel(activeServerDetail.action_url, activeServerTargetTab)}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedServerNotif(null)}
                  className="px-3.5 py-2 rounded-xl bg-slate-200/80 hover:bg-slate-300/80 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Notification Details Modal (Live Briefing) */}
      {selectedLiveNotif && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="live-notif-detail-title"
          onClick={() => setSelectedLiveNotif(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl border border-[#DFEBDE]"
          >
            <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    getLocalItemSeverity(selectedLiveNotif) === 'high'
                      ? 'bg-red-100 text-red-600'
                      : getLocalItemType(selectedLiveNotif) === 'mandi'
                        ? 'bg-amber-100 text-amber-700'
                        : 'bg-emerald-100 text-[#113E2E]'
                  }`}
                >
                  <span
                    className="material-symbols-outlined notranslate text-xl select-none"
                    translate="no"
                    aria-hidden="true"
                  >
                    {CATEGORY_ICON_MAP[getLocalItemType(selectedLiveNotif)] || 'spa'}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-[#175638]">
                      {selectedLiveNotif.categoryLabel || getLocalItemType(selectedLiveNotif)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedLiveNotif.time}</span>
                  </div>
                  <h2
                    id="live-notif-detail-title"
                    className="text-base font-bold text-slate-900 mt-0.5 leading-snug"
                  >
                    {selectedLiveNotif.title}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLiveNotif(null)}
                aria-label="Close alert details"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
              >
                <span
                  className="material-symbols-outlined notranslate text-[20px] select-none"
                  translate="no"
                  aria-hidden="true"
                >
                  close
                </span>
              </button>
            </div>

            <div className="px-5 py-4 space-y-3 text-xs sm:text-sm text-slate-700">
              {getLocalItemText(selectedLiveNotif) && (
                <p className="leading-relaxed">{getLocalItemText(selectedLiveNotif)}</p>
              )}
              {selectedLiveNotif.id === 'live-weather-station-summary' &&
                (liveGusts !== null || liveRainProb !== null) && (
                  <div className="p-3 rounded-xl bg-[#F8FAF7] border border-[#E7EFE7] flex items-center justify-between gap-3 flex-wrap text-xs">
                    <span className="font-semibold text-slate-700 tabular-nums">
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
            </div>

            <div className="px-5 py-3.5 bg-[#F8FAF7] border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  const id = selectedLiveNotif.id;
                  setLocalDismissedIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
                  setSelectedLiveNotif(null);
                }}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
              >
                Dismiss
              </button>
              <div className="flex items-center gap-2">
                {getLocalItemAction(selectedLiveNotif) && (
                  <button
                    type="button"
                    onClick={() => {
                      const act = getLocalItemAction(selectedLiveNotif) as ActiveTab;
                      setSelectedLiveNotif(null);
                      onNavigateTab(act);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {selectedLiveNotif.actionLabel || 'View Details'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedLiveNotif(null)}
                  className="px-3.5 py-2 rounded-xl bg-slate-200/80 hover:bg-slate-300/80 text-slate-800 text-xs font-bold transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
