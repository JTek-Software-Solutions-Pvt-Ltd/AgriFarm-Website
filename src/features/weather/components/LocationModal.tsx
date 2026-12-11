/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  MapPin,
  Search,
  Loader2,
  X,
  Navigation,
  AlertCircle,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  closeLocationModal,
  selectIsLocationModalOpen,
  selectWeatherLocation,
  setWeatherLocation,
} from '../store/weatherSlice';
import { syncProfileWithLocation } from '../../auth/store/authSlice';
import { detectCurrentAddress } from '../../../shared/services/geolocation';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  fetchVillageListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import {
  formatLocationLabel,
  geocodeAddressText,
  reverseGeocodeCoordinates,
  searchLocationsByQuery,
} from '../services/weatherApi';
import {
  LocationDistrictItem,
  LocationStateItem,
  LocationVillageItem,
  WeatherLocation,
} from '../../../shared/types';

const COORD_INPUT_REGEX = /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/;

export const LocationModal: React.FC = memo(() => {
  const dispatch = useAppDispatch();
  const isOpen = useAppSelector(selectIsLocationModalOpen);
  const currentLocation = useAppSelector(selectWeatherLocation);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [applyingRegion, setApplyingRegion] = useState(false);
  const [searchResults, setSearchResults] = useState<WeatherLocation[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statesList, setStatesList] = useState<LocationStateItem[]>([]);
  const [statesLoading, setStatesLoading] = useState(false);
  const [districtsList, setDistrictsList] = useState<LocationDistrictItem[]>([]);
  const [districtsLoading, setDistrictsLoading] = useState(false);
  const [villagesList, setVillagesList] = useState<LocationVillageItem[]>([]);
  const [villagesLoading, setVillagesLoading] = useState(false);
  const [selectedStateId, setSelectedStateId] = useState<number | undefined>(undefined);
  const [selectedDistrictId, setSelectedDistrictId] = useState<number | undefined>(undefined);
  const [selectedVillageName, setSelectedVillageName] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setSelectedStateId(currentLocation.stateId);
    setSelectedDistrictId(currentLocation.districtId);
    setSelectedVillageName(currentLocation.village || '');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dispatch(closeLocationModal());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentLocation.districtId, currentLocation.stateId, currentLocation.village, isOpen, dispatch]);

  useEffect(() => {
    if (!isOpen) return;
    const controller = new AbortController();
    setStatesLoading(true);
    fetchStateListApi(1, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setStatesList(list);
          if (!currentLocation.stateId && currentLocation.state) {
            const matched = matchLocationByName(list, currentLocation.state);
            if (matched) setSelectedStateId((prev) => prev ?? matched.id);
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatesList([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setStatesLoading(false);
      });
    return () => controller.abort();
  }, [currentLocation.state, currentLocation.stateId, isOpen]);

  useEffect(() => {
    if (!isOpen || !selectedStateId) {
      setDistrictsList([]);
      return;
    }
    const controller = new AbortController();
    setDistrictsLoading(true);
    fetchDistrictListApi(selectedStateId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setDistrictsList(list);
          if (currentLocation.district) {
            const matched = matchLocationByName(list, currentLocation.district);
            if (matched) setSelectedDistrictId((prev) => prev ?? matched.id);
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setDistrictsList([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setDistrictsLoading(false);
      });
    return () => controller.abort();
  }, [currentLocation.district, isOpen, selectedStateId]);

  useEffect(() => {
    if (!isOpen || !selectedDistrictId) {
      setVillagesList([]);
      return;
    }
    const controller = new AbortController();
    setVillagesLoading(true);
    fetchVillageListApi(
      {
        stateId: selectedStateId,
        districtId: selectedDistrictId,
      },
      controller.signal
    )
      .then((list) => {
        if (!controller.signal.aborted) {
          setVillagesList(list);
          if (currentLocation.village) {
            const matched = matchLocationByName(list, currentLocation.village);
            if (matched) setSelectedVillageName((prev) => prev || matched.name);
          }
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setVillagesList([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setVillagesLoading(false);
      });
    return () => controller.abort();
  }, [currentLocation.village, isOpen, selectedDistrictId, selectedStateId]);

  const handleClose = useCallback(() => {
    dispatch(closeLocationModal());
  }, [dispatch]);

  const handleSelectLocation = useCallback(
    (loc: WeatherLocation) => {
      dispatch(setWeatherLocation(loc));
      dispatch(syncProfileWithLocation(loc));
      dispatch(closeLocationModal());
    },
    [dispatch]
  );

  const handleUseCurrentLocation = useCallback(async () => {
    if (locating || searching) return;
    setErrorMsg(null);
    setLocating(true);
    try {
      const detected = await detectCurrentAddress();
      handleSelectLocation({
        latitude: detected.latitude,
        longitude: detected.longitude,
        label: detected.label || `${detected.latitude.toFixed(4)}, ${detected.longitude.toFixed(4)}`,
        country: detected.country || undefined,
        state: detected.state || undefined,
        district: detected.district || undefined,
        village: detected.village || undefined,
        pincode: detected.pincode || undefined,
        source: 'gps',
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to detect your current location.'
      );
    } finally {
      setLocating(false);
    }
  }, [handleSelectLocation, locating, searching]);

  const handleSearch = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = query.trim();
      if (trimmed.length < 2) {
        setErrorMsg('Enter a village, town, district, or pincode.');
        return;
      }

      setErrorMsg(null);
      setSearching(true);
      setHasSearched(true);

      try {
        const coordMatch = COORD_INPUT_REGEX.exec(trimmed);
        if (coordMatch) {
          const lat = Number(coordMatch[1]);
          const lng = Number(coordMatch[2]);
          if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
            const rev = await reverseGeocodeCoordinates(lat, lng);
            setSearchResults([
              {
                latitude: Number(lat.toFixed(4)),
                longitude: Number(lng.toFixed(4)),
                label: rev.label,
                country: rev.country || undefined,
                state: rev.state || undefined,
                district: rev.district || undefined,
                village: rev.village || undefined,
                pincode: rev.pincode || undefined,
                source: 'manual',
              },
            ]);
            return;
          }
        }

        const results = await searchLocationsByQuery(trimmed);
        setSearchResults(results);
      } catch (err) {
        setSearchResults([]);
        setErrorMsg(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to search locations right now. Pick a region below.'
        );
      } finally {
        setSearching(false);
      }
    },
    [query]
  );

  const handleApplyRegionSelection = useCallback(async () => {
    const st = statesList.find((s) => s.id === selectedStateId);
    const dist = districtsList.find((d) => d.id === selectedDistrictId);
    if (!st || !dist) {
      setErrorMsg('Please select a state and district.');
      return;
    }
    setErrorMsg(null);
    setApplyingRegion(true);
    try {
      const village = selectedVillageName.trim() || undefined;
      let resolved: WeatherLocation | null = null;
      if (village) {
        resolved = await geocodeAddressText(`${village}, ${dist.name}, ${st.name}, India`);
      }
      if (!resolved) {
        resolved = await geocodeAddressText(`${dist.name}, ${st.name}, India`);
      }
      if (!resolved) {
        resolved = await geocodeAddressText(`${st.name}, India`);
      }
      if (!resolved) {
        setErrorMsg(`Could not resolve map coordinates for ${village || dist.name}, ${st.name}.`);
        return;
      }
      const selectedVillageObj = village
        ? villagesList.find((v) => v.name.toLowerCase() === village.toLowerCase())
        : undefined;
      handleSelectLocation({
        ...resolved,
        country: 'India',
        countryId: 1,
        state: st.name,
        stateId: st.id,
        ...(typeof st.lgd_code === 'number' && Number.isInteger(st.lgd_code) && st.lgd_code > 0
          ? { stateCode: String(st.lgd_code) }
          : {}),
        district: dist.name,
        districtId: dist.id,
        ...(typeof dist.lgd_code === 'number' &&
        Number.isInteger(dist.lgd_code) &&
        dist.lgd_code > 0
          ? { districtCode: String(dist.lgd_code) }
          : {}),
        village: village || dist.name,
        ...(selectedVillageObj?.id ? { villageId: selectedVillageObj.id } : {}),
        ...(selectedVillageObj?.pincode ? { pincode: selectedVillageObj.pincode } : {}),
        label: formatLocationLabel({
          village: village || dist.name,
          district: dist.name,
          state: st.name,
          country: 'India',
          latitude: resolved.latitude,
          longitude: resolved.longitude,
        }),
        source: 'manual',
      });
    } catch {
      setErrorMsg('Unable to resolve coordinates for this location right now.');
    } finally {
      setApplyingRegion(false);
    }
  }, [districtsList, handleSelectLocation, selectedDistrictId, selectedStateId, selectedVillageName, statesList, villagesList]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="location-modal-title"
      onClick={handleClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[#dce7de]"
      >
        {/* Clean Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <MapPin className="w-4 h-4 text-[#113E2E] shrink-0" />
            <div className="min-w-0">
              <h2 id="location-modal-title" className="text-base font-bold font-serif text-[#113E2E] leading-tight">
                Change Farm Location
              </h2>
              <p className="text-xs text-slate-500 truncate mt-0.5">
                Current: <span className="font-medium text-slate-700">{currentLocation.label}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close location dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto">
          <button
            type="button"
            onClick={handleUseCurrentLocation}
            disabled={locating || searching}
            className="w-full py-2.5 px-4 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {locating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-[#E5B54F]" />
                <span>Detecting location...</span>
              </>
            ) : (
              <>
                <Navigation className="w-4 h-4 text-[#E5B54F]" />
                <span>Use my current location</span>
              </>
            )}
          </button>

          <form onSubmit={handleSearch} className="space-y-1.5">
            <label htmlFor="location-search-input" className="block text-xs font-semibold text-slate-700">
              Or search village, city, or pincode
            </label>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="location-search-input"
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="e.g. Guntur or 500081"
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900"
                />
              </div>
              <button
                type="submit"
                disabled={searching || locating}
                className="px-4 py-2 rounded-xl bg-[#F0F7F2] hover:bg-[#e1efe6] text-xs font-semibold text-[#113E2E] transition whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
              >
                {searching ? 'Searching...' : 'Search'}
              </button>
            </div>
          </form>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {hasSearched && !searching && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold text-slate-500">Search Results</div>
              {searchResults.length > 0 ? (
                <div className="divide-y divide-slate-100 border border-[#e5ebe7] rounded-xl max-h-40 overflow-y-auto">
                  {searchResults.map((res, idx) => (
                    <button
                      key={`${res.latitude}-${res.longitude}-${idx}`}
                      type="button"
                      onClick={() => handleSelectLocation(res)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-[#F8FAF7] transition cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-[#113E2E] truncate">{res.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {[res.district, res.state, res.pincode].filter(Boolean).join(', ') || 'Selected location'}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                !errorMsg && (
                  <p className="text-xs text-slate-500 py-1">No matching places found.</p>
                )
              )}
            </div>
          )}

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">
              Select by State, District &amp; Village
            </div>
            <div>
              <label htmlFor="loc-modal-country" className="block text-[11px] font-semibold text-slate-600 mb-1">
                Country
              </label>
              <select
                id="loc-modal-country"
                value="India"
                disabled
                aria-disabled="true"
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-slate-100 text-slate-600 cursor-not-allowed text-xs font-medium"
              >
                <option value="India">India</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="loc-modal-state" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  State
                </label>
                <select
                  id="loc-modal-state"
                  value={selectedStateId ?? ''}
                  disabled={statesLoading || applyingRegion}
                  onChange={(e) => {
                    const nextId = e.target.value ? Number(e.target.value) : undefined;
                    setSelectedStateId(nextId);
                    setSelectedDistrictId(undefined);
                    setSelectedVillageName('');
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">{statesLoading ? 'Loading states...' : 'Select state'}</option>
                  {statesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="loc-modal-district" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  District
                </label>
                <select
                  id="loc-modal-district"
                  value={selectedDistrictId ?? ''}
                  disabled={!selectedStateId || districtsLoading || applyingRegion}
                  onChange={(e) => {
                    const nextId = e.target.value ? Number(e.target.value) : undefined;
                    setSelectedDistrictId(nextId);
                    setSelectedVillageName('');
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer disabled:opacity-60"
                >
                  <option value="">
                    {districtsLoading
                      ? 'Loading districts...'
                      : !selectedStateId
                        ? 'Select state first'
                        : 'Select district'}
                  </option>
                  {districtsList.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {villagesList.length > 0 && (
              <div>
                <label htmlFor="loc-modal-village" className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Village (Optional)
                </label>
                <select
                  id="loc-modal-village"
                  value={selectedVillageName}
                  disabled={!selectedDistrictId || villagesLoading || applyingRegion}
                  onChange={(e) => {
                    setSelectedVillageName(e.target.value);
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">
                    {villagesLoading ? 'Loading villages...' : 'All villages in district'}
                  </option>
                  {villagesList.map((v) => (
                    <option key={v.id} value={v.name}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={handleApplyRegionSelection}
              disabled={!selectedStateId || !selectedDistrictId || applyingRegion || locating || searching}
              className="w-full py-2.5 px-4 rounded-xl bg-[#F0F7F2] hover:bg-[#e1efe6] disabled:opacity-50 text-[#113E2E] text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              {applyingRegion ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Resolving location...</span>
                </>
              ) : (
                <span>Apply Selected Region</span>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
