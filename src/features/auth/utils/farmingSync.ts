/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CropOptionItem,
  FarmingDetailRecord,
  FarmRecord,
  UserProfile,
} from '../../../shared/types';

export interface ExistingFarmerCrop {
  id: number;
  label: string;
  category?: string | null;
  season?: string | null;
  holdingAcres: number;
  farmCount: number;
  primaryRecord: FarmingDetailRecord | null;
}

export interface CropHoldingShare {
  cropId: number;
  cropName: string;
  holdingAcres: number;
  farmCount: number;
}

export interface FarmHoldingSyncSummary {
  profileHolding: number;
  cropsAllocatedHolding: number;
  effectiveTotalHolding: number;
  remainingUnallocated: number;
  farmsWithHoldingCount: number;
  totalFarmsCount: number;
  isOverAllocated: boolean;
  isFullySynced: boolean;
  cropShares: CropHoldingShare[];
}

export interface FarmAllocationSummary {
  profileTotalHolding: number;
  allocatedFarmsHolding: number;
  remainingForNewFarm: number;
  farmsWithHoldingCount: number;
  totalFarmsCount: number;
  isOverAllocated: boolean;
}

export interface FarmCropAllocationSummary {
  farmId: number;
  farmName: string;
  farmCapacity: number;
  cultivatedAcres: number;
  remainingAcres: number;
  cropCount: number;
  isOverAllocated: boolean;
}

export function roundHoldingAcres(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
}

export const FARM_HOLDING_UNIT_OPTIONS = [
  'Acre',
  'Cent',
  'Gunta',
  'Hectare',
  'Bigha',
  'Kattha',
  'Kanal',
  'Marla',
  'Sq. Yard',
  'Sq. Meter',
  'Sq. Feet',
] as const;

const HOLDING_UNIT_TO_ACRES: Record<string, number> = {
  acre: 1,
  acres: 1,
  ac: 1,
  cent: 0.01,
  cents: 0.01,
  sent: 0.01,
  gunta: 0.025,
  guntas: 0.025,
  kunta: 0.025,
  hectare: 2.47105,
  hectares: 2.47105,
  ha: 2.47105,
  bigha: 0.625,
  kattha: 0.03125,
  katha: 0.03125,
  kanal: 0.125,
  marla: 0.00625,
  'sq. yard': 1 / 4840,
  'sq yard': 1 / 4840,
  'sq. meter': 1 / 4046.8564,
  'sq meter': 1 / 4046.8564,
  'sq. feet': 1 / 43560,
  'sq feet': 1 / 43560,
};

export function isAcreUnit(unit?: string | null): boolean {
  const normalized = (unit || 'Acre').trim().toLowerCase();
  return normalized === '' || normalized === 'acre' || normalized === 'acres' || normalized === 'ac';
}

export function convertHoldingToAcres(
  raw?: string | number | null,
  unit?: string | null
): number {
  const amount = parseHoldingAcres(raw);
  if (amount <= 0) return 0;
  const normalizedUnit = (unit || 'Acre').trim().toLowerCase();
  const factor = HOLDING_UNIT_TO_ACRES[normalizedUnit] ?? 1;
  return roundHoldingAcres(amount * factor);
}

export function parseHoldingAcres(raw?: string | number | null): number {
  if (raw === null || raw === undefined) return 0;
  const cleaned = String(raw)
    .replace(/\s*(acres?|ac)\s*$/i, '')
    .trim();
  if (!cleaned) return 0;
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? roundHoldingAcres(num) : 0;
}

export function formatHoldingNumericString(acres: number): string {
  const rounded = roundHoldingAcres(acres);
  if (rounded <= 0) return '';
  return String(rounded);
}

/**
 * Splits a decimal acre value (e.g. 5.5) into API integer parts:
 * { farm_holding: 5, farm_holding_decimal: 50 }.
 */
export function splitHoldingParts(value: string | number): {
  farm_holding: number;
  farm_holding_decimal: number;
} {
  const parsed = typeof value === 'number' ? value : parseHoldingAcres(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return { farm_holding: 0, farm_holding_decimal: 0 };
  }
  const totalHundredths = Math.round(parsed * 100);
  return {
    farm_holding: Math.floor(totalHundredths / 100),
    farm_holding_decimal: totalHundredths % 100,
  };
}

/**
 * Combines API integer farm_holding and farm_holding_decimal (0-99) back into a decimal acre value.
 */
