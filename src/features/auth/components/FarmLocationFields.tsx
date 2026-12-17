/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { MapPin } from 'lucide-react';
import {
  LocationDistrictItem,
  LocationStateItem,
  LocationVillageItem,
} from '../../../shared/types';
import { sanitizeDigitsInput } from '../../../shared/utils/dateTime';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  fetchVillageListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';

export interface FarmLocationValue {
  stateId?: number;
  stateName?: string;
  districtId?: number;
  districtName?: string;
  villageId?: number;
  villageName?: string;
  pincode: string;
}

export interface FarmerDefaultLocation {
  stateId?: number;
  stateName?: string;
  districtId?: number;
  districtName?: string;
  villageId?: number;
  villageName?: string;
  pincode?: string;
}

interface FarmLocationFieldsProps {
  idPrefix: string;
  value: FarmLocationValue;
  defaultFarmerLocation?: FarmerDefaultLocation;
  onPatch: (patch: Partial<FarmLocationValue>) => void;
  columns?: 2 | 4;
  inputClassName?: string;
}

export function createFarmLocationFromFarmer(
  farmer?: FarmerDefaultLocation
): FarmLocationValue {
  return {
    stateId: farmer?.stateId,
    stateName: farmer?.stateName || '',
    districtId: farmer?.districtId,
    districtName: farmer?.districtName || '',
    villageId: farmer?.villageId,
    villageName: farmer?.villageName || '',
    pincode: sanitizeDigitsInput(farmer?.pincode || '', 6),
  };
}

