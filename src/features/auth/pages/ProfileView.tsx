/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  Loader2,
  Lock,
  LogIn,
  MapPin,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  ActiveTab,
  LocationDistrictItem,
  LocationStateItem,
  LocationVillageItem,
  UpdateProfileRequestPayload,
  UserProfile,
} from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import UserIcon from '../../../Assets/account.png';
import {
  getLocalTodayIso,
  sanitizeDigitsInput,
  sanitizeFarmHoldingInput,
  sanitizeMobileTelInput,
  validateFromToDateRange,
} from '../../../shared/utils/dateTime';
import { detectCurrentAddress } from '../../../shared/services/geolocation';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  fetchVillageListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { selectPreviousTab, setActiveTab } from '../../../app/store/uiSlice';
import {
  fetchCropList,
  fetchUserProfile,
  openAuthModal,
  saveUserProfile,
  selectAuthUser,
  selectCropOptionsUi,
  selectIsAuthenticated,
  selectProfileUi,
  syncProfileWithLocation,
} from '../store/authSlice';
import {
  COUNTRY_OPTIONS,
  DEFAULT_COUNTRY_ISO,
  findCountryByName,
  isValidE164Mobile,
  normalizeFullPhone,
  registerPendingPhotoBlob,
  resolveCountryId,
} from '../services/authApi';
import {
  fetchWeatherBundle,
  formatLocationLabel,
  resolveManualAddressCoords,
  setWeatherLocation,
} from '../../weather';

interface ProfileViewProps {
  onNavigateTab?: (tab: ActiveTab) => void;
}

interface ProfileFormState {
  name: string;
  mobile: string;
  cropId: number;
  farmHolding: string;
  cropVariety: string;
  cultivationStartDate: string;
  expectedHarvestDate: string;
  farmingType: string;
  irrigationMethod: string;
  soilType: string;
  sowingMethod: string;
  waterSource: string;
  country: string;
  state: string;
  district: string;
  village: string;
  pincode: string;
  avatar: string;
  latitude?: number;
  longitude?: number;
}

const FARMING_TYPE_OPTIONS = ['Conventional', 'Organic', 'Natural Farming', 'Integrated'] as const;
const IRRIGATION_METHOD_OPTIONS = ['Canal', 'Drip', 'Sprinkler', 'Flood / Furrow', 'Rainfed'] as const;
const SOIL_TYPE_OPTIONS = ['Alluvial', 'Black Cotton', 'Red', 'Loamy', 'Sandy', 'Clay', 'Laterite'] as const;
const SOWING_METHOD_OPTIONS = ['Direct seeding', 'Transplanting', 'Broadcasting', 'Line sowing', 'Dibbling'] as const;
const WATER_SOURCE_OPTIONS = ['Borewell', 'Canal', 'Open Well', 'River / Lift', 'Rainfed', 'Tank / Pond'] as const;

function buildInitialFormState(user: UserProfile): ProfileFormState {
  return {
    name: user.name || '',
    mobile: user.phone || '',
    cropId: user.cropId && user.cropId > 0 ? user.cropId : 0,
    farmHolding: sanitizeFarmHoldingInput(user.holding || ''),
    cropVariety: user.cropVariety || '',
    cultivationStartDate: user.cultivationStartDate || '',
    expectedHarvestDate: user.expectedHarvestDate || '',
    farmingType: user.farmingType || '',
    irrigationMethod: user.irrigationMethod || '',
    soilType: user.soilType || '',
    sowingMethod: user.sowingMethod || '',
    waterSource: user.waterSource || '',
    country: 'India',
    state: user.state || '',
    district: user.district || '',
    village: user.village || '',
    pincode: user.pincode || '',
    avatar: user.avatar || '',
    latitude: user.latitude,
    longitude: user.longitude,
  };
}

