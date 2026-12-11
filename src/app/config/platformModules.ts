/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { ActiveTab } from '../../shared/types';

export type PlatformModuleIconName =
  | 'overview'
  | 'my-crops'
  | 'crop-calendar'
  | 'diseases-library'
  | 'market-prices'
  | 'crop-doctor'
  | 'weather'
  | 'notifications'
  | 'profile';

export interface PlatformModuleDefinition {
  id: ActiveTab;
  matchTabs?: ActiveTab[];
  translationKey: string;
  category: 'Core Operations' | 'Market & Risk' | 'Account';
  summary: string;
  iconName: PlatformModuleIconName;
  ctaLabel: string;
  overviewAnchorId?: string;
}

/**
 * Single extensible source of truth for KisanDost workspace modules.
 * Any module added here automatically appears in Sidebar navigation and Platform Overview.
 */
export const PLATFORM_MODULES: PlatformModuleDefinition[] = [
  {
    id: 'overview',
    translationKey: 'nav.overview',
    category: 'Core Operations',
    summary: 'Unified field hub bringing together your crop, live weather, mandi prices, and advisories.',
    iconName: 'overview',
    ctaLabel: 'Open Dashboard',
  },
  {
    id: 'my-crops',
    matchTabs: ['my-crops', 'crops'],
    translationKey: 'nav.myCrops',
    category: 'Core Operations',
    summary: 'Live crop catalog, cultivation profile, weather stress flags, and crop-linked market tracking.',
    iconName: 'my-crops',
    ctaLabel: 'Explore My Crops',
    overviewAnchorId: 'overview-my-crop',
  },
  {
    id: 'crop-calendar',
    matchTabs: ['crop-calendar', 'calendar'],
    translationKey: 'nav.cropCalendar',
    category: 'Core Operations',
    summary: 'Scheduled sowing, fertilization, irrigation, and harvest checkpoints organized by field stage.',
    iconName: 'crop-calendar',
    ctaLabel: 'View Calendar',
  },
  {
    id: 'diseases-library',
    matchTabs: ['diseases-library', 'diseases'],
    translationKey: 'nav.diseasesLibrary',
    category: 'Core Operations',
    summary: 'Reference library covering major crop pathogens, symptoms, and field mitigation protocols.',
    iconName: 'diseases-library',
    ctaLabel: 'Browse Library',
  },
  {
    id: 'market-prices',
    matchTabs: ['market-prices', 'market'],
    translationKey: 'nav.marketPrices',
    category: 'Market & Risk',
    summary: 'Live nearest APMC mandi rates, daily trend comparisons, MSP benchmarks, and state/district filters.',
    iconName: 'market-prices',
    ctaLabel: 'Check Mandi Rates',
    overviewAnchorId: 'overview-mandis',
  },
  {
    id: 'crop-doctor',
    matchTabs: ['crop-doctor', 'doctor'],
    translationKey: 'nav.cropDoctor',
    category: 'Market & Risk',
    summary: 'Field photo inspection and structured symptom triage for pests, blights, and leaf stress.',
    iconName: 'crop-doctor',
    ctaLabel: 'Open Crop Doctor',
  },
  {
    id: 'weather',
    translationKey: 'nav.weather',
    category: 'Market & Risk',
    summary: 'Hyper-local IMD & forecast telemetry, spray windows, 7-day rainfall outlook, and crop advisories.',
    iconName: 'weather',
    ctaLabel: 'Open Weather Hub',
    overviewAnchorId: 'overview-weather',
  },
  {
    id: 'notifications',
    matchTabs: ['notifications'],
    translationKey: 'nav.notifications',
    category: 'Market & Risk',
    summary: 'Real-time weather warnings, rain advisories, and crop price movement dispatches.',
    iconName: 'notifications',
    ctaLabel: 'View Alerts',
    overviewAnchorId: 'overview-alerts',
  },
  {
    id: 'profile',
    matchTabs: ['profile'],
    translationKey: 'nav.profile',
    category: 'Account',
    summary: 'Verified farmer profile, farm holding acreage, primary crop setup, and unified location sync.',
    iconName: 'profile',
    ctaLabel: 'Manage Profile',
  },
];

export function isPlatformModuleActive(
  mod: PlatformModuleDefinition,
  activeTab: ActiveTab
): boolean {
  if (activeTab === mod.id) return true;
  return Boolean(mod.matchTabs?.includes(activeTab));
}
