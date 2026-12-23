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
  AddFarmPayload,
  LocationDistrictItem,
  LocationStateItem,
  LocationVillageItem,
  UpdateFarmPayload,
  UpdateProfileRequestPayload,
  UserProfile,
} from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import UserIcon from '../../../Assets/account.png';
import {
  sanitizeDigitsInput,
  sanitizeFarmHoldingInput,
  sanitizeMobileTelInput,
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
  addFarm,
  deleteFarm,
  fetchCropList,
  fetchFarmingDetails,
  fetchFarms,
  fetchUserProfile,
  openAuthModal,
  saveUserProfile,
  selectAuthUser,
  selectCropOptionsUi,
  selectFarmsUi,
  selectIsAuthenticated,
  selectProfileUi,
  syncProfileWithLocation,
  updateFarm,
} from '../store/authSlice';
import { ProfileFarmsSection } from '../components/ProfileFarmsSection';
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
  computeFarmAllocationSummary,
  formatHoldingNumericString,
  getExistingFarmerCrops,
  resolvePrimaryCropId,
} from '../utils/farmingSync';
import {
  fetchWeatherBundle,
  formatLocationLabel,
  resolveManualAddressCoords,
  selectWeatherLocation,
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
  country: string;
  state: string;
  district: string;
  village: string;
  pincode: string;
  avatar: string;
  latitude?: number;
  longitude?: number;
}

