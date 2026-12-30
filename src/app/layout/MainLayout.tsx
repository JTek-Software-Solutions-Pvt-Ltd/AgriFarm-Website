/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo } from 'react';
import { ActiveTab } from '../../shared/types';
import { LanguageSelectorModal, useTranslation } from '../../shared/i18n';
import { Header } from '../../shared/components/Header';
import { Sidebar } from '../../shared/components/Sidebar';
import { useAppDispatch, useAppSelector } from '../store/hooks';
import {
  addCalendarTask,
  normalizeActiveTab,
  openAiChatWithSession,
  setActiveTab,
  setAddFarmModalOpen,
  setAiChatOpen,
  setCustomTaskModalOpen,
  setMobileMenuOpen,
  setPendingAuthRedirectTab,
  setReportModalOpen,
  setScanModalOpen,
} from '../store/uiSlice';
import {
  AddFarmModal,
  AuthModal,
  fetchCropList,
  fetchFarmingDetails,
  fetchFarms,
  fetchUserProfile,
  openAuthModal,
  selectCropOptionsUi,
  selectFarmsUi,
  selectIsAuthenticated,
  selectProfileUi,
} from '../../features/auth';
import {
  LocationModal,
  WeatherSyncController,
  getActiveImdWarningEntries,
  selectWeatherAdvisoryUi,
  selectWeatherImdUi,
} from '../../features/weather';
import { DostAiModal, WelcomePopupModal } from '../../features/ai-assistant';
import { ScanCropModal } from '../../features/crop-doctor';
import { CustomTaskModal } from '../../features/crops';
import { ReportOutbreakModal } from '../../features/diseases';
import {
  fetchUnreadNotificationCount,
  selectUnreadNotificationMeta,
} from '../../features/notifications';

interface MainLayoutProps {
  children: React.ReactNode;
}

const GlobalModals = memo(() => {
  const dispatch = useAppDispatch();
  const { language } = useTranslation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const isAiChatOpen = useAppSelector((state) => state.ui.isAiChatOpen);
  const aiSessionId = useAppSelector((state) => state.ui.aiSessionId);
  const aiWelcomeMessage = useAppSelector((state) => state.ui.aiWelcomeMessage);
  const isScanModalOpen = useAppSelector((state) => state.ui.isScanModalOpen);
  const isCustomTaskModalOpen = useAppSelector((state) => state.ui.isCustomTaskModalOpen);
  const isReportModalOpen = useAppSelector((state) => state.ui.isReportModalOpen);
  const isAddFarmModalOpen = useAppSelector((state) => state.ui.isAddFarmModalOpen);

  const handleOpenAiChatFromWelcome = useCallback(
    (sessionId?: string | null, welcomeMessage?: string | null) =>
      dispatch(openAiChatWithSession({ sessionId, welcomeMessage })),
    [dispatch]
  );

  const handleModalNavigateTab = useCallback(
    (tab: ActiveTab) => {
      const normalized = normalizeActiveTab(tab) || 'home';
      if (normalized !== 'home' && !isAuthenticated) {
        dispatch(setAiChatOpen(false));
        dispatch(setPendingAuthRedirectTab(normalized));
        dispatch(openAuthModal());
        return;
      }
      dispatch(setActiveTab(normalized));
    },
    [dispatch, isAuthenticated]
  );

  return (
    <>
      <DostAiModal
        isOpen={isAiChatOpen}
        initialSessionId={aiSessionId}
        welcomeMessage={aiWelcomeMessage}
        onClose={() => dispatch(setAiChatOpen(false))}
        setActiveTab={handleModalNavigateTab}
        language={language}
      />

      <WelcomePopupModal onOpenAiChat={handleOpenAiChatFromWelcome} />

      <ScanCropModal
        isOpen={isScanModalOpen}
        onClose={() => dispatch(setScanModalOpen(false))}
        onDiagnosed={() => {
          dispatch(setScanModalOpen(false));
          handleModalNavigateTab('crop-doctor');
        }}
      />

      <CustomTaskModal
        isOpen={isCustomTaskModalOpen}
        onClose={() => dispatch(setCustomTaskModalOpen(false))}
        onTaskCreated={(task) => {
          dispatch(addCalendarTask(task));
          dispatch(setCustomTaskModalOpen(false));
        }}
      />

      <ReportOutbreakModal
        isOpen={isReportModalOpen}
        onClose={() => dispatch(setReportModalOpen(false))}
      />

      <AddFarmModal
        isOpen={isAddFarmModalOpen}
        onClose={() => dispatch(setAddFarmModalOpen(false))}
      />

      <LanguageSelectorModal />
      <AuthModal />
      <LocationModal />
      <WeatherSyncController />
    </>
  );
});

