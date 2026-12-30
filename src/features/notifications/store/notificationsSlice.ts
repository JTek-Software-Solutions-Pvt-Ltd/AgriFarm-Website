/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createAsyncThunk, createSelector, createSlice } from '@reduxjs/toolkit';
import {
  ApiNotificationRecord,
  NotificationsListQuery,
  NotificationsListResponse,
} from '../../../shared/types';
import {
  buildNotificationsQueryString,
  dismissNotificationApi,
  fetchNotificationsListApi,
  fetchUnreadNotificationCountApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  normalizeNotificationsQuery,
} from '../services/notificationsApi';
import { logout } from '../../auth/store/authSlice';
import { createCalendarTask } from '../../crops/store/cropCalendarSlice';

export interface NotificationsState {
  items: ApiNotificationRecord[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  activeQuery: NotificationsListQuery;
  lastQueryKey: string | null;
  inFlightQueryKey: string | null;
  listCache: Record<string, NotificationsListResponse>;
  loading: boolean;
  loaded: boolean;
  error: string | null;

  unreadCount: number;
  unreadCountLoading: boolean;
  unreadCountLoaded: boolean;
  unreadCountError: string | null;

  markingReadIds: string[];
  markingAllRead: boolean;
  dismissingIds: string[];
  actionError: string | null;
}

const initialState: NotificationsState = {
  items: [],
  total: 0,
  page: 1,
  limit: 20,
  totalPages: 1,
  activeQuery: { page: 1, limit: 20 },
  lastQueryKey: null,
  inFlightQueryKey: null,
  listCache: {},
  loading: false,
  loaded: false,
  error: null,

  unreadCount: 0,
  unreadCountLoading: false,
  unreadCountLoaded: false,
  unreadCountError: null,

  markingReadIds: [],
  markingAllRead: false,
  dismissingIds: [],
  actionError: null,
};

interface AuthSnapshot {
  isAuthenticated: boolean;
}

export const fetchNotificationsList = createAsyncThunk<
  { data: NotificationsListResponse; query: NotificationsListQuery; queryKey: string; fromCache: boolean },
  { query?: NotificationsListQuery; force?: boolean } | void,
  { state: { notifications: NotificationsState; auth: AuthSnapshot }; rejectValue: string }
>(
  'notifications/fetchList',
  async (arg, { getState, rejectWithValue, signal }) => {
    const force = Boolean(arg && 'force' in arg && arg.force);
    const cleanQuery = normalizeNotificationsQuery(arg && 'query' in arg ? arg.query : undefined);
    const queryKey = buildNotificationsQueryString(cleanQuery);

    if (!force) {
      const cached = getState().notifications.listCache[queryKey];
      if (cached) {
        return { data: cached, query: cleanQuery, queryKey, fromCache: true };
      }
    }

    try {
      const data = await fetchNotificationsListApi(cleanQuery, signal);
      return { data, query: cleanQuery, queryKey, fromCache: false };
    } catch (err) {
      return rejectWithValue(
        err instanceof Error && err.message ? err.message : 'Unable to fetch notifications.'
      );
    }
  },
  {
    condition: (arg, { getState }) => {
      const { auth, notifications } = getState();
      if (!auth.isAuthenticated) return false;
      const force = Boolean(arg && 'force' in arg && arg.force);
      const cleanQuery = normalizeNotificationsQuery(arg && 'query' in arg ? arg.query : undefined);
      const queryKey = buildNotificationsQueryString(cleanQuery);
      if (notifications.inFlightQueryKey === queryKey) {
        return false;
      }
      if (
        !force &&
        notifications.loaded &&
        notifications.lastQueryKey === queryKey &&
        !notifications.error
      ) {
        return false;
      }
      return true;
    },
  }
);

export const fetchUnreadNotificationCount = createAsyncThunk<
  number,
  { force?: boolean } | void,
  { state: { notifications: NotificationsState; auth: AuthSnapshot }; rejectValue: string }
>(
  'notifications/fetchUnreadCount',
  async (_arg, { rejectWithValue, signal }) => {
    try {
      return await fetchUnreadNotificationCountApi(signal);
    } catch (err) {
      return rejectWithValue(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to fetch unread notification count.'
      );
    }
  },
  {
    condition: (arg, { getState }) => {
      const { auth, notifications } = getState();
      if (!auth.isAuthenticated) return false;
      const force = Boolean(arg && 'force' in arg && arg.force);
      if (notifications.unreadCountLoading) return false;
      if (!force && notifications.unreadCountLoaded && !notifications.unreadCountError) {
        return false;
      }
      return true;
    },
  }
);

export const markNotificationRead = createAsyncThunk<
  { id: string; is_read: boolean; read_at: string | null },
  string,
  { state: { notifications: NotificationsState; auth: AuthSnapshot }; rejectValue: string }
>(
  'notifications/markRead',
  async (id, { rejectWithValue }) => {
    try {
      return await markNotificationReadApi(id);
    } catch (err) {
      return rejectWithValue(
        err instanceof Error && err.message ? err.message : 'Unable to mark notification as read.'
      );
    }
  },
  {
    condition: (id, { getState }) => {
      const { auth, notifications } = getState();
      if (!auth.isAuthenticated || !id) return false;
      if (notifications.markingReadIds.includes(id)) return false;
      const existing = notifications.items.find((item) => item.id === id);
      if (existing && existing.is_read) return false;
      return true;
    },
  }
);

export const markAllNotificationsRead = createAsyncThunk<
  { updatedCount: number },
  void,
  { state: { notifications: NotificationsState; auth: AuthSnapshot }; rejectValue: string }
>(
  'notifications/markAllRead',
  async (_arg, { rejectWithValue }) => {
    try {
      return await markAllNotificationsReadApi();
    } catch (err) {
      return rejectWithValue(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to mark all notifications as read.'
      );
    }
  },
  {
    condition: (_arg, { getState }) => {
      const { auth, notifications } = getState();
      if (!auth.isAuthenticated) return false;
      if (notifications.markingAllRead) return false;
      const hasUnreadItems = notifications.items.some((item) => !item.is_read);
      if (notifications.unreadCount === 0 && !hasUnreadItems) return false;
      return true;
    },
  }
);

export const dismissNotificationItem = createAsyncThunk<
  { id: string; is_dismissed: boolean; dismissed_at: string | null },
  string,
  { state: { notifications: NotificationsState; auth: AuthSnapshot }; rejectValue: string }
>(
  'notifications/dismiss',
  async (id, { rejectWithValue }) => {
    try {
      return await dismissNotificationApi(id);
    } catch (err) {
      return rejectWithValue(
        err instanceof Error && err.message ? err.message : 'Unable to dismiss notification.'
      );
    }
  },
  {
    condition: (id, { getState }) => {
      const { auth, notifications } = getState();
      if (!auth.isAuthenticated || !id) return false;
      if (notifications.dismissingIds.includes(id)) return false;
      return true;
    },
  }
);

function patchCachedListsForRead(
  state: NotificationsState,
  id: string,
  isRead: boolean,
  readAt: string | null
) {
  Object.keys(state.listCache).forEach((key) => {
    const entry = state.listCache[key];
    const params = new URLSearchParams(key);
    const unreadOnly = params.get('unread') === 'true';
    if (unreadOnly && isRead) {
      const prevLen = entry.notifications.length;
      entry.notifications = entry.notifications.filter((n) => n.id !== id);
      if (entry.notifications.length !== prevLen) {
        entry.total = Math.max(0, entry.total - 1);
      }
    } else {
      entry.notifications = entry.notifications.map((n) =>
        n.id === id ? { ...n, is_read: isRead, read_at: readAt } : n
      );
    }
  });
}

function patchCachedListsForReadAll(state: NotificationsState) {
  const nowIso = new Date().toISOString();
  Object.keys(state.listCache).forEach((key) => {
    const entry = state.listCache[key];
    const params = new URLSearchParams(key);
    const unreadOnly = params.get('unread') === 'true';
    if (unreadOnly) {
      entry.notifications = [];
      entry.total = 0;
      entry.totalPages = 1;
    } else {
      entry.notifications = entry.notifications.map((n) =>
        n.is_read ? n : { ...n, is_read: true, read_at: nowIso }
      );
    }
  });
}

function patchCachedListsForDismiss(state: NotificationsState, id: string) {
  Object.keys(state.listCache).forEach((key) => {
    const entry = state.listCache[key];
    const prevLen = entry.notifications.length;
    entry.notifications = entry.notifications.filter((n) => n.id !== id);
    if (entry.notifications.length !== prevLen) {
      entry.total = Math.max(0, entry.total - 1);
      entry.totalPages = Math.max(1, Math.ceil(entry.total / entry.limit));
    }
  });
}

const notificationsSlice = createSlice({
  name: 'notifications',
  initialState,
  reducers: {
    clearNotificationErrors(state) {
      state.error = null;
      state.actionError = null;
      state.unreadCountError = null;
    },
    invalidateNotifications(state) {
      state.listCache = {};
      state.loaded = false;
      state.lastQueryKey = null;
      state.unreadCountLoaded = false;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchNotificationsList.pending, (state, action) => {
        const cleanQuery = normalizeNotificationsQuery(
          action.meta.arg && 'query' in action.meta.arg ? action.meta.arg.query : undefined
        );
        const queryKey = buildNotificationsQueryString(cleanQuery);
        const force = Boolean(action.meta.arg && 'force' in action.meta.arg && action.meta.arg.force);
        state.activeQuery = cleanQuery;
        state.error = null;
        if (!force && state.listCache[queryKey]) {
          state.loading = false;
        } else {
          state.loading = true;
          state.inFlightQueryKey = queryKey;
        }
      })
      .addCase(fetchNotificationsList.fulfilled, (state, action) => {
        state.loading = false;
        state.loaded = true;
        state.error = null;
        state.inFlightQueryKey = null;
        state.activeQuery = action.payload.query;
        state.lastQueryKey = action.payload.queryKey;
        state.items = action.payload.data.notifications;
        state.total = action.payload.data.total;
        state.page = action.payload.data.page;
        state.limit = action.payload.data.limit;
        state.totalPages = action.payload.data.totalPages;
        if (!action.payload.fromCache) {
          state.listCache[action.payload.queryKey] = action.payload.data;
        }
      })
      .addCase(fetchNotificationsList.rejected, (state, action) => {
        state.loading = false;
        state.inFlightQueryKey = null;
        if (!action.meta.aborted && !action.meta.condition) {
          state.error = action.payload || 'Unable to load notifications.';
        }
      })
      .addCase(fetchUnreadNotificationCount.pending, (state) => {
        state.unreadCountLoading = true;
        state.unreadCountError = null;
      })
      .addCase(fetchUnreadNotificationCount.fulfilled, (state, action) => {
        state.unreadCountLoading = false;
        state.unreadCountLoaded = true;
        state.unreadCountError = null;
        state.unreadCount = action.payload;
      })
      .addCase(fetchUnreadNotificationCount.rejected, (state, action) => {
        state.unreadCountLoading = false;
        if (!action.meta.aborted && !action.meta.condition) {
          state.unreadCountError =
            action.payload || 'Unable to load unread notification count.';
        }
      })
      .addCase(markNotificationRead.pending, (state, action) => {
        state.actionError = null;
        if (!state.markingReadIds.includes(action.meta.arg)) {
          state.markingReadIds.push(action.meta.arg);
        }
      })
      .addCase(markNotificationRead.fulfilled, (state, action) => {
        const { id, is_read, read_at } = action.payload;
        state.markingReadIds = state.markingReadIds.filter((item) => item !== id);
        const target = state.items.find((n) => n.id === id);
        const wasUnread = target ? !target.is_read : false;

        if (state.activeQuery.unread === true && is_read) {
          state.items = state.items.filter((n) => n.id !== id);
          state.total = Math.max(0, state.total - 1);
          state.totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        } else {
          state.items = state.items.map((n) =>
            n.id === id ? { ...n, is_read, read_at } : n
          );
        }

        patchCachedListsForRead(state, id, is_read, read_at);

        if (wasUnread && is_read) {
          state.unreadCount = Math.max(0, state.unreadCount - 1);
        }
      })
      .addCase(markNotificationRead.rejected, (state, action) => {
        state.markingReadIds = state.markingReadIds.filter((item) => item !== action.meta.arg);
        if (!action.meta.condition) {
          state.actionError = action.payload || 'Unable to mark notification as read.';
        }
      })
      .addCase(markAllNotificationsRead.pending, (state) => {
        state.markingAllRead = true;
        state.actionError = null;
      })
      .addCase(markAllNotificationsRead.fulfilled, (state) => {
        const nowIso = new Date().toISOString();
        state.markingAllRead = false;
        state.unreadCount = 0;
        if (state.activeQuery.unread === true) {
          state.items = [];
          state.total = 0;
          state.totalPages = 1;
        } else {
          state.items = state.items.map((n) =>
            n.is_read ? n : { ...n, is_read: true, read_at: nowIso }
          );
        }
        patchCachedListsForReadAll(state);
      })
      .addCase(markAllNotificationsRead.rejected, (state, action) => {
        state.markingAllRead = false;
        if (!action.meta.condition) {
          state.actionError = action.payload || 'Unable to mark all notifications as read.';
        }
      })
      .addCase(dismissNotificationItem.pending, (state, action) => {
        state.actionError = null;
        if (!state.dismissingIds.includes(action.meta.arg)) {
          state.dismissingIds.push(action.meta.arg);
        }
      })
      .addCase(dismissNotificationItem.fulfilled, (state, action) => {
        const { id } = action.payload;
        state.dismissingIds = state.dismissingIds.filter((item) => item !== id);
        const target = state.items.find((n) => n.id === id);
        const wasUnread = target ? !target.is_read : false;
        if (target) {
          state.items = state.items.filter((n) => n.id !== id);
          state.total = Math.max(0, state.total - 1);
          state.totalPages = Math.max(1, Math.ceil(state.total / state.limit));
        }
        patchCachedListsForDismiss(state, id);
        if (wasUnread) {
          state.unreadCount = Math.max(0, state.unreadCount - 1);
        }
      })
      .addCase(dismissNotificationItem.rejected, (state, action) => {
        state.dismissingIds = state.dismissingIds.filter((item) => item !== action.meta.arg);
        if (!action.meta.condition) {
          state.actionError = action.payload || 'Unable to dismiss notification.';
        }
      })
      // Invalidate cached notification count & list only when a backend event creates a new notification
      .addCase(createCalendarTask.fulfilled, (state) => {
        state.listCache = {};
        state.loaded = false;
        state.lastQueryKey = null;
        state.unreadCountLoaded = false;
      })
      .addCase(logout, () => initialState);
  },
});

export const { clearNotificationErrors, invalidateNotifications } = notificationsSlice.actions;

const selectNotificationsState = (state: { notifications: NotificationsState }) =>
  state.notifications;

export const selectUnreadNotificationCount = (state: { notifications: NotificationsState }) =>
  state.notifications.unreadCount;

export const selectUnreadNotificationMeta = createSelector(
  [selectNotificationsState],
  (n) => ({
    unreadCount: n.unreadCount,
    unreadCountLoading: n.unreadCountLoading,
    unreadCountLoaded: n.unreadCountLoaded,
    unreadCountError: n.unreadCountError,
  })
);

export const selectNotificationsUi = createSelector(
  [selectNotificationsState],
  (n) => ({
    items: n.items,
    total: n.total,
    page: n.page,
    limit: n.limit,
    totalPages: n.totalPages,
    activeQuery: n.activeQuery,
    loading: n.loading,
    loaded: n.loaded,
    error: n.error,
    unreadCount: n.unreadCount,
    markingReadIds: n.markingReadIds,
    markingAllRead: n.markingAllRead,
    dismissingIds: n.dismissingIds,
    actionError: n.actionError,
  })
);

export default notificationsSlice.reducer;
