/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useEffect, useRef, useState } from 'react';
import { ActiveTab, Language } from '../types';
import { useTranslation } from '../i18n';
import UserIcon from '../../Assets/account.png';
import LogoImage from '../../Assets/Sira_hub.png';
import { formatFarmHoldingAcres } from '../utils/dateTime';
import { useAppDispatch, useAppSelector } from '../../app/store/hooks';
import { setPendingAuthRedirectTab } from '../../app/store/uiSlice';
import {
  logout,
  openAuthModal,
  selectAuthUser,
  selectIsAuthenticated,
} from '../../features/auth';
import {
  openLocationModal,
  selectWeatherLocationLabel,
  selectWeatherUi,
} from '../../features/weather';
import {
  Globe,
  Bell,
  ChevronDown,
  Menu,
  X,
  Sparkles,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  UserCog,
} from 'lucide-react';

interface HeaderProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  language?: Language;
  setLanguage?: (lang: Language) => void;
  unreadCount: number;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
}

export const Header: React.FC<HeaderProps> = memo(({
  activeTab,
  setActiveTab,
  unreadCount,
  mobileMenuOpen,
  setMobileMenuOpen,
}) => {
  const { t, currentLanguage, setIsLanguageModalOpen } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const weatherLocationLabel = useAppSelector(selectWeatherLocationLabel);
  const { location: weatherLocation } = useAppSelector(selectWeatherUi);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setProfileMenuOpen(false);
  }, [activeTab, isAuthenticated]);

  useEffect(() => {
    if (!profileMenuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        profileMenuRef.current &&
        target instanceof Node &&
        !profileMenuRef.current.contains(target)
      ) {
        setProfileMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setProfileMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileMenuOpen]);

  return (
    <header className="w-full bg-[#f3f6f1] border-b border-[#e1e8de] sticky top-0 z-40 px-3 sm:px-5 lg:px-6 py-2 transition-all backdrop-blur-md bg-opacity-95 overflow-x-clip">
      <div className="max-w-[1920px] mx-auto flex items-center justify-between gap-2 sm:gap-3 min-w-0">
        {/* Left: Mobile Toggle & Brand Logo + Active Location */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          {isAuthenticated && activeTab !== 'home' && (
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-1.5 sm:p-2 lg:hidden shrink-0 rounded-xl bg-white border border-[#d5e7db] text-[#113e2e] hover:bg-[#e7f2e8] transition cursor-pointer"
              aria-label="Toggle Navigation Menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          )}

          <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#16c216] flex items-center justify-center shadow-sm transition-transform hover:scale-105 cursor-pointer shrink-0 overflow-hidden border border-[#129b12]/25"
              aria-label={t('common.appName')}
            >
              <img
                src={LogoImage}
                alt={t('common.appName')}
                className="w-full h-full object-cover scale-[1.04]"
              />
            </button>
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setActiveTab('home')}
                className="text-base sm:text-xl font-bold font-serif text-[#113e2e] tracking-tight block leading-tight text-left cursor-pointer hover:opacity-90 truncate max-w-full"
              >
                {t('common.appName')}
              </button>
              <button
                type="button"
                onClick={() => dispatch(openLocationModal())}
                title={t('header.changeLocation')}
                aria-label="Change active farm weather location"
                className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-sans font-semibold text-[#467a59] hover:text-[#113e2e] transition cursor-pointer max-w-full sm:max-w-[260px]"
              >
                <MapPin className="w-3 h-3 shrink-0 text-[#2f855a]" />
                <span key={weatherLocationLabel} className="truncate min-w-0">
                  {weatherLocationLabel}
                </span>
                <ChevronDown className="w-3 h-3 shrink-0 opacity-75" />
              </button>
            </div>
          </div>
        </div>

        {/* Center / Right Mode Switcher: Platform Overview (Home) vs Farm Workspace */}
        <div className="hidden md:flex items-center gap-1.5 p-1 bg-white/80 border border-[#d6e5d8] rounded-xl shadow-xs shrink-0">
          <button
            onClick={() => setActiveTab('home')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              !isAuthenticated || activeTab === 'home'
                ? 'bg-[#113e2e] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#113e2e]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#e5b54f]" />
            <span>{t('header.platformOverview')}</span>
          </button>
          <button
            onClick={() => setActiveTab('overview')}
            title={!isAuthenticated ? t('profile.signInRequired') : undefined}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
              isAuthenticated && activeTab !== 'home'
                ? 'bg-[#113e2e] text-white shadow-xs'
                : 'text-slate-600 hover:text-[#113e2e]'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            <span>{t('header.farmWorkspace')}</span>
            {!isAuthenticated && <Lock className="w-3 h-3 text-slate-400" />}
          </button>
        </div>

        {/* Right Controls: Language, Notifications, Auth / Farmer Profile */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          {/* Dynamic Language Selector */}
          <div className="relative notranslate shrink-0" translate="no">
            <button
              onClick={() => setIsLanguageModalOpen(true)}
              className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 bg-[#f0f7f2] border border-[#d5e7db] hover:border-emerald-400 rounded-full text-xs font-semibold text-[#1b3d2b] hover:bg-white transition cursor-pointer shadow-xs group notranslate"
              aria-label="Change Language across 70+ Regional and Country Languages"
              title="Click to switch language (Telugu, Hindi, Tamil, Kannada, Marathi, Spanish, etc.)"
              translate="no"
            >
              <Globe className="hidden sm:block w-3.5 h-3.5 text-[#467a59] group-hover:rotate-12 transition-transform shrink-0" />
              <span className="text-sm shrink-0 notranslate" translate="no">{currentLanguage.flag || '🌐'}</span>
              <span className="hidden sm:inline font-bold max-w-[140px] truncate notranslate" translate="no">
                {currentLanguage.nativeName}
              </span>
              <span className="text-[10px] text-emerald-700 bg-emerald-100/60 px-1.5 py-0.5 rounded-full font-mono uppercase font-bold notranslate" translate="no">
                {currentLanguage.code}
              </span>
              <ChevronDown className="w-3 h-3 text-[#467a59] shrink-0" />
            </button>
          </div>

          {/* Notifications Button */}
          <button
            onClick={() => setActiveTab('notifications')}
            className={`relative p-1.5 sm:p-2 shrink-0 text-[#467a59] hover:text-[#113e2e] hover:bg-[#eaf4ed] rounded-full transition-colors ${
              activeTab === 'notifications' ? 'bg-[#eaf4ed] text-[#113e2e]' : ''
            }`}
            aria-label="View notifications"
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 bg-red-500 rounded-full ring-2 ring-[#f3f6f1]" />
            )}
          </button>

          {/* Show User Profile only after Login; otherwise show Sign In CTA */}
          {isAuthenticated && user ? (
            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                className="flex items-center gap-1.5 sm:gap-2 pl-1.5 sm:pl-2 border-l border-[#d5e7db] cursor-pointer hover:opacity-90 transition text-left shrink-0"
              >
                <img
                  src={user.avatar || UserIcon}
                  alt={user.name}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    if (e.currentTarget.src !== UserIcon) {
                      e.currentTarget.src = UserIcon;
                    }
                  }}
                  className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full object-cover bg-[#e7f2e8] ring-2 ring-[#2f855a]/30 shadow-xs"
                />
                <div className="hidden sm:block text-left">
                  <div className="text-xs font-bold text-[#113e2e] leading-tight whitespace-nowrap">
                    {user.name}
                  </div>
                  <div className="text-[10px] text-[#557b64] tabular-nums whitespace-nowrap">
                    {user.phone}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#557b64] shrink-0" />
              </button>

              {profileMenuOpen && (
                <div className="absolute right-0 mt-2 w-68 bg-white rounded-2xl shadow-xl border border-[#d5e7db] p-3 z-50 animate-in fade-in duration-150">
                  <div className="flex items-center gap-3 pb-3 border-b border-[#eef4ee]">
                    <img
                      src={user.avatar || UserIcon}
                      alt={user.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        if (e.currentTarget.src !== UserIcon) {
                          e.currentTarget.src = UserIcon;
                        }
                      }}
                      className="w-10 h-10 rounded-full object-cover bg-[#e7f2e8] ring-2 ring-emerald-500"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-[#113e2e] truncate">{user.name}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {weatherLocationLabel || user.location}
                      </div>
                      <div className="text-[11px] font-semibold text-emerald-700 tabular-nums mt-0.5">
                        {user.phone}
                      </div>
                    </div>
                  </div>

                  <div className="py-2.5 space-y-1.5 text-xs text-slate-700">
                    {user.primaryCrop && (
                      <div className="flex justify-between py-1 px-2 rounded-lg bg-[#f8faf8]">
                        <span className="text-slate-500">Primary Crop:</span>
                        <span className="font-bold text-[#113e2e] truncate max-w-[140px]">
                          {user.primaryCrop}
                        </span>
                      </div>
                    )}
                    {formatFarmHoldingAcres(user.holding) && (
                      <div className="flex justify-between py-1 px-2 rounded-lg bg-[#f8faf8]">
                        <span className="text-slate-500">Farm Holding:</span>
                        <span className="font-bold text-[#113e2e] truncate max-w-[140px]">
                          {formatFarmHoldingAcres(user.holding)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between py-1 px-2 rounded-lg bg-[#f8faf8]">
                      <span className="text-slate-500">Location:</span>
                      <span className="font-bold text-emerald-700 truncate max-w-[140px]">
                        {[
                          weatherLocation.district || user.district,
                          weatherLocation.state || user.state,
                        ]
                          .filter(Boolean)
                          .join(', ') ||
                          weatherLocationLabel ||
                          user.location}
                      </span>
                    </div>
                    <div className="flex justify-between py-1 px-2 rounded-lg bg-[#f8faf8]">
                      <span className="text-slate-500">Kisan ID:</span>
                      <span className="font-mono text-[11px] text-slate-600">{user.kisanId}</span>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#eef4ee] flex flex-col gap-1">
                    <button
                      onClick={() => {
                        setActiveTab('profile');
                        setProfileMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold text-[#113e2e] hover:bg-[#f0f7f2] transition flex items-center gap-2 cursor-pointer"
                    >
                      <UserCog className="w-3.5 h-3.5 text-[#175638]" />
                      <span>{t('nav.profile')}</span>
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab('my-crops');
                        setProfileMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold text-[#113e2e] hover:bg-[#f0f7f2] transition"
                    >
                      {t('nav.myCrops')}
                    </button>
                    <button
                      onClick={() => {
                        setActiveTab('weather');
                        setProfileMenuOpen(false);
                      }}
                      className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold text-[#113e2e] hover:bg-[#f0f7f2] transition"
                    >
                      {t('nav.weather')}
                    </button>
                    <button
                      onClick={() => {
                        setProfileMenuOpen(false);
                        dispatch(logout());
                      }}
                      className="w-full text-left px-3 py-1.5 rounded-lg text-xs font-bold text-red-700 hover:bg-red-50 transition flex items-center gap-2 mt-1 border-t border-[#eef4ee] pt-2"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>{t('auth.signOut')}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                dispatch(setPendingAuthRedirectTab('overview'));
                dispatch(openAuthModal());
              }}
              className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-[11px] sm:text-xs font-bold shadow-xs transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-[#e5b54f]" />
              <span>{t('auth.signIn')}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
});
