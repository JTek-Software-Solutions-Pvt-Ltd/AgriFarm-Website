/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useRef } from 'react';
import { ActiveTab } from '../../shared/types';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import {
  normalizeActiveTab,
  persistActiveTab,
  readTabFromUrl,
  selectPendingAuthRedirectTab,
  setActiveTab,
  setAiChatOpen,
  setCustomTaskModalOpen,
  setPendingAuthRedirectTab,
  setReportModalOpen,
  setScanModalOpen,
} from '../store/uiSlice';
import {
  openAuthModal,
  selectAuthModalUi,
  selectIsAuthenticated,
} from '../../features/auth';

import { OverviewView } from '../../features/overview';
import { MyCropsView, CropCalendarView } from '../../features/crops';
import { DiseasesLibraryView } from '../../features/diseases';
import { MarketPricesView } from '../../features/market';
import { CropDoctorView } from '../../features/crop-doctor';
import { WeatherView } from '../../features/weather';
import { NotificationsView } from '../../features/notifications';
import { LandingPageView } from '../../features/landing';
import { ProfileView } from '../../features/auth';

export const AppRoutes: React.FC = memo(() => {
  const dispatch = useAppDispatch();
  const activeTab = useAppSelector((state) => state.ui.activeTab);
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { isAuthModalOpen } = useAppSelector(selectAuthModalUi);
  const pendingAuthRedirectTab = useAppSelector(selectPendingAuthRedirectTab);

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const isAuthenticatedRef = useRef(isAuthenticated);
  isAuthenticatedRef.current = isAuthenticated;

  // Enforce login gate: unauthenticated users stay on Platform Overview ('landing')
  useEffect(() => {
    if (!isAuthenticated && activeTab !== 'landing') {
      dispatch(setActiveTab('landing'));
    }
  }, [activeTab, dispatch, isAuthenticated]);

  // Complete queued workspace navigation immediately after user logs in
  useEffect(() => {
    if (isAuthenticated && pendingAuthRedirectTab) {
      const dest = pendingAuthRedirectTab;
      dispatch(setPendingAuthRedirectTab(null));
      dispatch(setActiveTab(dest));
    }
  }, [dispatch, isAuthenticated, pendingAuthRedirectTab]);

  // Clear queued workspace redirect if user closes login modal without authenticating
  useEffect(() => {
    if (!isAuthModalOpen && !isAuthenticated && pendingAuthRedirectTab) {
      dispatch(setPendingAuthRedirectTab(null));
    }
  }, [dispatch, isAuthModalOpen, isAuthenticated, pendingAuthRedirectTab]);

  // Sync URL hash and storage whenever activeTab updates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawTarget = normalizeActiveTab(activeTab) || 'landing';
    const targetTab = isAuthenticated ? rawTarget : 'landing';
    const expectedHash = `#/${targetTab}`;
    const currentHashTab = normalizeActiveTab(window.location.hash);

    if (!window.location.hash || (!isAuthenticated && currentHashTab !== targetTab)) {
      window.history.replaceState(null, '', expectedHash);
    } else if (currentHashTab !== targetTab) {
      window.history.pushState(null, '', expectedHash);
    }
    persistActiveTab(targetTab);
  }, [activeTab, isAuthenticated]);

  // Listen for browser Back/Forward and manual URL hash edits
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromUrl = () => {
      const nextTab = readTabFromUrl();
      if (!nextTab) return;
      if (!isAuthenticatedRef.current && nextTab !== 'landing') {
        dispatch(setPendingAuthRedirectTab(nextTab));
        dispatch(openAuthModal());
        window.history.replaceState(null, '', '#/landing');
        if (activeTabRef.current !== 'landing') {
          dispatch(setActiveTab('landing'));
        }
        return;
      }
      if (nextTab !== activeTabRef.current) {
        dispatch(setActiveTab(nextTab));
      }
    };
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, [dispatch]);

  const navigateWithAuthGate = useCallback(
    (tab: ActiveTab) => {
      const normalized = normalizeActiveTab(tab) || 'landing';
      if (normalized !== 'landing' && !isAuthenticated) {
        dispatch(setPendingAuthRedirectTab(normalized));
        dispatch(openAuthModal());
        return;
      }
      dispatch(setActiveTab(normalized));
    },
    [dispatch, isAuthenticated]
  );

  const handleNavigateTab = useCallback(
    (tab: ActiveTab) => navigateWithAuthGate(tab),
    [navigateWithAuthGate]
  );
  const handleEnterWorkspace = useCallback(
    (tab?: ActiveTab) => navigateWithAuthGate(tab || 'overview'),
    [navigateWithAuthGate]
  );
  const handleOpenDostAi = useCallback(() => dispatch(setAiChatOpen(true)), [dispatch]);
  const handleOpenScanCrop = useCallback(() => dispatch(setScanModalOpen(true)), [dispatch]);
  const handleOpenReportOutbreak = useCallback(
    () => dispatch(setReportModalOpen(true)),
    [dispatch]
  );
  const handleOpenCustomTask = useCallback(
    () => dispatch(setCustomTaskModalOpen(true)),
    [dispatch]
  );

  if (!isAuthenticated) {
    return (
      <LandingPageView
        onEnterWorkspace={handleEnterWorkspace}
        onOpenDostAi={handleOpenDostAi}
      />
    );
  }

  switch (activeTab) {
    case 'overview':
      return (
        <OverviewView
          onNavigateTab={handleNavigateTab}
          onOpenDostAi={handleOpenDostAi}
          onOpenScanCrop={handleOpenScanCrop}
          onOpenReportOutbreak={handleOpenReportOutbreak}
        />
      );

    case 'my-crops':
    case 'crops':
      return (
        <MyCropsView
          onNavigateTab={handleNavigateTab}
          onOpenDostAi={handleOpenDostAi}
          onOpenScanCrop={handleOpenScanCrop}
        />
      );

    case 'crop-calendar':
    case 'calendar':
      return (
        <CropCalendarView
          onOpenCustomTaskModal={handleOpenCustomTask}
          onOpenDostAi={handleOpenDostAi}
        />
      );

    case 'diseases-library':
    case 'diseases':
      return (
        <DiseasesLibraryView
          onOpenScanModal={handleOpenScanCrop}
          onOpenReportModal={handleOpenReportOutbreak}
          onOpenDostAi={handleOpenDostAi}
        />
      );

    case 'market-prices':
    case 'market':
      return <MarketPricesView onOpenDostAi={handleOpenDostAi} />;

    case 'crop-doctor':
    case 'doctor':
      return (
        <CropDoctorView
          onOpenScanModal={handleOpenScanCrop}
          onOpenDostAi={handleOpenDostAi}
          onNavigateTab={handleNavigateTab}
        />
      );

    case 'weather':
      return (
        <WeatherView
          onOpenDostAi={handleOpenDostAi}
          onNavigateTab={handleNavigateTab}
        />
      );

    case 'notifications':
      return (
        <NotificationsView
          onNavigateTab={handleNavigateTab}
          onOpenReportModal={handleOpenReportOutbreak}
          onOpenScanModal={handleOpenScanCrop}
        />
      );

    case 'profile':
      return <ProfileView onNavigateTab={handleNavigateTab} />;

    case 'landing':
    default:
      return (
        <LandingPageView
          onEnterWorkspace={handleEnterWorkspace}
          onOpenDostAi={handleOpenDostAi}
        />
      );
  }
});
