/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useMemo, useState } from 'react';
import { Layers, Loader2, Plus, RefreshCw, X } from 'lucide-react';
import { AddFarmPayload, FarmRecord } from '../../../shared/types';
import { formatFarmHoldingAcres, sanitizeFarmHoldingInput } from '../../../shared/utils/dateTime';
import {
  computeFarmAllocationSummary,
  formatHoldingNumericString,
  parseHoldingAcres,
} from '../utils/farmingSync';

interface ProfileFarmsSectionProps {
  farms: FarmRecord[];
  farmsLoading: boolean;
  addingFarm: boolean;
  farmsError?: string | null;
  savedProfileHolding: string;
  draftProfileHolding: string;
  onAddFarm: (payload: AddFarmPayload) => Promise<unknown>;
  onRefreshFarms: () => void;
}

export const ProfileFarmsSection: React.FC<ProfileFarmsSectionProps> = memo(
  ({
    farms,
    farmsLoading,
    addingFarm,
    farmsError,
    savedProfileHolding,
    draftProfileHolding,
    onAddFarm,
    onRefreshFarms,
  }) => {
    const [showAddForm, setShowAddForm] = useState(false);
    const [farmName, setFarmName] = useState('');
    const [farmHolding, setFarmHolding] = useState('');
    const [formError, setFormError] = useState<string | null>(null);
    const [formSuccess, setFormSuccess] = useState<string | null>(null);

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

        if (savedSummary.profileTotalHolding <= 0) {
          setFormError(
            draftHoldingNum > 0
              ? 'Please click "Save Changes" above to save your Total Farm Holding before adding a farm.'
              : 'Please enter and save your Total Farm Holding (Acres) in Personal Details above first.'
          );
          return;
        }

        const cleanedAcres = sanitizeFarmHoldingInput(farmHolding).trim();
        const parsedAcres = Number(cleanedAcres);
        if (!cleanedAcres || !Number.isFinite(parsedAcres) || parsedAcres <= 0) {
          setFormError('Please enter a valid positive number for Farm Holding (Acres).');
          return;
        }

        if (savedSummary.remainingForNewFarm <= 0) {
          setFormError(
            `All ${formatHoldingNumericString(savedSummary.profileTotalHolding) || savedSummary.profileTotalHolding} acres of your profile holding are already allocated. Increase your Total Farm Holding above to add another farm.`
          );
          return;
        }

        if (parsedAcres > savedSummary.remainingForNewFarm + 0.009) {
          setFormError(
            `You can allocate at most ${formatHoldingNumericString(savedSummary.remainingForNewFarm) || savedSummary.remainingForNewFarm} acres (${formatHoldingNumericString(savedSummary.allocatedFarmsHolding) || 0} of ${formatHoldingNumericString(savedSummary.profileTotalHolding)} acres already used).`
          );
          return;
        }

        setFormError(null);
        setFormSuccess(null);

        try {
          await onAddFarm({
            farm_name: cleanName,
            farm_holding: parsedAcres,
            farm_holding_unit: 'Acre',
          });
          setFarmName('');
          setFarmHolding('');
          setShowAddForm(false);
          setFormSuccess(`${cleanName} (${parsedAcres} ac) added to your farms.`);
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
        addingFarm,
        draftHoldingNum,
        farmHolding,
        farmName,
        onAddFarm,
        savedSummary.allocatedFarmsHolding,
        savedSummary.profileTotalHolding,
        savedSummary.remainingForNewFarm,
      ]
    );

    const remainingDisplay =
      formatHoldingNumericString(savedSummary.remainingForNewFarm) || '0';
    const allocatedDisplay =
      formatHoldingNumericString(savedSummary.allocatedFarmsHolding) || '0';
    const totalDisplay =
      formatHoldingNumericString(savedSummary.profileTotalHolding) || '0';

    return (
      <section className="bg-white rounded-2xl border border-[#e2ece3] shadow-xs p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#f0f7f2] text-[#175638] flex items-center justify-center shrink-0 mt-0.5">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold font-serif text-[#14382d]">
                My Farms ({farms.length})
              </h2>
              <p className="text-xs text-slate-500">
                Split your profile farm holding across individual farms. Crops are cultivated per farm in My Crops.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onRefreshFarms}
              disabled={farmsLoading}
              aria-label="Refresh farms list"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] disabled:opacity-60 text-xs font-semibold text-[#113e2e] transition cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 text-[#175638] ${farmsLoading ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Sync</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowAddForm((prev) => !prev);
                setFormError(null);
                setFormSuccess(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap"
            >
              {showAddForm ? (
                <>
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
                  <span>Add Farm</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Profile Holding Budget Summary */}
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

        {hasUnsavedHoldingChange && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            You changed Total Farm Holding in the form above. Save Profile first so the updated holding applies when adding farms.
          </div>
        )}

        {showAddForm && (
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-[#cde1d2] bg-[#f8faf7] p-3.5 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#14382d]">Add New Farm</span>
              {savedSummary.remainingForNewFarm > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setFarmHolding(remainingDisplay);
                    setFormError(null);
                  }}
                  className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer tabular-nums"
                >
                  Use remaining ({remainingDisplay} ac)
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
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
                <label
                  htmlFor="profile-add-farm-holding"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Farm Holding (Acres) *
                </label>
                <input
                  id="profile-add-farm-holding"
                  type="text"
                  inputMode="decimal"
                  required
                  maxLength={8}
                  value={farmHolding}
                  onChange={(e) => {
                    setFarmHolding(sanitizeFarmHoldingInput(e.target.value));
                    setFormError(null);
                  }}
                  placeholder={
                    savedSummary.remainingForNewFarm > 0
                      ? `Max ${remainingDisplay}`
                      : 'e.g. 10'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900 tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label
                  htmlFor="profile-add-farm-unit"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Unit
                </label>
                <input
                  id="profile-add-farm-unit"
                  type="text"
                  value="Acre"
                  readOnly
                  disabled
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-slate-100 text-xs font-semibold text-slate-600 cursor-not-allowed"
                />
              </div>
            </div>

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

        {farmsError && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
          >
            {farmsError}
          </div>
        )}

        {farmsLoading && farms.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 animate-pulse">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-14 rounded-xl bg-slate-100" />
            ))}
          </div>
        ) : farms.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {farms.map((farm) => {
              const formatted = formatFarmHoldingAcres(farm.farm_holding);
              return (
                <div
                  key={`profile-farm-${farm.farm_id}`}
                  className="rounded-xl border border-[#dce8df] bg-[#f8faf7] px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#14382d] truncate">
                      {farm.farm_name}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Farm #{farm.farm_id} · {farm.farm_holding_unit || 'Acre'}
                    </div>
                  </div>
                  <span className="text-xs font-bold text-[#175638] bg-[#e6f3ea] border border-[#c3dfc9] px-2 py-0.5 rounded-lg shrink-0 tabular-nums">
                    {formatted || 'Unassigned'}
                  </span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#cde1d2] bg-[#f8faf7] px-4 py-4 text-center text-xs text-slate-600">
            No farms added yet.{' '}
            {savedSummary.profileTotalHolding > 0
              ? 'Click "+ Add Farm" to allocate acreage from your profile holding.'
              : 'Enter and save your Total Farm Holding (Acres) above, then click "+ Add Farm".'}
          </div>
        )}
      </section>
    );
  }
);
