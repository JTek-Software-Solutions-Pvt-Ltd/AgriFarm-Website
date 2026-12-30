import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActiveTab,
  CalendarTaskPriority,
  CropCalendarTaskRecord,
  ListCalendarTasksQuery,
} from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  selectCalendarTasks,
  setActiveTab as setActiveTabAction,
  setAddFarmModalOpen,
  toggleCalendarTask,
} from '../../../app/store/uiSlice';
import {
  openAuthModal,
  selectAuthUser,
  selectCropOptionsUi,
  selectFarmsUi,
  selectIsAuthenticated,
} from '../../auth';
import {
  describeWmoCode,
  formatForecastDate,
  openLocationModal,
  selectWeatherUi,
} from '../../weather';
import {
  CALENDAR_CATEGORY_OPTIONS,
  CALENDAR_PRIORITY_OPTIONS,
} from '../services/cropCalendarApi';
import {
  fetchCalendarTasks,
  removeCalendarTask,
  selectCropCalendarUi,
  toggleApiTaskCompletion,
} from '../store/cropCalendarSlice';
import {
  formatDateRangeOffset,
  formatFarmHoldingAcres,
  formatLiveClockTime,
  formatRelativeSyncTime,
  formatShortDateOffset,
  formatTime24To12,
  formatWeekdayShortDateOffset,
  getCurrentAgriSeason,
  getMonthYearAndWeekLabel,
  getWeekStripDays,
  toIsoDateKey,
  useLiveNow,
} from '../../../shared/utils/dateTime';
import {
  AlertCircle,
  Bell,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Lightbulb,
  Loader2,
  LogIn,
  MapPin,
  MessageCircle,
  PhoneCall,
  Plus,
  RefreshCw,
  Sprout,
  Trash2,
  Wind,
  X,
} from 'lucide-react';

interface CropCalendarViewProps {
  setActiveTab?: (tab: ActiveTab) => void;
  onNavigateTab?: (tab: ActiveTab) => void;
  onOpenCustomTaskModal: () => void;
  onOpenAiChat?: () => void;
  onOpenDostAi?: () => void;
}

function getPublicFieldLabel(fieldLabel: string): string {
  const match = fieldLabel.match(/\(([^-]+)-/);
  if (match && match[1]) {
    return `${match[1].trim()} Benchmark`;
  }
  return 'Kharif Reference Crop';
}

function formatCalendarIsoDate(isoDate: string, todayIso: string): string {
  if (!isoDate) return '—';
  if (isoDate === todayIso) return 'Today';
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return isoDate;
  const d = new Date(parts[0], parts[1] - 1, parts[2]);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getCategoryMeta(category: string): { label: string; icon: string } {
  const lower = (category || '').trim().toLowerCase();
  const matched = CALENDAR_CATEGORY_OPTIONS.find((opt) => opt.value === lower);
  const label = matched
    ? matched.label
    : lower
      ? `${lower.charAt(0).toUpperCase()}${lower.slice(1)}`
      : 'General';

  switch (lower) {
    case 'monitoring':
      return { label, icon: '🔍' };
    case 'fertilizer':
      return { label, icon: '🌱' };
    case 'pest':
      return { label, icon: '🛡️' };
    case 'irrigation':
      return { label, icon: '💧' };
    case 'sowing':
      return { label, icon: '🌾' };
    case 'harvest':
      return { label, icon: '🚜' };
    default:
      return { label, icon: '📋' };
  }
}

function getPriorityStyle(priority: string): { label: string; classes: string } {
  const lower = (priority || '').trim().toLowerCase();
  if (lower === 'high') {
    return {
      label: 'High Priority',
      classes: 'bg-rose-100 text-rose-800 border border-rose-200',
    };
  }
  if (lower === 'low') {
    return {
      label: 'Low Priority',
      classes: 'bg-sky-50 text-sky-800 border border-sky-200',
    };
  }
  return {
    label: 'Normal',
    classes: 'bg-amber-50 text-amber-800 border border-amber-200',
  };
}

const CalendarWeatherWidget = memo(() => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const { location, meta, current, forecast, loading } = useAppSelector(selectWeatherUi);

  return (
    <div className="lg:col-span-6 bg-white p-6 rounded-3xl border border-[#e5ebe7] shadow-xs flex flex-col justify-between gap-4">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined notranslate text-amber-500 text-xl" translate="no">
              {current ? describeWmoCode(current.weather_code, current.is_day).icon : 'wb_sunny'}
            </span>
            <h3 className="font-serif font-bold text-base text-[#113e2e]">
              {t('calendar.weatherForecast')}
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-600">
              <MapPin className="w-3.5 h-3.5 text-[#175638]" />
              <span key={location.label}>{location.label}</span>
            </span>
            <button
              type="button"
              onClick={() => dispatch(openLocationModal())}
              className="text-[11px] font-bold text-[#175638] hover:underline cursor-pointer"
            >
              {t('weather.changeLocation')}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
          {forecast.length > 0
            ? forecast.slice(0, 5).map((item, idx) => {
                const { day } = formatForecastDate(item.date, idx);
                const wmo = describeWmoCode(item.weather_code, 1);
                const rainy = item.precipitation_probability_max >= 50 || item.precipitation_sum >= 2;
                return (
                  <div
                    key={item.date}
                    className={`p-2.5 rounded-2xl border ${
                      rainy
                        ? 'bg-blue-50 border-blue-200'
                        : 'bg-[#f8faf7] border-[#e2efe0]'
                    }`}
                  >
                    <span
                      className={`text-[10px] block truncate ${
                        rainy ? 'text-blue-800 font-bold' : 'text-slate-500'
                      }`}
                    >
                      {idx === 0 ? 'Today' : day}
                    </span>
                    <span
                      className={`material-symbols-outlined notranslate text-2xl mx-auto my-1 block ${
                        rainy ? 'text-blue-600' : 'text-amber-500'
                      }`}
                      translate="no"
                    >
                      {wmo.icon}
                    </span>
                    <span className="text-sm font-bold text-slate-900 block tabular-nums notranslate" translate="no">
                      {Math.round(item.temperature_2m_max)}°C
                    </span>
                    <span
                      className={`text-[10px] block truncate ${
                        rainy ? 'text-blue-700 font-bold' : 'text-slate-400'
                      }`}
                    >
                      {rainy ? `${item.precipitation_probability_max}% Rain` : wmo.label}
                    </span>
                  </div>
                );
              })
            : Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className={`p-2.5 rounded-2xl bg-[#f8faf7] border border-[#e2efe0] h-28 ${
                    loading ? 'animate-pulse' : ''
                  }`}
                />
              ))}
        </div>

        <div className="p-3 rounded-2xl bg-[#f4faf2] border border-[#d2ead0] text-xs text-slate-700 flex items-center gap-2.5">
          <Wind className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>
            {current
              ? current.wind_speed_10m <= 14 && current.precipitation === 0
                ? `Favorable calm wind (${current.wind_speed_10m} km/h) for foliar spray at ${location.label}.`
                : `Active surface wind ${current.wind_speed_10m} km/h (gusts ${current.wind_gusts_10m} km/h) at ${location.label}.`
              : `Syncing spray & field wind outlook for ${location.label}...`}
          </span>
        </div>
      </div>

      <div className="flex items-center justify-between text-slate-500 text-[11px] pt-2 border-t border-slate-100 tabular-nums notranslate" translate="no">
        <span>Relative Humidity: {current ? `${current.relative_humidity_2m}%` : '--'}</span>
        <span>
          {meta ? `Elev: ${meta.elevation}m · ${meta.timezone_abbreviation}` : 'Live Synced'}
        </span>
      </div>
    </div>
  );
});

