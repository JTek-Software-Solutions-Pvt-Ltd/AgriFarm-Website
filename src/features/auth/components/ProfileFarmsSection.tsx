/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useMemo, useState } from 'react';
import { Check, Layers, Loader2, MapPin, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import {
  AddFarmPayload,
  FarmingDetailRecord,
  FarmRecord,
  UpdateFarmPayload,
} from '../../../shared/types';
import {
  formatFarmHoldingAcres,
  sanitizeDigitsInput,
} from '../../../shared/utils/dateTime';
import {
  computeFarmAllocationSummary,
  computeFarmCropAllocation,
  convertHoldingToAcres,
  FARM_HOLDING_UNIT_OPTIONS,
  formatHoldingNumericString,
  isAcreUnit,
  parseHoldingAcres,
  roundHoldingAcres,
  splitHoldingParts,
} from '../utils/farmingSync';
import {
  createFarmLocationFromFarmer,
  FarmerDefaultLocation,
  FarmLocationFields,
  FarmLocationValue,
} from './FarmLocationFields';

function buildUnitOptions(current?: string | null): string[] {
  const trimmed = (current || '').trim();
  if (!trimmed || FARM_HOLDING_UNIT_OPTIONS.some((u) => u.toLowerCase() === trimmed.toLowerCase())) {
    return [...FARM_HOLDING_UNIT_OPTIONS];
  }
  return [trimmed, ...FARM_HOLDING_UNIT_OPTIONS];
}

interface ProfileFarmsSectionProps {
  farms: FarmRecord[];
  farmingDetails?: FarmingDetailRecord[];
  farmsLoading: boolean;
  addingFarm: boolean;
  updatingFarmId: number | null;
  deletingFarmId: number | null;
  farmsError?: string | null;
  savedProfileHolding: string;
  draftProfileHolding: string;
  defaultFarmerLocation?: FarmerDefaultLocation;
  onAddFarm: (payload: AddFarmPayload) => Promise<unknown>;
  onUpdateFarm: (payload: UpdateFarmPayload) => Promise<unknown>;
  onDeleteFarm: (farmId: number) => Promise<unknown>;
  onRefreshFarms: () => void;
  onNavigateToProfile?: () => void;
  compact?: boolean;
}

export const ProfileFarmsSection: React.FC<ProfileFarmsSectionProps> = memo(
  ({
    farms,
    farmingDetails = [],
    farmsLoading,
    addingFarm,
    updatingFarmId,
    deletingFarmId,
    farmsError,
    savedProfileHolding,
    draftProfileHolding,
    defaultFarmerLocation,
    onAddFarm,
    onUpdateFarm,
    onDeleteFarm,
    onRefreshFarms,
    onNavigateToProfile,
    compact = false,
  }) => {
    const [showAddForm, setShowAddForm] = useState(false);
    const [farmName, setFarmName] = useState('');
    const [farmHoldingWhole, setFarmHoldingWhole] = useState('');
    const [farmHoldingDecimal, setFarmHoldingDecimal] = useState('');
    const [farmHoldingUnit, setFarmHoldingUnit] = useState<string>('Acre');
    const [addLocation, setAddLocation] = useState<FarmLocationValue>(() =>
      createFarmLocationFromFarmer(defaultFarmerLocation)
    );
    const [formError, setFormError] = useState<string | null>(null);
    const [formSuccess, setFormSuccess] = useState<string | null>(null);

    const [editingFarmId, setEditingFarmId] = useState<number | null>(null);
    const [editFarmName, setEditFarmName] = useState('');
    const [editFarmHoldingWhole, setEditFarmHoldingWhole] = useState('');
    const [editFarmHoldingDecimal, setEditFarmHoldingDecimal] = useState('');
    const [editFarmHoldingUnit, setEditFarmHoldingUnit] = useState<string>('Acre');
    const [editLocation, setEditLocation] = useState<FarmLocationValue>({ pincode: '' });
    const [editError, setEditError] = useState<string | null>(null);

    const [confirmDeleteFarmId, setConfirmDeleteFarmId] = useState<number | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const patchAddLocation = useCallback((patch: Partial<FarmLocationValue>) => {
      setAddLocation((prev) => ({ ...prev, ...patch }));
      setFormError(null);
    }, []);

    const patchEditLocation = useCallback((patch: Partial<FarmLocationValue>) => {
      setEditLocation((prev) => ({ ...prev, ...patch }));
      setEditError(null);
    }, []);

    const savedSummary = useMemo(
      () => computeFarmAllocationSummary(savedProfileHolding, farms),
      [farms, savedProfileHolding]
    );

    const draftHoldingNum = useMemo(
      () => parseHoldingAcres(draftProfileHolding),
      [draftProfileHolding]
    );

    const hasUnsavedHoldingChange =
      Math.abs(draftHoldingNum - savedSummary.profileTotalHolding) > 0.009;

    const cropAllocationByFarmId = useMemo(() => {
      const map = new Map<number, ReturnType<typeof computeFarmCropAllocation>>();
      for (const farm of farms) {
        map.set(farm.farm_id, computeFarmCropAllocation(farm, farmingDetails));
      }
      return map;
    }, [farmingDetails, farms]);

    const handleSubmit = useCallback(
      async (e: React.FormEvent) => {
        e.preventDefault();
        if (addingFarm) return;

        const cleanName = farmName.trim();
        if (!cleanName) {
          setFormError('Please enter a Farm Name (e.g. Hyderabad Farm).');
          return;
        }
        if (cleanName.length < 2) {
          setFormError('Farm Name must be at least 2 characters.');
          return;
        }

        const selectedUnit = farmHoldingUnit.trim() || 'Acre';
        const usingAcres = isAcreUnit(selectedUnit);

        const cleanWhole = sanitizeDigitsInput(farmHoldingWhole, 6);
        const cleanDec = sanitizeDigitsInput(farmHoldingDecimal, 2);
        const holdingWhole = cleanWhole ? Math.max(0, Math.trunc(Number(cleanWhole))) : 0;
        const holdingDecimal = cleanDec ? Math.min(99, Math.max(0, Math.trunc(Number(cleanDec)))) : 0;
        const parsedHolding = roundHoldingAcres(holdingWhole + holdingDecimal / 100);

        if ((!cleanWhole && !cleanDec) || !Number.isFinite(parsedHolding) || parsedHolding <= 0) {
          setFormError(`Please enter a valid positive number for Farm Holding (${selectedUnit}).`);
          return;
        }
        const equivalentAcres = convertHoldingToAcres(parsedHolding, selectedUnit);

        if (savedSummary.profileTotalHolding <= 0 && onNavigateToProfile) {
          // Allow adding a farm directly from My Crops even before setting Profile Total Holding
        } else if (savedSummary.profileTotalHolding <= 0) {
          setFormError(
            draftHoldingNum > 0
              ? 'Please click "Save Changes" above to save your Total Farm Holding before adding a farm.'
              : 'Please enter and save your Total Farm Holding (Acres) in Personal Details above first.'
          );
          return;
        } else if (savedSummary.remainingForNewFarm <= 0) {
          setFormError(
            `All ${formatHoldingNumericString(savedSummary.profileTotalHolding) || savedSummary.profileTotalHolding} acres of your profile holding are already allocated. Increase your Total Farm Holding in Profile to add another farm.`
          );
          return;
        } else if (equivalentAcres > savedSummary.remainingForNewFarm + 0.009) {
          setFormError(
            `You can allocate at most ${formatHoldingNumericString(savedSummary.remainingForNewFarm) || savedSummary.remainingForNewFarm} acres (${usingAcres ? `${parsedHolding} ac` : `${parsedHolding} ${selectedUnit} ≈ ${equivalentAcres} ac`} exceeds remaining balance).`
          );
          return;
        }

        const trimmedPin = sanitizeDigitsInput(addLocation.pincode, 6);
        if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
          setFormError('Please enter a valid 6-digit Indian pincode for this farm location.');
          return;
        }

        setFormError(null);
        setFormSuccess(null);
        setActionError(null);

        try {
          await onAddFarm({
            farm_name: cleanName,
            farm_holding: holdingWhole,
            farm_holding_decimal: holdingDecimal,
            farm_holding_unit: selectedUnit,
            ...(addLocation.stateId ? { state_id: addLocation.stateId } : {}),
            ...(addLocation.districtId ? { district_id: addLocation.districtId } : {}),
            ...(addLocation.villageId ? { village_id: addLocation.villageId } : {}),
            ...(trimmedPin ? { pincode: trimmedPin } : {}),
            ...(addLocation.stateName ? { state_name: addLocation.stateName } : {}),
            ...(addLocation.districtName ? { district_name: addLocation.districtName } : {}),
            ...(addLocation.villageName ? { village_name: addLocation.villageName } : {}),
          });
          setFarmName('');
          setFarmHoldingWhole('');
          setFarmHoldingDecimal('');
          setFarmHoldingUnit('Acre');
          setAddLocation(createFarmLocationFromFarmer(defaultFarmerLocation));
          setShowAddForm(false);
          setFormSuccess(`${cleanName} (${parsedHolding} ${selectedUnit}) added to your farms.`);
        } catch (err) {
          setFormError(
            typeof err === 'string' && err
              ? err
              : err instanceof Error && err.message
                ? err.message
                : 'Unable to add farm.'
          );
        }
      },
      [
        addLocation,
        addingFarm,
        defaultFarmerLocation,
        draftHoldingNum,
        farmHoldingDecimal,
        farmHoldingUnit,
        farmHoldingWhole,
        farmName,
        onAddFarm,
        onNavigateToProfile,
        savedSummary.profileTotalHolding,
        savedSummary.remainingForNewFarm,
      ]
    );

    const startEditingFarm = useCallback((farm: FarmRecord) => {
      setShowAddForm(false);
      setConfirmDeleteFarmId(null);
      setActionError(null);
      setFormSuccess(null);
      setEditError(null);
      setEditingFarmId(farm.farm_id);
      setEditFarmName(farm.farm_name);
      const holdingNum = parseHoldingAcres(farm.farm_holding);
      const parts = splitHoldingParts(holdingNum);
      const initialWhole =
        holdingNum > 0 ? String(parts.farm_holding) : '';
      const initialDec =
        typeof farm.farm_holding_decimal === 'number' && Number.isFinite(farm.farm_holding_decimal)
          ? String(farm.farm_holding_decimal)
          : holdingNum > 0
            ? String(parts.farm_holding_decimal)
            : '0';
      setEditFarmHoldingWhole(initialWhole);
      setEditFarmHoldingDecimal(initialDec);
      setEditFarmHoldingUnit(farm.farm_holding_unit?.trim() || 'Acre');
      const hasFarmLocation = Boolean(
        farm.state_id ||
          farm.state ||
          farm.district_id ||
          farm.district ||
          farm.village_id ||
          farm.village ||
          farm.pincode
      );
      setEditLocation(
        hasFarmLocation
          ? {
              stateId: farm.state_id ?? undefined,
              stateName: farm.state || '',
              districtId: farm.district_id ?? undefined,
              districtName: farm.district || '',
              villageId: farm.village_id ?? undefined,
              villageName: farm.village || '',
              pincode: sanitizeDigitsInput(farm.pincode || '', 6),
            }
          : { pincode: '' }
      );
    }, []);

    const cancelEditingFarm = useCallback(() => {
      setEditingFarmId(null);
      setEditFarmName('');
      setEditFarmHoldingWhole('');
      setEditFarmHoldingDecimal('');
      setEditFarmHoldingUnit('Acre');
      setEditLocation({ pincode: '' });
      setEditError(null);
    }, []);

    const handleSaveEdit = useCallback(
      async (e: React.FormEvent, farm: FarmRecord) => {
        e.preventDefault();
        if (updatingFarmId !== null || deletingFarmId !== null) return;

        const cleanName = editFarmName.trim();
        if (!cleanName) {
          setEditError('Please enter a Farm Name.');
          return;
        }
        if (cleanName.length < 2) {
          setEditError('Farm Name must be at least 2 characters.');
          return;
        }

        const selectedUnit = editFarmHoldingUnit.trim() || 'Acre';
        const usingAcres = isAcreUnit(selectedUnit);

        const cleanWhole = sanitizeDigitsInput(editFarmHoldingWhole, 6);
        const cleanDec = sanitizeDigitsInput(editFarmHoldingDecimal, 2);
        const holdingWhole = cleanWhole ? Math.max(0, Math.trunc(Number(cleanWhole))) : 0;
        const holdingDecimal = cleanDec ? Math.min(99, Math.max(0, Math.trunc(Number(cleanDec)))) : 0;
        const parsedAcres = roundHoldingAcres(holdingWhole + holdingDecimal / 100);

        if ((!cleanWhole && !cleanDec) || !Number.isFinite(parsedAcres) || parsedAcres <= 0) {
          setEditError(`Please enter a valid positive number for Farm Holding (${selectedUnit}).`);
          return;
        }

        const equivalentAcres = convertHoldingToAcres(parsedAcres, selectedUnit);
        const cropAlloc = cropAllocationByFarmId.get(farm.farm_id);
        const cultivatedOnFarm = cropAlloc?.cultivatedAcres ?? 0;
        if (cultivatedOnFarm > 0 && equivalentAcres + 0.009 < cultivatedOnFarm) {
          setEditError(
            `Cannot reduce holding below ${formatHoldingNumericString(cultivatedOnFarm) || cultivatedOnFarm} acres currently cultivated on ${farm.farm_name}.`
          );
          return;
        }

        if (savedSummary.profileTotalHolding > 0) {
          const currentFarmAcres = convertHoldingToAcres(
            farm.farm_holding,
            farm.farm_holding_unit
          );
          const otherFarmsHolding = roundHoldingAcres(
            Math.max(0, savedSummary.allocatedFarmsHolding - currentFarmAcres)
          );
          const maxAllowedForFarm = roundHoldingAcres(
            Math.max(0, savedSummary.profileTotalHolding - otherFarmsHolding)
          );
          if (equivalentAcres > maxAllowedForFarm + 0.009) {
            setEditError(
              `You can allocate at most ${formatHoldingNumericString(maxAllowedForFarm) || maxAllowedForFarm} acres to this farm (${usingAcres ? `${parsedAcres} ac` : `${parsedAcres} ${selectedUnit} ≈ ${equivalentAcres} ac`} exceeds limit).`
            );
            return;
          }
        }

        const trimmedPin = sanitizeDigitsInput(editLocation.pincode, 6);
        if (trimmedPin && !/^\d{6}$/.test(trimmedPin)) {
          setEditError('Please enter a valid 6-digit Indian pincode for this farm location.');
          return;
        }

        setEditError(null);
        setActionError(null);
        setFormSuccess(null);

        try {
          await onUpdateFarm({
            farm_id: farm.farm_id,
            farm_name: cleanName,
            farm_holding: holdingWhole,
            farm_holding_decimal: holdingDecimal,
            farm_holding_unit: selectedUnit,
            ...(editLocation.stateId ? { state_id: editLocation.stateId } : {}),
            ...(editLocation.districtId ? { district_id: editLocation.districtId } : {}),
            ...(editLocation.villageId ? { village_id: editLocation.villageId } : {}),
            ...(trimmedPin ? { pincode: trimmedPin } : {}),
            ...(editLocation.stateName ? { state_name: editLocation.stateName } : {}),
            ...(editLocation.districtName ? { district_name: editLocation.districtName } : {}),
            ...(editLocation.villageName ? { village_name: editLocation.villageName } : {}),
          });
          setEditingFarmId(null);
          setEditFarmHoldingWhole('');
          setEditFarmHoldingDecimal('');
          setEditFarmHoldingUnit('Acre');
          setEditLocation({ pincode: '' });
          setFormSuccess(`${cleanName} (${parsedAcres} ${selectedUnit}) updated.`);
        } catch (err) {
          setEditError(
            typeof err === 'string' && err
              ? err
              : err instanceof Error && err.message
                ? err.message
                : 'Unable to update farm.'
          );
        }
      },
      [
        cropAllocationByFarmId,
        deletingFarmId,
        editFarmHoldingDecimal,
        editFarmHoldingUnit,
        editFarmHoldingWhole,
        editFarmName,
        editLocation,
        onUpdateFarm,
        savedSummary.allocatedFarmsHolding,
        savedSummary.profileTotalHolding,
        updatingFarmId,
      ]
    );

    const handleConfirmDelete = useCallback(
      async (farm: FarmRecord) => {
        if (deletingFarmId !== null || updatingFarmId !== null) return;
        setActionError(null);
        setFormSuccess(null);
        try {
          await onDeleteFarm(farm.farm_id);
          setConfirmDeleteFarmId(null);
          if (editingFarmId === farm.farm_id) {
            cancelEditingFarm();
          }
          setFormSuccess(`${farm.farm_name} deleted.`);
        } catch (err) {
          setActionError(
            typeof err === 'string' && err
              ? err
              : err instanceof Error && err.message
                ? err.message
                : 'Unable to delete farm.'
          );
        }
      },
      [cancelEditingFarm, deletingFarmId, editingFarmId, onDeleteFarm, updatingFarmId]
    );

    const remainingDisplay =
      formatHoldingNumericString(savedSummary.remainingForNewFarm) || '0';
    const allocatedDisplay =
      formatHoldingNumericString(savedSummary.allocatedFarmsHolding) || '0';
    const totalDisplay =
      formatHoldingNumericString(savedSummary.profileTotalHolding) || '0';

    const editingFarmRecord = useMemo(
      () => (editingFarmId !== null ? farms.find((f) => f.farm_id === editingFarmId) ?? null : null),
      [editingFarmId, farms]
    );

    const renderDualHoldingInputs = (params: {
      idPrefix: string;
      whole: string;
      decimal: string;
      unit: string;
      onWholeChange: (val: string) => void;
      onDecimalChange: (val: string) => void;
    }) => {
      const wNum = Number(sanitizeDigitsInput(params.whole, 6) || '0');
      const dNum = Math.min(99, Number(sanitizeDigitsInput(params.decimal, 2) || '0'));
      const total = roundHoldingAcres(wNum + dNum / 100);
      const hasValue = (params.whole !== '' || params.decimal !== '') && total > 0;
      const acresEq = !isAcreUnit(params.unit) ? convertHoldingToAcres(total, params.unit) : 0;

      return (
        <div>
          <label
            htmlFor={`${params.idPrefix}-whole`}
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Farm Holding ({params.unit}) *
          </label>
          <div className="flex items-center gap-1.5">
            <input
              id={`${params.idPrefix}-whole`}
              type="text"
              inputMode="numeric"
              required
              maxLength={6}
              value={params.whole}
              onChange={(e) => params.onWholeChange(sanitizeDigitsInput(e.target.value, 6))}
              placeholder="e.g. 10"
              aria-label={`Farm holding whole ${params.unit}`}
              className="w-full min-w-0 px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
            />
            <span className="text-base font-bold text-slate-500 select-none">.</span>
            <input
              id={`${params.idPrefix}-decimal`}
              type="text"
              inputMode="numeric"
              maxLength={2}
              value={params.decimal}
              onChange={(e) => params.onDecimalChange(sanitizeDigitsInput(e.target.value, 2))}
              placeholder="00"
              aria-label={`Farm holding decimal ${params.unit}`}
              className="w-20 shrink-0 px-2.5 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums text-center"
            />
          </div>
          <p className="text-[10px] text-slate-500 mt-1 tabular-nums">
            {hasValue
              ? !isAcreUnit(params.unit)
                ? `= ${wNum}.${String(dNum).padStart(2, '0')} ${params.unit} (≈ ${formatHoldingNumericString(acresEq) || '0'} Acres)`
                : `= ${wNum}.${String(dNum).padStart(2, '0')} ${params.unit}`
              : `Whole (e.g. 5) · Decimal 00–99 (e.g. 50)`}
          </p>
        </div>
      );
    };

    return (
      <section
        className={`bg-white rounded-2xl border border-[#e2ece3] shadow-xs ${
          compact ? 'px-3.5 py-2.5 space-y-2' : 'p-4 sm:p-5 space-y-3.5'
        }`}
      >
        <div
          className={`flex flex-wrap items-center justify-between gap-2 ${
            compact ? '' : 'pb-3 border-b border-slate-100'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              className={`${
                compact ? 'w-6 h-6 rounded-lg' : 'w-8 h-8 rounded-xl mt-0.5 self-start'
              } bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0`}
            >
              <Layers className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  className={
                    compact
                      ? 'text-xs sm:text-sm font-bold text-[#113e2e]'
                      : 'text-base font-bold font-serif text-[#14382d]'
                  }
                >
                  My Farms ({farms.length})
                </h2>
                {compact && (
                  <span className="text-[11px] font-semibold text-[#175638] bg-[#eef7f0] border border-[#cde1d2] px-2 py-0.5 rounded-md tabular-nums">
                    {allocatedDisplay}
                    {savedSummary.profileTotalHolding > 0 ? ` / ${totalDisplay}` : ''} ac allocated
                  </span>
                )}
              </div>
              {!compact && (
                <p className="text-xs text-slate-500">
                  Split your profile farm holding across individual farms. Crops are cultivated per farm in My Crops.
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onRefreshFarms}
              disabled={farmsLoading}
              aria-label="Refresh farms list"
              className={`inline-flex items-center gap-1 border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] disabled:opacity-60 font-semibold text-[#113e2e] transition cursor-pointer ${
                compact
                  ? 'px-2 py-1 rounded-lg text-[11px]'
                  : 'px-2.5 py-1.5 rounded-xl text-xs'
              }`}
            >
              <RefreshCw
                className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[#175638] ${
                  farmsLoading ? 'animate-spin' : ''
                }`}
              />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              type="button"
              onClick={() => {
                cancelEditingFarm();
                setConfirmDeleteFarmId(null);
                setShowAddForm((prev) => {
                  const next = !prev;
                  if (next) {
                    setAddLocation(createFarmLocationFromFarmer(defaultFarmerLocation));
                  }
                  return next;
                });
                setFormError(null);
                setActionError(null);
                setFormSuccess(null);
              }}
              className={`inline-flex items-center gap-1 bg-[#113e2e] hover:bg-[#0a291f] text-white font-semibold transition cursor-pointer whitespace-nowrap ${
                compact
                  ? 'px-2.5 py-1 rounded-lg text-[11px]'
                  : 'px-3 py-1.5 rounded-xl text-xs'
              }`}
            >
              {showAddForm ? (
                <>
                  <X className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Plus className={`${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[#e5b54f]`} />
                  <span>Add Farm</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Profile Holding Budget Summary (full mode only) */}
        {!compact && (
          <div className="grid grid-cols-3 gap-2.5 text-xs tabular-nums">
            <div className="rounded-xl bg-[#f8faf7] border border-[#e5ebe7] px-3 py-2">
              <span className="text-[11px] text-slate-500 block">Profile Total</span>
              <span className="text-sm font-bold text-[#14382d]">
                {savedSummary.profileTotalHolding > 0 ? `${totalDisplay} ac` : 'Not set'}
              </span>
            </div>
            <div className="rounded-xl bg-[#f8faf7] border border-[#e5ebe7] px-3 py-2">
              <span className="text-[11px] text-slate-500 block">Allocated to Farms</span>
              <span className="text-sm font-bold text-slate-800">{allocatedDisplay} ac</span>
            </div>
            <div
              className={`rounded-xl border px-3 py-2 ${
                savedSummary.isOverAllocated
                  ? 'bg-red-50 border-red-200'
                  : 'bg-[#f0f7f2] border-[#cbe2d1]'
              }`}
            >
              <span className="text-[11px] text-slate-600 block">Available to Add</span>
              <span
                className={`text-sm font-bold ${
                  savedSummary.isOverAllocated ? 'text-red-700' : 'text-[#175638]'
                }`}
              >
                {remainingDisplay} ac
              </span>
            </div>
          </div>
        )}

        {!compact && hasUnsavedHoldingChange && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            You changed Total Farm Holding in the form above. Save Profile first so the updated holding applies when adding or editing farms.
          </div>
        )}

        {showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-[#cde1d2] bg-[#f8faf7] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#14382d]">Add New Farm</span>
              {isAcreUnit(farmHoldingUnit) && savedSummary.remainingForNewFarm > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const remParts = splitHoldingParts(savedSummary.remainingForNewFarm);
                    setFarmHoldingWhole(String(remParts.farm_holding));
                    setFarmHoldingDecimal(String(remParts.farm_holding_decimal));
                    setFormError(null);
                  }}
                  className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer tabular-nums"
                >
                  Use remaining ({remainingDisplay} ac)
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-5">
                <label
                  htmlFor="profile-add-farm-name"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Farm Name *
                </label>
                <input
                  id="profile-add-farm-name"
                  type="text"
                  required
                  value={farmName}
                  onChange={(e) => {
                    setFarmName(e.target.value);
                    setFormError(null);
                  }}
                  placeholder="e.g. Hyderabad Farm"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
                />
              </div>

              <div className="sm:col-span-4">
                {renderDualHoldingInputs({
                  idPrefix: 'profile-add-farm-holding',
                  whole: farmHoldingWhole,
                  decimal: farmHoldingDecimal,
                  unit: farmHoldingUnit,
                  onWholeChange: (val) => {
                    setFarmHoldingWhole(val);
                    setFormError(null);
                  },
                  onDecimalChange: (val) => {
                    setFarmHoldingDecimal(val);
                    setFormError(null);
                  },
                })}
              </div>

              <div className="sm:col-span-3">
                <label
                  htmlFor="profile-add-farm-unit"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Unit *
                </label>
                <select
                  id="profile-add-farm-unit"
                  required
                  value={farmHoldingUnit}
                  onChange={(e) => {
                    setFarmHoldingUnit(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  {FARM_HOLDING_UNIT_OPTIONS.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <FarmLocationFields
              idPrefix="profile-add-farm"
              value={addLocation}
              defaultFarmerLocation={defaultFarmerLocation}
              onPatch={patchAddLocation}
              columns={4}
              inputClassName="bg-white"
            />

            {formError && (
              <div
                role="alert"
                className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
              >
                {formError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddForm(false);
                  setFormError(null);
                }}
                disabled={addingFarm}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addingFarm}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer"
              >
                {addingFarm ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
                )}
                <span>{addingFarm ? 'Adding...' : 'Save Farm'}</span>
              </button>
            </div>
          </form>
        )}

        {formSuccess && (
          <div
            role="status"
            className="p-2.5 rounded-xl bg-[#f0f7f2] border border-[#cbe1d2] text-xs font-medium text-[#113e2e]"
          >
            {formSuccess}
          </div>
        )}

        {(farmsError || actionError) && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
          >
            {actionError || farmsError}
          </div>
        )}

        {farmsLoading && farms.length === 0 ? (
          <div
            className={
              compact
                ? 'flex flex-wrap gap-1.5 animate-pulse'
                : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 animate-pulse'
            }
          >
            {Array.from({ length: 3 }).map((_, i) => (
              <div
                key={i}
                className={compact ? 'h-7 w-32 rounded-lg bg-slate-100' : 'h-14 rounded-xl bg-slate-100'}
              />
            ))}
          </div>
        ) : farms.length > 0 ? (
          compact ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {farms.map((farm) => {
                  const currentFarmHolding = parseHoldingAcres(farm.farm_holding);
                  const isEditing = editingFarmId === farm.farm_id;
                  const isConfirmingDelete = confirmDeleteFarmId === farm.farm_id;
                  const isDeletingThis = deletingFarmId === farm.farm_id;
                  const busy = updatingFarmId !== null || deletingFarmId !== null;
                  const cropAlloc = cropAllocationByFarmId.get(farm.farm_id);
                  const sizeLabel =
                    currentFarmHolding > 0
                      ? `${formatHoldingNumericString(currentFarmHolding)} ${farm.farm_holding_unit || 'Acre'}`
                      : 'Unset';
                  return (
                    <div
                      key={`compact-farm-${farm.farm_id}`}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] transition ${
                        isConfirmingDelete
                          ? 'border-red-300 bg-red-50/70'
                          : isEditing
                            ? 'border-[#175638] bg-[#edf6ef]'
                            : 'border-[#dce8df] bg-[#f8faf7]'
                      }`}
                    >
                      <span className="font-bold text-[#14382d] truncate max-w-[140px]">
                        {farm.farm_name}
                      </span>
                      <span className="font-semibold text-[#175638] tabular-nums">
                        {sizeLabel}
                      </span>
                      {isConfirmingDelete ? (
                        <span className="inline-flex items-center gap-1 pl-1 border-l border-red-200">
                          <span className="text-[10px] font-medium text-red-800">
                            {cropAlloc && cropAlloc.cropCount > 0 ? `Delete + ${cropAlloc.cropCount}?` : 'Delete?'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(farm)}
                            disabled={isDeletingThis}
                            className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-semibold cursor-pointer"
                          >
                            {isDeletingThis ? '...' : 'Yes'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFarmId(null)}
                            disabled={isDeletingThis}
                            className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600 text-[10px] font-semibold cursor-pointer"
                          >
                            No
                          </button>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-0.5 pl-1 border-l border-[#dce8df]">
                          <button
                            type="button"
                            onClick={() => startEditingFarm(farm)}
                            disabled={busy}
                            aria-label={`Edit ${farm.farm_name}`}
                            title="Edit farm"
                            className="p-0.5 rounded hover:bg-white text-[#113e2e] cursor-pointer disabled:opacity-50"
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteFarmId((prev) =>
                                prev === farm.farm_id ? null : farm.farm_id
                              );
                              setActionError(null);
                              setFormSuccess(null);
                            }}
                            disabled={busy}
                            aria-label={`Delete ${farm.farm_name}`}
                            title="Delete farm"
                            className="p-0.5 rounded hover:bg-red-50 text-red-600 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-2.5 h-2.5" />
                          </button>
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>

              {editingFarmRecord && (() => {
                const farm = editingFarmRecord;
                const cropAlloc = cropAllocationByFarmId.get(farm.farm_id);
                const isUpdatingThis = updatingFarmId === farm.farm_id;
                const currentFarmHolding = parseHoldingAcres(farm.farm_holding);
                const otherFarmsHolding = roundHoldingAcres(
                  Math.max(0, savedSummary.allocatedFarmsHolding - currentFarmHolding)
                );
                const maxEditableAcres =
                  savedSummary.profileTotalHolding > 0
                    ? roundHoldingAcres(Math.max(0, savedSummary.profileTotalHolding - otherFarmsHolding))
                    : null;
                const cultivatedAcres = cropAlloc?.cultivatedAcres ?? 0;

                return (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, farm)}
                    className="rounded-xl border border-[#175638] bg-[#f4faf5] p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#14382d]">
                        Edit {farm.farm_name}
                      </span>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 tabular-nums">
                        {cultivatedAcres > 0 && (
                          <span>
                            Min {formatHoldingNumericString(cultivatedAcres)} ac (cultivated)
                          </span>
                        )}
                        {isAcreUnit(editFarmHoldingUnit) && maxEditableAcres !== null && (
                          <button
                            type="button"
                            onClick={() => {
                              const maxParts = splitHoldingParts(maxEditableAcres);
                              setEditFarmHoldingWhole(String(maxParts.farm_holding));
                              setEditFarmHoldingDecimal(String(maxParts.farm_holding_decimal));
                              setEditError(null);
                            }}
                            className="font-semibold text-[#175638] hover:underline cursor-pointer"
                          >
                            Max {formatHoldingNumericString(maxEditableAcres) || '0'} ac
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                      <div className="sm:col-span-5">
                        <label
                          htmlFor={`edit-farm-name-${farm.farm_id}`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Farm Name *
                        </label>
                        <input
                          id={`edit-farm-name-${farm.farm_id}`}
                          type="text"
                          required
                          value={editFarmName}
                          onChange={(e) => {
                            setEditFarmName(e.target.value);
                            setEditError(null);
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
                        />
                      </div>

                      <div className="sm:col-span-4">
                        {renderDualHoldingInputs({
                          idPrefix: `edit-farm-holding-${farm.farm_id}`,
                          whole: editFarmHoldingWhole,
                          decimal: editFarmHoldingDecimal,
                          unit: editFarmHoldingUnit,
                          onWholeChange: (val) => {
                            setEditFarmHoldingWhole(val);
                            setEditError(null);
                          },
                          onDecimalChange: (val) => {
                            setEditFarmHoldingDecimal(val);
                            setEditError(null);
                          },
                        })}
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`edit-farm-unit-${farm.farm_id}`}
                          className="block text-xs font-semibold text-slate-700 mb-1"
                        >
                          Unit *
                        </label>
                        <select
                          id={`edit-farm-unit-${farm.farm_id}`}
                          required
                          value={editFarmHoldingUnit}
                          onChange={(e) => {
                            setEditFarmHoldingUnit(e.target.value);
                            setEditError(null);
                          }}
                          className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                        >
                          {buildUnitOptions(editFarmHoldingUnit).map((unit) => (
                            <option key={unit} value={unit}>
                              {unit}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <FarmLocationFields
                      idPrefix={`profile-edit-farm-${farm.farm_id}`}
                      value={editLocation}
                      defaultFarmerLocation={defaultFarmerLocation}
                      onPatch={patchEditLocation}
                      columns={4}
                      inputClassName="bg-white"
                    />

                    {editError && (
                      <div
                        role="alert"
                        className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
                      >
                        {editError}
                      </div>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={cancelEditingFarm}
                        disabled={isUpdatingThis}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isUpdatingThis}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer"
                      >
                        {isUpdatingThis ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5 text-[#e5b54f]" />
                        )}
                        <span>{isUpdatingThis ? 'Saving...' : 'Update Farm'}</span>
                      </button>
                    </div>
                  </form>
                );
              })()}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {farms.map((farm) => {
                const formatted = formatFarmHoldingAcres(farm.farm_holding);
                const cropAlloc = cropAllocationByFarmId.get(farm.farm_id);
                const isEditing = editingFarmId === farm.farm_id;
                const isConfirmingDelete = confirmDeleteFarmId === farm.farm_id;
                const isUpdatingThis = updatingFarmId === farm.farm_id;
                const isDeletingThis = deletingFarmId === farm.farm_id;
                const busy = updatingFarmId !== null || deletingFarmId !== null;

                const currentFarmHolding = parseHoldingAcres(farm.farm_holding);
                const otherFarmsHolding = roundHoldingAcres(
                  Math.max(0, savedSummary.allocatedFarmsHolding - currentFarmHolding)
                );
                const maxEditableAcres =
                  savedSummary.profileTotalHolding > 0
                    ? roundHoldingAcres(Math.max(0, savedSummary.profileTotalHolding - otherFarmsHolding))
                    : null;
                const cultivatedAcres = cropAlloc?.cultivatedAcres ?? 0;

                if (isEditing) {
                  return (
                    <form
                      key={`profile-farm-${farm.farm_id}`}
                      onSubmit={(e) => handleSaveEdit(e, farm)}
                      className="sm:col-span-2 lg:col-span-3 rounded-xl border border-[#175638] bg-[#f4faf5] p-3.5 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#14382d]">
                          Edit Farm #{farm.farm_id}
                        </span>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 tabular-nums">
                          {cultivatedAcres > 0 && (
                            <span>
                              Min {formatHoldingNumericString(cultivatedAcres)} ac (cultivated)
                            </span>
                          )}
                          {isAcreUnit(editFarmHoldingUnit) && maxEditableAcres !== null && (
                            <button
                              type="button"
                              onClick={() => {
                                const maxParts = splitHoldingParts(maxEditableAcres);
                                setEditFarmHoldingWhole(String(maxParts.farm_holding));
                                setEditFarmHoldingDecimal(String(maxParts.farm_holding_decimal));
                                setEditError(null);
                              }}
                              className="font-semibold text-[#175638] hover:underline cursor-pointer"
                            >
                              Max {formatHoldingNumericString(maxEditableAcres) || '0'} ac
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                        <div className="sm:col-span-5">
                          <label
                            htmlFor={`edit-farm-name-${farm.farm_id}`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Farm Name *
                          </label>
                          <input
                            id={`edit-farm-name-${farm.farm_id}`}
                            type="text"
                            required
                            value={editFarmName}
                            onChange={(e) => {
                              setEditFarmName(e.target.value);
                              setEditError(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900"
                          />
                        </div>

                        <div className="sm:col-span-4">
                          {renderDualHoldingInputs({
                            idPrefix: `edit-farm-holding-${farm.farm_id}`,
                            whole: editFarmHoldingWhole,
                            decimal: editFarmHoldingDecimal,
                            unit: editFarmHoldingUnit,
                            onWholeChange: (val) => {
                              setEditFarmHoldingWhole(val);
                              setEditError(null);
                            },
                            onDecimalChange: (val) => {
                              setEditFarmHoldingDecimal(val);
                              setEditError(null);
                            },
                          })}
                        </div>

                        <div className="sm:col-span-3">
                          <label
                            htmlFor={`edit-farm-unit-${farm.farm_id}`}
                            className="block text-xs font-semibold text-slate-700 mb-1"
                          >
                            Unit *
                          </label>
                          <select
                            id={`edit-farm-unit-${farm.farm_id}`}
                            required
                            value={editFarmHoldingUnit}
                            onChange={(e) => {
                              setEditFarmHoldingUnit(e.target.value);
                              setEditError(null);
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                          >
                            {buildUnitOptions(editFarmHoldingUnit).map((unit) => (
                              <option key={unit} value={unit}>
                                {unit}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <FarmLocationFields
                        idPrefix={`profile-edit-farm-${farm.farm_id}`}
                        value={editLocation}
                        defaultFarmerLocation={defaultFarmerLocation}
                        onPatch={patchEditLocation}
                        columns={4}
                        inputClassName="bg-white"
                      />

                      {editError && (
                        <div
                          role="alert"
                          className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
                        >
                          {editError}
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={cancelEditingFarm}
                          disabled={isUpdatingThis}
                          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isUpdatingThis}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer"
                        >
                          {isUpdatingThis ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Check className="w-3.5 h-3.5 text-[#e5b54f]" />
                          )}
                          <span>{isUpdatingThis ? 'Saving...' : 'Update Farm'}</span>
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={`profile-farm-${farm.farm_id}`}
                    className={`rounded-xl border px-3 py-2.5 space-y-2 ${
                      isConfirmingDelete
                        ? 'border-red-300 bg-red-50/40'
                        : 'border-[#dce8df] bg-[#f8faf7]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#14382d] truncate">
                          {farm.farm_name}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums">
                          Farm #{farm.farm_id}
                          {cropAlloc && cropAlloc.cropCount > 0
                            ? ` · ${formatHoldingNumericString(cropAlloc.cultivatedAcres) || '0'} ac in ${cropAlloc.cropCount} ${cropAlloc.cropCount === 1 ? 'crop' : 'crops'}`
                            : ` · ${farm.farm_holding_unit || 'Acre'}`}
                        </div>
                        {(() => {
                          const farmLocationText =
                            [farm.village, farm.district, farm.state].filter(Boolean).join(', ') ||
                            (farm.pincode ? `Pincode ${farm.pincode}` : '');
                          return farmLocationText ? (
                            <div className="flex items-center gap-1 text-[11px] text-slate-600 mt-0.5 truncate">
                              <MapPin className="w-3 h-3 text-[#175638] shrink-0" />
                              <span className="truncate">{farmLocationText}</span>
                            </div>
                          ) : null;
                        })()}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-bold text-[#175638] bg-[#e6f3ea] border border-[#c3dfc9] px-2 py-0.5 rounded-lg tabular-nums">
                          {currentFarmHolding > 0
                            ? `${formatHoldingNumericString(currentFarmHolding)} ${farm.farm_holding_unit || 'Acre'}`
                            : formatted || 'Unassigned'}
                        </span>
                        <button
                          type="button"
                          onClick={() => startEditingFarm(farm)}
                          disabled={busy}
                          aria-label={`Edit ${farm.farm_name}`}
                          title="Edit farm"
                          className="p-1.5 rounded-lg border border-[#d5e7db] bg-white hover:bg-[#edf5ee] disabled:opacity-50 text-[#113e2e] transition cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDeleteFarmId((prev) =>
                              prev === farm.farm_id ? null : farm.farm_id
                            );
                            setActionError(null);
                            setFormSuccess(null);
                          }}
                          disabled={busy}
                          aria-label={`Delete ${farm.farm_name}`}
                          title="Delete farm"
                          className="p-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 disabled:opacity-50 text-red-600 transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {isConfirmingDelete && (
                      <div className="pt-2 border-t border-red-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-red-800">
                          {cropAlloc && cropAlloc.cropCount > 0
                            ? `Delete farm & its ${cropAlloc.cropCount} crop(s)?`
                            : 'Delete this farm?'}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFarmId(null)}
                            disabled={isDeletingThis}
                            className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleConfirmDelete(farm)}
                            disabled={isDeletingThis}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white font-semibold cursor-pointer"
                          >
                            {isDeletingThis && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>{isDeletingThis ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )
        ) : (
          <div
            className={`rounded-xl border border-dashed border-[#cde1d2] bg-[#f8faf7] flex flex-wrap items-center justify-center gap-2 text-center text-xs text-slate-600 ${
              compact ? 'px-3 py-2' : 'px-4 py-4 gap-3'
            }`}
          >
            <span>
              No farms added yet.{' '}
              {savedSummary.profileTotalHolding > 0 || onNavigateToProfile
                ? 'Click "+ Add Farm" to register your first farm.'
                : 'Enter and save your Total Farm Holding (Acres) above, then click "+ Add Farm".'}
            </span>
            {onNavigateToProfile && savedSummary.profileTotalHolding <= 0 && (
              <button
                type="button"
                onClick={onNavigateToProfile}
                className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer"
              >
                Set total holding in Profile
              </button>
            )}
          </div>
        )}
      </section>
    );
  }
);
