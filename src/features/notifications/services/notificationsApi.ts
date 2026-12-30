/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  API_BASE_URL,
  NOTIFICATIONS_LIST_API_PATH,
  NOTIFICATIONS_READ_ALL_API_PATH,
  NOTIFICATIONS_UNREAD_COUNT_API_PATH,
  NOTIFICATION_DISMISS_API_PATH,
  NOTIFICATION_READ_API_PATH,
  apiFetch,
} from '../../../shared/config/api';
import {
  ApiNotificationRecord,
  NotificationsListQuery,
  NotificationsListResponse,
} from '../../../shared/types';
import { getAuthHeaders } from '../../auth/utils/jwt';

const inFlightListMap = new Map<string, Promise<NotificationsListResponse>>();
let inFlightUnreadCount: Promise<number> | null = null;

function extractApiErrorMessage(data: any, fallback: string): string {
  if (data && typeof data === 'object') {
    if (typeof data.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
  }
  return fallback;
}

export function normalizeNotificationsQuery(
  query: NotificationsListQuery = {}
): Required<Pick<NotificationsListQuery, 'page' | 'limit'>> &
  Omit<NotificationsListQuery, 'page' | 'limit'> {
  const category = query.category?.trim().toLowerCase() || undefined;
  const search = query.search?.trim() || undefined;
  const unread = query.unread === true ? true : undefined;
  const page =
    typeof query.page === 'number' && Number.isFinite(query.page) && query.page >= 1
      ? Math.trunc(query.page)
      : 1;
  const limit =
    typeof query.limit === 'number' && Number.isFinite(query.limit) && query.limit >= 1
      ? Math.min(100, Math.trunc(query.limit))
      : 20;

  return {
    ...(category && category !== 'all' ? { category } : {}),
    ...(unread !== undefined ? { unread } : {}),
    ...(search ? { search } : {}),
    page,
    limit,
  };
}

export function buildNotificationsQueryString(query: NotificationsListQuery = {}): string {
  const normalized = normalizeNotificationsQuery(query);
  const params = new URLSearchParams();
  if (normalized.category) {
    params.set('category', normalized.category);
  }
  if (normalized.unread !== undefined) {
    params.set('unread', String(normalized.unread));
  }
  if (normalized.search) {
    params.set('search', normalized.search);
  }
  params.set('page', String(normalized.page));
  params.set('limit', String(normalized.limit));
  return params.toString();
}

export function normalizeNotificationRecord(raw: any): ApiNotificationRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawId = raw.id ?? raw.notification_id;
  if (rawId === undefined || rawId === null || String(rawId).trim() === '') return null;

  return {
    id: String(rawId).trim(),
    notification_type:
      typeof raw.notification_type === 'string' && raw.notification_type.trim()
        ? raw.notification_type.trim().toLowerCase()
        : 'general',
    category:
      typeof raw.category === 'string' && raw.category.trim()
        ? raw.category.trim().toLowerCase()
        : 'system',
    priority:
      typeof raw.priority === 'string' && raw.priority.trim()
        ? raw.priority.trim().toLowerCase()
        : 'normal',
    title: typeof raw.title === 'string' ? raw.title.trim() : 'Notification',
    message: typeof raw.message === 'string' ? raw.message.trim() : '',
    action_url:
      typeof raw.action_url === 'string' && raw.action_url.trim()
        ? raw.action_url.trim()
        : null,
    metadata:
      raw.metadata && typeof raw.metadata === 'object' && !Array.isArray(raw.metadata)
        ? (raw.metadata as Record<string, unknown>)
        : null,
    is_read: Boolean(raw.is_read),
    read_at: typeof raw.read_at === 'string' ? raw.read_at : null,
    created_at:
      typeof raw.created_at === 'string' && raw.created_at.trim()
        ? raw.created_at.trim()
        : new Date().toISOString(),
    expires_at: typeof raw.expires_at === 'string' ? raw.expires_at : null,
  };
}

