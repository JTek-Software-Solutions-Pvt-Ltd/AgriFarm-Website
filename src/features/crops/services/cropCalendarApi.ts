/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { API_BASE_URL, DEFAULT_API_HEADERS, apiFetch } from '../../../shared/config/api';
import {
  AddCalendarTaskPayload,
  CalendarTaskPriority,
  CropCalendarTaskRecord,
  ListCalendarTasksQuery,
} from '../../../shared/types';
import { getAuthHeaders } from '../../auth/utils/jwt';

export const CROP_CALENDAR_ENDPOINTS = {
  ADD: '/api/cropCalendar/addCalendarTask',
  LIST: '/api/cropCalendar/listCalendarTask',
  DELETE: (taskId: string | number) =>
    `/api/cropCalendar/deleteCalendarTask/${encodeURIComponent(String(taskId))}`,
} as const;

export const CALENDAR_CATEGORY_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'monitoring', label: 'Crop Monitoring' },
  { value: 'fertilizer', label: 'Fertilizer Application' },
  { value: 'pest', label: 'Crop Protection' },
  { value: 'irrigation', label: 'Irrigation' },
  { value: 'sowing', label: 'Sowing / Transplanting' },
  { value: 'harvest', label: 'Harvesting' },
  { value: 'general', label: 'General' },
];