export const FarmLocationFields: React.FC<FarmLocationFieldsProps> = memo(
  ({
    idPrefix,
    value,
    defaultFarmerLocation,
    onPatch,
    columns = 4,
    inputClassName = 'bg-white',
  }) => {
    const [statesList, setStatesList] = useState<LocationStateItem[]>([]);
    const [statesLoading, setStatesLoading] = useState(false);
    const [districtsState, setDistrictsState] = useState<{
      stateId?: number;
      items: LocationDistrictItem[];
    }>({ items: [] });
    const [districtsLoading, setDistrictsLoading] = useState(false);
    const [villagesState, setVillagesState] = useState<{
      stateId?: number;
      districtId?: number;
      pincode?: string;
      items: LocationVillageItem[];
    }>({ items: [] });
    const [villagesLoading, setVillagesLoading] = useState(false);

    const districtsList = districtsState.items;
    const villagesList = villagesState.items;

    // Fetch live States list (India country_id = 1)
    useEffect(() => {
      const controller = new AbortController();
      setStatesLoading(true);
      fetchStateListApi(1, controller.signal)
        .then((list) => {
          if (!controller.signal.aborted) {
            setStatesList(list);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setStatesList([]);
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setStatesLoading(false);
          }
        });
      return () => controller.abort();
    }, []);

    // Auto-resolve stateId from stateName if ID is not yet set
    useEffect(() => {
      if (statesList.length === 0) return;
      if (value.stateId) {
        const matched = statesList.find((s) => s.id === value.stateId);
        if (matched) {
          if (!value.stateName) {
            onPatch({ stateName: matched.name });
          }
          return;
        }
      }
      if (value.stateName) {
        const matched = matchLocationByName(statesList, value.stateName);
        if (matched) {
          onPatch({ stateId: matched.id, stateName: matched.name });
          return;
        }
      }
      if (value.stateId) {
        onPatch({
          stateId: undefined,
          stateName: '',
          districtId: undefined,
          districtName: '',
          villageId: undefined,
          villageName: '',
        });
      }
    }, [onPatch, statesList, value.stateId, value.stateName]);

    // Fetch live Districts list when stateId changes
    useEffect(() => {
      if (!value.stateId) {
        setDistrictsState({ items: [] });
        setDistrictsLoading(false);
        return;
      }
      const targetStateId = value.stateId;
      const controller = new AbortController();
      setDistrictsState({ items: [] });
      setDistrictsLoading(true);
      fetchDistrictListApi(targetStateId, controller.signal)
        .then((list) => {
          if (!controller.signal.aborted) {
            setDistrictsState({ stateId: targetStateId, items: list });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setDistrictsState({ stateId: targetStateId, items: [] });
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setDistrictsLoading(false);
          }
        });
      return () => controller.abort();
    }, [value.stateId]);

    // Auto-resolve districtId from districtName or clear stale districtId not belonging to stateId
    useEffect(() => {
      if (
        districtsLoading ||
        !value.stateId ||
        districtsState.stateId !== value.stateId ||
        districtsList.length === 0
      ) {
        return;
      }
      if (value.districtId) {
        const matched = districtsList.find((d) => d.id === value.districtId);
        if (matched) {
          if (!value.districtName) {
            onPatch({ districtName: matched.name });
          }
          return;
        }
      }
      if (value.districtName) {
        const matched = matchLocationByName(districtsList, value.districtName);
        if (matched) {
          onPatch({ districtId: matched.id, districtName: matched.name });
          return;
        }
      }
      if (value.districtId) {
        onPatch({
          districtId: undefined,
          districtName: '',
          villageId: undefined,
          villageName: '',
        });
      }
    }, [
      districtsList,
      districtsLoading,
      districtsState.stateId,
      onPatch,
      value.districtId,
      value.districtName,
      value.stateId,
    ]);

    const validPincode = useMemo(() => {
      const pin = value.pincode.trim();
      return /^\d{6}$/.test(pin) ? pin : undefined;
    }, [value.pincode]);

    // Fetch live Villages list when districtId or 6-digit pincode changes
    useEffect(() => {
      if (!value.districtId && !validPincode) {
        setVillagesState({ items: [] });
        setVillagesLoading(false);
        return;
      }
      const targetStateId = value.stateId;
      const targetDistrictId = value.districtId;
      const targetPincode = validPincode;
      const controller = new AbortController();
      setVillagesState({ items: [] });
      setVillagesLoading(true);
      fetchVillageListApi(
        {
          stateId: targetStateId,
          districtId: targetDistrictId,
          pincode: targetPincode,
        },
        controller.signal
      )
        .then((list) => {
          if (!controller.signal.aborted) {
            setVillagesState({
              stateId: targetStateId,
              districtId: targetDistrictId,
              pincode: targetPincode,
              items: list,
            });
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setVillagesState({
              stateId: targetStateId,
              districtId: targetDistrictId,
              pincode: targetPincode,
              items: [],
            });
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setVillagesLoading(false);
          }
        });
      return () => controller.abort();
    }, [validPincode, value.districtId, value.stateId]);

    // Auto-resolve villageId / villageName or clear stale villageId not belonging to the selected district
    useEffect(() => {
      if (
        villagesLoading ||
        villagesState.districtId !== value.districtId ||
        villagesState.pincode !== validPincode ||
        villagesList.length === 0
      ) {
        return;
      }
      if (value.villageId) {
        const byId = villagesList.find((v) => v.id === value.villageId);
        if (byId) {
          const patch: Partial<FarmLocationValue> = {};
          if (!value.villageName) patch.villageName = byId.name;
          if (!value.pincode && byId.pincode && /^\d{6}$/.test(byId.pincode)) {
            patch.pincode = byId.pincode;
          }
          if (Object.keys(patch).length > 0) {
            onPatch(patch);
          }
          return;
        }
      }
      if (value.villageName) {
        const matched = matchLocationByName(villagesList, value.villageName);
        if (matched) {
          onPatch({
            villageId: matched.id,
            villageName: matched.name,
            ...(!value.pincode && matched.pincode && /^\d{6}$/.test(matched.pincode)
              ? { pincode: matched.pincode }
              : {}),
          });
          return;
        }
      }
      if (value.villageId) {
        onPatch({
          villageId: undefined,
          villageName: '',
        });
      }
    }, [
      onPatch,
      validPincode,
      value.districtId,
      value.pincode,
      value.villageId,
      value.villageName,
      villagesList,
      villagesLoading,
      villagesState.districtId,
      villagesState.pincode,
    ]);

    const hasFarmerDefault = Boolean(
      defaultFarmerLocation &&
        (defaultFarmerLocation.stateId ||
          defaultFarmerLocation.stateName ||
          defaultFarmerLocation.districtId ||
          defaultFarmerLocation.districtName ||
          defaultFarmerLocation.villageId ||
          defaultFarmerLocation.villageName ||
          defaultFarmerLocation.pincode)
    );

    const handleResetToFarmerAddress = useCallback(() => {
      if (!defaultFarmerLocation) return;
      onPatch(createFarmLocationFromFarmer(defaultFarmerLocation));
    }, [defaultFarmerLocation, onPatch]);

    const gridColsClass =
      columns === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

    const controlClasses = `w-full px-3 py-2 rounded-xl border border-[#d5e7db] ${inputClassName} focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs font-medium text-slate-900`;

    return (
      <div className="pt-2.5 border-t border-[#d8e7dc] space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[#14382d]">
            <MapPin className="w-3.5 h-3.5 text-[#175638] shrink-0" />
            <span>Farm / Crop Location</span>
          </div>
          {hasFarmerDefault && (
            <button
              type="button"
              onClick={handleResetToFarmerAddress}
              className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer"
            >
              Use Farmer Address
            </button>
          )}
        </div>

        <div className={`grid ${gridColsClass} gap-3`}>
          <div>
            <label
              htmlFor={`${idPrefix}-state`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              State
            </label>
            <select
              id={`${idPrefix}-state`}
              value={value.stateId ?? ''}
              disabled={statesLoading && statesList.length === 0}
              onChange={(e) => {
                const nextId = e.target.value ? Number(e.target.value) : undefined;
                const found = statesList.find((s) => s.id === nextId);
                onPatch({
                  stateId: nextId,
                  stateName: found?.name || '',
                  districtId: undefined,
                  districtName: '',
                  villageId: undefined,
                  villageName: '',
                });
              }}
              className={`${controlClasses} cursor-pointer`}
            >
              <option value="">
                {statesLoading && statesList.length === 0 ? 'Loading states...' : 'Select state'}
              </option>
              {statesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-district`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              District
            </label>
            <select
              id={`${idPrefix}-district`}
              value={value.districtId ?? ''}
              disabled={!value.stateId || (districtsLoading && districtsList.length === 0)}
              onChange={(e) => {
                const nextId = e.target.value ? Number(e.target.value) : undefined;
                const found = districtsList.find((d) => d.id === nextId);
                onPatch({
                  districtId: nextId,
                  districtName: found?.name || '',
                  villageId: undefined,
                  villageName: '',
                });
              }}
              className={`${controlClasses} cursor-pointer disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed`}
            >
              <option value="">
                {!value.stateId
                  ? 'Select state first'
                  : districtsLoading && districtsList.length === 0
                    ? 'Loading districts...'
                    : 'Select district'}
              </option>
              {districtsList.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-village`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Village / Town
            </label>
            <select
              id={`${idPrefix}-village`}
              value={value.villageId ?? ''}
              disabled={(!value.districtId && !validPincode) || (villagesLoading && villagesList.length === 0)}
              onChange={(e) => {
                const nextId = e.target.value ? Number(e.target.value) : undefined;
                const found = villagesList.find((v) => v.id === nextId);
                onPatch({
                  villageId: nextId,
                  villageName: found?.name || '',
                  ...(found?.pincode && /^\d{6}$/.test(found.pincode)
                    ? { pincode: found.pincode }
                    : {}),
                });
              }}
              className={`${controlClasses} cursor-pointer disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed`}
            >
              <option value="">
                {!value.districtId && !validPincode
                  ? 'Select district first'
                  : villagesLoading && villagesList.length === 0
                    ? 'Loading villages...'
                    : villagesList.length === 0
                      ? 'No villages found'
                      : 'Select village'}
              </option>
              {villagesList.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor={`${idPrefix}-pincode`}
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Pincode
            </label>
            <input
              id={`${idPrefix}-pincode`}
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={value.pincode}
              onChange={(e) => onPatch({ pincode: sanitizeDigitsInput(e.target.value, 6) })}
              placeholder="e.g. 751001"
              className={`${controlClasses} tabular-nums`}
            />
          </div>
        </div>
      </div>
    );
  }
);