export const MainLayout: React.FC<MainLayoutProps> = memo(({ children }) => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { profileLoaded, profileLoading, profileError } = useAppSelector(selectProfileUi);
  const { cropsLoaded, cropsLoading, cropsError } = useAppSelector(selectCropOptionsUi);
  const {
    farmsLoaded,
    farmsLoading,
    farmsError,
    farmingDetailsLoaded,
    farmingDetailsLoading,
    farmingDetailsError,
  } = useAppSelector(selectFarmsUi);
  const activeTab = useAppSelector((state) => state.ui.activeTab);
  const mobileMenuOpen = useAppSelector((state) => state.ui.mobileMenuOpen);
  const {
    unreadCount: serverUnreadCount,
    unreadCountLoaded,
    unreadCountLoading,
    unreadCountError,
  } = useAppSelector(selectUnreadNotificationMeta);

  useEffect(() => {
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
  }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

  useEffect(() => {
    if (isAuthenticated && !profileLoaded && !profileLoading && !profileError) {
      dispatch(fetchUserProfile());
    }
  }, [dispatch, isAuthenticated, profileLoaded, profileLoading, profileError]);

  useEffect(() => {
    if (isAuthenticated && !farmsLoaded && !farmsLoading && !farmsError) {
      dispatch(fetchFarms());
    }
  }, [dispatch, isAuthenticated, farmsLoaded, farmsLoading, farmsError]);

  useEffect(() => {
    if (
      isAuthenticated &&
      !farmingDetailsLoaded &&
      !farmingDetailsLoading &&
      !farmingDetailsError
    ) {
      dispatch(fetchFarmingDetails());
    }
  }, [
    dispatch,
    isAuthenticated,
    farmingDetailsLoaded,
    farmingDetailsLoading,
    farmingDetailsError,
  ]);

  useEffect(() => {
    if (
      isAuthenticated &&
      !unreadCountLoaded &&
      !unreadCountLoading &&
      !unreadCountError
    ) {
      dispatch(fetchUnreadNotificationCount());
    }
  }, [
    dispatch,
    isAuthenticated,
    unreadCountLoaded,
    unreadCountLoading,
    unreadCountError,
  ]);

  const handleSetActiveTab = useCallback(
    (tab: ActiveTab) => {
      const normalized = normalizeActiveTab(tab) || 'home';
      if (normalized !== 'home' && !isAuthenticated) {
        dispatch(setPendingAuthRedirectTab(normalized));
        dispatch(openAuthModal());
        return;
      }
      dispatch(setActiveTab(normalized));
    },
    [dispatch, isAuthenticated]
  );
  const handleSetMobileMenuOpen = useCallback(
    (open: boolean) => dispatch(setMobileMenuOpen(open)),
    [dispatch]
  );
  const handleOpenAiChat = useCallback(() => dispatch(setAiChatOpen(true)), [dispatch]);

  const { advisory } = useAppSelector(selectWeatherAdvisoryUi);
  const { warnings: imdWarnings } = useAppSelector(selectWeatherImdUi);

  const unreadCount = useMemo(() => {
    if (isAuthenticated && unreadCountLoaded) {
      return serverUnreadCount;
    }
    const imdCount = getActiveImdWarningEntries(imdWarnings).length;
    const advCount = advisory?.advisory?.weather_alerts?.length ?? 0;
    return imdCount + advCount;
  }, [
    advisory?.advisory?.weather_alerts?.length,
    imdWarnings,
    isAuthenticated,
    serverUnreadCount,
    unreadCountLoaded,
  ]);

  return (
    <div className="min-h-screen flex flex-col font-sans bg-[#F3F6F1] text-[#1A2821] selection:bg-[#2F855A] selection:text-white antialiased">
      {/* Top Header */}
      <Header
        activeTab={activeTab}
        setActiveTab={handleSetActiveTab}
        unreadCount={unreadCount}
        mobileMenuOpen={mobileMenuOpen}
        setMobileMenuOpen={handleSetMobileMenuOpen}
      />

      {/* Main Container */}
      {!isAuthenticated || activeTab === 'home' ? (
        <main key={isAuthenticated ? 'auth' : 'guest'} className="flex-1 w-full">
          {children}
        </main>
      ) : (
        <div className="flex-1 max-w-[1920px] w-full mx-auto px-3 sm:px-5 lg:px-6 py-3.5 sm:py-4 flex flex-col lg:flex-row gap-4 lg:gap-5">
          <Sidebar
            activeTab={activeTab}
            setActiveTab={handleSetActiveTab}
            onOpenAiChat={handleOpenAiChat}
            mobileMenuOpen={mobileMenuOpen}
            setMobileMenuOpen={handleSetMobileMenuOpen}
            unreadCount={unreadCount}
          />

          <main key={isAuthenticated ? 'auth' : 'guest'} className="flex-1 min-w-0 pb-8">
            {children}
          </main>
        </div>
      )}

      {/* Floating Action Button for Dost AI Assistant */}
      <button
        onClick={handleOpenAiChat}
        className="fixed bottom-6 right-6 z-40 p-3 sm:px-4 sm:py-3 rounded-full bg-[#113E2E] hover:bg-[#0a291f] text-white shadow-xl hover:shadow-2xl transition-all duration-300 flex items-center gap-2.5 border border-emerald-400/40 group hover:scale-105 cursor-pointer"
        title={t('modals.dostAiTitle')}
        aria-label={t('modals.dostAiTitle')}
      >
        <div className="relative">
          <span className="material-symbols-outlined notranslate text-2xl text-[#E5B54F]" translate="no">
            psychology
          </span>
          <span className="w-2.5 h-2.5 rounded-full bg-[#3FB968] absolute -top-0.5 -right-0.5 border-2 border-[#113E2E] animate-pulse" />
        </div>
        <span className="hidden sm:inline font-bold text-xs tracking-wide">
          {t('modals.dostAiTitle')}
        </span>
      </button>

      {/* Interactive Modals & Background Weather Sync */}
      <GlobalModals />
    </div>
  );
});
