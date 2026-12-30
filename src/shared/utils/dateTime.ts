/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { CalendarTask } from '../types';

/**
 * React hook returning a live Date synchronized to the minute and on tab focus.
 */
export function useLiveNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const updateNow = () => setNow(new Date());
    const timer = window.setInterval(updateNow, intervalMs);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') updateNow();
    };
    window.addEventListener('focus', updateNow);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', updateNow);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [intervalMs]);

  return now;
}

export type GreetingPeriodKey =
  | 'overview.greetingMorning'
  | 'overview.greetingAfternoon'
  | 'overview.greetingEvening'
  | 'overview.greetingNight';

export function getGreetingKey(date: Date = new Date()): GreetingPeriodKey {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'overview.greetingMorning';
  if (hour >= 12 && hour < 17) return 'overview.greetingAfternoon';
  if (hour >= 17 && hour < 21) return 'overview.greetingEvening';
  return 'overview.greetingNight';
}

export function getGreetingEmoji(date: Date = new Date()): string {
  switch (getGreetingKey(date)) {
    case 'overview.greetingMorning':
      return '🌅';
    case 'overview.greetingAfternoon':
      return '☀️';
    case 'overview.greetingEvening':
      return '🌇';
    default:
      return '🌙';
  }
}

export function formatFullDisplayDate(date: Date = new Date()): string {
  return date.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

export function formatShortDateOffset(
  daysOffset: number,
  includeYear = true,
  baseDate: Date = new Date()
): string {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + daysOffset);
  return d.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  });
}

export function formatWeekdayShortDateOffset(
  daysOffset: number,
  baseDate: Date = new Date()
): string {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + daysOffset);
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
}

export function formatDateRangeOffset(
  startOffsetDays: number,
  endOffsetDays: number,
  baseDate: Date = new Date()
): string {
  const start = new Date(baseDate);
  start.setDate(start.getDate() + startOffsetDays);
  const end = new Date(baseDate);
  end.setDate(end.getDate() + endOffsetDays);

  const startDay = start.toLocaleDateString('en-IN', { day: '2-digit' });
  const endDay = end.toLocaleDateString('en-IN', { day: '2-digit' });
  const startMonth = start.toLocaleDateString('en-IN', { month: 'short' });
  const endMonth = end.toLocaleDateString('en-IN', { month: 'short' });

  if (startMonth === endMonth) {
    return `${startMonth} ${startDay} – ${endDay}`;
  }
  return `${startMonth} ${startDay} – ${endMonth} ${endDay}`;
}

export function formatLiveClockTime(date: Date = new Date()): string {
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatRelativeSyncTime(
  lastFetchedAt?: number | null,
  now: Date = new Date()
): string {
  if (!lastFetchedAt) return `Live • ${formatLiveClockTime(now)}`;
  const diffMin = Math.max(0, Math.floor((now.getTime() - lastFetchedAt) / 60_000));
  if (diffMin < 1) return `Refreshed just now (${formatLiveClockTime(new Date(lastFetchedAt))})`;
  if (diffMin < 60) return `Refreshed ${diffMin}m ago`;
  return `Refreshed ${formatLiveClockTime(new Date(lastFetchedAt))}`;
}

/**
 * Computes active Indian agricultural season from the calendar month.
 */
export function getCurrentAgriSeason(date: Date = new Date()): string {
  const month = date.getMonth(); // 0-indexed (0 = Jan, 10 = Nov)
  const year = date.getFullYear();
  if (month >= 5 && month <= 9) {
    return `Kharif ${year}`;
  }
  if (month >= 10 || month <= 2) {
    return `Rabi ${year}`;
  }
  return `Zaid ${year}`;
}

export function getIsoWeekNumber(date: Date): number {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = target.getUTCDay() || 7;
  target.setUTCDate(target.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1));
  return Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

export interface CalendarWeekDay {
  isoDate: string;
  dayName: string;
  dateNum: string;
  monthShort: string;
  isToday: boolean;
  hasTask: boolean;
}

export function getWeekStartMonday(weekOffset = 0, baseDate: Date = new Date()): Date {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const jsDay = d.getDay(); // 0=Sun..6=Sat
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  d.setDate(d.getDate() + diffToMonday + weekOffset * 7);
  return d;
}

export function toIsoDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMonthYearAndWeekLabel(
  weekOffset = 0,
  baseDate: Date = new Date()
): { monthYear: string; weekNumber: number; label: string } {
  const monday = getWeekStartMonday(weekOffset, baseDate);
  const focusDate = new Date(monday);
  focusDate.setDate(monday.getDate() + 3); // Thursday defines the ISO week & dominant month
  const monthYear = focusDate.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });
  const weekNumber = getIsoWeekNumber(focusDate);
  return {
    monthYear,
    weekNumber,
    label: `${monthYear} • Week ${weekNumber}`,
  };
}

