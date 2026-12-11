/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createSlice, PayloadAction } from '@reduxjs/toolkit';
import { ActiveTab, CalendarTask } from '../../shared/types';
import { buildDynamicCalendarTasks } from '../../shared/utils/dateTime';

export const ACTIVE_TAB_STORAGE_KEY = 'kd_active_tab';

const VALID_TABS = new Set<string>([
  'overview',
  'my-crops',
  'crops',
  'crop-calendar',
  'calendar',
  'diseases-library',
  'diseases',
  'market-prices',
  'market',
  'crop-doctor',
  'doctor',
  'weather',
  'notifications',
  'profile',
  'home',
  'landing',
]);

const TAB_ALIASES: Record<string, ActiveTab> = {
  crops: 'my-crops',
  calendar: 'crop-calendar',
  diseases: 'diseases-library',
  market: 'market-prices',
  doctor: 'crop-doctor',
  landing: 'home',
};

export function normalizeActiveTab(raw?: string | null): ActiveTab | null {
  if (!raw) return null;
  const cleaned = raw.trim().replace(/^#\/?/, '').replace(/^\/+/, '').toLowerCase();
  if (!cleaned || !VALID_TABS.has(cleaned)) return null;
  return TAB_ALIASES[cleaned] || (cleaned as ActiveTab);
}

export function readTabFromUrl(): ActiveTab | null {
  if (typeof window === 'undefined') return null;
  const fromHash = normalizeActiveTab(window.location.hash);
  if (fromHash) return fromHash;
  const fromPath = normalizeActiveTab(window.location.pathname);
  if (fromPath) return fromPath;
  return null;
}

export function persistActiveTab(tab: ActiveTab): void {
  const normalized = normalizeActiveTab(tab) || 'home';
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(ACTIVE_TAB_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage quota or private browsing errors
  }
  try {
    localStorage.setItem(ACTIVE_TAB_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function getInitialActiveTab(): ActiveTab {
  const fromUrl = readTabFromUrl();
  if (fromUrl) {
    persistActiveTab(fromUrl);
    return fromUrl;
  }

  return 'home';
}

export interface UiState {
  activeTab: ActiveTab;
  previousTab: ActiveTab | null;
  pendingAuthRedirectTab: ActiveTab | null;
  mobileMenuOpen: boolean;
  isAiChatOpen: boolean;
  aiSessionId: string | null;
  aiWelcomeMessage: string | null;
  isScanModalOpen: boolean;
  isCustomTaskModalOpen: boolean;
  isReportModalOpen: boolean;
  isAddFarmModalOpen: boolean;
  calendarTasks: CalendarTask[];
}

const initialState: UiState = {
  activeTab: getInitialActiveTab(),
  previousTab: null,
  pendingAuthRedirectTab: null,
  mobileMenuOpen: false,
  isAiChatOpen: false,
  aiSessionId: null,
  aiWelcomeMessage: null,
  isScanModalOpen: false,
  isCustomTaskModalOpen: false,
  isReportModalOpen: false,
  isAddFarmModalOpen: false,
  calendarTasks: buildDynamicCalendarTasks(),
};

const uiSlice = createSlice({
  name: 'ui',
  initialState,
  reducers: {
    setActiveTab(state, action: PayloadAction<ActiveTab>) {
      const nextTab = normalizeActiveTab(action.payload) || 'home';
      if (nextTab !== state.activeTab && state.activeTab !== 'profile') {
        state.previousTab = state.activeTab;
      }
      state.activeTab = nextTab;
      persistActiveTab(nextTab);
    },
    setPendingAuthRedirectTab(state, action: PayloadAction<ActiveTab | null>) {
      state.pendingAuthRedirectTab = action.payload
        ? normalizeActiveTab(action.payload) || 'overview'
        : null;
    },
    setMobileMenuOpen(state, action: PayloadAction<boolean>) {
      state.mobileMenuOpen = action.payload;
    },
    setAiChatOpen(state, action: PayloadAction<boolean>) {
      state.isAiChatOpen = action.payload;
      if (!action.payload) {
        state.aiSessionId = null;
        state.aiWelcomeMessage = null;
      }
    },
    openAiChatWithSession(
      state,
      action: PayloadAction<{ sessionId?: string | null; welcomeMessage?: string | null }>
    ) {
      state.isAiChatOpen = true;
      state.aiSessionId = action.payload.sessionId?.trim() || null;
      state.aiWelcomeMessage = action.payload.welcomeMessage?.trim() || null;
    },
    setScanModalOpen(state, action: PayloadAction<boolean>) {
      state.isScanModalOpen = action.payload;
    },
    setCustomTaskModalOpen(state, action: PayloadAction<boolean>) {
      state.isCustomTaskModalOpen = action.payload;
    },
    setReportModalOpen(state, action: PayloadAction<boolean>) {
      state.isReportModalOpen = action.payload;
    },
    setAddFarmModalOpen(state, action: PayloadAction<boolean>) {
      state.isAddFarmModalOpen = action.payload;
    },
    addCalendarTask(state, action: PayloadAction<CalendarTask>) {
      state.calendarTasks.unshift(action.payload);
    },
    toggleCalendarTask(state, action: PayloadAction<string>) {
      const found = state.calendarTasks.find((task) => task.id === action.payload);
      if (found) {
        found.isCompleted = !found.isCompleted;
      }
    },
  },
});

export const {
  setActiveTab,
  setPendingAuthRedirectTab,
  setMobileMenuOpen,
  setAiChatOpen,
  openAiChatWithSession,
  setScanModalOpen,
  setCustomTaskModalOpen,
  setReportModalOpen,
  setAddFarmModalOpen,
  addCalendarTask,
  toggleCalendarTask,
} = uiSlice.actions;

export const selectCalendarTasks = (state: { ui: UiState }) => state.ui.calendarTasks;
export const selectPreviousTab = (state: { ui: UiState }) => state.ui.previousTab;
export const selectPendingAuthRedirectTab = (state: { ui: UiState }) =>
  state.ui.pendingAuthRedirectTab;

export default uiSlice.reducer;
