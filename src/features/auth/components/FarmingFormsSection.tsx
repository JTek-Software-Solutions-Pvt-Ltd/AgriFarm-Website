/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CROP_SEASON_OPTIONS } from '../../../shared/data/seasons';

export const FARMING_TYPE_OPTIONS = [
  'Conventional',
  'Organic',
  'Natural Farming',
  'Integrated',
] as const;

export const IRRIGATION_METHOD_OPTIONS = [
  'Canal',
  'Drip',
  'Sprinkler',
  'Flood / Furrow',
  'Rainfed',
] as const;

export const SOIL_TYPE_OPTIONS = [
  'Alluvial',
  'Black Soil',
  'Black Cotton',
  'Red',
  'Loamy',
  'Sandy',
  'Clay',
  'Laterite',
] as const;

export const SOWING_METHOD_OPTIONS = [
  'Direct Sowing',
  'Direct seeding',
  'Transplanting',
  'Broadcasting',
  'Line sowing',
  'Dibbling',
] as const;

export const WATER_SOURCE_OPTIONS = [
  'Borewell',
  'Canal',
  'Open Well',
  'River / Lift',
  'Rainfed',
  'Tank / Pond',
] as const;

export const SEASON_OPTIONS = CROP_SEASON_OPTIONS.map((opt) => opt.value);

export const CROP_CATEGORY_OPTIONS = [
  'Food Grain',
  'Vegetables',
  'Fruits',
  'Oilseeds',
  'Pulses',
  'Spices',
  'Commercial / Cash Crop',
] as const;
