/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { CropOptionItem, FarmingDetailRecord, UserProfile } from '../../../shared/types';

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

export function roundHoldingAcres(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(value * 100) / 100;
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
 * Builds the farmer's existing crops list incorporating `farmingDetails` and `user.cropId`.
 * Preserves registration order from `farmingDetails` first so the first farm crop is the natural primary fallback.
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
      if (user.farmingDetailsId && plot.id === user.farmingDetailsId) {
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
 * - If only 1 existing crop exists, that crop is always primary.
 * - If multiple exist, keeps `user.cropId` if it matches an existing crop, otherwise defaults to the first crop.
 */
export function resolvePrimaryCropId(
  user: UserProfile | null | undefined,
  existingCrops: ExistingFarmerCrop[]
): number {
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
 * Summarizes and reconciles the profile's Farm Holding (Acres) with all registered farm/crop plots.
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
    profileHolding > 0
      ? Math.max(profileHolding, cropsAllocatedHolding)
      : cropsAllocatedHolding;
  const remainingUnallocated = roundHoldingAcres(
    Math.max(0, effectiveTotalHolding - cropsAllocatedHolding)
  );
  const isOverAllocated =
    profileHolding > 0 && cropsAllocatedHolding > profileHolding + 0.009;
  const isFullySynced =
    totalFarmsCount > 0 &&
    cropsAllocatedHolding > 0 &&
    farmsWithHoldingCount === totalFarmsCount &&
    Math.abs(profileHolding - cropsAllocatedHolding) < 0.01;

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
 * Determines the synchronized Profile Farm Holding string after adding a new farm record.
 */
export function resolveSyncedProfileHoldingAfterFarmAdd(options: {
  prevProfileHoldingRaw?: string | null;
  prevFarmingDetails: FarmingDetailRecord[];
  nextFarmingDetails: FarmingDetailRecord[];
}): string {
  const { prevProfileHoldingRaw, prevFarmingDetails, nextFarmingDetails } = options;
  const prevProfileHolding = parseHoldingAcres(prevProfileHoldingRaw);
  const prevSummary = computeFarmHoldingSync(prevProfileHoldingRaw, prevFarmingDetails);
  const nextSummary = computeFarmHoldingSync(prevProfileHoldingRaw, nextFarmingDetails);

  if (nextSummary.cropsAllocatedHolding <= 0) {
    return prevProfileHoldingRaw ? String(prevProfileHoldingRaw).trim() : '';
  }

  const prevSum = prevSummary.cropsAllocatedHolding;
  const nextSum = nextSummary.cropsAllocatedHolding;
  const wasSyncedToPreviousSum =
    prevSum > 0 && Math.abs(prevProfileHolding - prevSum) < 0.01;

  if (
    prevProfileHolding <= 0 ||
    nextSum > prevProfileHolding ||
    wasSyncedToPreviousSum
  ) {
    return formatHoldingNumericString(nextSum);
  }

  return formatHoldingNumericString(prevProfileHolding);
}
