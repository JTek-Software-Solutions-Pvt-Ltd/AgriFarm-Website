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
  Check,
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
  QUICK_AG_HUBS,
  reverseGeocodeCoordinates,
  searchLocationsByQuery,
} from '../services/weatherApi';
import { WeatherLocation } from '../../../shared/types';

const COORD_INPUT_REGEX = /^\s*(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)\s*$/;

export const LocationModal: React.FC = memo(() => {
  const dispatch = useAppDispatch();
  const isOpen = useAppSelector(selectIsLocationModalOpen);
  const currentLocation = useAppSelector(selectWeatherLocation);

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [searchResults, setSearchResults] = useState<WeatherLocation[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dispatch(closeLocationModal());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, dispatch]);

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

          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500">Popular Farming Regions</div>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_AG_HUBS.map((hub) => {
                const isSelected =
                  Math.abs(hub.latitude - currentLocation.latitude) < 0.01 &&
                  Math.abs(hub.longitude - currentLocation.longitude) < 0.01;
                return (
                  <button
                    key={hub.label}
                    type="button"
                    onClick={() => handleSelectLocation(hub)}
                    className={`text-left px-3 py-2 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer ${
                      isSelected
                        ? 'bg-[#F0F7F2] border-[#113E2E] text-[#113E2E]'
                        : 'bg-white border-[#e5ebe7] hover:bg-[#F8FAF7] text-slate-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{hub.village || hub.label}</div>
                      <div className="text-[11px] text-slate-500 truncate">{hub.state}</div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#113E2E] shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