export const ProfileView: React.FC<ProfileViewProps> = memo(({ onNavigateTab }) => {
  const { t } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const previousTab = useAppSelector(selectPreviousTab);
  const { crops, cropsLoading, cropsLoaded, cropsError } = useAppSelector(selectCropOptionsUi);
  const { profileLoading, profileLoaded, profileUpdating, profileError } =
    useAppSelector(selectProfileUi);

  const handleGoBack = useCallback(() => {
    const targetTab: ActiveTab =
      previousTab && previousTab !== 'profile' ? previousTab : 'overview';
    if (onNavigateTab) {
      onNavigateTab(targetTab);
    } else {
      dispatch(setActiveTab(targetTab));
    }
  }, [dispatch, onNavigateTab, previousTab]);

  const [form, setForm] = useState<ProfileFormState | null>(() =>
    user ? buildInitialFormState(user) : null
  );
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [syncWeatherOnSave, setSyncWeatherOnSave] = useState(true);
  const [locatingGps, setLocatingGps] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const avatarObjectUrlRef = useRef<string | null>(null);
  const prevUserIdRef = useRef<string | null>(user?.id ?? null);
  const isDirtyRef = useRef(false);

  const [statesList, setStatesList] = useState<LocationStateItem[]>([]);
  const [statesLoading, setStatesLoading] = useState(false);
  const [districtsList, setDistrictsList] = useState<LocationDistrictItem[]>([]);
  const [districtsLoading, setDistrictsLoading] = useState(false);
  const [villagesList, setVillagesList] = useState<LocationVillageItem[]>([]);
  const [villagesLoading, setVillagesLoading] = useState(false);
  const [selectedStateId, setSelectedStateId] = useState<number | undefined>(() => user?.stateId);
  const [selectedDistrictId, setSelectedDistrictId] = useState<number | undefined>(
    () => user?.districtId
  );
  const [customVillageMode, setCustomVillageMode] = useState(false);

  const revokeAvatarObjectUrl = useCallback(() => {
    if (avatarObjectUrlRef.current) {
      URL.revokeObjectURL(avatarObjectUrlRef.current);
      avatarObjectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      revokeAvatarObjectUrl();
    };
  }, [revokeAvatarObjectUrl]);

  useEffect(() => {
    if (!cropsLoaded && !cropsLoading && !cropsError) {
      dispatch(fetchCropList());
    }
  }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

  useEffect(() => {
    if (isAuthenticated && !profileLoaded && !profileLoading && !profileError) {
      dispatch(fetchUserProfile());
    }
  }, [dispatch, isAuthenticated, profileLoaded, profileLoading, profileError]);

  useEffect(() => {
    if (!user) {
      prevUserIdRef.current = null;
      revokeAvatarObjectUrl();
      setAvatarFile(null);
      setForm(null);
      setSelectedStateId(undefined);
      setSelectedDistrictId(undefined);
      return;
    }
    const switchedUser = prevUserIdRef.current !== user.id;
    prevUserIdRef.current = user.id;
    if (switchedUser || !isDirtyRef.current) {
      revokeAvatarObjectUrl();
      setAvatarFile(null);
      setForm(buildInitialFormState(user));
      setSelectedStateId(user.stateId);
      setSelectedDistrictId(user.districtId);
      setCustomVillageMode(false);
      setErrorMsg(null);
    }
  }, [user, revokeAvatarObjectUrl]);

  const isIndiaSelected = useMemo(
    () => (form?.country || 'India').trim().toLowerCase() === 'india',
    [form?.country]
  );

  // Fetch live States when India is selected
  useEffect(() => {
    if (!isIndiaSelected) {
      setStatesList([]);
      return;
    }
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
        if (!controller.signal.aborted) setStatesLoading(false);
      });
    return () => controller.abort();
  }, [isIndiaSelected]);

  // Auto-resolve stateId from form.state when statesList loads
  useEffect(() => {
    if (!isIndiaSelected || statesList.length === 0) return;
    if (selectedStateId && statesList.some((s) => s.id === selectedStateId)) return;
    const matched = matchLocationByName(statesList, form?.state);
    if (matched) {
      setSelectedStateId(matched.id);
    }
  }, [form?.state, isIndiaSelected, selectedStateId, statesList]);

  // Fetch live Districts when selectedStateId changes
  useEffect(() => {
    if (!isIndiaSelected || !selectedStateId) {
      setDistrictsList([]);
      return;
    }
    const controller = new AbortController();
    setDistrictsLoading(true);
    fetchDistrictListApi(selectedStateId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setDistrictsList(list);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDistrictsList([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setDistrictsLoading(false);
      });
    return () => controller.abort();
  }, [isIndiaSelected, selectedStateId]);

  // Auto-resolve districtId from form.district when districtsList loads
  useEffect(() => {
    if (!isIndiaSelected || districtsList.length === 0) return;
    if (selectedDistrictId && districtsList.some((d) => d.id === selectedDistrictId)) return;
    const matched = matchLocationByName(districtsList, form?.district);
    if (matched) {
      setSelectedDistrictId(matched.id);
    }
  }, [districtsList, form?.district, isIndiaSelected, selectedDistrictId]);

  // Fetch live Villages when selectedDistrictId changes
  useEffect(() => {
    if (!isIndiaSelected || !selectedDistrictId) {
      setVillagesList([]);
      return;
    }
    const controller = new AbortController();
    setVillagesLoading(true);
    fetchVillageListApi(selectedDistrictId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) {
          setVillagesList(list);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setVillagesList([]);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setVillagesLoading(false);
      });
    return () => controller.abort();
  }, [isIndiaSelected, selectedDistrictId]);

  const cropOptions = useMemo(() => {
    if (crops.length > 0) {
      if (user?.cropId && user?.primaryCrop && !crops.some((c) => c.id === user.cropId)) {
        return [...crops, { id: user.cropId, label: user.primaryCrop }];
      }
      return crops;
    }
    if (user?.cropId && user?.primaryCrop) {
      return [{ id: user.cropId, label: user.primaryCrop }];
    }
    return [];
  }, [crops, user?.cropId, user?.primaryCrop]);

  const isDirty = useMemo(() => {
    if (!user || !form) return false;
    if (avatarFile !== null) return true;
    const base = buildInitialFormState(user);
    return (
      form.name !== base.name ||
      form.mobile !== base.mobile ||
      form.cropId !== base.cropId ||
      form.farmHolding !== base.farmHolding ||
      form.cropVariety !== base.cropVariety ||
      form.cultivationStartDate !== base.cultivationStartDate ||
      form.expectedHarvestDate !== base.expectedHarvestDate ||
      form.farmingType !== base.farmingType ||
      form.irrigationMethod !== base.irrigationMethod ||
      form.soilType !== base.soilType ||
      form.sowingMethod !== base.sowingMethod ||
      form.waterSource !== base.waterSource ||
      form.country !== base.country ||
      form.state !== base.state ||
      form.district !== base.district ||
      form.village !== base.village ||
      form.pincode !== base.pincode ||
      form.avatar !== base.avatar ||
      form.latitude !== base.latitude ||
      form.longitude !== base.longitude
    );
  }, [avatarFile, form, user]);

  isDirtyRef.current = isDirty;

  const updateField = useCallback(
    <K extends keyof ProfileFormState>(key: K, value: ProfileFormState[K]) => {
      setForm((prev) => (prev ? { ...prev, [key]: value } : prev));
      setErrorMsg(null);
      setSuccessMsg(null);
    },
    []
  );

  const handleAvatarUpload = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) {
        setErrorMsg('Please choose a valid image file (PNG, JPG, or WebP).');
        e.target.value = '';
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        setErrorMsg('Profile image must be under 5 MB.');
        e.target.value = '';
        return;
      }
      revokeAvatarObjectUrl();
      const previewUrl = URL.createObjectURL(file);
      avatarObjectUrlRef.current = previewUrl;
      setAvatarFile(file);
      setForm((prev) => (prev ? { ...prev, avatar: previewUrl } : prev));
      setErrorMsg(null);
      setSuccessMsg(null);
      e.target.value = '';
    },
    [revokeAvatarObjectUrl]
  );

  const handleRemoveAvatar = useCallback(() => {
    revokeAvatarObjectUrl();
    setAvatarFile(null);
    updateField('avatar', '');
  }, [revokeAvatarObjectUrl, updateField]);

  const handleCaptureGps = useCallback(async () => {
    if (locatingGps) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    setLocatingGps(true);
    try {
      const detected = await detectCurrentAddress();
      const nextLabel =
        detected.label ||
        formatLocationLabel({
          village: detected.village,
          district: detected.district,
          state: detected.state,
          country: detected.country,
          latitude: detected.latitude,
          longitude: detected.longitude,
        });
      const gpsLocation = {
        latitude: detected.latitude,
        longitude: detected.longitude,
        label: nextLabel,
        country: detected.country || undefined,
        state: detected.state || undefined,
        district: detected.district || undefined,
        village: detected.village || undefined,
        pincode: detected.pincode || undefined,
        source: 'gps' as const,
      };

      const matchedGpsState = matchLocationByName(statesList, detected.state);
      if (matchedGpsState) {
        setSelectedStateId(matchedGpsState.id);
      } else {
        setSelectedStateId(undefined);
      }
      setSelectedDistrictId(undefined);
      setCustomVillageMode(false);

      setForm((prev) =>
        prev
          ? {
              ...prev,
              country: 'India',
              state: matchedGpsState?.name || detected.state || prev.state,
              district: detected.district || prev.district,
              village: detected.village || prev.village,
              pincode: detected.pincode || prev.pincode,
              latitude: detected.latitude,
              longitude: detected.longitude,
            }
          : prev
      );

      if (syncWeatherOnSave) {
        dispatch(setWeatherLocation(gpsLocation));
      }

      if (!isDirtyRef.current) {
        const synced = await dispatch(syncProfileWithLocation(gpsLocation)).unwrap();
        setSuccessMsg(synced ? t('profile.savedSuccess') : t('auth.addressDetected'));
      } else {
        setSuccessMsg(t('auth.addressDetected'));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to detect your GPS location.'
      );
    } finally {
      setLocatingGps(false);
    }
  }, [dispatch, locatingGps, statesList, syncWeatherOnSave, t]);

  const handleDiscard = useCallback(() => {
    if (!user) return;
    revokeAvatarObjectUrl();
    setAvatarFile(null);
    setForm(buildInitialFormState(user));
    setSelectedStateId(user.stateId);
    setSelectedDistrictId(user.districtId);
    setCustomVillageMode(false);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [revokeAvatarObjectUrl, user]);

  const handleSave = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!user || !form || profileUpdating) return;

      const trimmedName = form.name.trim();
      if (trimmedName.length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }

      const countryIso = findCountryByName(form.country)?.iso || DEFAULT_COUNTRY_ISO;
      const normalizedMobile = normalizeFullPhone(form.mobile || user.phone, countryIso);
      if (!isValidE164Mobile(normalizedMobile)) {
        setErrorMsg('Please enter a valid mobile number with country code (e.g. +919876543210).');
        return;
      }

      const cleanedHolding = sanitizeFarmHoldingInput(form.farmHolding).trim();
      if (cleanedHolding) {
        const parsedHolding = Number(cleanedHolding);
        if (!Number.isFinite(parsedHolding) || parsedHolding <= 0) {
          setErrorMsg('Please enter a valid positive number for Farm Holding (Acres).');
          return;
        }
      }

      const isIndia = form.country.trim().toLowerCase() === 'india';
      const trimmedPin = sanitizeDigitsInput(form.pincode, 6);
      if (trimmedPin) {
        if (isIndia && !/^\d{6}$/.test(trimmedPin)) {
          setErrorMsg('Please enter a valid 6-digit Indian pincode.');
          return;
        }
        if (!isIndia && !/^[A-Za-z0-9\s-]{3,10}$/.test(trimmedPin)) {
          setErrorMsg('Please enter a valid postal code (3–10 characters).');
          return;
        }
      }

      const startChanged =
        form.cultivationStartDate.trim() !== (user.cultivationStartDate || '').trim();
      const dateErr = validateFromToDateRange({
        fromDate: form.cultivationStartDate.trim(),
        toDate: form.expectedHarvestDate.trim(),
        allowPastFrom: !startChanged,
        fromLabel: 'Cultivation Start Date',
        toLabel: 'Expected Harvest Date',
      });
      if (dateErr) {
        setErrorMsg(dateErr);
        return;
      }

      setErrorMsg(null);
      setSuccessMsg(null);

      const nextVillage = form.village.trim();
      const nextDistrict = form.district.trim();
      const nextState = form.state.trim();
      const nextCountry = form.country.trim() || 'India';

      const hasExplicitCoords =
        typeof form.latitude === 'number' &&
        Number.isFinite(form.latitude) &&
        typeof form.longitude === 'number' &&
        Number.isFinite(form.longitude);

      const persistedAvatar =
        user.avatar && !user.avatar.startsWith('blob:') ? user.avatar.trim() : '';
      const removePhoto = !avatarFile && !form.avatar.trim() && Boolean(persistedAvatar);
      const photoUploadKey = avatarFile ? registerPendingPhotoBlob(avatarFile) : null;

      const resolvedPayloadUserId =
        (user.rawId || user.id.replace(/^farmer-/, '')).trim() || undefined;

      const selectedStateObj =
        (selectedStateId ? statesList.find((s) => s.id === selectedStateId) : undefined) ||
        matchLocationByName(statesList, nextState);
      const selectedDistrictObj =
        (selectedDistrictId ? districtsList.find((d) => d.id === selectedDistrictId) : undefined) ||
        matchLocationByName(districtsList, nextDistrict);
      const selectedVillageObj = nextVillage
        ? villagesList.find((v) => v.name.toLowerCase() === nextVillage.toLowerCase())
        : undefined;

      const resolvedStateId = selectedStateObj?.id ?? selectedStateId;
      const numericFallbackStateCode =
        !selectedStateObj &&
        resolvedStateId &&
        user.stateId === resolvedStateId &&
        user.stateCode &&
        /^\d+$/.test(user.stateCode.trim()) &&
        Number(user.stateCode.trim()) > 0
          ? user.stateCode.trim()
          : undefined;
      const resolvedStateCode =
        typeof selectedStateObj?.lgd_code === 'number' &&
        Number.isInteger(selectedStateObj.lgd_code) &&
        selectedStateObj.lgd_code > 0
          ? String(selectedStateObj.lgd_code)
          : numericFallbackStateCode;

      const resolvedDistrictId = selectedDistrictObj?.id ?? selectedDistrictId;
      const numericFallbackDistrictCode =
        !selectedDistrictObj &&
        resolvedDistrictId &&
        user.districtId === resolvedDistrictId &&
        user.districtCode &&
        /^\d+$/.test(user.districtCode.trim()) &&
        Number(user.districtCode.trim()) > 0
          ? user.districtCode.trim()
          : undefined;
      const resolvedDistrictCode =
        typeof selectedDistrictObj?.lgd_code === 'number' &&
        Number.isInteger(selectedDistrictObj.lgd_code) &&
        selectedDistrictObj.lgd_code > 0
          ? String(selectedDistrictObj.lgd_code)
          : numericFallbackDistrictCode;
      const resolvedVillageId =
        selectedVillageObj?.id ??
        (nextVillage && user.village && nextVillage.toLowerCase() === user.village.toLowerCase()
          ? user.villageId
          : undefined);

      const resolvedCountryId = resolveCountryId(nextCountry);
      const nextCropId = Number(form.cropId) > 0 ? Number(form.cropId) : null;

      const apiPayload: UpdateProfileRequestPayload = {
        ...(resolvedPayloadUserId ? { userId: resolvedPayloadUserId } : {}),
        full_name: trimmedName,
        photo_url: !avatarFile && !removePhoto && persistedAvatar ? persistedAvatar : null,
        email: null,
        mobile: normalizedMobile,
        crop_id: nextCropId,
        farm_holding: cleanedHolding,
        country: nextCountry,
        ...(resolvedCountryId ? { country_id: resolvedCountryId } : {}),
        state: nextState,
        ...(resolvedStateId ? { state_id: resolvedStateId } : {}),
        ...(resolvedStateCode ? { state_code: resolvedStateCode } : {}),
        district: nextDistrict,
        ...(resolvedDistrictId ? { district_id: resolvedDistrictId } : {}),
        ...(resolvedDistrictCode ? { district_code: resolvedDistrictCode } : {}),
        ...(nextVillage ? { village: nextVillage } : {}),
        ...(resolvedVillageId ? { village_id: resolvedVillageId } : {}),
        pincode: trimmedPin,
        latitude: hasExplicitCoords ? form.latitude! : null,
        longitude: hasExplicitCoords ? form.longitude! : null,
        crop_variety: form.cropVariety.trim(),
        cultivation_start_date: form.cultivationStartDate.trim(),
        expected_harvest_date: form.expectedHarvestDate.trim(),
        farming_type: form.farmingType.trim(),
        irrigation_method: form.irrigationMethod.trim(),
        soil_type: form.soilType.trim(),
        sowing_method: form.sowingMethod.trim(),
        water_source: form.waterSource.trim(),
      };

      const selectedCropName =
        nextCropId !== null
          ? cropOptions.find((c) => c.id === nextCropId)?.label || user.primaryCrop
          : undefined;

      try {
        const result = await dispatch(
          saveUserProfile({
            apiPayload,
            photoUploadKey,
            removePhoto,
            localOverrides: {
              primaryCrop: selectedCropName,
              ...(resolvedCountryId ? { countryId: resolvedCountryId } : {}),
              ...(resolvedStateId ? { stateId: resolvedStateId } : {}),
              ...(resolvedStateCode ? { stateCode: resolvedStateCode } : {}),
              ...(resolvedDistrictId ? { districtId: resolvedDistrictId } : {}),
              ...(resolvedDistrictCode ? { districtCode: resolvedDistrictCode } : {}),
              ...(resolvedVillageId ? { villageId: resolvedVillageId } : {}),
            },
          })
        ).unwrap();

        revokeAvatarObjectUrl();
        setAvatarFile(null);
        isDirtyRef.current = false;
        setForm(buildInitialFormState(result.user));
        setSuccessMsg(result.message || t('profile.savedSuccess'));

        if (syncWeatherOnSave) {
          const rawUserId =
            (result.user.rawId || result.user.id.replace(/^farmer-/, '')).trim() || undefined;

          if (hasExplicitCoords && form.latitude !== undefined && form.longitude !== undefined) {
            const label = formatLocationLabel({
              village: nextVillage,
              district: nextDistrict,
              state: nextState,
              country: nextCountry,
              latitude: form.latitude,
              longitude: form.longitude,
            });
            dispatch(
              setWeatherLocation({
                latitude: form.latitude,
                longitude: form.longitude,
                label,
                country: nextCountry || undefined,
                countryId: resolvedCountryId,
                state: nextState || undefined,
                stateId: resolvedStateId,
                stateCode: resolvedStateCode,
                district: nextDistrict || undefined,
                districtId: resolvedDistrictId,
                districtCode: resolvedDistrictCode,
                village: nextVillage || undefined,
                villageId: resolvedVillageId,
                pincode: trimmedPin || undefined,
                source: 'profile',
              })
            );
            const nextStationId =
              (result.user.imdStationId || result.user.cityForecastStationCode || '').trim() ||
              undefined;
            dispatch(
              fetchWeatherBundle({
                userId: rawUserId,
                latitude: form.latitude,
                longitude: form.longitude,
                stationId: nextStationId,
                force: true,
              })
            );
          } else if (nextVillage || nextDistrict || nextState || trimmedPin) {
            const addressQuery = [nextVillage, nextDistrict, nextState, trimmedPin, nextCountry]
              .filter(Boolean)
              .join(', ');
            try {
              const resolved = await dispatch(
                resolveManualAddressCoords({
                  addressQuery,
                  state: nextState || undefined,
                  district: nextDistrict || undefined,
                  village: nextVillage || undefined,
                  pincode: trimmedPin || undefined,
                  country: nextCountry,
                })
              ).unwrap();

              if (resolved) {
                const nextStationId =
                  (result.user.imdStationId || result.user.cityForecastStationCode || '').trim() ||
                  undefined;
                dispatch(
                  setWeatherLocation({
                    ...resolved,
                    country: nextCountry || resolved.country,
                    countryId: resolvedCountryId,
                    state: nextState || resolved.state,
                    stateId: resolvedStateId,
                    stateCode: resolvedStateCode,
                    district: nextDistrict || resolved.district,
                    districtId: resolvedDistrictId,
                    districtCode: resolvedDistrictCode,
                    village: nextVillage || resolved.village,
                    villageId: resolvedVillageId,
                  })
                );
                dispatch(
                  fetchWeatherBundle({
                    userId: rawUserId,
                    latitude: resolved.latitude,
                    longitude: resolved.longitude,
                    stationId: nextStationId,
                    force: true,
                  })
                );
              }
            } catch {
              // Ignore skipped or transient geocoding errors; profile changes are already persisted
            }
          }
        }
      } catch (err) {
        setErrorMsg(
          typeof err === 'string' && err
            ? err
            : err instanceof Error && err.message
              ? err.message
              : 'Unable to update profile on the server.'
        );
      }
    },
    [
      avatarFile,
      cropOptions,
      dispatch,
      districtsList,
      form,
      profileUpdating,
      revokeAvatarObjectUrl,
      selectedDistrictId,
      selectedStateId,
      statesList,
      syncWeatherOnSave,
      t,
      user,
      villagesList,
    ]
  );

  if (!isAuthenticated || !user || !form) {
    return (
      <div className="max-w-xl mx-auto py-10 animate-in fade-in duration-300 space-y-4">
        <div>
          <button
            type="button"
            onClick={handleGoBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] text-xs font-semibold text-[#113e2e] transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
        </div>
        <div className="bg-white rounded-2xl border border-[#e5ebe7] p-8 text-center space-y-4">
          <div className="w-11 h-11 rounded-xl bg-[#f0f7f2] text-[#113e2e] mx-auto flex items-center justify-center">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-sm mx-auto">
            <h1 className="text-lg font-bold font-serif text-[#14382d]">
              {t('profile.signInRequired')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">{t('profile.signInRequiredSub')}</p>
          </div>
          <div className="pt-1 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => dispatch(openAuthModal())}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs sm:text-sm font-semibold transition cursor-pointer"
            >
              <LogIn className="w-4 h-4 text-[#e5b54f]" />
              <span>{t('auth.signIn')}</span>
            </button>
            <button
              type="button"
              onClick={handleGoBack}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 transition cursor-pointer"
            >
              Back
            </button>
          </div>
        </div>
      </div>
    );
  }

  const todayIso = getLocalTodayIso();
  const harvestMinDate =
    form.cultivationStartDate && form.cultivationStartDate > todayIso
      ? form.cultivationStartDate
      : todayIso;

  return (
    <div className="max-w-3xl mx-auto space-y-5 animate-in fade-in duration-300">
      {/* Calm Page Header with Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={handleGoBack}
            aria-label="Go back"
            className="mt-0.5 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] text-xs font-semibold text-[#113e2e] transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#175638]" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="text-2xl font-bold font-serif text-[#14382d]">{t('profile.title')}</h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{t('profile.subtitle')}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            isDirtyRef.current = false;
            dispatch(fetchUserProfile({ force: true }));
          }}
          disabled={profileLoading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] disabled:opacity-60 text-xs font-semibold text-[#113e2e] transition whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#175638] ${profileLoading ? 'animate-spin' : ''}`}
          />
          <span>{profileLoading ? 'Syncing...' : 'Refresh'}</span>
        </button>
      </div>

      {/* Single Clean Form Card */}
      <form
        onSubmit={handleSave}
        className="bg-white rounded-2xl border border-[#e2ece3] shadow-xs p-5 sm:p-7 space-y-6"
      >
        {/* Photo & Identity Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <img
                src={form.avatar || UserIcon}
                alt={form.name || user.name}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.currentTarget.src !== UserIcon) {
                    e.currentTarget.src = UserIcon;
                  }
                }}
                className="w-16 h-16 rounded-full object-cover bg-[#e7f2e8] border border-[#cde1d2]"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Upload profile photo"
                className="absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full bg-[#113e2e] hover:bg-[#0a291f] text-white flex items-center justify-center border-2 border-white transition cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="hidden"
              />
            </div>

            <div>
              <h2 className="text-base font-bold text-[#14382d]">{form.name || user.name}</h2>
              <p className="text-xs text-slate-500 tabular-nums notranslate" translate="no">
                {user.phone}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="px-3 py-1.5 rounded-lg border border-[#d5e7db] bg-[#f8faf7] hover:bg-[#edf5ee] text-xs font-semibold text-[#113e2e] transition cursor-pointer"
            >
              Change Photo
            </button>
            {form.avatar && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                aria-label="Remove custom photo"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        {/* Section 1: Basic Info */}
        <section className="space-y-4">
          <h3 className="text-sm font-bold text-[#14382d]">Personal Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="profile-name"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('auth.fullNameLabel')} *
              </label>
              <input
                id="profile-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                placeholder={t('auth.fullNamePlaceholder')}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('auth.mobileLabel')}
              </label>
              <input
                id="profile-phone"
                type="tel"
                inputMode="tel"
                maxLength={13}
                value={form.mobile}
                onChange={(e) =>
                  updateField('mobile', sanitizeMobileTelInput(e.target.value, 13))
                }
                placeholder="+919876543210"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="profile-crop"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('auth.cropLabel')}
              </label>
              <select
                id="profile-crop"
                value={form.cropId || ''}
                onChange={(e) => updateField('cropId', e.target.value ? Number(e.target.value) : 0)}
                disabled={cropsLoading && cropOptions.length === 0}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select primary crop</option>
                {cropOptions.map((crop) => (
                  <option key={crop.id} value={crop.id}>
                    {crop.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-farm-holding"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Farm Holding (Acres)
              </label>
              <div className="flex items-center rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus-within:bg-white focus-within:border-[#113e2e] overflow-hidden">
                <input
                  id="profile-farm-holding"
                  type="text"
                  inputMode="decimal"
                  maxLength={8}
                  value={form.farmHolding}
                  onChange={(e) =>
                    updateField('farmHolding', sanitizeFarmHoldingInput(e.target.value))
                  }
                  placeholder="e.g. 6.5"
                  className="w-full px-3.5 py-2.5 bg-transparent focus:outline-none text-xs sm:text-sm font-medium text-slate-900 tabular-nums"
                />
                <span className="px-3 py-2.5 text-xs font-semibold text-[#175638] bg-[#f0f7f2] border-l border-[#d5e7db] shrink-0">
                  Acres
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Section 1B: Crop & Cultivation Details */}
        <section className="pt-5 border-t border-slate-100 space-y-4">
          <h3 className="text-sm font-bold text-[#14382d]">Crop &amp; Cultivation Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="profile-crop-variety"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Crop Variety
              </label>
              <input
                id="profile-crop-variety"
                type="text"
                value={form.cropVariety}
                onChange={(e) => updateField('cropVariety', e.target.value)}
                placeholder="e.g. BPT 5204 / MTU 1010"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-cultivation-start"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Cultivation Start Date
              </label>
              <input
                id="profile-cultivation-start"
                type="date"
                min={todayIso}
                value={form.cultivationStartDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val && val < todayIso) {
                    setErrorMsg('Cultivation Start Date must be today or a future date.');
                    return;
                  }
                  setForm((prev) =>
                    prev
                      ? {
                          ...prev,
                          cultivationStartDate: val,
                          expectedHarvestDate:
                            val && prev.expectedHarvestDate && prev.expectedHarvestDate < val
                              ? val
                              : prev.expectedHarvestDate,
                        }
                      : prev
                  );
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="profile-expected-harvest"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Expected Harvest Date
              </label>
              <input
                id="profile-expected-harvest"
                type="date"
                min={harvestMinDate}
                value={form.expectedHarvestDate}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val && val < harvestMinDate) {
                    setErrorMsg(
                      form.cultivationStartDate && form.cultivationStartDate >= todayIso
                        ? 'Expected Harvest Date cannot be earlier than Cultivation Start Date.'
                        : 'Expected Harvest Date must be today or a future date.'
                    );
                    return;
                  }
                  updateField('expectedHarvestDate', val);
                }}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="profile-farming-type"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Farming Type
              </label>
              <select
                id="profile-farming-type"
                value={form.farmingType}
                onChange={(e) => updateField('farmingType', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select farming type</option>
                {form.farmingType &&
                  !FARMING_TYPE_OPTIONS.some((opt) => opt === form.farmingType) && (
                    <option value={form.farmingType}>{form.farmingType}</option>
                  )}
                {FARMING_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-irrigation-method"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Irrigation Method
              </label>
              <select
                id="profile-irrigation-method"
                value={form.irrigationMethod}
                onChange={(e) => updateField('irrigationMethod', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select irrigation method</option>
                {form.irrigationMethod &&
                  !IRRIGATION_METHOD_OPTIONS.some((opt) => opt === form.irrigationMethod) && (
                    <option value={form.irrigationMethod}>{form.irrigationMethod}</option>
                  )}
                {IRRIGATION_METHOD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-soil-type"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Soil Type
              </label>
              <select
                id="profile-soil-type"
                value={form.soilType}
                onChange={(e) => updateField('soilType', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select soil type</option>
                {form.soilType &&
                  !SOIL_TYPE_OPTIONS.some((opt) => opt === form.soilType) && (
                    <option value={form.soilType}>{form.soilType}</option>
                  )}
                {SOIL_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-sowing-method"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Sowing Method
              </label>
              <select
                id="profile-sowing-method"
                value={form.sowingMethod}
                onChange={(e) => updateField('sowingMethod', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select sowing method</option>
                {form.sowingMethod &&
                  !SOWING_METHOD_OPTIONS.some((opt) => opt === form.sowingMethod) && (
                    <option value={form.sowingMethod}>{form.sowingMethod}</option>
                  )}
                {SOWING_METHOD_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-water-source"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Water Source
              </label>
              <select
                id="profile-water-source"
                value={form.waterSource}
                onChange={(e) => updateField('waterSource', e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
              >
                <option value="">Select water source</option>
                {form.waterSource &&
                  !WATER_SOURCE_OPTIONS.some((opt) => opt === form.waterSource) && (
                    <option value={form.waterSource}>{form.waterSource}</option>
                  )}
                {WATER_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>

        {/* Section 2: Farm Location */}
        <section className="pt-5 border-t border-slate-100 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-[#14382d]">{t('auth.farmAddressLabel')}</h3>
              {typeof form.latitude === 'number' && typeof form.longitude === 'number' && (
                <p className="text-[11px] text-[#175638] mt-0.5">GPS location linked</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleCaptureGps}
              disabled={locatingGps}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#f0f7f2] hover:bg-[#e1efe6] text-xs font-semibold text-[#113e2e] transition disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              {locatingGps ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#175638]" />
              ) : (
                <MapPin className="w-3.5 h-3.5 text-[#175638]" />
              )}
              <span>
                {locatingGps ? t('auth.detectingAddress') : t('auth.useCurrentAddress')}
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label
                htmlFor="profile-country"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('auth.countryLabel')}
              </label>
              <select
                id="profile-country"
                value="India"
                disabled
                aria-disabled="true"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-slate-100 text-slate-600 cursor-not-allowed text-xs sm:text-sm font-medium"
              >
                {COUNTRY_OPTIONS.filter((c) => c.iso === DEFAULT_COUNTRY_ISO).map((c) => (
                  <option key={c.iso} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-state"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('auth.stateLabel')}
              </label>
              {isIndiaSelected && statesList.length > 0 ? (
                <select
                  id="profile-state"
                  value={selectedStateId ?? ''}
                  disabled={statesLoading}
                  onChange={(e) => {
                    const nextId = e.target.value ? Number(e.target.value) : undefined;
                    const found = statesList.find((s) => s.id === nextId);
                    setSelectedStateId(nextId);
                    setSelectedDistrictId(undefined);
                    setCustomVillageMode(false);
                    setForm((prev) =>
                      prev
                        ? {
                            ...prev,
                            state: found?.name || '',
                            district: '',
                            village: '',
                            latitude: undefined,
                            longitude: undefined,
                          }
                        : prev
                    );
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
                >
                  <option value="">
                    {statesLoading ? 'Loading states...' : 'Select state'}
                  </option>
                  {statesList.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id="profile-state"
                  type="text"
                  value={form.state}
                  onChange={(e) => updateField('state', e.target.value)}
                  placeholder={isIndiaSelected && statesLoading ? 'Loading states...' : 'Enter state'}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="profile-district"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('auth.districtLabel')}
              </label>
              {isIndiaSelected && (districtsList.length > 0 || Boolean(selectedStateId)) ? (
                <select
                  id="profile-district"
                  value={selectedDistrictId ?? ''}
                  disabled={!selectedStateId || districtsLoading}
                  onChange={(e) => {
                    const nextId = e.target.value ? Number(e.target.value) : undefined;
                    const found = districtsList.find((d) => d.id === nextId);
                    setSelectedDistrictId(nextId);
                    setCustomVillageMode(false);
                    setForm((prev) =>
                      prev
                        ? {
                            ...prev,
                            district: found?.name || '',
                            village: '',
                            latitude: undefined,
                            longitude: undefined,
                          }
                        : prev
                    );
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer disabled:opacity-60"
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
              ) : (
                <input
                  id="profile-district"
                  type="text"
                  value={form.district}
                  onChange={(e) => updateField('district', e.target.value)}
                  placeholder="Enter district"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                />
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label
                  htmlFor="profile-village"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {t('auth.villageLabel')}
                </label>
                {isIndiaSelected && villagesList.length > 0 && customVillageMode && (
                  <button
                    type="button"
                    onClick={() => setCustomVillageMode(false)}
                    className="text-[11px] font-semibold text-[#175638] hover:underline cursor-pointer"
                  >
                    Select from list
                  </button>
                )}
              </div>
              {isIndiaSelected && !customVillageMode && villagesList.length > 0 ? (
                <select
                  id="profile-village"
                  value={
                    villagesList.some(
                      (v) => v.name.toLowerCase() === form.village.trim().toLowerCase()
                    )
                      ? villagesList.find(
                          (v) => v.name.toLowerCase() === form.village.trim().toLowerCase()
                        )!.name
                      : form.village
                        ? '__custom_saved__'
                        : ''
                  }
                  disabled={!selectedDistrictId || villagesLoading}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__custom__') {
                      setCustomVillageMode(true);
                      return;
                    }
                    if (val === '__custom_saved__') return;
                    setForm((prev) =>
                      prev
                        ? {
                            ...prev,
                            village: val,
                            latitude: undefined,
                            longitude: undefined,
                          }
                        : prev
                    );
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer disabled:opacity-60"
                >
                  <option value="">
                    {villagesLoading ? 'Loading villages...' : 'Select village'}
                  </option>
                  {form.village &&
                    !villagesList.some(
                      (v) => v.name.toLowerCase() === form.village.trim().toLowerCase()
                    ) && (
                      <option value="__custom_saved__">{form.village}</option>
                    )}
                  {villagesList.map((v) => (
                    <option key={v.id} value={v.name}>
                      {v.name}
                    </option>
                  ))}
                  <option value="__custom__">Other (Enter manually)</option>
                </select>
              ) : (
                <input
                  id="profile-village"
                  type="text"
                  value={form.village}
                  onChange={(e) => updateField('village', e.target.value)}
                  placeholder={
                    villagesLoading ? 'Loading villages...' : 'Enter village / town'
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="profile-pincode"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {t('auth.pincodeLabel')}
              </label>
              <input
                id="profile-pincode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={form.pincode}
                onChange={(e) =>
                  updateField('pincode', sanitizeDigitsInput(e.target.value, 6))
                }
                placeholder={isIndiaSelected ? '6-digit pincode' : 'Postal code'}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 tabular-nums"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={syncWeatherOnSave}
              onChange={(e) => setSyncWeatherOnSave(e.target.checked)}
              className="w-4 h-4 rounded border-[#cbe1d2] text-[#113e2e] focus:ring-[#113e2e]"
            />
            <span>Sync weather forecast location when saving</span>
          </label>
        </section>

        {(errorMsg || profileError) && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-700"
          >
            {errorMsg || profileError}
          </div>
        )}

        {successMsg && !errorMsg && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-[#f0f7f2] border border-[#cbe1d2] text-xs font-medium text-[#113e2e] flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-[#175638] shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Action Footer */}
        <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
          {isDirty && (
            <button
              type="button"
              onClick={handleDiscard}
              disabled={profileUpdating}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('profile.discardChanges')}</span>
            </button>
          )}

          <button
            type="submit"
            disabled={profileUpdating}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
          >
            {profileUpdating ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4 text-[#e5b54f]" />
            )}
            <span>{profileUpdating ? 'Saving...' : t('profile.saveProfile')}</span>
          </button>
        </div>
      </form>
    </div>
  );
});