export function fetchNotificationsListApi(
  query: NotificationsListQuery = {},
  signal?: AbortSignal
): Promise<NotificationsListResponse> {
  const queryKey = buildNotificationsQueryString(query);
  const existing = inFlightListMap.get(queryKey);
  if (existing) {
    return existing;
  }

  const normalized = normalizeNotificationsQuery(query);
  const promise = (async (): Promise<NotificationsListResponse> => {
    try {
      const response = await apiFetch(
        `${API_BASE_URL}${NOTIFICATIONS_LIST_API_PATH}?${queryKey}`,
        {
          method: 'GET',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          signal,
        },
        'api'
      );

      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(extractApiErrorMessage(json, 'Unable to load notifications.'));
      }

      const data = json?.data && typeof json.data === 'object' ? json.data : {};
      const rawList = Array.isArray(data.notifications) ? data.notifications : [];
      const notifications = rawList
        .map((item: unknown) => normalizeNotificationRecord(item))
        .filter((item: ApiNotificationRecord | null): item is ApiNotificationRecord => item !== null);

      const total =
        typeof data.total === 'number' && Number.isFinite(data.total)
          ? Math.max(0, Math.trunc(data.total))
          : notifications.length;
      const page =
        typeof data.page === 'number' && Number.isFinite(data.page) && data.page >= 1
          ? Math.trunc(data.page)
          : normalized.page;
      const limit =
        typeof data.limit === 'number' && Number.isFinite(data.limit) && data.limit >= 1
          ? Math.trunc(data.limit)
          : normalized.limit;
      const totalPages =
        typeof data.totalPages === 'number' &&
        Number.isFinite(data.totalPages) &&
        data.totalPages >= 1
          ? Math.trunc(data.totalPages)
          : Math.max(1, Math.ceil(total / limit));

      return { total, page, limit, totalPages, notifications };
    } finally {
      inFlightListMap.delete(queryKey);
    }
  })();

  inFlightListMap.set(queryKey, promise);
  return promise;
}

export function fetchUnreadNotificationCountApi(signal?: AbortSignal): Promise<number> {
  if (inFlightUnreadCount) {
    return inFlightUnreadCount;
  }

  const promise = (async (): Promise<number> => {
    try {
      const response = await apiFetch(
        `${API_BASE_URL}${NOTIFICATIONS_UNREAD_COUNT_API_PATH}`,
        {
          method: 'GET',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          signal,
        },
        'api'
      );

      const json = await response.json().catch(() => null);
      if (!response.ok || json?.success === false) {
        throw new Error(extractApiErrorMessage(json, 'Unable to load unread notification count.'));
      }

      const rawCount = json?.data?.unreadCount ?? json?.data?.unread_count ?? 0;
      const parsed = Number(rawCount);
      return Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0;
    } finally {
      inFlightUnreadCount = null;
    }
  })();

  inFlightUnreadCount = promise;
  return promise;
}

export async function markNotificationReadApi(
  id: string
): Promise<{ id: string; is_read: boolean; read_at: string | null }> {
  const response = await apiFetch(
    `${API_BASE_URL}${NOTIFICATION_READ_API_PATH(id)}`,
    {
      method: 'PATCH',
      headers: {
        accept: '*/*',
        ...getAuthHeaders(),
      },
    },
    'api'
  );

  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new Error(extractApiErrorMessage(json, 'Unable to mark notification as read.'));
  }

  return {
    id: String(json?.data?.id ?? id),
    is_read: json?.data?.is_read !== false,
    read_at: typeof json?.data?.read_at === 'string' ? json.data.read_at : new Date().toISOString(),
  };
}

export async function markAllNotificationsReadApi(): Promise<{ updatedCount: number }> {
  const response = await apiFetch(
    `${API_BASE_URL}${NOTIFICATIONS_READ_ALL_API_PATH}`,
    {
      method: 'PATCH',
      headers: {
        accept: '*/*',
        ...getAuthHeaders(),
      },
    },
    'api'
  );

  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new Error(extractApiErrorMessage(json, 'Unable to mark all notifications as read.'));
  }

  const rawUpdated = json?.data?.updatedCount ?? json?.data?.updated_count ?? 0;
  const parsed = Number(rawUpdated);
  return {
    updatedCount: Number.isFinite(parsed) && parsed > 0 ? Math.trunc(parsed) : 0,
  };
}

export async function dismissNotificationApi(
  id: string
): Promise<{ id: string; is_dismissed: boolean; dismissed_at: string | null }> {
  const response = await apiFetch(
    `${API_BASE_URL}${NOTIFICATION_DISMISS_API_PATH(id)}`,
    {
      method: 'PATCH',
      headers: {
        accept: '*/*',
        ...getAuthHeaders(),
      },
    },
    'api'
  );

  const json = await response.json().catch(() => null);
  if (!response.ok || json?.success === false) {
    throw new Error(extractApiErrorMessage(json, 'Unable to dismiss notification.'));
  }

  return {
    id: String(json?.data?.id ?? id),
    is_dismissed: json?.data?.is_dismissed !== false,
    dismissed_at:
      typeof json?.data?.dismissed_at === 'string'
        ? json.data.dismissed_at
        : new Date().toISOString(),
  };
}