export const CropCalendarView: React.FC<CropCalendarViewProps> = ({
  setActiveTab: propSetActiveTab,
  onNavigateTab,
  onOpenCustomTaskModal,
  onOpenAiChat: propOnOpenAiChat,
  onOpenDostAi,
}) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { farms } = useAppSelector(selectFarmsUi);
  const { crops: cropOptions } = useAppSelector(selectCropOptionsUi);
  const { location, current, lastFetchedAt } = useAppSelector(selectWeatherUi);
  const guestTasks = useAppSelector(selectCalendarTasks);
  const {
    tasks: apiTasks,
    loading: apiTasksLoading,
    error: apiTasksError,
    deletingTaskId,
    deleteError,
    completedTaskIds,
  } = useAppSelector(selectCropCalendarUi);
  const now = useLiveNow();

  const setActiveTab =
    onNavigateTab || propSetActiveTab || ((tab: ActiveTab) => dispatch(setActiveTabAction(tab)));
  const onOpenAiChat = onOpenDostAi || propOnOpenAiChat || (() => {});

  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedIsoDate, setSelectedIsoDate] = useState<string>(() => toIsoDateKey(new Date()));
  const [filterBySelectedDay, setFilterBySelectedDay] = useState(false);
  const [filterFarmId, setFilterFarmId] = useState<number | ''>('');
  const [filterCropId, setFilterCropId] = useState<number | ''>('');
  const [filterPriority, setFilterPriority] = useState<CalendarTaskPriority | ''>('');
  const [filterFromDate, setFilterFromDate] = useState<string>('');
  const [filterToDate, setFilterToDate] = useState<string>('');
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState<number | null>(null);
  const [recommendationApplied, setRecommendationApplied] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const todayIso = useMemo(() => toIsoDateKey(now), [now]);

  const serverQuery = useMemo<ListCalendarTasksQuery>(() => {
    const q: ListCalendarTasksQuery = {};
    if (typeof filterFarmId === 'number' && filterFarmId > 0) q.farmId = filterFarmId;
    if (typeof filterCropId === 'number' && filterCropId > 0) q.cropId = filterCropId;
    if (filterPriority) q.priority = filterPriority;
    if (filterFromDate) q.fromDate = filterFromDate;
    if (filterToDate && (!filterFromDate || filterToDate >= filterFromDate)) {
      q.toDate = filterToDate;
    }
    return q;
  }, [filterCropId, filterFarmId, filterFromDate, filterPriority, filterToDate]);

  useEffect(() => {
    if (!isAuthenticated) return;
    dispatch(fetchCalendarTasks({ query: serverQuery }));
  }, [dispatch, isAuthenticated, serverQuery]);

  const handleRefreshTasks = useCallback(() => {
    if (!isAuthenticated) return;
    dispatch(fetchCalendarTasks({ query: serverQuery, force: true }));
  }, [dispatch, isAuthenticated, serverQuery]);

  const handleResetFilters = useCallback(() => {
    setFilterFarmId('');
    setFilterCropId('');
    setFilterPriority('');
    setFilterFromDate('');
    setFilterToDate('');
    setFilterBySelectedDay(false);
  }, []);

  const handleConfirmDeleteTask = useCallback(
    async (task: CropCalendarTaskRecord) => {
      if (deletingTaskId !== null) return;
      try {
        await dispatch(removeCalendarTask(task.task_id)).unwrap();
        setConfirmDeleteTaskId(null);
        setActionNotice(`Deleted task "${task.title}" from ${task.farm_name}.`);
      } catch {
        // Error banner displays deleteError from slice
      }
    },
    [deletingTaskId, dispatch]
  );

  const farmingDetails = useMemo(
    () => (isAuthenticated && Array.isArray(user?.farmingDetails) ? user.farmingDetails : []),
    [isAuthenticated, user?.farmingDetails]
  );

  const cropFilterChoices = useMemo(() => {
    const map = new Map<number, string>();
    for (const detail of farmingDetails) {
      if (detail.crop_id > 0 && detail.crop_name && !map.has(detail.crop_id)) {
        map.set(detail.crop_id, detail.crop_name);
      }
    }
    for (const tItem of apiTasks) {
      if (tItem.crop_id > 0 && tItem.crop_name && !map.has(tItem.crop_id)) {
        map.set(tItem.crop_id, tItem.crop_name);
      }
    }
    for (const c of cropOptions) {
      if (c.id > 0 && c.label && !map.has(c.id)) {
        map.set(c.id, c.label);
      }
    }
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [apiTasks, cropOptions, farmingDetails]);

  const quickCropChips = useMemo(() => {
    const map = new Map<number, { id: number; label: string; isPrimary: boolean }>();
    for (const detail of farmingDetails) {
      if (detail.crop_id <= 0 || !detail.crop_name) continue;
      const existing = map.get(detail.crop_id);
      const isPrimary = detail.primary_crop === 1;
      if (!existing) {
        map.set(detail.crop_id, { id: detail.crop_id, label: detail.crop_name, isPrimary });
      } else if (isPrimary && !existing.isPrimary) {
        existing.isPrimary = true;
      }
    }
    return Array.from(map.values()).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  }, [farmingDetails]);

  const apiTaskDateKeys = useMemo(() => {
    if (!isAuthenticated) return undefined;
    const set = new Set<string>();
    for (const task of apiTasks) {
      if (task.due_date) set.add(task.due_date);
    }
    return set;
  }, [apiTasks, isAuthenticated]);

  const visibleApiTasks = useMemo(() => {
    if (!filterBySelectedDay || !selectedIsoDate) return apiTasks;
    return apiTasks.filter((tItem) => tItem.due_date === selectedIsoDate);
  }, [apiTasks, filterBySelectedDay, selectedIsoDate]);

  const completedIdSet = useMemo(() => new Set(completedTaskIds), [completedTaskIds]);

  const hasActiveFilter = Boolean(
    filterFarmId !== '' ||
      filterCropId !== '' ||
      filterPriority !== '' ||
      filterFromDate !== '' ||
      filterToDate !== '' ||
      filterBySelectedDay
  );

  const activeDistrict = useMemo(
    () => location.district || user?.district || location.label.split(',')[0].trim() || 'Regional',
    [location.district, location.label, user?.district]
  );

  const activeSeason = useMemo(() => getCurrentAgriSeason(now), [now]);
  const weekHeading = useMemo(() => getMonthYearAndWeekLabel(weekOffset, now), [weekOffset, now]);
  const weekDays = useMemo(
    () => getWeekStripDays(weekOffset, apiTaskDateKeys, now),
    [apiTaskDateKeys, weekOffset, now]
  );

  const estimatedVwc = useMemo(() => {
    if (!current) return 68;
    return Math.min(86, Math.max(32, Math.round(45 + (current.relative_humidity_2m - 45) * 0.45)));
  }, [current]);

  const toggleGuestTaskCompletion = (id: string) => {
    dispatch(toggleCalendarTask(id));
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* Top Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-2 border-b border-[#e5ebe7]">
        <div className="flex items-center gap-2 text-slate-500 text-xs">
          <span onClick={() => setActiveTab('overview')} className="hover:text-emerald-900 cursor-pointer">
            {t('nav.overview')}
          </span>
          <span>/</span>
          <span className="text-[#113e2e] font-bold">{t('nav.cropCalendar')}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
          <span className="bg-white px-2.5 py-1 rounded-full border border-slate-200 font-medium text-slate-700">
            {isAuthenticated && user
              ? `${farms.length} ${farms.length === 1 ? 'Farm' : 'Farms'} · ${farmingDetails.length} ${farmingDetails.length === 1 ? 'Crop' : 'Crops'}`
              : `${activeDistrict} Crop Grid`}
          </span>
          <span className="text-slate-400">·</span>
          <span>{formatRelativeSyncTime(lastFetchedAt, now)}</span>
        </div>
      </div>

      {actionNotice && (
        <div
          role="status"
          className="px-4 py-3 rounded-2xl bg-[#edf6ef] border border-[#bcd8c4] text-xs text-[#113e2e] flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{actionNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className="text-slate-500 hover:text-slate-800 p-1 rounded-lg cursor-pointer"
            aria-label="Dismiss notice"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Hero Strip */}
      <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 bg-white p-4 sm:p-5 rounded-3xl border border-[#d2e5d7] shadow-xs">
        <div className="space-y-1.5 max-w-3xl">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#113e2e] tracking-tight">
              {t('calendar.title')}
            </h1>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold border border-amber-200">
              {activeSeason} · {isAuthenticated && user ? user.location : location.label}
            </span>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            {t('calendar.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1 lg:pt-0">
          <button
            type="button"
            onClick={onOpenCustomTaskModal}
            className="h-10 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-[#113e2e] text-xs font-bold flex items-center gap-2 transition shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4 text-emerald-700" />
            <span>{t('calendar.addTask')}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setActionNotice(`Preparing official ${activeSeason} agronomic crop calendar (PDF) download.`)
            }
            className="h-10 px-4 rounded-xl bg-[#113e2e] hover:bg-[#0c2a1f] text-white text-xs font-bold flex items-center gap-2 transition shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{t('common.download')} (PDF)</span>
          </button>
        </div>
      </div>

      {/* Weekly Agronomic Schedule (Primary Focus) */}
      <section className="bg-white rounded-3xl border border-[#d2e5d7] p-4 sm:p-5 shadow-xs space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#edf5eb]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-2xl bg-[#edf7ec] text-[#113e2e] flex items-center justify-center font-bold shrink-0">
              <CalendarIcon className="w-4 h-4 text-emerald-800" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-bold text-[#113e2e] notranslate" translate="no">
                {weekHeading.label}
              </h2>
              <p className="text-xs text-slate-500">
                {isAuthenticated
                  ? 'Manage scheduled crop operations, reminders, and farm tasks'
                  : 'Recommended agronomic sequence based on satellite VCI and local mandi arrivals'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-[#f4faf2] p-1 rounded-2xl border border-[#dbead9] self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w - 1)}
              aria-label="Previous week"
              className="w-8 h-8 rounded-xl bg-white hover:bg-[#edf6ea] border border-[#d6e7d4] flex items-center justify-center text-[#2b5333] transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setWeekOffset(0);
                setSelectedIsoDate(todayIso);
                setFilterBySelectedDay(false);
              }}
              className="text-xs font-bold text-[#1a4b26] px-2.5 hover:underline cursor-pointer whitespace-nowrap"
            >
              {weekOffset === 0 ? 'Current Week' : weekOffset > 0 ? `+${weekOffset}w` : `${weekOffset}w`}
            </button>
            <button
              type="button"
              onClick={() => setWeekOffset((w) => w + 1)}
              aria-label="Next week"
              className="w-8 h-8 rounded-xl bg-white hover:bg-[#edf6ea] border border-[#d6e7d4] flex items-center justify-center text-[#2b5333] transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 7 Day Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2">
          {weekDays.map((day) => {
            const isSelected = selectedIsoDate === day.isoDate;
            return (
              <button
                key={day.isoDate}
                type="button"
                onClick={() => {
                  if (isAuthenticated && filterBySelectedDay && isSelected) {
                    setFilterBySelectedDay(false);
                  } else {
                    setSelectedIsoDate(day.isoDate);
                    if (isAuthenticated) {
                      setFilterBySelectedDay(true);
                    }
                  }
                }}
                className={`p-2.5 rounded-2xl text-center transition cursor-pointer border ${
                  day.isToday
                    ? 'bg-[#113e2e] text-white shadow-md ring-2 ring-emerald-300'
                    : isSelected
                    ? 'bg-[#e7f2e8] border-[#113e2e] text-[#113e2e] font-bold'
                    : 'bg-[#fafdf9] border-[#e5efe3] hover:border-emerald-300 text-slate-700'
                }`}
              >
                <div className="flex items-center justify-center gap-1">
                  <span className={`text-[10px] font-bold uppercase ${day.isToday ? 'text-emerald-200' : 'text-slate-400'}`}>
                    {day.dayName}
                  </span>
                  {day.isToday && <span className="w-1.5 h-1.5 rounded-full bg-[#fde047]"></span>}
                </div>
                <span className={`text-base font-extrabold block mt-0.5 tabular-nums notranslate ${day.isToday ? 'text-white' : 'text-slate-800'}`} translate="no">
                  {day.dateNum}
                </span>
                {day.isToday ? (
                  <div className="flex items-center justify-center gap-1 mt-0.5">
                    <span className="text-[9px] font-extrabold uppercase bg-white/20 px-1.5 py-0.5 rounded-full text-white inline-block">
                      Today
                    </span>
                    {day.hasTask && <span className="w-1.5 h-1.5 rounded-full bg-[#fde047]" />}
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-1 mt-0.5">
                    <span className="text-[9px] text-slate-400 font-semibold">{day.monthShort}</span>
                    {day.hasTask && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />}
                  </div>
                )}
              </button>
            );
          })}
        </div>

        {/* Quick Crop Filter Strip (Authenticated) */}
        {isAuthenticated && quickCropChips.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-semibold text-slate-500 shrink-0 mr-1">Crop:</span>
            <button
              type="button"
              onClick={() => setFilterCropId('')}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition whitespace-nowrap shrink-0 cursor-pointer ${
                filterCropId === ''
                  ? 'bg-[#113e2e] border-[#113e2e] text-white'
                  : 'bg-white border-[#d5e7db] text-slate-700 hover:bg-[#edf5ee]'
              }`}
            >
              All Crops
            </button>
            {quickCropChips.map((chip) => {
              const active = filterCropId === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setFilterCropId(active ? '' : chip.id)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer ${
                    active
                      ? 'bg-[#113e2e] border-[#113e2e] text-white'
                      : 'bg-[#f8fbf7] border-[#d5e7db] text-[#113e2e] hover:bg-[#e7f2e8]'
                  }`}
                >
                  <span>{chip.label}</span>
                  {chip.isPrimary && (
                    <span
                      className={`text-[9px] font-bold uppercase px-1.5 py-px rounded-full ${
                        active ? 'bg-white/20 text-emerald-100' : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      Primary
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Filter Bar (Authenticated) */}
        {isAuthenticated && (
          <div className="bg-[#f8fbf7] border border-[#e2ede1] rounded-2xl p-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 items-end text-xs">
            <div>
              <label htmlFor="cal-filter-farm" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Farm
              </label>
              <select
                id="cal-filter-farm"
                value={filterFarmId}
                onChange={(e) => setFilterFarmId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-2.5 py-1.5 rounded-xl border border-[#d5e7db] bg-white text-xs text-slate-800 focus:border-[#113e2e] focus:outline-none cursor-pointer"
              >
                <option value="">All Farms</option>
                {farms.map((f) => (
                  <option key={f.farm_id} value={f.farm_id}>
                    {f.farm_name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cal-filter-crop" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Crop
              </label>
              <select
                id="cal-filter-crop"
                value={filterCropId}
                onChange={(e) => setFilterCropId(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-2.5 py-1.5 rounded-xl border border-[#d5e7db] bg-white text-xs text-slate-800 focus:border-[#113e2e] focus:outline-none cursor-pointer"
              >
                <option value="">All Crops</option>
                {cropFilterChoices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cal-filter-priority" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Priority
              </label>
              <select
                id="cal-filter-priority"
                value={filterPriority}
                onChange={(e) => setFilterPriority(e.target.value as CalendarTaskPriority | '')}
                className="w-full px-2.5 py-1.5 rounded-xl border border-[#d5e7db] bg-white text-xs text-slate-800 focus:border-[#113e2e] focus:outline-none cursor-pointer"
              >
                <option value="">All Priorities</option>
                {CALENDAR_PRIORITY_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="cal-filter-from" className="block text-[11px] font-semibold text-slate-600 mb-1">
                From Date
              </label>
              <input
                id="cal-filter-from"
                type="date"
                value={filterFromDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setFilterFromDate(next);
                  if (filterToDate && next && filterToDate < next) {
                    setFilterToDate(next);
                  }
                }}
                className="w-full px-2.5 py-1 rounded-xl border border-[#d5e7db] bg-white text-xs text-slate-800 focus:border-[#113e2e] focus:outline-none tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="cal-filter-to" className="block text-[11px] font-semibold text-slate-600 mb-1">
                To Date
              </label>
              <input
                id="cal-filter-to"
                type="date"
                min={filterFromDate || undefined}
                value={filterToDate}
                onChange={(e) => setFilterToDate(e.target.value)}
                className="w-full px-2.5 py-1 rounded-xl border border-[#d5e7db] bg-white text-xs text-slate-800 focus:border-[#113e2e] focus:outline-none tabular-nums"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleRefreshTasks}
                disabled={apiTasksLoading}
                className="flex-1 h-8 px-3 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#edf5ee] text-[#113e2e] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${apiTasksLoading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="h-8 px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 font-semibold transition cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scheduled Tasks List */}
        <div className="space-y-3 pt-0.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {isAuthenticated ? 'Tasks Scheduled For Your Fields' : 'Recommended Seasonal Operations'}
              </h3>
              {isAuthenticated && filterBySelectedDay && (
                <button
                  type="button"
                  onClick={() => setFilterBySelectedDay(false)}
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-900 text-[11px] font-semibold cursor-pointer hover:bg-emerald-200 transition"
                >
                  <span>Day: {formatCalendarIsoDate(selectedIsoDate, todayIso)}</span>
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <span className="text-xs font-semibold text-[#113e2e] tabular-nums">
              {isAuthenticated
                ? `${visibleApiTasks.filter((tItem) => !completedIdSet.has(tItem.task_id)).length} tasks pending action`
                : `${guestTasks.filter((task) => !task.isCompleted).length} tasks pending action`}
            </span>
          </div>

          {isAuthenticated ? (
            <>
              {(apiTasksError || deleteError) && (
                <div
                  role="alert"
                  className="p-3.5 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 font-medium">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{deleteError || apiTasksError}</span>
                  </div>
                  {apiTasksError && (
                    <button
                      type="button"
                      onClick={handleRefreshTasks}
                      className="px-3 py-1 rounded-lg bg-white border border-red-200 font-bold text-red-700 hover:bg-red-100 transition cursor-pointer"
                    >
                      Retry
                    </button>
                  )}
                </div>
              )}

              {apiTasksLoading && apiTasks.length === 0 ? (
                <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-[#175638]" />
                  <span>Loading your calendar tasks...</span>
                </div>
              ) : visibleApiTasks.length === 0 ? (
                <div className="py-8 px-4 rounded-2xl border border-dashed border-[#c7dbcd] bg-[#fafdf9] text-center space-y-2.5">
                  <CalendarIcon className="w-6 h-6 text-[#175638] mx-auto" />
                  <p className="text-sm font-semibold text-[#113e2e]">
                    {hasActiveFilter
                      ? 'No calendar tasks match the selected filters.'
                      : 'No calendar tasks scheduled yet.'}
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {hasActiveFilter
                      ? 'Clear your filters or add a new task for this schedule.'
                      : 'Add your first farm task to track spraying, monitoring, irrigation, and reminders.'}
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    {hasActiveFilter && (
                      <button
                        type="button"
                        onClick={handleResetFilters}
                        className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenCustomTaskModal}
                      className="px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t('calendar.addTask')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {visibleApiTasks.map((task) => {
                    const isCompleted = completedIdSet.has(task.task_id);
                    const isDeleting = deletingTaskId === task.task_id;
                    const isConfirmingDelete = confirmDeleteTaskId === task.task_id;
                    const catMeta = getCategoryMeta(task.category);
                    const prioMeta = getPriorityStyle(task.priority);

                    return (
                      <div
                        key={task.task_id}
                        className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                          isCompleted
                            ? 'bg-slate-50 border-slate-200 opacity-80'
                            : 'bg-[#fafef9] border-[#c3e6be] hover:border-emerald-500 shadow-xs'
                        }`}
                      >
                        <div className="flex items-start gap-3.5">
                          <div
                            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs text-lg ${
                              isCompleted ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-[#113e2e]'
                            }`}
                          >
                            {isCompleted ? '✓' : catMeta.icon}
                          </div>

                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                                {catMeta.label}
                              </span>
                              <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${prioMeta.classes}`}>
                                {prioMeta.label}
                              </span>
                              <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2.5 py-0.5 rounded-full tabular-nums">
                                {formatCalendarIsoDate(task.due_date, todayIso)}
                                {task.due_time ? ` • ${formatTime24To12(task.due_time)}` : ''}
                              </span>
                            </div>

                            <h4
                              className={`text-sm sm:text-base font-bold ${
                                isCompleted ? 'line-through text-slate-400' : 'text-[#113e2e]'
                              }`}
                            >
                              {task.title}
                            </h4>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                              <span className="font-semibold text-[#175638]">
                                {task.farm_name} · {task.crop_name}
                              </span>
                              {task.reminder_date && (
                                <span className="inline-flex items-center gap-1 text-slate-500 tabular-nums">
                                  <Bell className="w-3.5 h-3.5 text-amber-600" />
                                  Reminder: {formatCalendarIsoDate(task.reminder_date, todayIso)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0 self-end md:self-center">
                          <button
                            type="button"
                            onClick={() => dispatch(toggleApiTaskCompletion(task.task_id))}
                            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 cursor-pointer ${
                              isCompleted
                                ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                                : 'bg-[#113e2e] hover:bg-[#0a291f] text-white'
                            }`}
                          >
                            {isCompleted && <Check className="w-4 h-4" />}
                            <span>{isCompleted ? 'Completed' : t('calendar.markDone')}</span>
                          </button>

                          {isConfirmingDelete ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => handleConfirmDeleteTask(task)}
                                className="px-3 py-2 rounded-xl text-xs font-bold bg-red-600 hover:bg-red-700 text-white transition flex items-center gap-1 cursor-pointer disabled:opacity-60"
                              >
                                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                                <span>{isDeleting ? 'Deleting...' : 'Confirm'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() => setConfirmDeleteTaskId(null)}
                                className="px-2.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition cursor-pointer disabled:opacity-60"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTaskId(task.task_id)}
                              aria-label={`Delete ${task.title}`}
                              className="p-2 rounded-xl border border-slate-200 bg-white hover:bg-red-50 hover:border-red-200 text-slate-500 hover:text-red-700 transition cursor-pointer"
                              title="Delete task"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-2.5">
              {guestTasks.map((task) => (
                <div
                  key={task.id}
                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all flex flex-col md:flex-row md:items-center justify-between gap-3 ${
                    task.isCompleted
                      ? 'bg-slate-50 border-slate-200 opacity-80'
                      : 'bg-[#fafef9] border-[#c3e6be] hover:border-emerald-500 shadow-xs'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-xs text-lg ${
                        task.isCompleted ? 'bg-slate-200 text-slate-600' : 'bg-emerald-100 text-[#113e2e]'
                      }`}
                    >
                      {task.isCompleted ? '✓' : task.category === 'fertilizer' ? '🌱' : task.category === 'pest' ? '🛡️' : '💧'}
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full">
                          {task.categoryLabel}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full">
                          {task.timing}
                        </span>
                        <span className="text-xs text-slate-500 font-medium">
                          {getPublicFieldLabel(task.field)}
                        </span>
                      </div>

                      <h4
                        className={`text-sm sm:text-base font-bold ${
                          task.isCompleted ? 'line-through text-slate-400' : 'text-[#113e2e]'
                        }`}
                      >
                        {task.title}
                      </h4>
                      <p className="text-xs text-slate-600 max-w-2xl">{task.description}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                    {task.guideButtonText && (
                      <button
                        onClick={() =>
                          setActionNotice(`Loaded ${task.guideButtonText}: ANGRAU ${activeSeason.split(' ')[0]} dosage & application SOP.`)
                        }
                        className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 transition"
                      >
                        {task.guideButtonText}
                      </button>
                    )}
                    <button
                      onClick={() => toggleGuestTaskCompletion(task.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold transition shadow-xs flex items-center gap-1.5 ${
                        task.isCompleted
                          ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                          : 'bg-[#113e2e] hover:bg-[#0a291f] text-white'
                      }`}
                    >
                      {task.isCompleted ? <Check className="w-4 h-4" /> : null}
                      <span>{task.isCompleted ? 'Completed' : task.actionButtonText}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Telemetry Advisory Ribbon */}
      <div className="w-full bg-[#e8f4ec] border border-[#bcd3c3] rounded-2xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-xs">
        <div className="flex items-start sm:items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-[#113e2e] text-white flex items-center justify-center shrink-0 shadow-xs">
            <span className="material-symbols-outlined notranslate text-base text-emerald-300 select-none" translate="no" aria-hidden="true">satellite_alt</span>
          </div>
          <div>
            <span className="text-[10px] font-bold text-[#113e2e] uppercase tracking-wider block sm:inline mr-2">
              TELEMETRY ADVISORY:
            </span>
            <span className="text-xs text-slate-800 font-medium">
              {isAuthenticated && user
                ? `Weather & Soil Telemetry Synced (${formatLiveClockTime(now)}) · ${apiTasks.length} scheduled calendar ${apiTasks.length === 1 ? 'task' : 'tasks'} synced for your farms.`
                : `Weather & Soil Telemetry Synced (${formatLiveClockTime(now)}) · Optimal moisture window for ${activeSeason} paddy fertigation.`}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
          <span className="text-xs font-bold px-3 py-1 rounded-full bg-white text-[#113e2e] border border-[#bcd3c3] tabular-nums notranslate" translate="no">
            Zone A: {estimatedVwc}% VWC
          </span>
        </div>
      </div>

      {/* Active Parcels & Phenology Cards (Secondary Reference) */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-serif text-base font-bold text-[#113e2e]">
            {isAuthenticated && user
              ? `Active ${activeSeason.split(' ')[0]} Parcels & Phenology`
              : 'Regional Crop Phenology Benchmarks'}
          </h2>
          {isAuthenticated && user ? (
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-semibold text-slate-500">
                {farmingDetails.length > 0
                  ? `${farmingDetails.length} Active ${farmingDetails.length === 1 ? 'Crop' : 'Crops'} across ${farms.length} ${farms.length === 1 ? 'Farm' : 'Farms'}`
                  : user.primaryCrop
                    ? `Primary Crop: ${user.primaryCrop}`
                    : 'No crops added yet'}
              </span>
              <button
                type="button"
                onClick={() => dispatch(setAddFarmModalOpen(true))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#d5e7db] bg-white hover:bg-[#edf5ee] text-xs font-semibold text-[#113e2e] transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 text-[#175638]" />
                <span>Add Crop</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => dispatch(openAuthModal())}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#edf6ef] hover:bg-[#e0efe3] text-[#113e2e] text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{t('auth.signIn')} to sync your parcels</span>
            </button>
          )}
        </div>

        {isAuthenticated && user ? (
          farmingDetails.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {farmingDetails.slice(0, 6).map((plot) => {
                const farmLabel =
                  plot.farm_name ||
                  farms.find((f) => f.farm_id === plot.farm_id)?.farm_name ||
                  'My Farm';
                const areaLabel = formatFarmHoldingAcres(plot.farm_holding);
                const nextPlotTask = apiTasks.find(
                  (tItem) =>
                    (plot.farm_id ? tItem.farm_id === plot.farm_id : true) &&
                    tItem.crop_id === plot.crop_id &&
                    !completedIdSet.has(tItem.task_id)
                );

                return (
                  <div
                    key={plot.id}
                    className="bg-white rounded-2xl p-4 border border-[#e5ebe7] shadow-xs flex flex-col justify-between hover:shadow-sm transition"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block truncate tabular-nums">
                            {farmLabel}
                            {areaLabel ? ` · ${areaLabel.toUpperCase()}` : ''}
                          </span>
                          <h3 className="font-serif font-bold text-sm text-[#113e2e] truncate">
                            {plot.crop_name}
                          </h3>
                          {plot.crop_variety && (
                            <span className="text-[11px] text-slate-500 block truncate">
                              Variety: {plot.crop_variety}
                            </span>
                          )}
                        </div>
                        {plot.primary_crop === 1 && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold shrink-0">
                            Primary
                          </span>
                        )}
                      </div>

                      <div className="bg-[#f8faf8] px-2.5 py-2 rounded-xl border border-slate-100 space-y-1 text-[11px]">
                        <div className="flex justify-between text-slate-700">
                          <span className="text-slate-500">Season</span>
                          <span className="font-semibold capitalize">
                            {plot.season || activeSeason.split(' ')[0]}
                            {plot.agriculture_year ? ` (${plot.agriculture_year})` : ''}
                          </span>
                        </div>
                        <div className="flex justify-between text-slate-700">
                          <span className="text-slate-500">Irrigation / Soil</span>
                          <span className="font-semibold truncate max-w-[160px]">
                            {[plot.irrigation_method, plot.soil_type].filter(Boolean).join(' · ') || 'Standard'}
                          </span>
                        </div>
                      </div>

                      {nextPlotTask ? (
                        <div className="px-2.5 py-2 bg-emerald-50/80 rounded-xl border border-emerald-200 text-[11px] text-[#113e2e] space-y-0.5">
                          <span className="text-[9px] font-bold uppercase tracking-wide text-emerald-800 block">
                            NEXT TASK
                          </span>
                          <p className="font-semibold leading-snug truncate">{nextPlotTask.title}</p>
                          <p className="text-[10px] text-emerald-700 tabular-nums">
                            {formatCalendarIsoDate(nextPlotTask.due_date, todayIso)}
                            {nextPlotTask.due_time ? ` · ${formatTime24To12(nextPlotTask.due_time)}` : ''}
                          </p>
                        </div>
                      ) : (
                        <div className="px-2.5 py-2 bg-slate-50 rounded-xl border border-slate-200/80 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                          <span>No tasks scheduled</span>
                          <button
                            type="button"
                            onClick={onOpenCustomTaskModal}
                            className="font-bold text-[#113e2e] hover:underline cursor-pointer shrink-0"
                          >
                            + Schedule
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="pt-2.5 mt-2.5 border-t border-slate-100 flex items-center justify-between text-[11px]">
                      <span className="text-slate-400 tabular-nums notranslate" translate="no">
                        {plot.expected_harvest_date
                          ? `Harvest: ${formatCalendarIsoDate(plot.expected_harvest_date.slice(0, 10), todayIso)}`
                          : plot.cultivation_start_date
                            ? `Sown: ${formatCalendarIsoDate(plot.cultivation_start_date.slice(0, 10), todayIso)}`
                            : 'Active Parcel'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('my-crops')}
                        className="font-bold text-[#113e2e] hover:underline cursor-pointer"
                      >
                        Manage Plot →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-5 border border-dashed border-[#c7dbcd] text-center space-y-2">
              <div className="w-9 h-9 rounded-2xl bg-[#edf6ef] text-[#175638] flex items-center justify-center mx-auto">
                <Sprout className="w-4 h-4" />
              </div>
              <p className="text-sm font-semibold text-[#113e2e]">No crop parcels added yet</p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Register your farms and cultivated crops to track phenology and schedule targeted calendar operations.
              </p>
              <button
                type="button"
                onClick={() => dispatch(setAddFarmModalOpen(true))}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-bold transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Farm &amp; Crop</span>
              </button>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* Field 1 */}
            <div className="bg-white rounded-2xl p-4 border border-[#e5ebe7] shadow-xs flex flex-col justify-between hover:shadow-sm transition">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block tabular-nums">
                      BENCHMARK · PADDY
                    </span>
                    <h3 className="font-serif font-bold text-sm text-[#113e2e]">Samba Masuri Paddy</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold tabular-nums">
                    9.2/10
                  </span>
                </div>

                <div className="bg-[#f8faf8] p-2.5 rounded-xl border border-slate-100 space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-slate-800">
                    <span>Vegetative Stage</span>
                    <span className="text-emerald-700">Day 45 / 135</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-[#113e2e] h-full rounded-full" style={{ width: '33%' }}></div>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>Transplanted</span>
                    <span>Tillering</span>
                    <span>Panicle</span>
                    <span>Harvest</span>
                  </div>
                </div>

                <div className="p-2.5 bg-red-50/80 rounded-xl border border-red-200 text-xs text-red-900 space-y-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-wide text-red-700 block">
                    NEXT CRITICAL TASK
                  </span>
                  <p className="font-semibold leading-snug">
                    Precision Urea + DAP Top-Dressing (Due Today)
                  </p>
                </div>
              </div>

              <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 tabular-nums notranslate" translate="no">
                  Harvest: {formatDateRangeOffset(32, 45, now)}
                </span>
                <button
                  onClick={() => setActiveTab('weather')}
                  className="font-bold text-[#113e2e] hover:underline"
                >
                  Telemetry →
                </button>
              </div>
            </div>

            {/* Field 2 */}
            <div className="bg-white rounded-2xl p-4 border border-[#e5ebe7] shadow-xs flex flex-col justify-between hover:shadow-sm transition">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block tabular-nums">
                      BENCHMARK · CHILLI
                    </span>
                    <h3 className="font-serif font-bold text-sm text-[#113e2e]">Guntur Teja Chilli</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold tabular-nums">
                    8.4/10
                  </span>
                </div>

                <div className="bg-[#f8faf8] p-2.5 rounded-xl border border-slate-100 space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-slate-800">
                    <span>Flowering &amp; Fruit Set</span>
                    <span className="text-amber-700">Day 62 / 120</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-amber-500 h-full rounded-full" style={{ width: '52%' }}></div>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>Nursery</span>
                    <span>Vegetative</span>
                    <span>Flowering</span>
                    <span>Flushing</span>
                  </div>
                </div>

                <div className="p-2.5 bg-amber-50/80 rounded-xl border border-amber-200 text-xs text-amber-900 space-y-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-wide text-amber-800 block">
                    NEXT CRITICAL TASK
                  </span>
                  <p className="font-semibold leading-snug">
                    Preventive Neem Oil Spray for Thrips (Tomorrow, {formatShortDateOffset(1, false, now)})
                  </p>
                </div>
              </div>

              <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 tabular-nums notranslate" translate="no">
                  Harvest: {formatDateRangeOffset(14, 28, now)}
                </span>
                <button
                  onClick={() => setActiveTab('diseases-library')}
                  className="font-bold text-[#113e2e] hover:underline"
                >
                  Pest Map →
                </button>
              </div>
            </div>

            {/* Field 3 */}
            <div className="bg-white rounded-2xl p-4 border border-[#e5ebe7] shadow-xs flex flex-col justify-between hover:shadow-sm transition">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block tabular-nums">
                      BENCHMARK · MAIZE
                    </span>
                    <h3 className="font-serif font-bold text-sm text-[#113e2e]">Hybrid Maize</h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold tabular-nums">
                    9.0/10
                  </span>
                </div>

                <div className="bg-[#f8faf8] p-2.5 rounded-xl border border-slate-100 space-y-1.5">
                  <div className="flex justify-between text-xs font-bold text-slate-800">
                    <span>Grain Filling Stage</span>
                    <span className="text-emerald-700">Day 58 / 105</span>
                  </div>
                  <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-[#113e2e] h-full rounded-full" style={{ width: '55%' }}></div>
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>Knee High</span>
                    <span>Tasseling</span>
                    <span>Grain Fill</span>
                    <span>Maturity</span>
                  </div>
                </div>

                <div className="p-2.5 bg-blue-50/80 rounded-xl border border-blue-200 text-xs text-blue-900 space-y-0.5">
                  <span className="text-[9px] font-bold uppercase tracking-wide text-blue-800 block">
                    NEXT CRITICAL TASK
                  </span>
                  <p className="font-semibold leading-snug">
                    Sub-surface Drip Irrigation 2.5 Hrs ({formatWeekdayShortDateOffset(2, now)})
                  </p>
                </div>
              </div>

              <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                <span className="text-slate-400 tabular-nums notranslate" translate="no">
                  Harvest: {formatDateRangeOffset(5, 13, now)}
                </span>
                <button
                  onClick={() => setActiveTab('weather')}
                  className="font-bold text-[#113e2e] hover:underline"
                >
                  Drip Valve →
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 2 Side-by-Side: 5-Day Weather Forecast & Dost Agronomist Recommendation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <CalendarWeatherWidget />

        {/* Dost Agronomist Advisory */}
        <div className="lg:col-span-6 bg-[#113e2e] text-white p-4 sm:p-5 rounded-3xl shadow-xs flex flex-col justify-between gap-3.5 relative overflow-hidden">
          <div className="space-y-3 relative z-10">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-5 h-5 text-[#e5b54f]" />
                <h3 className="font-serif font-bold text-base text-white">{t('calendar.dostAdvisory')}</h3>
              </div>
              <span className="text-[10px] font-bold uppercase tracking-wider bg-[#e5b54f] text-[#113e2e] px-2.5 py-0.5 rounded-full">
                AI Insight
              </span>
            </div>

            <p className="text-sm text-emerald-100 leading-relaxed">
              {isAuthenticated && user ? (
                <>
                  Based on soil profiles for <strong className="text-white">{farms[0]?.farm_name || activeDistrict}</strong>, splitting DAP into two intervals improves nutrient efficiency by <strong className="text-[#fde047]">28%</strong>.
                </>
              ) : (
                <>
                  Based on {activeDistrict} soil profiles, splitting DAP into two intervals improves nutrient efficiency by <strong className="text-[#fde047]">28%</strong>.
                </>
              )}
            </p>

            <div className="p-3 rounded-2xl bg-white/10 backdrop-blur-xs text-xs text-emerald-100 flex items-center gap-2.5 border border-white/15">
              <span>
                {isAuthenticated
                  ? "Would you like to automatically recalibrate tomorrow's tasks & update nutrient reminders?"
                  : 'Sign in with your mobile number to apply tailored fertilizer adjustments directly to your parcels.'}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 relative z-10 pt-2 border-t border-emerald-800">
            <button
              onClick={() => {
                if (!isAuthenticated) {
                  dispatch(openAuthModal());
                  return;
                }
                setRecommendationApplied(true);
                setActionNotice(
                  `Recommendation applied: Tomorrow’s top-dressing schedule recalibrated for ${farms[0]?.farm_name || 'your farm'}.`
                );
              }}
              className="h-10 px-5 rounded-xl bg-[#e5b54f] hover:bg-[#d8a742] text-[#113e2e] font-bold text-xs transition shadow-xs cursor-pointer"
            >
              {!isAuthenticated
                ? 'Sign In to Apply Schedule'
                : recommendationApplied
                ? 'Applied to Schedule ✓'
                : 'Apply Recommendation'}
            </button>
            <button
              onClick={() => onOpenAiChat()}
              className="h-10 px-4 rounded-xl bg-white/15 hover:bg-white/20 text-white font-medium text-xs transition cursor-pointer"
            >
              Ask Dost AI More
            </button>
          </div>
        </div>
      </div>

      {/* Need Help Interpreting Strip */}
      <div className="w-full bg-white rounded-3xl p-5 border border-[#e5ebe7] flex flex-col md:flex-row items-center justify-between gap-4 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-[#113e2e] flex items-center justify-center shrink-0">
            <PhoneCall className="w-6 h-6 text-emerald-800" />
          </div>
          <div>
            <h4 className="font-serif font-bold text-sm text-[#113e2e]">Need help interpreting this schedule?</h4>
            <p className="text-xs text-slate-500">
              Speak directly to Dr. Radhakrishnan (Krishi Vigyan Kendra, {activeDistrict}) regarding dosage adjustments.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <a
            href="tel:18001801551"
            className="h-10 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <PhoneCall className="w-4 h-4 text-[#113e2e]" />
            <span>Call KVK Helpline</span>
          </a>
          <button
            onClick={() => onOpenAiChat()}
            className="h-10 px-4 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-bold flex items-center gap-1.5 transition shadow-xs cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Chat with Agri-Scientist</span>
          </button>
        </div>
      </div>
    </div>
  );
};