export function combineHoldingParts(
  wholeRaw?: string | number | null,
  decimalRaw?: string | number | null
): number | null {
  const hasWhole =
    wholeRaw !== null && wholeRaw !== undefined && String(wholeRaw).trim() !== '';
  const hasDec =
    decimalRaw !== null && decimalRaw !== undefined && String(decimalRaw).trim() !== '';
  if (!hasWhole && !hasDec) return null;

  const wholeNum = hasWhole
    ? Number(String(wholeRaw).replace(/\s*(acres?|ac)\s*$/i, '').trim())
    : 0;
  const decNum = hasDec ? Number(String(decimalRaw).trim()) : 0;

  if (!Number.isFinite(wholeNum) && !Number.isFinite(decNum)) return null;
  const safeWhole = Number.isFinite(wholeNum) && wholeNum >= 0 ? wholeNum : 0;
  const safeDec =
    Number.isFinite(decNum) && decNum > 0 ? Math.min(99, Math.trunc(decNum)) : 0;

  if (safeDec > 0) {
    return roundHoldingAcres(Math.trunc(safeWhole) + safeDec / 100);
  }
  return roundHoldingAcres(safeWhole);
}

/**
 * Builds the farmer's existing crops list incorporating `farmingDetails` and `user.cropId`.
 * Preserves registration order from `farmingDetails` first so the first crop is the natural primary fallback.
 */
export function getExistingFarmerCrops(
  user: UserProfile | null | undefined,
  catalogCrops: CropOptionItem[] = []
): ExistingFarmerCrop[] {
  if (!user) return [];

  const catalogById = new Map<number, CropOptionItem>();
  for (const c of catalogCrops) {
    if (c && c.id > 0 && !catalogById.has(c.id)) {
      catalogById.set(c.id, c);
    }
  }

  const byId = new Map<number, ExistingFarmerCrop>();
  const plots = Array.isArray(user.farmingDetails) ? user.farmingDetails : [];

  for (const plot of plots) {
    if (!plot || !plot.crop_id || plot.crop_id <= 0) continue;
    const cat = catalogById.get(plot.crop_id);
    const plotAcres = parseHoldingAcres(plot.farm_holding);
    const existing = byId.get(plot.crop_id);
    if (existing) {
      existing.holdingAcres = roundHoldingAcres(existing.holdingAcres + plotAcres);
      existing.farmCount += 1;
      if (!existing.label && plot.crop_name) {
        existing.label = plot.crop_name.trim();
      }
      if (
        plot.primary_crop === 1 ||
        (user.farmingDetailsId &&
          plot.id === user.farmingDetailsId &&
          existing.primaryRecord?.primary_crop !== 1)
      ) {
        existing.primaryRecord = plot;
      }
    } else {
      byId.set(plot.crop_id, {
        id: plot.crop_id,
        label: plot.crop_name?.trim() || cat?.label || `Crop #${plot.crop_id}`,
        category: cat?.category ?? null,
        season: cat?.season ?? null,
        holdingAcres: plotAcres,
        farmCount: 1,
        primaryRecord: plot,
      });
    }
  }

  if (user.cropId && user.cropId > 0 && !byId.has(user.cropId)) {
    const cat = catalogById.get(user.cropId);
    const profileAcres = plots.length === 0 ? parseHoldingAcres(user.holding) : 0;
    byId.set(user.cropId, {
      id: user.cropId,
      label: user.primaryCrop?.trim() || cat?.label || `Crop #${user.cropId}`,
      category: cat?.category ?? null,
      season: cat?.season ?? null,
      holdingAcres: profileAcres,
      farmCount: plots.length === 0 ? 1 : 0,
      primaryRecord: null,
    });
  }

  return Array.from(byId.values());
}

/**
 * Resolves Primary Crop ID among existing crops:
 * - Strictly enforces a single primary crop per user.
 * - Prefers an explicit `primary_crop === 1` record if present.
 * - If only 1 existing crop exists, that crop is always primary.
 * - If multiple exist, keeps `user.cropId` if it matches an existing crop, otherwise defaults to the first crop.
 */
export function resolvePrimaryCropId(
  user: UserProfile | null | undefined,
  existingCrops: ExistingFarmerCrop[]
): number {
  const flaggedCrop = existingCrops.find((c) => c.primaryRecord?.primary_crop === 1);
  if (flaggedCrop) {
    return flaggedCrop.id;
  }
  const flaggedPlot = Array.isArray(user?.farmingDetails)
    ? user.farmingDetails.find((p) => p && p.primary_crop === 1 && p.crop_id > 0)
    : undefined;
  if (flaggedPlot && (existingCrops.length === 0 || existingCrops.some((c) => c.id === flaggedPlot.crop_id))) {
    return flaggedPlot.crop_id;
  }
  if (existingCrops.length === 1) {
    return existingCrops[0].id;
  }
  if (existingCrops.length > 1) {
    if (user?.cropId && existingCrops.some((c) => c.id === user.cropId)) {
      return user.cropId;
    }
    return existingCrops[0].id;
  }
  return user?.cropId && user.cropId > 0 ? user.cropId : 0;
}

/**
 * Computes Profile Total Holding vs allocated Farms from GET /api/crop/farmList.
 */