export function getWeekStripDays(
  weekOffset = 0,
  taskDateKeys?: Set<string>,
  baseDate: Date = new Date()
): CalendarWeekDay[] {
  const todayKey = toIsoDateKey(baseDate);
  const monday = getWeekStartMonday(weekOffset, baseDate);

  return Array.from({ length: 7 }).map((_, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    const isoDate = toIsoDateKey(d);
    return {
      isoDate,
      dayName: d.toLocaleDateString('en-IN', { weekday: 'short' }),
      dateNum: String(d.getDate()).padStart(2, '0'),
      monthShort: d.toLocaleDateString('en-IN', { month: 'short' }),
      isToday: isoDate === todayKey,
      hasTask: taskDateKeys ? taskDateKeys.has(isoDate) : idx === 1 || idx === 3 || idx === 4 || idx === 5,
    };
  });
}

export function buildDynamicCalendarTasks(baseDate: Date = new Date()): CalendarTask[] {
  const twoDaysStr = formatWeekdayShortDateOffset(2, baseDate);
  const nextWeekStr = formatShortDateOffset(7, false, baseDate);

  return [
    {
      id: 'task-1',
      title: 'Precision Urea & DAP Top-Dressing (Second Split)',
      description:
        'Apply 25 kg Urea + 10 kg DAP per acre (45 DAS vegetative stage). Soil nitrogen saturation is currently 38%. Ideal moisture window before light rain.',
      category: 'fertilizer',
      categoryLabel: 'Fertilizer Application',
      field: 'Field 1 (Basmati Rice - 5.0 Acres)',
      timing: 'Today • 10:00 AM - 01:00 PM',
      dueDateLabel: 'Due Today',
      isCompleted: false,
      actionButtonText: 'Mark as Completed',
      guideButtonText: 'Spreading Guide',
    },
    {
      id: 'task-2',
      title: 'Neem Biopesticide Foliar Spray (Thrips & Mites)',
      description:
        '5ml/L cold-pressed neem formulation to protect early flower buds against thrips and mites during cool morning hours.',
      category: 'pest',
      categoryLabel: 'Crop Protection',
      field: 'Field 2 (Chilli - 3.0 Acres)',
      timing: `Tomorrow (${formatShortDateOffset(1, false, baseDate)}) • 07:30 AM`,
      dueDateLabel: 'Upcoming',
      isCompleted: false,
      actionButtonText: 'Prepare Spray Kit',
      guideButtonText: 'View Safety SOP',
    },
    {
      id: 'task-3',
      title: 'Scheduled Drip Fertigation & Irrigation',
      description:
        'Run automated drip cycle for 2.5 hours to provide 14,000 Litres groundwater and soluble Potassium booster.',
      category: 'irrigation',
      categoryLabel: 'Irrigation Cycle',
      field: 'Field 3 (Maize - 2.5 Acres)',
      timing: `${twoDaysStr} • 06:00 AM`,
      dueDateLabel: 'Scheduled',
      isCompleted: false,
      actionButtonText: 'Review Sensor Trigger',
    },
    {
      id: 'task-4',
      title: 'Gypsum Application at Flowering Stage',
      description:
        'Broadcast 200 kg Gypsum/Acre to enhance pod formation and calcium absorption in red sandy loam soil.',
      category: 'fertilizer',
      categoryLabel: 'Pre-Order Input',
      field: 'Field 4 (Groundnut - 2.0 Acres)',
      timing: `Next Week (${nextWeekStr})`,
      dueDateLabel: 'Pre-Task',
      isCompleted: false,
      actionButtonText: 'Order from Farm Store (₹650)',
    },
  ];
}

/**
 * Strips all non-digit characters, optionally capping length.
 */
export function sanitizeDigitsInput(raw: string, maxLength?: number): string {
  const digits = raw.replace(/\D/g, '');
  return typeof maxLength === 'number' && maxLength > 0 ? digits.slice(0, maxLength) : digits;
}

/**
 * Strips non-numeric text from mobile/telephone inputs while allowing an optional leading '+'.
 */
export function sanitizeMobileTelInput(raw: string, maxLength = 15): string {
  const trimmed = raw.trimStart();
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = raw.replace(/\D/g, '');
  const result = hasLeadingPlus ? `+${digits}` : digits;
  return result.slice(0, maxLength);
}

/**
 * Strips non-numeric text from farm holding / decimal input, keeping digits and at most one decimal dot.
 */
export function sanitizeFarmHoldingInput(raw: string): string {
  const cleaned = raw.replace(/[^\d.]/g, '');
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx === -1) return cleaned;
  return `${cleaned.slice(0, dotIdx + 1)}${cleaned.slice(dotIdx + 1).replace(/\./g, '')}`;
}

export function getLocalTodayIso(baseDate: Date = new Date()): string {
  return toIsoDateKey(baseDate);
}