function buildInitialFormState(user: UserProfile): ProfileFormState {
  const existingCrops = getExistingFarmerCrops(user);
  const resolvedCropId = resolvePrimaryCropId(user, existingCrops);

  return {
    name: user.name || '',
    mobile: user.phone || '',
    cropId: resolvedCropId,
    farmHolding: sanitizeFarmHoldingInput(user.holding || ''),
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
  const {
    farms,
    farmsLoading,
    farmsLoaded,
    addingFarm,
    updatingFarmId,
    deletingFarmId,
    farmsError,
  } = useAppSelector(selectFarmsUi);
  const { profileLoading, profileLoaded, profileUpdating, profileError } =
    useAppSelector(selectProfileUi);
  const weatherLocation = useAppSelector(selectWeatherLocation);

  const handleAddFarm = useCallback(
    (payload: AddFarmPayload) => dispatch(addFarm(payload)).unwrap(),
    [dispatch]
  );

  const handleUpdateFarm = useCallback(
    (payload: UpdateFarmPayload) => dispatch(updateFarm(payload)).unwrap(),
    [dispatch]
  );

  const handleDeleteFarm = useCallback(
    (farmId: number) => dispatch(deleteFarm(farmId)).unwrap(),
    [dispatch]
  );

  const handleRefreshFarms = useCallback(() => {
    dispatch(fetchFarms({ force: true }));
  }, [dispatch]);

  const defaultFarmerLocation = useMemo(
    () => ({
      stateId: user?.stateId,
      stateName: user?.state,
      districtId: user?.districtId,
      districtName: user?.district,
      villageId: user?.villageId,
      villageName: user?.village,
      pincode: user?.pincode,
    }),
    [
      user?.district,
      user?.districtId,
      user?.pincode,
      user?.state,
      user?.stateId,
      user?.village,
      user?.villageId,
    ]
  );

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
  const lastSyncedLocKeyRef = useRef<string>('');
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
  const [pincodeTriggered, setPincodeTriggered] = useState(false);
  const villagesFetchKeyRef = useRef<string>('');
  const statesListRef = useRef<LocationStateItem[]>([]);
  statesListRef.current = statesList;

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
    if (isAuthenticated && !farmsLoaded && !farmsLoading && !farmsError) {
      dispatch(fetchFarms());
    }
  }, [dispatch, isAuthenticated, farmsLoaded, farmsLoading, farmsError]);

  useEffect(() => {
    if (!user) {
      prevUserIdRef.current = null;
      lastSyncedLocKeyRef.current = '';
      revokeAvatarObjectUrl();
      setAvatarFile(null);
      setForm(null);
      setSelectedStateId(undefined);
      setSelectedDistrictId(undefined);
      return;
    }

    const useHeaderLoc =
      weatherLocation.source === 'manual' || weatherLocation.source === 'gps';
    const syncedState = (useHeaderLoc ? weatherLocation.state : user.state) || '';
    const syncedDistrict = (useHeaderLoc ? weatherLocation.district : user.district) || '';
    const syncedVillage = (useHeaderLoc ? weatherLocation.village : user.village) || '';
    const syncedPincode = (useHeaderLoc ? weatherLocation.pincode : user.pincode) || '';
    const syncedStateId = useHeaderLoc ? weatherLocation.stateId ?? user.stateId : user.stateId;
    const syncedDistrictId = useHeaderLoc
      ? weatherLocation.districtId ?? user.districtId
      : user.districtId;
    const syncedLat = useHeaderLoc ? weatherLocation.latitude : user.latitude;
    const syncedLng = useHeaderLoc ? weatherLocation.longitude : user.longitude;

    const nextLocKey = [
      syncedState,
      syncedDistrict,
      syncedVillage,
      syncedPincode,
      syncedStateId ?? '',
      syncedDistrictId ?? '',
      typeof syncedLat === 'number' ? syncedLat.toFixed(4) : '',
      typeof syncedLng === 'number' ? syncedLng.toFixed(4) : '',
    ].join('|');

    const switchedUser = prevUserIdRef.current !== user.id;
    const locationChangedExternally =
      lastSyncedLocKeyRef.current !== '' && lastSyncedLocKeyRef.current !== nextLocKey;
    prevUserIdRef.current = user.id;
    lastSyncedLocKeyRef.current = nextLocKey;

    if (switchedUser || !isDirtyRef.current) {
      revokeAvatarObjectUrl();
      setAvatarFile(null);
      const nextForm = buildInitialFormState(user);
      if (useHeaderLoc && (syncedVillage || syncedDistrict || syncedState)) {
        nextForm.state = syncedState;
        nextForm.district = syncedDistrict;
        nextForm.village = syncedVillage;
        nextForm.pincode = syncedPincode;
        nextForm.latitude = syncedLat;
        nextForm.longitude = syncedLng;
      }
      setForm(nextForm);
      setSelectedStateId(syncedStateId);
      setSelectedDistrictId(syncedDistrictId);
      setCustomVillageMode(false);
      setErrorMsg(null);
    } else if (locationChangedExternally) {
      setForm((prev) =>
        prev
          ? {
              ...prev,
              state: syncedState,
              district: syncedDistrict,
              village: syncedVillage,
              pincode: syncedPincode,
              latitude: syncedLat,
              longitude: syncedLng,
            }
          : prev
      );
      setSelectedStateId(syncedStateId);
      setSelectedDistrictId(syncedDistrictId);
      setCustomVillageMode(false);
    }
  }, [
    user,
    weatherLocation.source,
    weatherLocation.state,
    weatherLocation.stateId,
    weatherLocation.district,
    weatherLocation.districtId,
    weatherLocation.village,
    weatherLocation.pincode,
    weatherLocation.latitude,
    weatherLocation.longitude,
    revokeAvatarObjectUrl,
  ]);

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

  const validVillagePincode = useMemo(() => {
    const pin = (form?.pincode || '').trim();
    return isIndiaSelected && /^\d{6}$/.test(pin) ? pin : undefined;
  }, [form?.pincode, isIndiaSelected]);

  // Fetch live Villages when districtId or 6-digit pincode changes; auto-fill state & district on pincode lookup
  useEffect(() => {
    if (!isIndiaSelected || (!selectedDistrictId && !validVillagePincode)) {
      villagesFetchKeyRef.current = '';
      setVillagesList([]);
      return;
    }

    const lookupByPincodeOnly =
      Boolean(validVillagePincode) && (pincodeTriggered || !selectedDistrictId);
    const fetchKey = lookupByPincodeOnly
      ? `pin:${validVillagePincode}`
      : `dist:${selectedDistrictId || ''}|pin:${validVillagePincode || ''}`;

    if (!pincodeTriggered && villagesFetchKeyRef.current === fetchKey) {
      return;
    }

    const controller = new AbortController();
    setVillagesLoading(true);
    fetchVillageListApi(
      lookupByPincodeOnly
        ? { pincode: validVillagePincode }
        : {
            stateId: selectedStateId,
            districtId: selectedDistrictId,
            pincode: validVillagePincode,
          },
      controller.signal
    )
      .then((list) => {
        if (controller.signal.aborted) return;
        setVillagesList(list);

        if (lookupByPincodeOnly && list.length > 0) {
          const first =
            list.find(
              (v) => v.state_id || v.state_name || v.district_id || v.district_name
            ) || list[0];
          const currentStates = statesListRef.current;
          const matchedState =
            (first.state_id && first.state_id > 0
              ? currentStates.find((s) => s.id === first.state_id)
              : undefined) || matchLocationByName(currentStates, first.state_name || undefined);
          const nextStateId =
            matchedState?.id ??
            (first.state_id && first.state_id > 0 ? first.state_id : undefined);
          const nextStateName = matchedState?.name || first.state_name || '';
          const nextDistrictId =
            first.district_id && first.district_id > 0 ? first.district_id : undefined;
          const nextDistrictName = first.district_name || '';

          villagesFetchKeyRef.current = `dist:${nextDistrictId || selectedDistrictId || ''}|pin:${validVillagePincode || ''}`;

          if (nextStateId) setSelectedStateId(nextStateId);
          if (nextDistrictId) setSelectedDistrictId(nextDistrictId);
          setCustomVillageMode(false);

          setForm((prev) => {
            if (!prev) return prev;
            const keepsCurrentVillage =
              prev.village.trim() &&
              list.some((v) => v.name.toLowerCase() === prev.village.trim().toLowerCase());
            return {
              ...prev,
              ...(nextStateName ? { state: nextStateName } : {}),
              ...(nextDistrictName ? { district: nextDistrictName } : {}),
              village: keepsCurrentVillage
                ? prev.village
                : list.length === 1
                  ? list[0].name
                  : '',
              latitude: undefined,
              longitude: undefined,
            };
          });
        } else {
          villagesFetchKeyRef.current = fetchKey;
        }

        if (pincodeTriggered) {
          setPincodeTriggered(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          villagesFetchKeyRef.current = fetchKey;
          setVillagesList([]);
          if (pincodeTriggered) {
            setPincodeTriggered(false);
          }
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setVillagesLoading(false);
      });
    return () => controller.abort();
  }, [isIndiaSelected, pincodeTriggered, selectedStateId, selectedDistrictId, validVillagePincode]);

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

  const existingCropOptions = useMemo(
    () => getExistingFarmerCrops(user, cropOptions),
    [cropOptions, user]
  );

  const primaryCropDropdownOptions = useMemo(
    () => (existingCropOptions.length > 0 ? existingCropOptions : cropOptions),
    [cropOptions, existingCropOptions]
  );

  const farmAllocation = useMemo(
    () => computeFarmAllocationSummary(form?.farmHolding ?? user?.holding, farms),
    [farms, form?.farmHolding, user?.holding]
  );

  const isDirty = useMemo(() => {
    if (!user || !form) return false;
    if (avatarFile !== null) return true;
    const base = buildInitialFormState(user);
    return (
      form.name !== base.name ||
      form.mobile !== base.mobile ||
      form.cropId !== base.cropId ||
      form.farmHolding !== base.farmHolding ||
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

  const handlePrimaryCropChange = useCallback(
    (nextCropId: number) => {
      updateField('cropId', nextCropId);
    },
    [updateField]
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
      if (!trimmedName) {
        setErrorMsg('Full name is required.');
        return;
      }
      if (trimmedName.length < 2) {
        setErrorMsg('Please enter your full name (at least 2 characters).');
        return;
      }

      const trimmedMobile = form.mobile.trim();
      if (!trimmedMobile) {
        setErrorMsg('Mobile number is required.');
        return;
      }
      const countryIso = findCountryByName(form.country)?.iso || DEFAULT_COUNTRY_ISO;
      const normalizedMobile = normalizeFullPhone(trimmedMobile, countryIso);
      if (!isValidE164Mobile(normalizedMobile)) {
        setErrorMsg('Please enter a valid mobile number with country code (e.g. +919876543210).');
        return;
      }

      const cleanedHolding = sanitizeFarmHoldingInput(form.farmHolding).trim();
      const parsedHolding = cleanedHolding ? Number(cleanedHolding) : 0;
      if (cleanedHolding && (!Number.isFinite(parsedHolding) || parsedHolding <= 0)) {
        setErrorMsg('Please enter a valid positive number for Total Farm Holding (Acres).');
        return;
      }
      if (
        farmAllocation.allocatedFarmsHolding > 0 &&
        parsedHolding + 0.009 < farmAllocation.allocatedFarmsHolding
      ) {
        setErrorMsg(
          `Total Farm Holding cannot be less than ${formatHoldingNumericString(farmAllocation.allocatedFarmsHolding) || farmAllocation.allocatedFarmsHolding} acres already allocated across your farms.`
        );
        return;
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
              holding: cleanedHolding,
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

        const savedLabel = formatLocationLabel({
          village: nextVillage,
          district: nextDistrict,
          state: nextState,
          country: nextCountry,
          ...(hasExplicitCoords ? { latitude: form.latitude, longitude: form.longitude } : {}),
        });

        if (nextVillage || nextDistrict || nextState || trimmedPin) {
          const rawUserId =
            (result.user.rawId || result.user.id.replace(/^farmer-/, '')).trim() || undefined;

          if (hasExplicitCoords && form.latitude !== undefined && form.longitude !== undefined) {
            dispatch(
              setWeatherLocation({
                latitude: form.latitude,
                longitude: form.longitude,
                label: savedLabel,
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
            if (syncWeatherOnSave) {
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
            }
          } else {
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
                    label: savedLabel,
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
                    pincode: trimmedPin || resolved.pincode,
                    source: 'profile',
                  })
                );
                if (syncWeatherOnSave) {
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
              }
            } catch {
              // Profile location label is already synced by saveUserProfile.fulfilled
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
      farmAllocation.allocatedFarmsHolding,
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
      <div className="max-w-lg mx-auto py-6 animate-in fade-in duration-300 space-y-3">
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
        <div className="bg-white rounded-2xl border border-[#e5ebe7] p-6 text-center space-y-3">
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

  return (
    <div className="w-full space-y-4 animate-in fade-in duration-300">
      {/* Calm Page Header with Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <button
            type="button"
            onClick={handleGoBack}
            aria-label="Go back"
            className="mt-0.5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] text-xs font-semibold text-[#113e2e] transition whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#175638]" />
            <span>Back</span>
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold font-serif text-[#14382d]">{t('profile.title')}</h1>
            <p className="text-xs text-slate-500 mt-0.5">{t('profile.subtitle')}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            isDirtyRef.current = false;
            dispatch(fetchUserProfile({ force: true }));
            dispatch(fetchFarms({ force: true }));
            dispatch(fetchFarmingDetails({ force: true }));
          }}
          disabled={profileLoading || farmsLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#d5e7db] bg-white hover:bg-[#f0f7f2] disabled:opacity-60 text-xs font-semibold text-[#113e2e] transition whitespace-nowrap shrink-0 cursor-pointer"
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
        className="bg-white rounded-2xl border border-[#e2ece3] shadow-xs p-4 sm:p-5 space-y-4"
      >
        {/* Photo & Identity Row */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
          <div className="flex items-center gap-3">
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
        <section className="space-y-3">
          <h3 className="text-sm font-bold text-[#14382d]">Personal Details</h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label
                htmlFor="profile-name"
                className="block text-xs font-semibold text-slate-700 mb-1"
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
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor="profile-phone"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {t('auth.mobileLabel')} *
              </label>
              <input
                id="profile-phone"
                type="tel"
                inputMode="tel"
                required
                maxLength={13}
                value={form.mobile}
                onChange={(e) =>
                  updateField('mobile', sanitizeMobileTelInput(e.target.value, 13))
                }
                placeholder="+919876543210"
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label
                htmlFor="profile-crop"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {t('auth.cropLabel')}
              </label>
              <select
                id="profile-crop"
                value={form.cropId || ''}
                onChange={(e) =>
                  handlePrimaryCropChange(e.target.value ? Number(e.target.value) : 0)
                }
                disabled={cropsLoading && primaryCropDropdownOptions.length === 0}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
              >
                {existingCropOptions.length === 0 && (
                  <option value="">Select primary crop</option>
                )}
                {primaryCropDropdownOptions.map((crop) => {
                  const holdingAcres = 'holdingAcres' in crop ? crop.holdingAcres : 0;
                  return (
                    <option key={crop.id} value={crop.id}>
                      {holdingAcres > 0
                        ? `${crop.label} (${formatHoldingNumericString(holdingAcres)} ac)`
                        : crop.label}
                    </option>
                  );
                })}
              </select>
              {existingCropOptions.length === 1 ? (
                <p className="text-[11px] text-slate-500 mt-1">
                  Auto-selected from your registered crop
                </p>
              ) : existingCropOptions.length > 1 ? (
                <p className="text-[11px] text-slate-500 mt-1">
                  Selected from your {existingCropOptions.length} existing crops
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="profile-farm-holding"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Total Farm Holding (Acres)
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
                  placeholder="e.g. 20"
                  className="w-full px-3 py-2 bg-transparent text-xs sm:text-sm font-medium text-slate-900 focus:outline-none tabular-nums"
                />
                <span className="px-2.5 py-2 text-xs font-semibold text-slate-600 bg-[#edf5ee] border-l border-[#d5e7db] shrink-0">
                  Acres
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                {farms.length > 0
                  ? `${formatHoldingNumericString(farmAllocation.allocatedFarmsHolding) || '0'} ac allocated across ${farms.length} ${farms.length === 1 ? 'farm' : 'farms'} · ${formatHoldingNumericString(farmAllocation.remainingForNewFarm) || '0'} ac available`
                  : 'Total farm land you own (distributed across farms below)'}
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: Farmer Address (Common Location) */}
        <section className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm font-bold text-[#14382d]">Farmer Address</h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Common farmer address (crops in My Crops can specify individual field locations)
              </p>
              {typeof form.latitude === 'number' && typeof form.longitude === 'number' && (
                <p className="text-[11px] text-[#175638] mt-0.5">GPS location linked</p>
              )}
            </div>
            <button
              type="button"
              onClick={handleCaptureGps}
              disabled={locatingGps}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#f0f7f2] hover:bg-[#e1efe6] text-xs font-semibold text-[#113e2e] transition disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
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

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
            <div>
              <label
                htmlFor="profile-country"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {t('auth.countryLabel')}
              </label>
              <select
                id="profile-country"
                value="India"
                disabled
                aria-disabled="true"
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-slate-100 text-slate-600 cursor-not-allowed text-xs sm:text-sm font-medium"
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
                className="block text-xs font-semibold text-slate-700 mb-1"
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
                    setPincodeTriggered(false);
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
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer"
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
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setPincodeTriggered(false);
                    setForm((prev) =>
                      prev
                        ? { ...prev, state: nextVal, latitude: undefined, longitude: undefined }
                        : prev
                    );
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  placeholder={isIndiaSelected && statesLoading ? 'Loading states...' : 'Enter state'}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="profile-district"
                className="block text-xs font-semibold text-slate-700 mb-1"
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
                    setPincodeTriggered(false);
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
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer disabled:opacity-60"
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
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setPincodeTriggered(false);
                    setForm((prev) =>
                      prev
                        ? { ...prev, district: nextVal, latitude: undefined, longitude: undefined }
                        : prev
                    );
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  placeholder="Enter district"
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                />
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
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
                  disabled={(!selectedDistrictId && !validVillagePincode) || villagesLoading}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === '__custom__') {
                      setCustomVillageMode(true);
                      return;
                    }
                    if (val === '__custom_saved__') return;
                    const matchedVillage = villagesList.find((v) => v.name === val);
                    setForm((prev) =>
                      prev
                        ? {
                            ...prev,
                            village: val,
                            pincode:
                              !prev.pincode.trim() &&
                              matchedVillage?.pincode &&
                              /^\d{6}$/.test(matchedVillage.pincode)
                                ? matchedVillage.pincode
                                : prev.pincode,
                            latitude: undefined,
                            longitude: undefined,
                          }
                        : prev
                    );
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 cursor-pointer disabled:opacity-60"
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
                      {v.subdistrict_name ? `${v.name} (${v.subdistrict_name})` : v.name}
                    </option>
                  ))}
                  <option value="__custom__">Other (Enter manually)</option>
                </select>
              ) : (
                <input
                  id="profile-village"
                  type="text"
                  value={form.village}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setForm((prev) =>
                      prev
                        ? { ...prev, village: nextVal, latitude: undefined, longitude: undefined }
                        : prev
                    );
                    setErrorMsg(null);
                    setSuccessMsg(null);
                  }}
                  placeholder={
                    villagesLoading ? 'Loading villages...' : 'Enter village / town'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                />
              )}
            </div>

            <div>
              <label
                htmlFor="profile-pincode"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {t('auth.pincodeLabel')}
              </label>
              <input
                id="profile-pincode"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={form.pincode}
                onChange={(e) => {
                  const nextPin = sanitizeDigitsInput(e.target.value, 6);
                  setForm((prev) =>
                    prev
                      ? {
                          ...prev,
                          pincode: nextPin,
                          ...(nextPin.length === 6 && nextPin !== prev.pincode
                            ? { latitude: undefined, longitude: undefined }
                            : {}),
                        }
                      : prev
                  );
                  if (/^\d{6}$/.test(nextPin)) {
                    setPincodeTriggered(true);
                  } else {
                    setPincodeTriggered(false);
                  }
                  setErrorMsg(null);
                  setSuccessMsg(null);
                }}
                placeholder={isIndiaSelected ? '6-digit pincode' : 'Postal code'}
                className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#f8faf7] focus:bg-white focus:border-[#113e2e] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 tabular-nums"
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
        <div className="pt-3.5 border-t border-slate-100 flex items-center justify-end gap-2.5">
          {isDirty && (
            <button
              type="button"
              onClick={handleDiscard}
              disabled={profileUpdating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t('profile.discardChanges')}</span>
            </button>
          )}

          <button
            type="submit"
            disabled={profileUpdating}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] disabled:opacity-60 text-white text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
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

      {/* Registered Farms (GET /api/crop/farmList, POST /addFarm, PUT /updateFarm, DELETE /deleteFarm) */}
      <ProfileFarmsSection
        farms={farms}
        farmingDetails={user.farmingDetails}
        farmsLoading={farmsLoading}
        addingFarm={addingFarm}
        updatingFarmId={updatingFarmId}
        deletingFarmId={deletingFarmId}
        farmsError={farmsError}
        savedProfileHolding={user.holding || ''}
        draftProfileHolding={form.farmHolding}
        defaultFarmerLocation={defaultFarmerLocation}
        onAddFarm={handleAddFarm}
        onUpdateFarm={handleUpdateFarm}
        onDeleteFarm={handleDeleteFarm}
        onRefreshFarms={handleRefreshFarms}
      />
    </div>
  );
});
