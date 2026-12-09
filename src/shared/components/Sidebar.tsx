/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useMemo } from 'react';
import { ActiveTab } from '../types';
import { useTranslation } from '../i18n';
import { useAppSelector } from '../../app/store/hooks';
import {
  isPlatformModuleActive,
  PLATFORM_MODULES,
  PlatformModuleIconName,
} from '../../app/config/platformModules';
import { selectIsAuthenticated } from '../../features/auth';
import { selectWeatherUi } from '../../features/weather';
import {
  LayoutDashboard,
  Sprout,
  Calendar,
  BookOpen,
  TrendingUp,
  Activity,
  CloudSun,
  MessageSquare,
  Sparkles,
  UserCog,
} from 'lucide-react';

interface SidebarProps {
  activeTab: ActiveTab;
  setActiveTab: (tab: ActiveTab) => void;
  onOpenAiChat: () => void;
  mobileMenuOpen: boolean;
  setMobileMenuOpen: (open: boolean) => void;
  unreadCount?: number;
}

function renderModuleIcon(iconName: PlatformModuleIconName): React.ReactNode {
  switch (iconName) {
    case 'overview':
      return <LayoutDashboard className="w-[18px] h-[18px]" />;
    case 'my-crops':
      return <Sprout className="w-[18px] h-[18px]" />;
    case 'crop-calendar':
      return <Calendar className="w-[18px] h-[18px]" />;
    case 'diseases-library':
      return <BookOpen className="w-[18px] h-[18px]" />;
    case 'market-prices':
      return <TrendingUp className="w-[18px] h-[18px]" />;
    case 'crop-doctor':
      return <Activity className="w-[18px] h-[18px]" />;
    case 'weather':
      return <CloudSun className="w-[18px] h-[18px]" />;
    case 'notifications':
      return <MessageSquare className="w-[18px] h-[18px]" />;
    case 'profile':
      return <UserCog className="w-[18px] h-[18px]" />;
  }
}

export const Sidebar: React.FC<SidebarProps> = memo(({
  activeTab,
  setActiveTab,
  onOpenAiChat,
  mobileMenuOpen,
  setMobileMenuOpen,
  unreadCount = 0,
}) => {
  const { t } = useTranslation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { current, forecast } = useAppSelector(selectWeatherUi);

  const isSevereWeather = Boolean(
    (current && (current.weather_code >= 95 || current.wind_gusts_10m >= 40 || current.rain >= 15)) ||
      forecast.some((d) => d.precipitation_sum >= 30 || d.wind_speed_10m_max >= 38)
  );

  const navItems = useMemo(() => {
    const items = PLATFORM_MODULES.map((mod) => {
      let badge: string | undefined;
      if (mod.id === 'my-crops' && isSevereWeather) {
        badge = 'Weather Alert';
      } else if (mod.id === 'market-prices') {
        badge = t('nav.liveBadge');
      } else if (mod.id === 'weather') {
        badge = isSevereWeather
          ? 'Severe Alert'
          : current
            ? `${Math.round(current.temperature_2m)}°C`
            : t('nav.liveBadge');
      } else if (mod.id === 'notifications' && unreadCount > 0) {
        badge = `${unreadCount} ${t('common.unread')}`;
      }

      return {
        id: mod.id as ActiveTab,
        label: t(mod.translationKey),
        icon: renderModuleIcon(mod.iconName),
        badge,
        isActive: isPlatformModuleActive(mod, activeTab),
      };
    });

    items.unshift({
      id: 'landing',
      label: t('nav.platformOverview'),
      icon: <Sparkles className="w-[18px] h-[18px] text-[#e5b54f]" />,
      badge: undefined,
      isActive: activeTab === 'landing',
    });

    return items;
  }, [activeTab, current, isSevereWeather, t, unreadCount]);

  const handleNavClick = (id: ActiveTab) => {
    setActiveTab(id);
    setMobileMenuOpen(false);
  };

  return (
    <>
      {/* Mobile Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-40 lg:hidden"
        />
      )}

      <aside
        aria-label="Sidebar navigation"
        className={`fixed lg:sticky top-16 left-0 bottom-0 z-40 w-64 lg:w-64 bg-[#f3f6f1] border-r border-[#e1e8de] lg:border-none px-4 py-6 flex flex-col justify-between overflow-y-auto transition-transform duration-300 lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="space-y-6">
          {/* Workspace Section */}
          <div>
            <span className="text-[10px] font-bold tracking-wider text-slate-400 uppercase px-3 block mb-2">
              {t('nav.workspace')}
            </span>
            <nav key={isAuthenticated ? 'auth' : 'guest'} className="space-y-1">
              {navItems.map((item) => {
                const isAlert = Boolean(
                  item.badge &&
                    (item.badge.includes('Alert') ||
                      item.badge.includes('अलर्ट') ||
                      item.badge.includes('హెచ్చరిక'))
                );
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all text-left cursor-pointer ${
                      item.isActive
                        ? 'bg-[#175638] text-white shadow-sm'
                        : 'text-slate-600 hover:text-[#113e2e] hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={item.isActive ? 'text-emerald-300' : 'text-slate-400'}>
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </div>

                    {item.badge && (
                      <span
                        className={`text-[10px] font-semibold tabular-nums shrink-0 ${
                          isAlert
                            ? item.isActive
                              ? 'text-rose-200'
                              : 'text-rose-700'
                            : item.isActive
                              ? 'text-emerald-200'
                              : 'text-[#175638]'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* AI Assistant Promo Box */}
          <div className="bg-gradient-to-br from-emerald-50 to-emerald-100/70 border border-[#bcd3c3] rounded-2xl p-4 text-xs text-slate-700 shadow-xs relative overflow-hidden">
            <div className="flex items-center gap-2 mb-1.5 text-[#113e2e] font-bold">
              <span className="material-symbols-outlined notranslate text-[#1f6e4d] text-lg" translate="no">psychology</span>
              <span>{t('nav.needAdvice')}</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed mb-3">
              {t('nav.askDostAiSub')}
            </p>
            <button
              onClick={() => {
                onOpenAiChat();
                setMobileMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#144232] hover:text-[#0b241b] hover:underline cursor-pointer"
            >
              {t('nav.startChat')} <span>→</span>
            </button>
          </div>
        </div>
      </aside>
    </>
  );
});