export function computeFarmAllocationSummary(
  profileHoldingRaw?: string | number | null,
  farms: FarmRecord[] = []
): FarmAllocationSummary {
  const profileTotalHolding = parseHoldingAcres(profileHoldingRaw);
  let allocatedFarmsHolding = 0;
  let farmsWithHoldingCount = 0;

  for (const farm of farms) {
    const acres = convertHoldingToAcres(farm.farm_holding, farm.farm_holding_unit);
    if (acres > 0) {
      farmsWithHoldingCount += 1;
      allocatedFarmsHolding = roundHoldingAcres(allocatedFarmsHolding + acres);
    }
  }

  const remainingForNewFarm = roundHoldingAcres(
    Math.max(0, profileTotalHolding - allocatedFarmsHolding)
  );
  const isOverAllocated =
    profileTotalHolding > 0 && allocatedFarmsHolding > profileTotalHolding + 0.009;

  return {
    profileTotalHolding,
    allocatedFarmsHolding,
    remainingForNewFarm,
    farmsWithHoldingCount,
    totalFarmsCount: farms.length,
    isOverAllocated,
  };
}

/**
 * Computes cultivated vs remaining available acres for a single Farm using farmingDetails entries.
 */
export function computeFarmCropAllocation(
  farm: FarmRecord,
  farmingDetails: FarmingDetailRecord[] = []
): FarmCropAllocationSummary {
  const farmCapacity = convertHoldingToAcres(farm.farm_holding, farm.farm_holding_unit);
  let cultivatedAcres = 0;
  let cropCount = 0;

  for (const item of farmingDetails) {
    if (item.farm_id === farm.farm_id) {
      cropCount += 1;
      cultivatedAcres = roundHoldingAcres(
        cultivatedAcres + parseHoldingAcres(item.farm_holding)
      );
    }
  }

  const remainingAcres = roundHoldingAcres(Math.max(0, farmCapacity - cultivatedAcres));
  const isOverAllocated = farmCapacity > 0 && cultivatedAcres > farmCapacity + 0.009;

  return {
    farmId: farm.farm_id,
    farmName: farm.farm_name,
    farmCapacity,
    cultivatedAcres,
    remainingAcres,
    cropCount,
    isOverAllocated,
  };
}

/**
 * Summarizes Profile Total Holding vs all registered cultivated crop plots.
 */
export function computeFarmHoldingSync(
  userHoldingRaw?: string | number | null,
  farmingDetails: FarmingDetailRecord[] = [],
  catalogCrops: CropOptionItem[] = []
): FarmHoldingSyncSummary {
  const profileHolding = parseHoldingAcres(userHoldingRaw);
  const catalogById = new Map(catalogCrops.map((c) => [c.id, c.label]));
  const shareMap = new Map<number, CropHoldingShare>();

  let cropsAllocatedHolding = 0;
  let farmsWithHoldingCount = 0;

  for (const plot of farmingDetails) {
    const acres = parseHoldingAcres(plot.farm_holding);
    if (acres > 0) {
      farmsWithHoldingCount += 1;
      cropsAllocatedHolding = roundHoldingAcres(cropsAllocatedHolding + acres);
    }
    if (plot.crop_id > 0) {
      const existing = shareMap.get(plot.crop_id);
      if (existing) {
        existing.holdingAcres = roundHoldingAcres(existing.holdingAcres + acres);
        existing.farmCount += 1;
      } else {
        shareMap.set(plot.crop_id, {
          cropId: plot.crop_id,
          cropName:
            plot.crop_name?.trim() ||
            catalogById.get(plot.crop_id) ||
            `Crop #${plot.crop_id}`,
          holdingAcres: acres,
          farmCount: 1,
        });
      }
    }
  }

  const totalFarmsCount = farmingDetails.length;
  const effectiveTotalHolding =
    profileHolding > 0 ? profileHolding : cropsAllocatedHolding;
  const remainingUnallocated = roundHoldingAcres(
    Math.max(0, effectiveTotalHolding - cropsAllocatedHolding)
  );
  const isOverAllocated =
    profileHolding > 0 && cropsAllocatedHolding > profileHolding + 0.009;
  const isFullySynced =
    totalFarmsCount > 0 &&
    cropsAllocatedHolding > 0 &&
    farmsWithHoldingCount === totalFarmsCount &&
    Math.abs(effectiveTotalHolding - cropsAllocatedHolding) < 0.01;

  return {
    profileHolding,
    cropsAllocatedHolding,
    effectiveTotalHolding,
    remainingUnallocated,
    farmsWithHoldingCount,
    totalFarmsCount,
    isOverAllocated,
    isFullySynced,
    cropShares: Array.from(shareMap.values()),
  };
}

/**
 * Keeps Profile Farm Holding untouched when adding crop plots (crop area is bounded per farm).
 */
export function resolveSyncedProfileHoldingAfterFarmAdd(options: {
  prevProfileHoldingRaw?: string | null;
  prevFarmingDetails: FarmingDetailRecord[];
  nextFarmingDetails: FarmingDetailRecord[];
}): string {
  const { prevProfileHoldingRaw } = options;
  return prevProfileHoldingRaw ? String(prevProfileHoldingRaw).trim() : '';
}
