/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type SeasonGroup = 'major' | 'general' | 'regional';

export interface CropSeasonOption {
  name: string;
  hint: string;
  value: string;
  group: SeasonGroup;
}

export const CROP_SEASON_OPTIONS: readonly CropSeasonOption[] = [
  { name: 'Kharif', hint: 'Jun–Oct', value: 'kharif', group: 'major' },
  { name: 'Rabi', hint: 'Oct–Mar', value: 'rabi', group: 'major' },
  { name: 'Zaid', hint: 'Mar–Jun', value: 'zaid', group: 'major' },
  // general
  { name: 'Summer', hint: '', value: 'summer', group: 'general' },
  { name: 'Autumn', hint: '', value: 'autumn', group: 'general' },
  { name: 'Winter', hint: '', value: 'winter', group: 'general' },
  { name: 'Whole Year', hint: '', value: 'whole year', group: 'general' },
  { name: 'Perennial', hint: '', value: 'perennial', group: 'general' },
  // regional
  { name: 'Kuruvai', hint: 'Tamil Nadu', value: 'kuruvai', group: 'regional' },
  { name: 'Samba', hint: 'Tamil Nadu', value: 'samba', group: 'regional' },
  { name: 'Thaladi', hint: 'Tamil Nadu', value: 'thaladi', group: 'regional' },
  { name: 'Aus', hint: 'West Bengal / Assam', value: 'aus', group: 'regional' },
  { name: 'Aman', hint: 'West Bengal / Assam', value: 'aman', group: 'regional' },
  { name: 'Boro', hint: 'West Bengal / Assam', value: 'boro', group: 'regional' },
  { name: 'Virippu', hint: 'Kerala', value: 'virippu', group: 'regional' },
  { name: 'Mundakan', hint: 'Kerala', value: 'mundakan', group: 'regional' },
  { name: 'Puncha', hint: 'Kerala', value: 'puncha', group: 'regional' },
] as const;

export const CROP_SEASON_VALUE_SET: ReadonlySet<string> = new Set(
  CROP_SEASON_OPTIONS.map((opt) => opt.value)
);

export function formatCropSeasonLabel(opt: CropSeasonOption): string {
  return opt.hint ? `${opt.name} (${opt.hint})` : opt.name;
}