export const CALENDAR_PRIORITY_OPTIONS: Array<{ value: CalendarTaskPriority; label: string }> = [
  { value: 'high', label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low' },
];

const inFlightListMap = new Map<string, Promise<CropCalendarTaskRecord[]>>();

function extractApiErrorMessage(data: any, fallback: string): string {
  if (data && typeof data === 'object') {
    if (typeof data.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      const parts = data.errors
        .map((item: any) =>
          typeof item === 'string'
            ? item.trim()
            : typeof item?.message === 'string'
              ? item.message.trim()
              : typeof item?.msg === 'string'
                ? item.msg.trim()
                : ''
        )
        .filter(Boolean);
      if (parts.length > 0) {
        return parts.join('; ');
      }
    }
    if (typeof data.data?.message === 'string' && data.data.message.trim()) {
      return data.data.message.trim();
    }
  }
  return fallback;
}

export function normalizeIsoDateOnly(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  return match ? match[1] : trimmed;
}

export function normalizeTimeHHMM(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const match = /^(\d{2}:\d{2})/.exec(trimmed);
  return match ? match[1] : trimmed;
}

export function normalizePriority(raw?: string | null): CalendarTaskPriority {
  const lower = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (lower === 'high' || lower === 'low' || lower === 'normal') {
    return lower;
  }
  return 'normal';
}

export function normalizeCalendarTaskRecord(
  raw: any,
  fallback?: { farmName?: string; cropName?: string }
): CropCalendarTaskRecord | null {
  if (!raw || typeof raw !== 'object') return null;

  const taskId = Number(raw.task_id ?? raw.id);
  if (!Number.isFinite(taskId) || taskId <= 0) return null;

  const farmId = Number(raw.farm_id ?? raw.farmId ?? 0);
  const cropId = Number(raw.crop_id ?? raw.cropId ?? 0);
  const taskStatus = Number(raw.task_status ?? 0);
  const title = typeof raw.title === 'string' ? raw.title.trim() : '';
  if (!title) return null;

  const farmName =
    (typeof raw.farm_name === 'string' && raw.farm_name.trim()) ||
    fallback?.farmName?.trim() ||
    (farmId > 0 ? `Farm #${farmId}` : 'My Farm');

  const cropName =
    (typeof raw.crop_name === 'string' && raw.crop_name.trim()) ||
    fallback?.cropName?.trim() ||
    (cropId > 0 ? `Crop #${cropId}` : 'Crop');

  const reminderRaw = normalizeIsoDateOnly(raw.reminder_date);

  return {
    task_id: Math.trunc(taskId),
    user_id: Number.isFinite(Number(raw.user_id)) ? Math.trunc(Number(raw.user_id)) : undefined,
    farm_id: Number.isFinite(farmId) ? Math.trunc(farmId) : 0,
    farm_name: farmName,
    crop_id: Number.isFinite(cropId) ? Math.trunc(cropId) : 0,
    crop_name: cropName,
    title,
    category:
      typeof raw.category === 'string' && raw.category.trim()
        ? raw.category.trim().toLowerCase()
        : 'general',
    priority: normalizePriority(raw.priority),
    task_status: Number.isFinite(taskStatus) ? Math.trunc(taskStatus) : 0,
    due_date: normalizeIsoDateOnly(raw.due_date),
    due_time: normalizeTimeHHMM(raw.due_time),
    reminder_date: reminderRaw || null,
    created_at: typeof raw.created_at === 'string' ? raw.created_at : undefined,
    updated_at: typeof raw.updated_at === 'string' ? raw.updated_at : undefined,
  };
}

export function normalizeCalendarTaskQuery(query: ListCalendarTasksQuery = {}): ListCalendarTasksQuery {
  const clean: ListCalendarTasksQuery = {};
  if (typeof query.farmId === 'number' && Number.isFinite(query.farmId) && query.farmId > 0) {
    clean.farmId = Math.trunc(query.farmId);
  }
  if (typeof query.cropId === 'number' && Number.isFinite(query.cropId) && query.cropId > 0) {
    clean.cropId = Math.trunc(query.cropId);
  }
  if (query.priority === 'low' || query.priority === 'normal' || query.priority === 'high') {
    clean.priority = query.priority;
  }
  const fromDate = normalizeIsoDateOnly(query.fromDate);
  if (fromDate) clean.fromDate = fromDate;
  const toDate = normalizeIsoDateOnly(query.toDate);
  if (toDate) clean.toDate = toDate;
  return clean;
}

export function buildCalendarTaskQueryString(query: ListCalendarTasksQuery = {}): string {
  const clean = normalizeCalendarTaskQuery(query);
  const params = new URLSearchParams();
  if (clean.farmId !== undefined) params.set('farmId', String(clean.farmId));
  if (clean.cropId !== undefined) params.set('cropId', String(clean.cropId));
  if (clean.priority) params.set('priority', clean.priority);
  if (clean.fromDate) params.set('fromDate', clean.fromDate);
  if (clean.toDate) params.set('toDate', clean.toDate);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

function awaitWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export async function listCalendarTasksApi(
  query: ListCalendarTasksQuery = {},
  signal?: AbortSignal
): Promise<CropCalendarTaskRecord[]> {
  const qs = buildCalendarTaskQueryString(query);
  const url = `${API_BASE_URL}${CROP_CALENDAR_ENDPOINTS.LIST}${qs}`;

  let pending = inFlightListMap.get(url);
  if (!pending) {
    pending = (async () => {
      const response = await apiFetch(
        url,
        {
          method: 'GET',
          headers: {
            ...DEFAULT_API_HEADERS,
            ...getAuthHeaders(),
          },
        },
        'api'
      );

      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(
          extractApiErrorMessage(json, `Failed to load calendar tasks (status ${response.status}).`)
        );
      }

      const rawList = Array.isArray(json?.data) ? json.data : [];
      const tasks: CropCalendarTaskRecord[] = [];
      for (const item of rawList) {
        const normalized = normalizeCalendarTaskRecord(item);
        if (normalized && normalized.task_status !== 2) {
          tasks.push(normalized);
        }
      }

      tasks.sort((a, b) => {
        const dateCmp = (a.due_date || '').localeCompare(b.due_date || '');
        if (dateCmp !== 0) return dateCmp;
        const timeCmp = (a.due_time || '').localeCompare(b.due_time || '');
        if (timeCmp !== 0) return timeCmp;
        return b.task_id - a.task_id;
      });

      return tasks;
    })().finally(() => {
      inFlightListMap.delete(url);
    });
    inFlightListMap.set(url, pending);
  }

  return awaitWithSignal(pending, signal);
}

export async function addCalendarTaskApi(
  payload: AddCalendarTaskPayload,
  fallback?: { farmName?: string; cropName?: string }
): Promise<CropCalendarTaskRecord> {
  const body: Record<string, unknown> = {
    farmId: Math.trunc(payload.farmId),
    cropId: Math.trunc(payload.cropId),
    title: payload.title.trim().slice(0, 200),
    category: payload.category.trim().toLowerCase().slice(0, 50) || 'general',
    priority: normalizePriority(payload.priority),
    due_date: normalizeIsoDateOnly(payload.due_date),
  };

  const dueTime = normalizeTimeHHMM(payload.due_time);
  if (dueTime) {
    body.due_time = dueTime;
  }

  const reminderDate = normalizeIsoDateOnly(payload.reminder_date);
  if (reminderDate) {
    body.reminder_date = reminderDate;
  }

  const response = await apiFetch(
    `${API_BASE_URL}${CROP_CALENDAR_ENDPOINTS.ADD}`,
    {
      method: 'POST',
      headers: {
        ...DEFAULT_API_HEADERS,
        ...getAuthHeaders(),
      },
      body: JSON.stringify(body),
    },
    'api'
  );

  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new Error(
      extractApiErrorMessage(json, `Failed to add calendar task (status ${response.status}).`)
    );
  }

  const rawTask =
    json?.data?.task && typeof json.data.task === 'object' ? json.data.task : json?.data;
  const normalized = normalizeCalendarTaskRecord(rawTask, fallback);
  if (!normalized) {
    throw new Error('Calendar task created, but server response was missing task details.');
  }
  return normalized;
}

export async function deleteCalendarTaskApi(taskId: number): Promise<number> {
  const response = await apiFetch(
    `${API_BASE_URL}${CROP_CALENDAR_ENDPOINTS.DELETE(taskId)}`,
    {
      method: 'DELETE',
      headers: {
        ...DEFAULT_API_HEADERS,
        ...getAuthHeaders(),
      },
    },
    'api'
  );

  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new Error(
      extractApiErrorMessage(json, `Failed to delete calendar task (status ${response.status}).`)
    );
  }

  const deletedId = Number(json?.data?.task_id ?? json?.data?.id ?? taskId);
  return Number.isFinite(deletedId) && deletedId > 0 ? Math.trunc(deletedId) : taskId;
}