export function getLocalCurrentTimeHHMM(baseDate: Date = new Date()): string {
  const h = String(baseDate.getHours()).padStart(2, '0');
  const m = String(baseDate.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function formatTime24To12(hhmm: string): string {
  const parts = hhmm.split(':');
  if (parts.length < 2) return hhmm;
  const h24 = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h24) || !Number.isFinite(m)) return hhmm;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function addDaysToIsoDate(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days);
  return toIsoDateKey(dt);
}

export function validateFromToDateRange(options: {
  fromDate: string;
  toDate: string;
  allowPastFrom?: boolean;
  allowPastTo?: boolean;
  strictAfter?: boolean;
  now?: Date;
  fromLabel?: string;
  toLabel?: string;
}): string | null {
  const {
    fromDate,
    toDate,
    allowPastFrom = false,
    allowPastTo = false,
    strictAfter = false,
    now = new Date(),
    fromLabel = 'From date',
    toLabel = 'To date',
  } = options;
  const todayIso = getLocalTodayIso(now);

  if (!allowPastFrom && fromDate && fromDate < todayIso) {
    return `${fromLabel} must be today or a future date.`;
  }
  if (!allowPastTo && toDate && toDate < todayIso) {
    return `${toLabel} must be today or a future date.`;
  }
  if (fromDate && toDate) {
    if (strictAfter && toDate <= fromDate) {
      return `${toLabel} must be after ${fromLabel}.`;
    }
    if (!strictAfter && toDate < fromDate) {
      return `${toLabel} cannot be earlier than ${fromLabel}.`;
    }
  }
  return null;
}

export function validateScheduledDateTimeRange(options: {
  date: string;
  fromTime?: string;
  toTime?: string;
  now?: Date;
}): string | null {
  const { date, fromTime = '', toTime = '', now = new Date() } = options;
  const todayIso = getLocalTodayIso(now);
  const nowHHMM = getLocalCurrentTimeHHMM(now);

  if (!date) {
    return 'Please select a valid date.';
  }
  if (date < todayIso) {
    return 'Date must be today or a future date.';
  }
  if (date === todayIso) {
    if (fromTime && fromTime < nowHHMM) {
      return 'From time must be the current time or a future time.';
    }
    if (toTime && toTime < nowHHMM) {
      return 'To time must be the current time or a future time.';
    }
  }
  if (fromTime && toTime && toTime < fromTime) {
    return 'To time cannot be earlier than From time.';
  }
  return null;
}

/**
 * Normalizes a numeric farm holding string/number and displays it with "Acres".
 */
export function formatFarmHoldingAcres(raw?: string | number | null): string {
  if (raw === null || raw === undefined) return '';
  const trimmed = String(raw).trim();
  if (!trimmed) return '';
  const withoutUnit = trimmed.replace(/\s*(acres?|ac)\s*$/i, '').trim();
  if (!withoutUnit) return '';
  return `${withoutUnit} Acres`;
}

function parseMandiDateValue(raw?: string | null): Date | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;

  const dmy = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed);
  if (dmy) {
    const dt = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const ymd = /^(\d{4})[-/](\d{2})[-/](\d{2})/.exec(trimmed);
  if (ymd) {
    const dt = new Date(Number(ymd[1]), Number(ymd[2]) - 1, Number(ymd[3]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

export function formatMandiMarketDate(raw?: string | null): string {
  const parsed = parseMandiDateValue(raw);
  if (!parsed) return (raw || '').trim() || '—';
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMandiUpdatedRelative(
  raw?: string | null,
  baseDate: Date = new Date()
): string | null {
  const parsed = parseMandiDateValue(raw);
  if (!parsed) return null;
  const todayStart = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate());
  const marketStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  const diffDays = Math.round((todayStart.getTime() - marketStart.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Updated today';
  if (diffDays === 1) return 'Updated yesterday';
  if (diffDays > 1) return `Updated ${diffDays} days ago`;
  return null;
}

export function formatMandiCompareRefLabel(
  marketDate?: string | null,
  previousMarketDate?: string | null
): string {
  const current = parseMandiDateValue(marketDate);
  const previous = parseMandiDateValue(previousMarketDate);
  if (current && previous) {
    const curDay = new Date(current.getFullYear(), current.getMonth(), current.getDate());
    const prevDay = new Date(previous.getFullYear(), previous.getMonth(), previous.getDate());
    const diffDays = Math.round((curDay.getTime() - prevDay.getTime()) / 86_400_000);
    if (diffDays === 1) return 'vs yesterday';
    if (diffDays === 0) return 'vs same day';
  }
  const formattedPrev = previousMarketDate ? formatMandiMarketDate(previousMarketDate) : '';
  if (formattedPrev && formattedPrev !== '—') {
    return `vs ${formattedPrev}`;
  }
  return 'vs yesterday';
}

