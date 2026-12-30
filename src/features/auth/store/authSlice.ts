/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { createAsyncThunk, createSelector, createSlice, PayloadAction } from '@reduxjs/toolkit';
import {
  AddFarmingDetailPayload,
  AddFarmPayload,
  CropOptionItem,
  FarmingDetailRecord,
  FarmRecord,
  RegisterRequestPayload,
  UpdateFarmingDetailPayload,
  UpdateFarmPayload,
  UpdateProfileRequestPayload,
  UserProfile,
  WeatherLocation,
} from '../../../shared/types';
import {
  AUTH_API_BASE_URL,
  AUTH_ENDPOINTS,
  AUTH_REQUEST_HEADERS,
  DEFAULT_COUNTRY_ISO,
  consumePendingPhotoBlob,
  extractJwtToken,
  findCountryByDialCode,
  findCountryByName,
  formatPhoneForDisplay,
  isValidE164Mobile,
  mapApiUserToProfile,
  normalizeFarmRecord,
  normalizeFarmingDetailRecord,
  normalizeFarmingDetailsList,
  normalizeFarmsList,
  normalizeFullPhone,
  releasePendingPhotoBlob,
  resolveCountryId,
  resolveNumericUserId,
} from '../services/authApi';
import {
  clearAuthStorage,
  decodeJwtPayload,
  getAuthHeaders,
  getStoredJwt,
  getStoredUser,
  saveAuthStorage,
} from '../utils/jwt';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  fetchVillageListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import { BACKEND_ORIGIN, apiFetch } from '../../../shared/config/api';
import { combineHoldingParts, splitHoldingParts } from '../utils/farmingSync';

export type AuthStep = 'mobile' | 'register' | 'otp';
export type OtpOrigin = 'login' | 'register';

export interface AuthState {
  user: UserProfile | null;
  token: string | null;
  isAuthenticated: boolean;
  isAuthModalOpen: boolean;
  authStep: AuthStep;
  otpOrigin: OtpOrigin;
  pendingPhone: string; // Canonical E.164 format e.g. +919553737309
  pendingCountryIso: string; // e.g. 'IN' default
  pendingRegisterData: RegisterRequestPayload | null;
  sendingOtp: boolean;
  registering: boolean;
  verifyingOtp: boolean;
  statusMessage: string | null;
  error: string | null;
  lastOtpMobile: string | null;
  lastOtpSentAt: number;
  lastFailedVerifyKey: string | null;
  crops: CropOptionItem[];
  cropsLoading: boolean;
  cropsLoaded: boolean;
  cropsError: string | null;
  farms: FarmRecord[];
  farmsLoading: boolean;
  farmsLoaded: boolean;
  addingFarm: boolean;
  updatingFarmId: number | null;
  deletingFarmId: number | null;
  farmsError: string | null;
  farmingDetailsLoading: boolean;
  farmingDetailsLoaded: boolean;
  farmingDetailsError: string | null;
  profileLoading: boolean;
  profileLoaded: boolean;
  profileUpdating: boolean;
  addingFarmingDetail: boolean;
  updatingFarmingDetailId: number | null;
  deletingFarmingDetailId: number | null;
  locationSyncing: boolean;
  profileError: string | null;
  lastProfileUserId: string | null;
}

const OTP_RESEND_COOLDOWN_MS = 25_000;

const initialToken = getStoredJwt();
const initialUser = initialToken ? getStoredUser() : null;

if (initialToken && !initialUser) {
  clearAuthStorage();
}

const initialState: AuthState = {
  user: initialUser,
  token: initialUser ? initialToken : null,
  isAuthenticated: Boolean(initialToken && initialUser),
  isAuthModalOpen: false,
  authStep: 'mobile',
  otpOrigin: 'login',
  pendingPhone: '',
  pendingCountryIso: DEFAULT_COUNTRY_ISO,
  pendingRegisterData: null,
  sendingOtp: false,
  registering: false,
  verifyingOtp: false,
  statusMessage: null,
  error: null,
  lastOtpMobile: null,
  lastOtpSentAt: 0,
  lastFailedVerifyKey: null,
  crops: [],
  cropsLoading: false,
  cropsLoaded: false,
  cropsError: null,
  farms: [],
  farmsLoading: false,
  farmsLoaded: false,
  addingFarm: false,
  updatingFarmId: null,
  deletingFarmId: null,
  farmsError: null,
  farmingDetailsLoading: false,
  farmingDetailsLoaded: false,
  farmingDetailsError: null,
  profileLoading: false,
  profileLoaded: false,
  profileUpdating: false,
  addingFarmingDetail: false,
  updatingFarmingDetailId: null,
  deletingFarmingDetailId: null,
  locationSyncing: false,
  profileError: null,
  lastProfileUserId: null,
};

function formatNetworkError(err: unknown, fallback: string): string {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return 'Request cancelled.';
  }
  if (err instanceof TypeError) {
    return `Unable to reach auth server (${AUTH_API_BASE_URL || BACKEND_ORIGIN}). Verify the API server is running and CORS is enabled.`;
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

function extractApiErrorMessage(data: any, fallback: string): string {
  if (data && typeof data === 'object') {
    if (typeof data.message === 'string' && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data.error === 'string' && data.error.trim()) {
      return data.error.trim();
    }
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      const parts = data.errors
        .map((item: any) =>
          typeof item === 'string'
            ? item.trim()
            : typeof item?.message === 'string'
              ? item.message.trim()
              : typeof item?.msg === 'string'
                ? item.msg.trim()
                : ''
        )
        .filter(Boolean);
      if (parts.length > 0) {
        return parts.join('; ');
      }
    }
    if (typeof data.data?.message === 'string' && data.data.message.trim()) {
      return data.data.message.trim();
    }
  }
  return fallback;
}

type SendOtpResult =
  | {
      outcome: 'otp_sent';
      mobile: string;
      countryIso: string;
      message: string;
      reusedRecentOtp: boolean;
    }
  | {
      outcome: 'needs_registration';
      mobile: string;
      countryIso: string;
      message: string;
    };

/**
 * Checks whether mobile number (with country code, e.g. +919553737309) is registered via POST /api/auth/send-otp.
 * - Registered & active user -> receives OTP and advances directly to OTP step.
 * - Unregistered (404) or unverified (403) user -> routes cleanly to registration step.
 */
export const sendOtp = createAsyncThunk<
  SendOtpResult,
  { mobile: string; countryIso?: string; force?: boolean },
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/sendOtp',
  async ({ mobile, countryIso, force }, { getState, rejectWithValue, signal }) => {
    const iso =
      countryIso ||
      (mobile.trim().startsWith('+')
        ? findCountryByDialCode(mobile, getState().auth.pendingCountryIso).iso
        : getState().auth.pendingCountryIso || DEFAULT_COUNTRY_ISO);
    const fullPhone = normalizeFullPhone(mobile, iso);
    const { lastOtpMobile, lastOtpSentAt } = getState().auth;

    // Prevent redundant SMS API calls if an OTP was just dispatched for the same E.164 number
    if (
      !force &&
      lastOtpMobile === fullPhone &&
      Date.now() - lastOtpSentAt < OTP_RESEND_COOLDOWN_MS
    ) {
      return {
        outcome: 'otp_sent',
        mobile: fullPhone,
        countryIso: iso,
        message: 'A verification code was recently sent to this number. Enter it below.',
        reusedRecentOtp: true,
      };
    }

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.SEND_OTP}`,
        {
          method: 'POST',
          headers: AUTH_REQUEST_HEADERS,
          body: JSON.stringify({ mobile: fullPhone }),
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = typeof data?.message === 'string' ? data.message : '';
      const statusCode = data?.statusCode ?? response.status;
      const responseMobile =
        typeof data?.data?.mobile === 'string'
          ? normalizeFullPhone(data.data.mobile, iso)
          : fullPhone;

      // Unregistered user (404) or incomplete/unverified registration (403) -> Register step
      if (
        statusCode === 404 ||
        statusCode === 403 ||
        /not registered|register first|not verified|complete registration/i.test(serverMsg)
      ) {
        return {
          outcome: 'needs_registration',
          mobile: responseMobile,
          countryIso: iso,
          message:
            serverMsg ||
            'Mobile number is not registered yet. Please complete registration below.',
        };
      }

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to send OTP. Please verify your number.');
      }

      return {
        outcome: 'otp_sent',
        mobile: responseMobile,
        countryIso: iso,
        message: serverMsg || 'Verification OTP sent to your mobile number.',
        reusedRecentOtp: false,
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to send OTP.'));
    }
  },
  {
    condition: ({ mobile, countryIso, force }, { getState }) => {
      const { auth } = getState();
      if (auth.sendingOtp || auth.registering || auth.verifyingOtp) return false;
      const iso =
        countryIso ||
        (mobile.trim().startsWith('+')
          ? findCountryByDialCode(mobile, auth.pendingCountryIso).iso
          : auth.pendingCountryIso || DEFAULT_COUNTRY_ISO);
      const fullPhone = normalizeFullPhone(mobile, iso);
      if (!isValidE164Mobile(fullPhone)) return false;
      if (
        !force &&
        auth.authStep === 'otp' &&
        auth.lastOtpMobile === fullPhone &&
        Date.now() - auth.lastOtpSentAt < OTP_RESEND_COOLDOWN_MS
      ) {
        return false;
      }
      return true;
    },
  }
);

type RegisterResult =
  | {
      outcome: 'otp_required';
      mobile: string;
      countryIso: string;
      registerData: RegisterRequestPayload;
      message: string;
    }
  | {
      outcome: 'already_registered';
      mobile: string;
      countryIso: string;
      message: string;
    }
  | {
      outcome: 'authenticated';
      token: string;
      user: UserProfile;
    };

/**
 * Fetches active crops from GET /api/crop/cropList once and caches them in Redux.
 */
export const fetchCropList = createAsyncThunk<
  CropOptionItem[],
  { force?: boolean } | void,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/fetchCropList',
  async (_arg, { rejectWithValue, signal }) => {
    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.CROP_LIST}`,
        {
          method: 'GET',
          headers: { accept: '*/*' },
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = typeof data?.message === 'string' ? data.message : '';

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to load crop list.');
      }

      const rawList = Array.isArray(data?.data) ? data.data : [];
      const normalized: CropOptionItem[] = rawList
        .filter(
          (item: any) =>
            item &&
            typeof item.id !== 'undefined' &&
            typeof item.name === 'string' &&
            item.name.trim().length > 0 &&
            (item.crop_status === undefined || Number(item.crop_status) === 1)
        )
        .map((item: any) => ({
          id: Number(item.id),
          label: String(item.name).trim(),
          slug: typeof item.slug === 'string' ? item.slug : undefined,
          category: typeof item.category === 'string' ? item.category : null,
          season: typeof item.season === 'string' ? item.season : null,
          sourceName: typeof item.source_name === 'string' ? item.source_name : null,
        }));

      if (normalized.length === 0) {
        return rejectWithValue('No crops returned from server.');
      }

      return normalized;
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to load crop list.'));
    }
  },
  {
    condition: (arg, { getState }) => {
      const { auth } = getState();
      if (auth.cropsLoading || auth.cropsLoaded) return false;
      if (auth.cropsError && !(arg && arg.force)) return false;
      return true;
    },
  }
);

/**
 * Registers a new farmer via POST /api/auth/register and transitions to OTP verification.
 */
export const registerUser = createAsyncThunk<
  RegisterResult,
  RegisterRequestPayload,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/registerUser',
  async (payload, { getState, rejectWithValue, signal }) => {
    const countryIsoFromName = findCountryByName(payload.country)?.iso;
    const fallbackIso = countryIsoFromName || getState().auth.pendingCountryIso || DEFAULT_COUNTRY_ISO;
    const fullPhone = normalizeFullPhone(payload.mobile, fallbackIso);
    const phoneCountry = findCountryByDialCode(fullPhone, fallbackIso);
    const phoneCountryIso = phoneCountry.iso;
    const resolvedCountry = payload.country?.trim() || phoneCountry.name || 'India';
    const trimmedEmail = payload.email?.trim();
    const hasCoords =
      typeof payload.latitude === 'number' &&
      Number.isFinite(payload.latitude) &&
      typeof payload.longitude === 'number' &&
      Number.isFinite(payload.longitude);

    const trimmedFarmHolding =
      payload.farm_holding !== undefined && payload.farm_holding !== null
        ? String(payload.farm_holding).trim()
        : '';

    const apiBody = {
      mobile: fullPhone,
      ...(trimmedEmail ? { email: trimmedEmail } : {}),
      full_name: payload.full_name.trim(),
      crop_id: Number(payload.crop_id) || 1,
      ...(trimmedFarmHolding ? { farm_holding: trimmedFarmHolding } : {}),
      country: resolvedCountry,
      district: payload.district.trim(),
      state: payload.state.trim(),
      pincode: payload.pincode.trim(),
      village: payload.village.trim(),
    };

    const requestPayload: RegisterRequestPayload = {
      ...apiBody,
      ...(hasCoords ? { latitude: payload.latitude, longitude: payload.longitude } : {}),
    };

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.REGISTER}`,
        {
          method: 'POST',
          headers: AUTH_REQUEST_HEADERS,
          body: JSON.stringify(apiBody),
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = typeof data?.message === 'string' ? data.message : '';

      if (!response.ok || data?.success === false) {
        if (response.status === 409 || /already registered|already exists/i.test(serverMsg)) {
          return {
            outcome: 'already_registered',
            mobile: fullPhone,
            countryIso: phoneCountryIso,
            message:
              serverMsg || 'Mobile number is already registered. Sign in with OTP instead.',
          };
        }
        return rejectWithValue(serverMsg || 'Registration failed. Please verify your details.');
      }

      const headerToken = response.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;
      const token = extractJwtToken(data) || headerToken;

      if (token) {
        const user = mapApiUserToProfile(
          data,
          fullPhone,
          requestPayload,
          decodeJwtPayload(token)
        );
        saveAuthStorage(token, user);
        return { outcome: 'authenticated', token, user };
      }

      if (data?.alreadyRegistered && !data?.pendingVerification) {
        return {
          outcome: 'already_registered',
          mobile: fullPhone,
          countryIso: phoneCountryIso,
          message:
            serverMsg || 'This mobile number is already registered. Tap Send OTP to sign in.',
        };
      }

      return {
        outcome: 'otp_required',
        mobile: fullPhone,
        countryIso: phoneCountryIso,
        registerData: requestPayload,
        message: serverMsg || 'Registration initiated. Enter the OTP sent to your mobile.',
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to complete registration.'));
    }
  },
  {
    condition: (payload, { getState }) => {
      const { auth } = getState();
      if (auth.registering || auth.sendingOtp || auth.verifyingOtp) return false;
      const fallbackIso = findCountryByName(payload.country)?.iso || auth.pendingCountryIso;
      const fullPhone = normalizeFullPhone(payload.mobile, fallbackIso);
      return isValidE164Mobile(fullPhone);
    },
  }
);

/**
 * Verifies the 6-digit OTP via POST /api/auth/verify-otp with E.164 mobile (+countryCode), extracts JWT, and stores session.
 */
export const verifyOtp = createAsyncThunk<
  { token: string; user: UserProfile },
  { mobile: string; otp: string },
  { state: { auth: AuthState }; rejectValue: { message: string; verifyKey: string } }
>(
  'auth/verifyOtp',
  async ({ mobile, otp }, { getState, rejectWithValue, signal }) => {
    const fullPhone = normalizeFullPhone(mobile, getState().auth.pendingCountryIso);
    const cleanOtp = otp.replace(/\D/g, '').slice(0, 6);
    const verifyKey = `${fullPhone}:${cleanOtp}`;

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.VERIFY_OTP}`,
        {
          method: 'POST',
          headers: AUTH_REQUEST_HEADERS,
          body: JSON.stringify({
            mobile: fullPhone,
            otp: cleanOtp,
          }),
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = typeof data?.message === 'string' ? data.message : '';

      if (!response.ok || data?.success === false) {
        return rejectWithValue({
          message: serverMsg || 'Invalid or expired OTP. Please try again.',
          verifyKey,
        });
      }

      const headerToken = response.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || null;
      const token = extractJwtToken(data) || headerToken;

      if (!token) {
        return rejectWithValue({
          message: 'Verification succeeded, but no JWT token was returned by the server.',
          verifyKey,
        });
      }

      const { pendingRegisterData } = getState().auth;
      const user = mapApiUserToProfile(
        data,
        fullPhone,
        pendingRegisterData,
        decodeJwtPayload(token)
      );

      saveAuthStorage(token, user);
      return { token, user };
    } catch (err) {
      return rejectWithValue({
        message: formatNetworkError(err, 'OTP verification failed.'),
        verifyKey,
      });
    }
  },
  {
    condition: ({ mobile, otp }, { getState }) => {
      const { auth } = getState();
      if (auth.verifyingOtp || auth.sendingOtp || auth.registering) return false;
      const fullPhone = normalizeFullPhone(mobile, auth.pendingCountryIso);
      const cleanOtp = otp.replace(/\D/g, '');
      if (!isValidE164Mobile(fullPhone) || cleanOtp.length !== 6) return false;
      // Avoid duplicate network calls when user retries exact unchanged invalid OTP
      if (auth.lastFailedVerifyKey === `${fullPhone}:${cleanOtp}`) return false;
      return true;
    },
  }
);

/**
 * Fetches the authenticated farmer profile via GET /api/auth/profile/{user_id}.
 */
export const fetchUserProfile = createAsyncThunk<
  { user: UserProfile; userId: string },
  { userId?: string; force?: boolean } | void,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/fetchUserProfile',
  async (arg, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    const decoded = auth.token ? decodeJwtPayload(auth.token) : null;
    const userId = arg?.userId || resolveNumericUserId(auth.user, decoded);
    if (!userId) {
      return rejectWithValue('Unable to determine user ID for profile lookup.');
    }

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.GET_PROFILE(userId)}`,
        {
          method: 'GET',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = typeof data?.message === 'string' ? data.message : '';

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to fetch user profile.');
      }

      const mapped = mapApiUserToProfile(data, auth.user?.phone || '', null, decoded);
      const current = auth.user;
      const rawProfileObj =
        data?.user ||
        data?.data?.user ||
        (data?.data && typeof data.data === 'object' && !Array.isArray(data.data)
          ? data.data
          : data);
      const serverHasHolding =
        Boolean(rawProfileObj) &&
        typeof rawProfileObj === 'object' &&
        ('farm_holding' in rawProfileObj ||
          'farmHolding' in rawProfileObj ||
          'holding' in rawProfileObj);
      const serverHasFarmingDetails =
        Boolean(rawProfileObj) &&
        typeof rawProfileObj === 'object' &&
        'farming_details' in rawProfileObj &&
        Array.isArray(rawProfileObj.farming_details);

      const merged: UserProfile = {
        ...(current || {}),
        ...mapped,
        // Preserve local workspace extensions not returned by GET /api/auth/profile/{user_id}
        holding: serverHasHolding
          ? mapped.holding
          : mapped.holding || current?.holding || '',
        farmingDetails: serverHasFarmingDetails
          ? mapped.farmingDetails ?? []
          : mapped.farmingDetails ?? current?.farmingDetails,
        station: data?.data?.station || mapped.station || current?.station,
        kisanId: data?.data?.kisanId || current?.kisanId || mapped.kisanId,
        pmfbyPolicy: data?.data?.pmfbyPolicy || current?.pmfbyPolicy || mapped.pmfbyPolicy,
        insuredSum: data?.data?.insuredSum || current?.insuredSum || mapped.insuredSum,
        linkedBankMask:
          data?.data?.linkedBankMask || current?.linkedBankMask || mapped.linkedBankMask,
        registeredParcelsCount:
          typeof data?.data?.registeredParcelsCount === 'number'
            ? data.data.registeredParcelsCount
            : serverHasFarmingDetails
              ? mapped.registeredParcelsCount
              : current?.registeredParcelsCount ?? mapped.registeredParcelsCount,
        landscape: data?.data?.landscape || current?.landscape || mapped.landscape,
        // Respect explicit server photo_url when present; keep existing non-blob avatar if server photo_url is null
        avatar:
          mapped.avatar ||
          (current?.avatar && !current.avatar.startsWith('blob:') ? current.avatar : ''),
      };

      if (auth.token) {
        saveAuthStorage(auth.token, merged);
      }

      return { user: merged, userId };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to load user profile.'));
    }
  },
  {
    condition: (arg, { getState }) => {
      const { auth } = getState();
      if (!auth.isAuthenticated) return false;
      if (auth.profileLoading) return false;
      const decoded = auth.token ? decodeJwtPayload(auth.token) : null;
      const userId = arg?.userId || resolveNumericUserId(auth.user, decoded);
      if (!userId) return false;
      if (auth.profileLoaded && auth.lastProfileUserId === userId && !(arg && arg.force)) {
        return false;
      }
      return true;
    },
  }
);

/**
 * Updates the farmer profile via PUT /api/auth/updateProfile/{user_id} and syncs local session state.
 */
export const saveUserProfile = createAsyncThunk<
  { user: UserProfile; message: string },
  {
    userId?: string;
    apiPayload: UpdateProfileRequestPayload;
    photoUploadKey?: string | null;
    removePhoto?: boolean;
    localOverrides?: Partial<UserProfile>;
    silent?: boolean;
  },
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/saveUserProfile',
  async (
    { userId: explicitId, apiPayload, photoUploadKey, removePhoto, localOverrides },
    { getState, rejectWithValue, signal }
  ) => {
    const { auth } = getState();
    const decoded = auth.token ? decodeJwtPayload(auth.token) : null;
    const userId = explicitId || resolveNumericUserId(auth.user, decoded);

    if (!userId) {
      releasePendingPhotoBlob(photoUploadKey);
      return rejectWithValue('Unable to determine user ID for profile update.');
    }

    const photoBlob = consumePendingPhotoBlob(photoUploadKey);

    try {
      const payloadUserId = String(apiPayload.userId ?? userId).trim();
      const formData = new FormData();
      formData.append('userId', payloadUserId);
      formData.append('full_name', apiPayload.full_name.trim());
      if (apiPayload.email && apiPayload.email.trim()) {
        formData.append('email', apiPayload.email.trim());
      }
      formData.append('mobile', apiPayload.mobile);
      if (typeof apiPayload.crop_id === 'number' && Number.isFinite(apiPayload.crop_id) && apiPayload.crop_id > 0) {
        formData.append('crop_id', String(apiPayload.crop_id));
      } else if (apiPayload.crop_id === null) {
        formData.append('crop_id', '');
      }
      if (apiPayload.farm_holding !== undefined) {
        formData.append(
          'farm_holding',
          apiPayload.farm_holding !== null ? String(apiPayload.farm_holding).trim() : ''
        );
      }
      if (apiPayload.country && apiPayload.country.trim()) {
        formData.append('country', apiPayload.country.trim());
      }
      const effectiveCountryId =
        typeof apiPayload.country_id === 'number' && Number.isFinite(apiPayload.country_id) && apiPayload.country_id > 0
          ? Math.trunc(apiPayload.country_id)
          : resolveCountryId(apiPayload.country);
      if (effectiveCountryId) {
        formData.append('country_id', String(effectiveCountryId));
      }
      if (apiPayload.state && apiPayload.state.trim()) {
        formData.append('state', apiPayload.state.trim());
      }
      if (typeof apiPayload.state_id === 'number' && Number.isFinite(apiPayload.state_id) && apiPayload.state_id > 0) {
        formData.append('state_id', String(Math.trunc(apiPayload.state_id)));
      }
      if (
        apiPayload.state_code !== undefined &&
        apiPayload.state_code !== null &&
        String(apiPayload.state_code).trim()
      ) {
        const parsedStateCode = Number(String(apiPayload.state_code).trim());
        if (Number.isInteger(parsedStateCode) && parsedStateCode > 0) {
          formData.append('state_code', String(parsedStateCode));
        }
      }
      if (apiPayload.district && apiPayload.district.trim()) {
        formData.append('district', apiPayload.district.trim());
      }
      if (
        typeof apiPayload.district_id === 'number' &&
        Number.isFinite(apiPayload.district_id) &&
        apiPayload.district_id > 0
      ) {
        formData.append('district_id', String(Math.trunc(apiPayload.district_id)));
      }
      if (
        apiPayload.district_code !== undefined &&
        apiPayload.district_code !== null &&
        String(apiPayload.district_code).trim()
      ) {
        const parsedDistrictCode = Number(String(apiPayload.district_code).trim());
        if (Number.isInteger(parsedDistrictCode) && parsedDistrictCode > 0) {
          formData.append('district_code', String(parsedDistrictCode));
        }
      }
      if (apiPayload.village && apiPayload.village.trim()) {
        formData.append('village', apiPayload.village.trim());
      }
      if (
        typeof apiPayload.village_id === 'number' &&
        Number.isFinite(apiPayload.village_id) &&
        apiPayload.village_id > 0
      ) {
        formData.append('village_id', String(Math.trunc(apiPayload.village_id)));
      }
      if (apiPayload.pincode && apiPayload.pincode.trim()) {
        formData.append('pincode', apiPayload.pincode.trim());
      }
      if (typeof apiPayload.latitude === 'number' && Number.isFinite(apiPayload.latitude)) {
        formData.append('latitude', String(apiPayload.latitude));
      }
      if (typeof apiPayload.longitude === 'number' && Number.isFinite(apiPayload.longitude)) {
        formData.append('longitude', String(apiPayload.longitude));
      }

      const farmingFieldMap: Array<[keyof UpdateProfileRequestPayload, string]> = [
        ['crop_variety', 'crop_variety'],
        ['cultivation_start_date', 'cultivation_start_date'],
        ['expected_harvest_date', 'expected_harvest_date'],
        ['farming_type', 'farming_type'],
        ['irrigation_method', 'irrigation_method'],
        ['soil_type', 'soil_type'],
        ['sowing_method', 'sowing_method'],
        ['water_source', 'water_source'],
      ];
      for (const [payloadKey, formKey] of farmingFieldMap) {
        const val = apiPayload[payloadKey];
        if (val !== undefined) {
          formData.append(formKey, val !== null ? String(val).trim() : '');
        }
      }

      if (photoBlob) {
        if (photoBlob instanceof File) {
          formData.append('photo', photoBlob);
        } else {
          const extFromType =
            photoBlob.type && photoBlob.type.includes('/')
              ? photoBlob.type.split('/')[1].replace('jpeg', 'jpg')
              : 'jpg';
          formData.append('photo', photoBlob, `profile.${extFromType}`);
        }
      } else if (removePhoto) {
        formData.append('photo', '');
      }

      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.UPDATE_PROFILE(userId)}`,
        {
          method: 'PUT',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          body: formData,
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = extractApiErrorMessage(data, '');

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to update profile.');
      }

      let serverProfile =
        data?.data && typeof data.data === 'object'
          ? mapApiUserToProfile(data, apiPayload.mobile, null, decoded)
          : null;

      // PUT /updateProfile may omit stored photo_url or computed IMD codes; re-read GET /profile when missing
      const needsPhotoLookup = Boolean(photoBlob) && !serverProfile?.avatar;
      const needsImdLookup =
        !serverProfile?.imdDistrictId &&
        !serverProfile?.cityForecastStationCode &&
        !serverProfile?.imdStationId;

      if (needsPhotoLookup || needsImdLookup) {
        try {
          const profileRes = await apiFetch(
            `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.GET_PROFILE(userId)}`,
            {
              method: 'GET',
              headers: {
                accept: '*/*',
                ...getAuthHeaders(),
              },
              signal,
            },
            'api'
          );
          const profileJson = await profileRes.json().catch(() => null);
          if (profileRes.ok && profileJson?.success !== false && profileJson?.data) {
            serverProfile = mapApiUserToProfile(
              profileJson,
              apiPayload.mobile,
              null,
              decoded
            );
          }
        } catch {
          // Keep PUT response if profile re-read fails transiently
        }
      }

      const baseUser = auth.user;
      const countryOpt =
        findCountryByName(apiPayload.country) || findCountryByDialCode(apiPayload.mobile);
      const formattedMobile = formatPhoneForDisplay(apiPayload.mobile, countryOpt.iso);
      const hasVillageOverride = Boolean(localOverrides && 'village' in localOverrides);
      const nextVillage = hasVillageOverride
        ? localOverrides?.village?.trim() || undefined
        : apiPayload.village?.trim() || serverProfile?.village || baseUser?.village;
      const hasDistrictOverride = Boolean(localOverrides && 'district' in localOverrides);
      const nextDistrict = hasDistrictOverride
        ? localOverrides?.district?.trim() || ''
        : serverProfile?.district || apiPayload.district.trim();
      const hasStateOverride = Boolean(localOverrides && 'state' in localOverrides);
      const nextState = hasStateOverride
        ? localOverrides?.state?.trim() || ''
        : serverProfile?.state || apiPayload.state.trim();
      const hasCountryOverride = Boolean(localOverrides && 'country' in localOverrides);
      const nextCountry = hasCountryOverride
        ? localOverrides?.country?.trim() || 'India'
        : serverProfile?.country || apiPayload.country.trim() || 'India';
      const locationParts = [nextVillage, nextDistrict, nextState].filter(Boolean);

      const locationChanged =
        (typeof apiPayload.latitude === 'number' &&
          typeof baseUser?.latitude === 'number' &&
          (Math.abs(apiPayload.latitude - baseUser.latitude) > 0.25 ||
            Math.abs((apiPayload.longitude ?? 0) - (baseUser.longitude ?? 0)) > 0.25)) ||
        (apiPayload.district.trim().toLowerCase() !==
          (baseUser?.district || '').trim().toLowerCase() &&
          apiPayload.district.trim().length > 0);

      const resolvedImdDistrictId =
        serverProfile?.imdDistrictId ??
        localOverrides?.imdDistrictId ??
        (locationChanged ? undefined : baseUser?.imdDistrictId);
      const resolvedCityForecastCode =
        serverProfile?.cityForecastStationCode ??
        localOverrides?.cityForecastStationCode ??
        (locationChanged ? undefined : baseUser?.cityForecastStationCode);
      const resolvedImdStationId =
        serverProfile?.imdStationId ??
        localOverrides?.imdStationId ??
        (locationChanged ? undefined : baseUser?.imdStationId);

      const hasExplicitHolding = apiPayload.farm_holding !== undefined;
      const submittedHolding =
        apiPayload.farm_holding !== undefined && apiPayload.farm_holding !== null
          ? String(apiPayload.farm_holding).trim()
          : '';

      const merged: UserProfile = {
        ...(baseUser || {}),
        ...(serverProfile || {}),
        ...(localOverrides || {}),
        id: serverProfile?.id || baseUser?.id || `farmer-${userId}`,
        rawId: serverProfile?.rawId || baseUser?.rawId || String(userId),
        name: serverProfile?.name || apiPayload.full_name.trim(),
        phone: formattedMobile || serverProfile?.phone || baseUser?.phone || apiPayload.mobile,
        email: serverProfile?.email || apiPayload.email || undefined,
        role: localOverrides?.role || serverProfile?.role || baseUser?.role || 'Farmer account',
        farmerPartner:
          localOverrides?.farmerPartner ||
          serverProfile?.farmerPartner ||
          baseUser?.farmerPartner ||
          'Farmer Partner',
        holding:
          localOverrides?.holding ??
          (hasExplicitHolding
            ? submittedHolding
            : serverProfile?.holding || baseUser?.holding || ''),
        station:
          localOverrides?.station ||
          serverProfile?.station ||
          (nextVillage || nextDistrict || nextCountry
            ? `Ag-Weather Station • ${nextVillage || nextDistrict || nextCountry}`
            : baseUser?.station || 'Ag-Weather Station'),
        kisanId:
          localOverrides?.kisanId ||
          serverProfile?.kisanId ||
          baseUser?.kisanId ||
          `KD-${String(userId).padStart(6, '0')}`,
        pmfbyPolicy:
          localOverrides?.pmfbyPolicy ||
          serverProfile?.pmfbyPolicy ||
          baseUser?.pmfbyPolicy ||
          '',
        insuredSum:
          localOverrides?.insuredSum ||
          serverProfile?.insuredSum ||
          baseUser?.insuredSum ||
          '',
        linkedBankMask:
          localOverrides?.linkedBankMask ||
          serverProfile?.linkedBankMask ||
          baseUser?.linkedBankMask ||
          '',
        landscape: serverProfile?.landscape || baseUser?.landscape || '',
        registeredParcelsCount:
          localOverrides?.registeredParcelsCount ??
          serverProfile?.registeredParcelsCount ??
          baseUser?.registeredParcelsCount ??
          1,
        avatar:
          serverProfile?.avatar ||
          (removePhoto
            ? ''
            : (apiPayload.photo_url && !apiPayload.photo_url.startsWith('blob:')
                ? apiPayload.photo_url.trim()
                : baseUser?.avatar && !baseUser.avatar.startsWith('blob:')
                  ? baseUser.avatar
                  : '') || ''),
        cropId:
          serverProfile?.cropId ??
          (typeof apiPayload.crop_id === 'number' && apiPayload.crop_id > 0
            ? apiPayload.crop_id
            : undefined),
        cropVariety:
          localOverrides && 'cropVariety' in localOverrides
            ? localOverrides.cropVariety
            : serverProfile?.cropVariety ??
              (apiPayload.crop_variety !== undefined
                ? apiPayload.crop_variety?.trim() || undefined
                : baseUser?.cropVariety),
        cultivationStartDate:
          localOverrides && 'cultivationStartDate' in localOverrides
            ? localOverrides.cultivationStartDate
            : serverProfile?.cultivationStartDate ??
              (apiPayload.cultivation_start_date !== undefined
                ? apiPayload.cultivation_start_date?.trim() || undefined
                : baseUser?.cultivationStartDate),
        expectedHarvestDate:
          localOverrides && 'expectedHarvestDate' in localOverrides
            ? localOverrides.expectedHarvestDate
            : serverProfile?.expectedHarvestDate ??
              (apiPayload.expected_harvest_date !== undefined
                ? apiPayload.expected_harvest_date?.trim() || undefined
                : baseUser?.expectedHarvestDate),
        farmingType:
          localOverrides && 'farmingType' in localOverrides
            ? localOverrides.farmingType
            : serverProfile?.farmingType ??
              (apiPayload.farming_type !== undefined
                ? apiPayload.farming_type?.trim() || undefined
                : baseUser?.farmingType),
        irrigationMethod:
          localOverrides && 'irrigationMethod' in localOverrides
            ? localOverrides.irrigationMethod
            : serverProfile?.irrigationMethod ??
              (apiPayload.irrigation_method !== undefined
                ? apiPayload.irrigation_method?.trim() || undefined
                : baseUser?.irrigationMethod),
        soilType:
          localOverrides && 'soilType' in localOverrides
            ? localOverrides.soilType
            : serverProfile?.soilType ??
              (apiPayload.soil_type !== undefined
                ? apiPayload.soil_type?.trim() || undefined
                : baseUser?.soilType),
        sowingMethod:
          localOverrides && 'sowingMethod' in localOverrides
            ? localOverrides.sowingMethod
            : serverProfile?.sowingMethod ??
              (apiPayload.sowing_method !== undefined
                ? apiPayload.sowing_method?.trim() || undefined
                : baseUser?.sowingMethod),
        waterSource:
          localOverrides && 'waterSource' in localOverrides
            ? localOverrides.waterSource
            : serverProfile?.waterSource ??
              (apiPayload.water_source !== undefined
                ? apiPayload.water_source?.trim() || undefined
                : baseUser?.waterSource),
        country: nextCountry,
        countryId:
          localOverrides?.countryId ??
          serverProfile?.countryId ??
          apiPayload.country_id ??
          resolveCountryId(nextCountry) ??
          baseUser?.countryId,
        state: nextState || undefined,
        stateId:
          localOverrides && 'stateId' in localOverrides
            ? localOverrides.stateId
            : serverProfile?.stateId ??
              apiPayload.state_id ??
              (locationChanged ? undefined : baseUser?.stateId),
        stateCode:
          localOverrides && 'stateCode' in localOverrides
            ? localOverrides.stateCode
            : serverProfile?.stateCode ??
              apiPayload.state_code ??
              (locationChanged ? undefined : baseUser?.stateCode),
        district: nextDistrict || undefined,
        districtId:
          localOverrides && 'districtId' in localOverrides
            ? localOverrides.districtId
            : serverProfile?.districtId ??
              apiPayload.district_id ??
              (locationChanged ? undefined : baseUser?.districtId),
        districtCode:
          localOverrides && 'districtCode' in localOverrides
            ? localOverrides.districtCode
            : serverProfile?.districtCode ??
              apiPayload.district_code ??
              (locationChanged ? undefined : baseUser?.districtCode),
        village: nextVillage || undefined,
        villageId:
          localOverrides && 'villageId' in localOverrides
            ? localOverrides.villageId
            : serverProfile?.villageId ??
              apiPayload.village_id ??
              (locationChanged ? undefined : baseUser?.villageId),
        pincode:
          localOverrides && 'pincode' in localOverrides
            ? localOverrides.pincode?.trim() || undefined
            : serverProfile?.pincode || apiPayload.pincode.trim() || undefined,
        latitude:
          localOverrides && typeof localOverrides.latitude === 'number'
            ? localOverrides.latitude
            : serverProfile?.latitude ??
              (typeof apiPayload.latitude === 'number' && Number.isFinite(apiPayload.latitude)
                ? apiPayload.latitude
                : undefined),
        longitude:
          localOverrides && typeof localOverrides.longitude === 'number'
            ? localOverrides.longitude
            : serverProfile?.longitude ??
              (typeof apiPayload.longitude === 'number' && Number.isFinite(apiPayload.longitude)
                ? apiPayload.longitude
                : undefined),
        imdDistrictId: resolvedImdDistrictId,
        cityForecastStationCode: resolvedCityForecastCode,
        imdStationId: resolvedImdStationId,
        location:
          locationParts.length > 0
            ? locationParts.join(', ')
            : nextCountry || baseUser?.location || '',
      };

      if (auth.token) {
        saveAuthStorage(auth.token, merged);
      }

      return {
        user: merged,
        message: serverMsg || 'Profile updated successfully.',
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to update profile.'));
    }
  }
);

/**
 * Syncs any weather/GPS/manual location change into the logged-in farmer's backend profile
 * via PUT /api/auth/updateProfile/{user_id} and updates local Redux + persisted auth state.
 */
export const syncProfileWithLocation = createAsyncThunk<
  boolean,
  WeatherLocation,
  { state: { auth: AuthState } }
>('auth/syncProfileWithLocation', async (loc, { dispatch, getState }) => {
  const { auth } = getState();
  if (!auth.isAuthenticated || !auth.token || !auth.user) return false;

  const user = auth.user;
  const decoded = decodeJwtPayload(auth.token);
  const userId = resolveNumericUserId(user, decoded);
  if (!userId) return false;

  const hasAddressParts = Boolean(
    loc.village?.trim() || loc.district?.trim() || loc.state?.trim()
  );
  const nextCountry = (loc.country || user.country || 'India').trim() || 'India';
  const nextVillage = loc.village?.trim() || '';
  const nextState =
    loc.state?.trim() || (!hasAddressParts ? user.state?.trim() || '' : '');
  const nextDistrict =
    loc.district?.trim() ||
    nextVillage ||
    nextState ||
    loc.label.split(',')[0]?.trim() ||
    (!hasAddressParts ? user.district?.trim() || '' : '');
  let nextPincode = loc.pincode?.trim() || '';

  const fallbackCountryIso =
    findCountryByName(nextCountry)?.iso || DEFAULT_COUNTRY_ISO;
  const detectedCountry = findCountryByDialCode(user.phone, fallbackCountryIso);
  const normalizedMobile = normalizeFullPhone(user.phone, detectedCountry.iso);
  if (!isValidE164Mobile(normalizedMobile)) return false;

  let resolvedCountryId: number | undefined = loc.countryId ?? resolveCountryId(nextCountry);
  let resolvedStateId: number | undefined = loc.stateId;
  let resolvedStateCode: string | undefined = loc.stateCode;
  let resolvedDistrictId: number | undefined = loc.districtId;
  let resolvedDistrictCode: string | undefined = loc.districtCode;
  let resolvedVillageId: number | undefined = loc.villageId;

  if (nextCountry.toLowerCase() === 'india' && (nextState || (nextPincode && /^\d{6}$/.test(nextPincode)))) {
    try {
      if (nextState) {
        const states = await fetchStateListApi(1);
        const matchedState =
          (resolvedStateId ? states.find((s) => s.id === resolvedStateId) : undefined) ||
          matchLocationByName(states, nextState);
        if (matchedState) {
          resolvedStateId = matchedState.id;
          resolvedStateCode =
            typeof matchedState.lgd_code === 'number' &&
            Number.isInteger(matchedState.lgd_code) &&
            matchedState.lgd_code > 0
              ? String(matchedState.lgd_code)
              : undefined;
          if (nextDistrict) {
            const districts = await fetchDistrictListApi(matchedState.id);
            const matchedDistrict =
              (resolvedDistrictId
                ? districts.find((d) => d.id === resolvedDistrictId)
                : undefined) || matchLocationByName(districts, nextDistrict);
            if (matchedDistrict) {
              resolvedDistrictId = matchedDistrict.id;
              resolvedDistrictCode =
                typeof matchedDistrict.lgd_code === 'number' &&
                Number.isInteger(matchedDistrict.lgd_code) &&
                matchedDistrict.lgd_code > 0
                  ? String(matchedDistrict.lgd_code)
                  : undefined;
              if (nextVillage && !resolvedVillageId) {
                const villages = await fetchVillageListApi({
                  stateId: matchedState.id,
                  districtId: matchedDistrict.id,
                  pincode: nextPincode || undefined,
                });
                let matchedVillage = matchLocationByName(villages, nextVillage);
                if (!matchedVillage && nextPincode) {
                  const districtVillages = await fetchVillageListApi({
                    stateId: matchedState.id,
                    districtId: matchedDistrict.id,
                  });
                  matchedVillage = matchLocationByName(districtVillages, nextVillage);
                }
                if (matchedVillage) {
                  resolvedVillageId = matchedVillage.id;
                  if (!nextPincode && matchedVillage.pincode) {
                    nextPincode = matchedVillage.pincode;
                  }
                }
              }
            }
          }
        }
      }

      if (nextVillage && !resolvedVillageId && /^\d{6}$/.test(nextPincode)) {
        const pinVillages = await fetchVillageListApi({ pincode: nextPincode });
        const matchedByPin = matchLocationByName(pinVillages, nextVillage);
        if (matchedByPin) {
          resolvedVillageId = matchedByPin.id;
          if (!resolvedStateId && matchedByPin.state_id) {
            resolvedStateId = matchedByPin.state_id;
          }
          if (!resolvedDistrictId && matchedByPin.district_id) {
            resolvedDistrictId = matchedByPin.district_id;
          }
        }
      }
    } catch {
      // Proceed with address names if location lookup is transiently unavailable
    }
  }

  // Immediately keep auth.user synchronized in Redux + localStorage so Profile & all tabs show the updated location
  dispatch(
    updateUserProfile({
      country: nextCountry,
      ...(resolvedCountryId ? { countryId: resolvedCountryId } : {}),
      state: nextState || undefined,
      stateId: resolvedStateId,
      stateCode: resolvedStateCode,
      district: nextDistrict || undefined,
      districtId: resolvedDistrictId,
      districtCode: resolvedDistrictCode,
      village: nextVillage || undefined,
      villageId: resolvedVillageId,
      pincode: nextPincode || undefined,
      latitude: Number.isFinite(loc.latitude) ? loc.latitude : undefined,
      longitude: Number.isFinite(loc.longitude) ? loc.longitude : undefined,
      station: `Ag-Weather Station • ${nextVillage || nextDistrict || nextCountry}`,
    })
  );

  const activeCropId = typeof user.cropId === 'number' && user.cropId > 0 ? user.cropId : 1;
  const payloadFarmHolding = user.holding?.trim() || undefined;

  const apiPayload: UpdateProfileRequestPayload = {
    userId,
    full_name: (user.name || 'Farmer').trim(),
    photo_url:
      user.avatar && !user.avatar.startsWith('blob:') ? user.avatar.trim() : null,
    email: user.email?.trim() || null,
    mobile: normalizedMobile,
    crop_id: activeCropId,
    ...(payloadFarmHolding ? { farm_holding: payloadFarmHolding } : {}),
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
    pincode: nextPincode,
    latitude: Number.isFinite(loc.latitude) ? loc.latitude : null,
    longitude: Number.isFinite(loc.longitude) ? loc.longitude : null,
    ...(user.cropVariety ? { crop_variety: user.cropVariety } : {}),
    ...(user.cultivationStartDate ? { cultivation_start_date: user.cultivationStartDate } : {}),
    ...(user.expectedHarvestDate ? { expected_harvest_date: user.expectedHarvestDate } : {}),
    ...(user.farmingType ? { farming_type: user.farmingType } : {}),
    ...(user.irrigationMethod ? { irrigation_method: user.irrigationMethod } : {}),
    ...(user.soilType ? { soil_type: user.soilType } : {}),
    ...(user.sowingMethod ? { sowing_method: user.sowingMethod } : {}),
    ...(user.waterSource ? { water_source: user.waterSource } : {}),
  };

  try {
    await dispatch(
      saveUserProfile({
        userId,
        apiPayload,
        silent: true,
        localOverrides: {
          ...(user.holding?.trim() ? { holding: user.holding.trim() } : {}),
          country: nextCountry,
          ...(resolvedCountryId ? { countryId: resolvedCountryId } : {}),
          state: nextState || undefined,
          stateId: resolvedStateId,
          stateCode: resolvedStateCode,
          district: nextDistrict || undefined,
          districtId: resolvedDistrictId,
          districtCode: resolvedDistrictCode,
          village: nextVillage || undefined,
          villageId: resolvedVillageId,
          pincode: nextPincode || undefined,
          latitude: Number.isFinite(loc.latitude) ? loc.latitude : undefined,
          longitude: Number.isFinite(loc.longitude) ? loc.longitude : undefined,
          station: `Ag-Weather Station • ${nextVillage || nextDistrict || nextCountry}`,
        },
      })
    ).unwrap();
    return true;
  } catch (err) {
    console.warn(
      '[LocationProfileSync]',
      typeof err === 'string' && err
        ? err
        : err instanceof Error && err.message
          ? err.message
          : 'Failed to sync location with profile.'
    );
    return false;
  }
});

/**
 * Fetches the authenticated farmer's registered farms via GET /api/crop/farmList.
 */
export const fetchFarms = createAsyncThunk<
  FarmRecord[],
  { force?: boolean } | void,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/fetchFarms',
  async (_arg, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    if (!auth.isAuthenticated) {
      return rejectWithValue('Sign in required to load farms.');
    }
    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARM_LIST}`,
        {
          method: 'GET',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = typeof data?.message === 'string' ? data.message : '';

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to load farms.');
      }

      const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      return normalizeFarmsList(rawList);
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to load farms.'));
    }
  },
  {
    condition: (arg, { getState }) => {
      const { auth } = getState();
      if (!auth.isAuthenticated || auth.farmsLoading) return false;
      if (auth.farmsLoaded && !(arg && arg.force)) return false;
      if (auth.farmsError && !(arg && arg.force)) return false;
      return true;
    },
  }
);

/**
 * Creates a new farm under the authenticated farmer's holding via POST /api/crop/addFarm.
 */
export const addFarm = createAsyncThunk<
  { farms: FarmRecord[]; addedFarm: FarmRecord | null; message: string },
  AddFarmPayload,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/addFarm',
  async (payload, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    if (!auth.isAuthenticated) {
      return rejectWithValue('Sign in required to add a farm.');
    }

    const farmHoldingWhole = Math.max(0, Math.trunc(payload.farm_holding));
    const farmHoldingDecimal = Math.max(
      0,
      Math.min(99, Math.trunc(payload.farm_holding_decimal ?? 0))
    );
    const requestBody: Record<string, unknown> = {
      farm_name: payload.farm_name.trim(),
      farm_holding: farmHoldingWhole,
      farm_holding_decimal: farmHoldingDecimal,
      farm_holding_unit: (payload.farm_holding_unit || 'Acre').trim() || 'Acre',
      ...(typeof payload.state_id === 'number' &&
      Number.isFinite(payload.state_id) &&
      payload.state_id > 0
        ? { state_id: Math.trunc(payload.state_id) }
        : {}),
      ...(typeof payload.district_id === 'number' &&
      Number.isFinite(payload.district_id) &&
      payload.district_id > 0
        ? { district_id: Math.trunc(payload.district_id) }
        : {}),
      ...(typeof payload.village_id === 'number' &&
      Number.isFinite(payload.village_id) &&
      payload.village_id > 0
        ? { village_id: Math.trunc(payload.village_id) }
        : {}),
      ...(payload.pincode && payload.pincode.trim()
        ? { pincode: payload.pincode.trim() }
        : {}),
    };

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.ADD_FARM}`,
        {
          method: 'POST',
          headers: {
            ...AUTH_REQUEST_HEADERS,
            ...getAuthHeaders(),
          },
          body: JSON.stringify(requestBody),
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = extractApiErrorMessage(data, '');

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to add farm.');
      }

      const rawAddedFarm = normalizeFarmRecord(data?.data ?? data);
      const addedFarm: FarmRecord | null = rawAddedFarm
        ? {
            ...rawAddedFarm,
            ...(rawAddedFarm.state || payload.state_name
              ? { state: rawAddedFarm.state ?? payload.state_name ?? null }
              : {}),
            ...(rawAddedFarm.district || payload.district_name
              ? { district: rawAddedFarm.district ?? payload.district_name ?? null }
              : {}),
            ...(rawAddedFarm.village || payload.village_name
              ? { village: rawAddedFarm.village ?? payload.village_name ?? null }
              : {}),
          }
        : null;
      let nextFarms: FarmRecord[] | null = null;

      try {
        const listRes = await apiFetch(
          `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARM_LIST}`,
          {
            method: 'GET',
            headers: {
              accept: '*/*',
              ...getAuthHeaders(),
            },
            signal,
          },
          'api'
        );
        const listJson = await listRes.json().catch(() => null);
        if (listRes.ok && listJson?.success !== false && Array.isArray(listJson?.data)) {
          nextFarms = normalizeFarmsList(listJson.data);
        }
      } catch {
        // Fallback to local append if GET /farmList fails transiently
      }

      if (!nextFarms) {
        const prev = Array.isArray(auth.farms) ? auth.farms : [];
        nextFarms = addedFarm
          ? [...prev.filter((f) => f.farm_id !== addedFarm.farm_id), addedFarm]
          : prev;
      } else if (addedFarm && !nextFarms.some((f) => f.farm_id === addedFarm.farm_id)) {
        nextFarms = [...nextFarms, addedFarm];
      }

      return {
        farms: nextFarms,
        addedFarm,
        message: serverMsg || 'Farm added successfully.',
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to add farm.'));
    }
  },
  {
    condition: (payload, { getState }) => {
      const { auth } = getState();
      if (!auth.isAuthenticated || auth.addingFarm) return false;
      const hasArea = payload.farm_holding > 0 || (payload.farm_holding_decimal ?? 0) > 0;
      return Boolean(payload.farm_name?.trim()) && hasArea;
    },
  }
);

/**
 * Updates an existing farm via PUT /api/crop/updateFarm/{farmId}.
 */
export const updateFarm = createAsyncThunk<
  { farms: FarmRecord[]; updatedFarm: FarmRecord | null; message: string; farmId: number; farmName: string },
  UpdateFarmPayload,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/updateFarm',
  async (payload, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    if (!auth.isAuthenticated) {
      return rejectWithValue('Sign in required to update a farm.');
    }

    const farmId = Math.trunc(payload.farm_id);
    const farmHoldingWhole = Math.max(0, Math.trunc(payload.farm_holding));
    const farmHoldingDecimal = Math.max(
      0,
      Math.min(99, Math.trunc(payload.farm_holding_decimal ?? 0))
    );
    const requestBody: Record<string, unknown> = {
      farm_name: payload.farm_name.trim(),
      farm_holding: farmHoldingWhole,
      farm_holding_decimal: farmHoldingDecimal,
      farm_holding_unit: (payload.farm_holding_unit || 'Acre').trim() || 'Acre',
      ...(typeof payload.state_id === 'number' &&
      Number.isFinite(payload.state_id) &&
      payload.state_id > 0
        ? { state_id: Math.trunc(payload.state_id) }
        : {}),
      ...(typeof payload.district_id === 'number' &&
      Number.isFinite(payload.district_id) &&
      payload.district_id > 0
        ? { district_id: Math.trunc(payload.district_id) }
        : {}),
      ...(typeof payload.village_id === 'number' &&
      Number.isFinite(payload.village_id) &&
      payload.village_id > 0
        ? { village_id: Math.trunc(payload.village_id) }
        : {}),
      ...(payload.pincode && payload.pincode.trim()
        ? { pincode: payload.pincode.trim() }
        : {}),
    };

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.UPDATE_FARM(farmId)}`,
        {
          method: 'PUT',
          headers: {
            ...AUTH_REQUEST_HEADERS,
            ...getAuthHeaders(),
          },
          body: JSON.stringify(requestBody),
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = extractApiErrorMessage(data, '');

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to update farm.');
      }

      const rawUpdatedFarm = normalizeFarmRecord(data?.data ?? data);
      const updatedFarm: FarmRecord | null = rawUpdatedFarm
        ? {
            ...rawUpdatedFarm,
            ...(rawUpdatedFarm.state || payload.state_name
              ? { state: rawUpdatedFarm.state ?? payload.state_name ?? null }
              : {}),
            ...(rawUpdatedFarm.district || payload.district_name
              ? { district: rawUpdatedFarm.district ?? payload.district_name ?? null }
              : {}),
            ...(rawUpdatedFarm.village || payload.village_name
              ? { village: rawUpdatedFarm.village ?? payload.village_name ?? null }
              : {}),
          }
        : null;
      let nextFarms: FarmRecord[] | null = null;

      try {
        const listRes = await apiFetch(
          `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARM_LIST}`,
          {
            method: 'GET',
            headers: {
              accept: '*/*',
              ...getAuthHeaders(),
            },
            signal,
          },
          'api'
        );
        const listJson = await listRes.json().catch(() => null);
        if (listRes.ok && listJson?.success !== false && Array.isArray(listJson?.data)) {
          nextFarms = normalizeFarmsList(listJson.data);
        }
      } catch {
        // Fallback to local update if GET /farmList fails transiently
      }

      if (!nextFarms) {
        const combined = combineHoldingParts(farmHoldingWhole, farmHoldingDecimal);
        const prev = Array.isArray(auth.farms) ? auth.farms : [];
        nextFarms = prev.map((f) => {
          if (f.farm_id !== farmId) return f;
          if (updatedFarm) return updatedFarm;
          return {
            ...f,
            farm_name: payload.farm_name.trim(),
            farm_holding: combined !== null ? String(combined) : String(farmHoldingWhole),
            farm_holding_decimal: farmHoldingDecimal,
            farm_holding_unit: String(requestBody.farm_holding_unit),
            ...(payload.state_id !== undefined ? { state_id: payload.state_id } : {}),
            ...(payload.state_name !== undefined ? { state: payload.state_name } : {}),
            ...(payload.district_id !== undefined ? { district_id: payload.district_id } : {}),
            ...(payload.district_name !== undefined ? { district: payload.district_name } : {}),
            ...(payload.village_id !== undefined ? { village_id: payload.village_id } : {}),
            ...(payload.village_name !== undefined ? { village: payload.village_name } : {}),
            ...(payload.pincode !== undefined ? { pincode: payload.pincode.trim() || null } : {}),
          };
        });
      }

      return {
        farms: nextFarms,
        updatedFarm,
        farmId,
        farmName: updatedFarm?.farm_name || payload.farm_name.trim(),
        message: serverMsg || 'Farm updated successfully.',
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to update farm.'));
    }
  },
  {
    condition: (payload, { getState }) => {
      const { auth } = getState();
      if (!auth.isAuthenticated || auth.updatingFarmId !== null || auth.deletingFarmId !== null) {
        return false;
      }
      const hasArea = payload.farm_holding > 0 || (payload.farm_holding_decimal ?? 0) > 0;
      return payload.farm_id > 0 && Boolean(payload.farm_name?.trim()) && hasArea;
    },
  }
);

/**
 * Deletes a farm and its associated farming details via DELETE /api/crop/deleteFarm/{farmId}.
 */
export const deleteFarm = createAsyncThunk<
  { farms: FarmRecord[]; nextUser: UserProfile | null; message: string; farmId: number },
  number,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/deleteFarm',
  async (farmIdRaw, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    if (!auth.isAuthenticated) {
      return rejectWithValue('Sign in required to delete a farm.');
    }

    const farmId = Math.trunc(farmIdRaw);
    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.DELETE_FARM(farmId)}`,
        {
          method: 'DELETE',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = extractApiErrorMessage(data, '');

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to delete farm.');
      }

      let nextFarms: FarmRecord[] | null = null;
      try {
        const listRes = await apiFetch(
          `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARM_LIST}`,
          {
            method: 'GET',
            headers: {
              accept: '*/*',
              ...getAuthHeaders(),
            },
            signal,
          },
          'api'
        );
        const listJson = await listRes.json().catch(() => null);
        if (listRes.ok && listJson?.success !== false && Array.isArray(listJson?.data)) {
          nextFarms = normalizeFarmsList(listJson.data);
        }
      } catch {
        // Fallback to local removal
      }

      if (!nextFarms) {
        nextFarms = (Array.isArray(auth.farms) ? auth.farms : []).filter(
          (f) => f.farm_id !== farmId
        );
      }

      const prevFarmingDetails = Array.isArray(auth.user?.farmingDetails)
        ? auth.user.farmingDetails
        : [];
      let nextFarmingDetails: FarmingDetailRecord[] | null = null;

      try {
        const detailsRes = await apiFetch(
          `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARMING_DETAILS}`,
          {
            method: 'GET',
            headers: {
              accept: '*/*',
              ...getAuthHeaders(),
            },
            signal,
          },
          'api'
        );
        const detailsJson = await detailsRes.json().catch(() => null);
        if (detailsRes.ok && detailsJson?.success !== false) {
          const fetchedRaw =
            detailsJson?.data?.farming_details ??
            detailsJson?.farming_details ??
            (Array.isArray(detailsJson?.data) ? detailsJson.data : []);
          nextFarmingDetails = enrichFarmingDetailsWithContext(
            normalizeFarmingDetailsList(fetchedRaw),
            prevFarmingDetails,
            nextFarms,
            auth.crops
          );
        }
      } catch {
        // Fallback to local filtering
      }

      if (!nextFarmingDetails) {
        nextFarmingDetails = prevFarmingDetails.filter((item) => item.farm_id !== farmId);
      }

      let nextUser: UserProfile | null = auth.user;
      if (auth.user) {
        nextUser = reconcileUserAfterFarmingDetailsChange(
          auth.user,
          nextFarmingDetails,
          auth.crops
        );
        if (auth.token) {
          saveAuthStorage(auth.token, nextUser);
        }
      }

      return {
        farms: nextFarms,
        nextUser,
        farmId,
        message: serverMsg || 'Farm deleted successfully.',
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to delete farm.'));
    }
  },
  {
    condition: (farmId, { getState }) => {
      const { auth } = getState();
      if (!auth.isAuthenticated || auth.deletingFarmId !== null || auth.updatingFarmId !== null) {
        return false;
      }
      return farmId > 0;
    },
  }
);

function enforceSinglePrimaryCrop(
  items: FarmingDetailRecord[],
  preferredDetailId?: number | null,
  preferredCropId?: number | null
): FarmingDetailRecord[] {
  if (items.length === 0) return items;

  let winnerId: number | null = null;
  if (preferredDetailId && items.some((item) => item.id === preferredDetailId)) {
    winnerId = preferredDetailId;
  } else {
    const flagged = items.filter((item) => item.primary_crop === 1);
    if (flagged.length === 1) {
      winnerId = flagged[0].id;
    } else if (flagged.length > 1) {
      const byCrop =
        preferredCropId && preferredCropId > 0
          ? flagged.find((item) => item.crop_id === preferredCropId)
          : undefined;
      winnerId = (byCrop ?? flagged[0]).id;
    }
  }

  if (winnerId === null) return items;
  return items.map((item) => ({
    ...item,
    primary_crop: item.id === winnerId ? 1 : 0,
  }));
}

async function demoteOtherPrimaryCropsOnServer(
  prevItems: FarmingDetailRecord[],
  keepDetailId: number | null,
  signal?: AbortSignal
): Promise<void> {
  const others = prevItems.filter(
    (item) =>
      item.id > 0 &&
      item.primary_crop === 1 &&
      (keepDetailId === null || item.id !== keepDetailId)
  );
  if (others.length === 0) return;

  await Promise.allSettled(
    others.map((other) => {
      const otherHoldingParts = splitHoldingParts(other.farm_holding);
      const body: Record<string, unknown> = {
        crop_variety: (other.crop_variety || '').trim(),
        ...(other.cultivation_start_date?.trim()
          ? { cultivation_start_date: other.cultivation_start_date.trim() }
          : {}),
        ...(other.expected_harvest_date?.trim()
          ? { expected_harvest_date: other.expected_harvest_date.trim() }
          : {}),
        farming_type: (other.farming_type || '').trim(),
        irrigation_method: (other.irrigation_method || '').trim(),
        soil_type: (other.soil_type || '').trim(),
        sowing_method: (other.sowing_method || '').trim(),
        water_source: (other.water_source || '').trim(),
        ...(otherHoldingParts.farm_holding > 0 || otherHoldingParts.farm_holding_decimal > 0
          ? {
              farm_holding: otherHoldingParts.farm_holding,
              farm_holding_decimal:
                typeof other.farm_holding_decimal === 'number' &&
                Number.isFinite(other.farm_holding_decimal)
                  ? Math.min(99, Math.max(0, Math.trunc(other.farm_holding_decimal)))
                  : otherHoldingParts.farm_holding_decimal,
            }
          : {}),
        ...(other.agriculture_year?.trim()
          ? { agriculture_year: other.agriculture_year.trim() }
          : {}),
        ...(other.season?.trim() ? { season: other.season.trim().toLowerCase() } : {}),
        ...(other.crop_category?.trim() ? { crop_category: other.crop_category.trim() } : {}),
        primary_crop: 0,
      };
      return apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.UPDATE_FARMING_CROP_DETAILS(other.id)}`,
        {
          method: 'PUT',
          headers: {
            ...AUTH_REQUEST_HEADERS,
            ...getAuthHeaders(),
          },
          body: JSON.stringify(body),
          signal,
        },
        'api'
      );
    })
  );
}

function reconcileUserAfterFarmingDetailsChange(
  baseUser: UserProfile,
  nextFarmingDetails: FarmingDetailRecord[],
  crops: CropOptionItem[]
): UserProfile {
  const normalizedDetails = enforceSinglePrimaryCrop(
    nextFarmingDetails,
    null,
    baseUser.cropId
  );
  const updatedUser: UserProfile = {
    ...baseUser,
    farmingDetails: normalizedDetails,
    registeredParcelsCount: normalizedDetails.length,
  };

  if (normalizedDetails.length === 0) {
    updatedUser.farmingDetailsId = undefined;
    return updatedUser;
  }

  const flaggedPrimary = normalizedDetails.find((item) => item.primary_crop === 1);
  const currentPrimaryStillPresent = normalizedDetails.some(
    (item) =>
      (updatedUser.farmingDetailsId && item.id === updatedUser.farmingDetailsId) ||
      (updatedUser.cropId && item.crop_id === updatedUser.cropId)
  );

  const chosen = flaggedPrimary ?? (currentPrimaryStillPresent ? null : normalizedDetails[0]);
  if (chosen) {
    updatedUser.cropId = chosen.crop_id;
    updatedUser.primaryCrop =
      chosen.crop_name ||
      crops.find((c) => c.id === chosen.crop_id)?.label ||
      updatedUser.primaryCrop;
    updatedUser.farmingDetailsId = chosen.id;
  }

  return updatedUser;
}

function enrichFarmingDetailsWithContext(
  items: FarmingDetailRecord[],
  prevList: FarmingDetailRecord[],
  farms: FarmRecord[],
  crops: CropOptionItem[]
): FarmingDetailRecord[] {
  const prevById = new Map(prevList.map((p) => [p.id, p]));
  const farmById = new Map(farms.map((f) => [f.farm_id, f]));
  const cropById = new Map(crops.map((c) => [c.id, c]));

  return items.map((item) => {
    const prev = prevById.get(item.id);
    const resolvedFarmId = item.farm_id ?? prev?.farm_id;
    const matchedFarm = resolvedFarmId ? farmById.get(resolvedFarmId) : undefined;
    const resolvedFarmName =
      item.farm_name || matchedFarm?.farm_name || prev?.farm_name || undefined;
    const resolvedCropName =
      item.crop_name || cropById.get(item.crop_id)?.label || prev?.crop_name || '';

    const stateId = item.state_id ?? matchedFarm?.state_id ?? prev?.state_id;
    const stateName = item.state_name || matchedFarm?.state || prev?.state_name;
    const districtId = item.district_id ?? matchedFarm?.district_id ?? prev?.district_id;
    const districtName = item.district_name || matchedFarm?.district || prev?.district_name;
    const villageId = item.village_id ?? matchedFarm?.village_id ?? prev?.village_id;
    const villageName = item.village_name || matchedFarm?.village || prev?.village_name;
    const pincode = item.pincode || matchedFarm?.pincode || prev?.pincode;

    return {
      ...item,
      ...(resolvedFarmId ? { farm_id: resolvedFarmId } : {}),
      ...(resolvedFarmName ? { farm_name: resolvedFarmName } : {}),
      crop_name: resolvedCropName,
      ...(item.agriculture_year || prev?.agriculture_year
        ? { agriculture_year: item.agriculture_year ?? prev?.agriculture_year }
        : {}),
      ...(item.season || prev?.season
        ? { season: item.season ?? prev?.season }
        : {}),
      ...(item.primary_crop !== undefined
        ? { primary_crop: item.primary_crop }
        : prev?.primary_crop !== undefined
          ? { primary_crop: prev.primary_crop }
          : {}),
      ...(item.crop_category || prev?.crop_category
        ? { crop_category: item.crop_category ?? prev?.crop_category }
        : {}),
      ...(stateId ? { state_id: stateId } : {}),
      ...(stateName ? { state_name: stateName } : {}),
      ...(districtId ? { district_id: districtId } : {}),
      ...(districtName ? { district_name: districtName } : {}),
      ...(villageId ? { village_id: villageId } : {}),
      ...(villageName ? { village_name: villageName } : {}),
      ...(pincode ? { pincode } : {}),
    };
  });
}

/**
 * Fetches the authenticated farmer's cultivated crops via GET /api/crop/farmingDetails.
 */
export const fetchFarmingDetails = createAsyncThunk<
  FarmingDetailRecord[],
  { force?: boolean } | void,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/fetchFarmingDetails',
  async (_arg, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    if (!auth.isAuthenticated) {
      return rejectWithValue('Sign in required to load cultivated crops.');
    }

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARMING_DETAILS}`,
        {
          method: 'GET',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = typeof data?.message === 'string' ? data.message : '';

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to fetch crop farming details.');
      }

      const rawList =
        data?.data?.farming_details ??
        data?.farming_details ??
        (Array.isArray(data?.data) ? data.data : []);
      const normalized = normalizeFarmingDetailsList(rawList);
      const prevList = Array.isArray(auth.user?.farmingDetails)
        ? auth.user.farmingDetails
        : [];
      return enrichFarmingDetailsWithContext(normalized, prevList, auth.farms, auth.crops);
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to load crop farming details.'));
    }
  },
  {
    condition: (arg, { getState }) => {
      const { auth } = getState();
      if (!auth.isAuthenticated || auth.farmingDetailsLoading) return false;
      if (auth.farmingDetailsLoaded && !(arg && arg.force)) return false;
      if (auth.farmingDetailsError && !(arg && arg.force)) return false;
      return true;
    },
  }
);

/**
 * Adds a cultivated crop to a specific farm via POST /api/crop/addFarmingCropDetails
 * and refreshes cultivated crop details from GET /api/crop/farmingDetails.
 */
export const addFarmingDetail = createAsyncThunk<
  { user: UserProfile; message: string; addedRecord?: FarmingDetailRecord | null },
  AddFarmingDetailPayload,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/addFarmingDetail',
  async (payload, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    const decoded = auth.token ? decodeJwtPayload(auth.token) : null;
    const userId = resolveNumericUserId(auth.user, decoded);
    if (!auth.isAuthenticated || !auth.user || !userId) {
      return rejectWithValue('Sign in required to add crop details.');
    }

    const hasHoldingWhole =
      typeof payload.farm_holding === 'number' &&
      Number.isFinite(payload.farm_holding) &&
      payload.farm_holding >= 0;
    const hasHoldingDec =
      typeof payload.farm_holding_decimal === 'number' &&
      Number.isFinite(payload.farm_holding_decimal) &&
      payload.farm_holding_decimal >= 0;
    const holdingParts =
      hasHoldingDec
        ? {
            farm_holding: hasHoldingWhole ? Math.trunc(payload.farm_holding!) : 0,
            farm_holding_decimal: Math.min(99, Math.trunc(payload.farm_holding_decimal!)),
          }
        : hasHoldingWhole && payload.farm_holding! > 0
          ? splitHoldingParts(payload.farm_holding!)
          : null;

    const requestBody: Record<string, unknown> = {
      farm_id: Math.trunc(payload.farm_id),
      crop_id: Math.trunc(payload.crop_id),
      crop_variety: (payload.crop_variety || '').trim(),
      cultivation_start_date: (payload.cultivation_start_date || '').trim() || undefined,
      expected_harvest_date: (payload.expected_harvest_date || '').trim() || undefined,
      farming_type: (payload.farming_type || '').trim(),
      irrigation_method: (payload.irrigation_method || '').trim(),
      soil_type: (payload.soil_type || '').trim(),
      sowing_method: (payload.sowing_method || '').trim(),
      water_source: (payload.water_source || '').trim(),
      ...(holdingParts &&
      (holdingParts.farm_holding > 0 || holdingParts.farm_holding_decimal > 0)
        ? {
            farm_holding: holdingParts.farm_holding,
            farm_holding_decimal: holdingParts.farm_holding_decimal,
          }
        : {}),
      ...(payload.agriculture_year && payload.agriculture_year.trim()
        ? { agriculture_year: payload.agriculture_year.trim() }
        : {}),
      ...(payload.season && payload.season.trim()
        ? { season: payload.season.trim().toLowerCase() }
        : {}),
      primary_crop: payload.primary_crop === 1 ? 1 : 0,
      ...(payload.crop_category && payload.crop_category.trim()
        ? { crop_category: payload.crop_category.trim() }
        : {}),
    };

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.ADD_FARMING_CROP_DETAILS}`,
        {
          method: 'POST',
          headers: {
            ...AUTH_REQUEST_HEADERS,
            ...getAuthHeaders(),
          },
          body: JSON.stringify(requestBody),
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = extractApiErrorMessage(data, '');

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to add crop details.');
      }

      const rawList = data?.data?.farming_details ?? data?.farming_details;
      let nextFarmingDetails: FarmingDetailRecord[] = normalizeFarmingDetailsList(rawList);
      const createdObj = data?.data?.farming_detail ?? data?.data ?? data?.farming_detail;
      const createdRecord = normalizeFarmingDetailRecord(createdObj);

      const prevFarmingDetails = Array.isArray(auth.user.farmingDetails)
        ? auth.user.farmingDetails
        : [];
      const matchedFarm = auth.farms.find((f) => f.farm_id === payload.farm_id);
      const resolvedPayloadFarmName = payload.farm_name?.trim() || matchedFarm?.farm_name;

      if (nextFarmingDetails.length === 0) {
        try {
          const detailsRes = await apiFetch(
            `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARMING_DETAILS}`,
            {
              method: 'GET',
              headers: {
                accept: '*/*',
                ...getAuthHeaders(),
              },
              signal,
            },
            'api'
          );
          const detailsJson = await detailsRes.json().catch(() => null);
          if (detailsRes.ok && detailsJson?.success !== false) {
            const fetchedRaw =
              detailsJson?.data?.farming_details ??
              detailsJson?.farming_details ??
              (Array.isArray(detailsJson?.data) ? detailsJson.data : []);
            nextFarmingDetails = normalizeFarmingDetailsList(fetchedRaw);
          }
        } catch {
          // Fallback to createdRecord merge if GET /farmingDetails fails transiently
        }
      }

      if (nextFarmingDetails.length === 0 && createdRecord) {
        const cropLabel =
          createdRecord.crop_name ||
          auth.crops.find((c) => c.id === createdRecord.crop_id)?.label ||
          '';
        const enrichedRecord: FarmingDetailRecord = {
          ...createdRecord,
          farm_id: createdRecord.farm_id ?? Math.trunc(payload.farm_id),
          ...(createdRecord.farm_name || resolvedPayloadFarmName
            ? { farm_name: createdRecord.farm_name ?? resolvedPayloadFarmName }
            : {}),
          crop_name: cropLabel,
          ...(createdRecord.state_id || matchedFarm?.state_id
            ? { state_id: createdRecord.state_id ?? matchedFarm?.state_id ?? undefined }
            : {}),
          ...(createdRecord.state_name || matchedFarm?.state
            ? { state_name: createdRecord.state_name ?? matchedFarm?.state ?? undefined }
            : {}),
          ...(createdRecord.district_id || matchedFarm?.district_id
            ? { district_id: createdRecord.district_id ?? matchedFarm?.district_id ?? undefined }
            : {}),
          ...(createdRecord.district_name || matchedFarm?.district
            ? { district_name: createdRecord.district_name ?? matchedFarm?.district ?? undefined }
            : {}),
          ...(createdRecord.village_id || matchedFarm?.village_id
            ? { village_id: createdRecord.village_id ?? matchedFarm?.village_id ?? undefined }
            : {}),
          ...(createdRecord.village_name || matchedFarm?.village
            ? { village_name: createdRecord.village_name ?? matchedFarm?.village ?? undefined }
            : {}),
          ...(createdRecord.pincode || matchedFarm?.pincode
            ? { pincode: createdRecord.pincode ?? matchedFarm?.pincode ?? undefined }
            : {}),
        };
        const deduped = prevFarmingDetails.filter((item) => item.id !== enrichedRecord.id);
        nextFarmingDetails = [...deduped, enrichedRecord];
      } else if (nextFarmingDetails.length > 0) {
        const withContext = enrichFarmingDetailsWithContext(
          nextFarmingDetails,
          prevFarmingDetails,
          auth.farms,
          auth.crops
        );
        nextFarmingDetails = withContext.map((item) => {
          const matchesCreated = createdRecord && item.id === createdRecord.id;
          const matchesJustAdded =
            !createdRecord &&
            item.crop_id === payload.crop_id &&
            !prevFarmingDetails.some((p) => p.id === item.id);
          if (!matchesCreated && !matchesJustAdded) return item;
          return {
            ...item,
            farm_id: item.farm_id ?? Math.trunc(payload.farm_id),
            ...(item.farm_name || resolvedPayloadFarmName
              ? { farm_name: item.farm_name ?? resolvedPayloadFarmName }
              : {}),
          };
        });
      }

      let addedDetailId: number | null = createdRecord?.id ?? null;
      if (addedDetailId === null) {
        const newlyAdded = nextFarmingDetails.find(
          (item) =>
            item.crop_id === payload.crop_id &&
            !prevFarmingDetails.some((p) => p.id === item.id)
        );
        if (newlyAdded) {
          addedDetailId = newlyAdded.id;
        }
      }

      if (payload.primary_crop === 1) {
        await demoteOtherPrimaryCropsOnServer(prevFarmingDetails, addedDetailId, signal);
        nextFarmingDetails = enforceSinglePrimaryCrop(
          nextFarmingDetails,
          addedDetailId,
          payload.crop_id
        );
      } else {
        nextFarmingDetails = enforceSinglePrimaryCrop(
          nextFarmingDetails,
          null,
          auth.user.cropId
        );
      }

      const mergedUser = reconcileUserAfterFarmingDetailsChange(
        auth.user,
        nextFarmingDetails,
        auth.crops
      );

      if (payload.primary_crop === 1) {
        const targetItem =
          (addedDetailId !== null
            ? nextFarmingDetails.find((item) => item.id === addedDetailId)
            : undefined) ??
          nextFarmingDetails.find((item) => item.crop_id === payload.crop_id);
        if (targetItem && targetItem.crop_id > 0) {
          mergedUser.cropId = targetItem.crop_id;
          mergedUser.primaryCrop =
            targetItem.crop_name ||
            auth.crops.find((c) => c.id === targetItem.crop_id)?.label ||
            mergedUser.primaryCrop;
          mergedUser.farmingDetailsId = targetItem.id;
        }
      }

      if (auth.token) {
        saveAuthStorage(auth.token, mergedUser);
      }

      return {
        user: mergedUser,
        message: serverMsg || 'Crop added successfully.',
        addedRecord:
          (addedDetailId !== null
            ? mergedUser.farmingDetails?.find((item) => item.id === addedDetailId)
            : undefined) ??
          createdRecord ??
          mergedUser.farmingDetails?.[mergedUser.farmingDetails.length - 1] ??
          null,
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to add crop details.'));
    }
  },
  {
    condition: (payload, { getState }) => {
      const { auth } = getState();
      if (!auth.isAuthenticated || auth.addingFarmingDetail) return false;
      return (
        typeof payload.farm_id === 'number' &&
        Number.isFinite(payload.farm_id) &&
        payload.farm_id > 0 &&
        typeof payload.crop_id === 'number' &&
        Number.isFinite(payload.crop_id) &&
        payload.crop_id > 0
      );
    },
  }
);

/**
 * Updates a cultivated crop via PUT /api/crop/updateFarmingCropDetails/{id}.
 */
export const updateFarmingDetail = createAsyncThunk<
  { user: UserProfile; message: string; updatedRecord?: FarmingDetailRecord | null },
  UpdateFarmingDetailPayload,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/updateFarmingDetail',
  async (payload, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    if (!auth.isAuthenticated || !auth.user) {
      return rejectWithValue('Sign in required to update crop details.');
    }

    const detailId = Math.trunc(payload.id);
    const hasHoldingWhole =
      typeof payload.farm_holding === 'number' &&
      Number.isFinite(payload.farm_holding) &&
      payload.farm_holding >= 0;
    const hasHoldingDec =
      typeof payload.farm_holding_decimal === 'number' &&
      Number.isFinite(payload.farm_holding_decimal) &&
      payload.farm_holding_decimal >= 0;
    const holdingParts =
      hasHoldingDec
        ? {
            farm_holding: hasHoldingWhole ? Math.trunc(payload.farm_holding!) : 0,
            farm_holding_decimal: Math.min(99, Math.trunc(payload.farm_holding_decimal!)),
          }
        : hasHoldingWhole && payload.farm_holding! > 0
          ? splitHoldingParts(payload.farm_holding!)
          : null;

    const requestBody: Record<string, unknown> = {
      crop_variety: (payload.crop_variety || '').trim(),
      ...(payload.cultivation_start_date && payload.cultivation_start_date.trim()
        ? { cultivation_start_date: payload.cultivation_start_date.trim() }
        : {}),
      ...(payload.expected_harvest_date && payload.expected_harvest_date.trim()
        ? { expected_harvest_date: payload.expected_harvest_date.trim() }
        : {}),
      farming_type: (payload.farming_type || '').trim(),
      irrigation_method: (payload.irrigation_method || '').trim(),
      soil_type: (payload.soil_type || '').trim(),
      sowing_method: (payload.sowing_method || '').trim(),
      water_source: (payload.water_source || '').trim(),
      ...(holdingParts &&
      (holdingParts.farm_holding > 0 || holdingParts.farm_holding_decimal > 0)
        ? {
            farm_holding: holdingParts.farm_holding,
            farm_holding_decimal: holdingParts.farm_holding_decimal,
          }
        : {}),
      ...(payload.agriculture_year && payload.agriculture_year.trim()
        ? { agriculture_year: payload.agriculture_year.trim() }
        : {}),
      ...(payload.season && payload.season.trim()
        ? { season: payload.season.trim().toLowerCase() }
        : {}),
      ...(typeof payload.primary_crop === 'number'
        ? { primary_crop: payload.primary_crop }
        : {}),
      ...(payload.crop_category !== undefined
        ? { crop_category: payload.crop_category.trim() }
        : {}),
    };

    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.UPDATE_FARMING_CROP_DETAILS(detailId)}`,
        {
          method: 'PUT',
          headers: {
            ...AUTH_REQUEST_HEADERS,
            ...getAuthHeaders(),
          },
          body: JSON.stringify(requestBody),
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = extractApiErrorMessage(data, '');

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to update crop details.');
      }

      const updatedObj = data?.data?.farming_detail ?? data?.data ?? data?.farming_detail;
      const updatedRecord = normalizeFarmingDetailRecord(updatedObj);
      const prevFarmingDetails = Array.isArray(auth.user.farmingDetails)
        ? auth.user.farmingDetails
        : [];
      const prevMatch = prevFarmingDetails.find((p) => p.id === detailId);
      const resolvedFarmId = updatedRecord?.farm_id ?? payload.farm_id ?? prevMatch?.farm_id;
      const matchedFarm = resolvedFarmId
        ? auth.farms.find((f) => f.farm_id === resolvedFarmId)
        : undefined;
      const resolvedFarmName =
        updatedRecord?.farm_name ||
        payload.farm_name?.trim() ||
        matchedFarm?.farm_name ||
        prevMatch?.farm_name;

      let nextFarmingDetails: FarmingDetailRecord[] | null = null;
      try {
        const detailsRes = await apiFetch(
          `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARMING_DETAILS}`,
          {
            method: 'GET',
            headers: {
              accept: '*/*',
              ...getAuthHeaders(),
            },
            signal,
          },
          'api'
        );
        const detailsJson = await detailsRes.json().catch(() => null);
        if (detailsRes.ok && detailsJson?.success !== false) {
          const fetchedRaw =
            detailsJson?.data?.farming_details ??
            detailsJson?.farming_details ??
            (Array.isArray(detailsJson?.data) ? detailsJson.data : []);
          nextFarmingDetails = normalizeFarmingDetailsList(fetchedRaw);
        }
      } catch {
        // Fallback to local update
      }

      const mergePayloadOverrides = (item: FarmingDetailRecord): FarmingDetailRecord => {
        if (item.id !== detailId) return item;
        return {
          ...item,
          ...(resolvedFarmId ? { farm_id: resolvedFarmId } : {}),
          ...(resolvedFarmName ? { farm_name: resolvedFarmName } : {}),
          ...(payload.agriculture_year !== undefined
            ? { agriculture_year: payload.agriculture_year.trim() || undefined }
            : {}),
          ...(payload.season !== undefined
            ? { season: payload.season.trim() || undefined }
            : {}),
          ...(typeof payload.primary_crop === 'number'
            ? { primary_crop: payload.primary_crop }
            : {}),
          ...(payload.crop_category !== undefined
            ? { crop_category: payload.crop_category.trim() || undefined }
            : {}),
        };
      };

      if (!nextFarmingDetails || nextFarmingDetails.length === 0) {
        const fallbackCombined = holdingParts
          ? combineHoldingParts(holdingParts.farm_holding, holdingParts.farm_holding_decimal)
          : null;
        const fallbackItem: FarmingDetailRecord = updatedRecord
          ? mergePayloadOverrides({
              ...prevMatch,
              ...updatedRecord,
              crop_name:
                updatedRecord.crop_name ||
                prevMatch?.crop_name ||
                auth.crops.find((c) => c.id === updatedRecord.crop_id)?.label ||
                '',
            })
          : mergePayloadOverrides({
              ...(prevMatch || {
                id: detailId,
                crop_id: payload.crop_id || 0,
                crop_name: '',
                farm_holding: '',
                crop_variety: '',
                cultivation_start_date: '',
                expected_harvest_date: '',
                farming_type: '',
                irrigation_method: '',
                soil_type: '',
                sowing_method: '',
                water_source: '',
              }),
              ...(fallbackCombined !== null
                ? {
                    farm_holding: String(fallbackCombined),
                    farm_holding_decimal: holdingParts?.farm_holding_decimal,
                  }
                : {}),
              ...(payload.crop_variety !== undefined ? { crop_variety: payload.crop_variety } : {}),
              ...(payload.cultivation_start_date !== undefined
                ? { cultivation_start_date: payload.cultivation_start_date }
                : {}),
              ...(payload.expected_harvest_date !== undefined
                ? { expected_harvest_date: payload.expected_harvest_date }
                : {}),
              ...(payload.farming_type !== undefined ? { farming_type: payload.farming_type } : {}),
              ...(payload.irrigation_method !== undefined
                ? { irrigation_method: payload.irrigation_method }
                : {}),
              ...(payload.soil_type !== undefined ? { soil_type: payload.soil_type } : {}),
              ...(payload.sowing_method !== undefined ? { sowing_method: payload.sowing_method } : {}),
              ...(payload.water_source !== undefined ? { water_source: payload.water_source } : {}),
            });
        nextFarmingDetails = prevFarmingDetails.some((p) => p.id === detailId)
          ? prevFarmingDetails.map((p) => (p.id === detailId ? fallbackItem : p))
          : [...prevFarmingDetails, fallbackItem];
      } else {
        nextFarmingDetails = enrichFarmingDetailsWithContext(
          nextFarmingDetails,
          prevFarmingDetails,
          auth.farms,
          auth.crops
        ).map(mergePayloadOverrides);
      }

      if (payload.primary_crop === 1) {
        await demoteOtherPrimaryCropsOnServer(prevFarmingDetails, detailId, signal);
        nextFarmingDetails = enforceSinglePrimaryCrop(
          nextFarmingDetails,
          detailId,
          payload.crop_id
        );
      } else {
        nextFarmingDetails = enforceSinglePrimaryCrop(
          nextFarmingDetails,
          null,
          auth.user.cropId
        );
      }

      const mergedUser = reconcileUserAfterFarmingDetailsChange(
        auth.user,
        nextFarmingDetails,
        auth.crops
      );

      if (payload.primary_crop === 1) {
        const targetItem = nextFarmingDetails.find((item) => item.id === detailId);
        if (targetItem && targetItem.crop_id > 0) {
          mergedUser.cropId = targetItem.crop_id;
          mergedUser.primaryCrop =
            targetItem.crop_name ||
            auth.crops.find((c) => c.id === targetItem.crop_id)?.label ||
            mergedUser.primaryCrop;
          mergedUser.farmingDetailsId = targetItem.id;
        }
      }

      if (auth.token) {
        saveAuthStorage(auth.token, mergedUser);
      }

      return {
        user: mergedUser,
        message: serverMsg || 'Crop details updated successfully.',
        updatedRecord:
          mergedUser.farmingDetails?.find((item) => item.id === detailId) ??
          updatedRecord ??
          null,
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to update crop details.'));
    }
  },
  {
    condition: (payload, { getState }) => {
      const { auth } = getState();
      if (
        !auth.isAuthenticated ||
        auth.updatingFarmingDetailId !== null ||
        auth.deletingFarmingDetailId !== null
      ) {
        return false;
      }
      return typeof payload.id === 'number' && Number.isFinite(payload.id) && payload.id > 0;
    },
  }
);

/**
 * Deletes a cultivated crop via DELETE /api/crop/deleteFarmingCropDetails/{id}.
 */
export const deleteFarmingDetail = createAsyncThunk<
  { user: UserProfile; message: string; deletedId: number },
  number,
  { state: { auth: AuthState }; rejectValue: string }
>(
  'auth/deleteFarmingDetail',
  async (idRaw, { getState, rejectWithValue, signal }) => {
    const { auth } = getState();
    if (!auth.isAuthenticated || !auth.user) {
      return rejectWithValue('Sign in required to delete crop.');
    }

    const detailId = Math.trunc(idRaw);
    try {
      const response = await apiFetch(
        `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.DELETE_FARMING_CROP_DETAILS(detailId)}`,
        {
          method: 'DELETE',
          headers: {
            accept: '*/*',
            ...getAuthHeaders(),
          },
          signal,
        },
        'api'
      );

      const data = await response.json().catch(() => ({}));
      const serverMsg = extractApiErrorMessage(data, '');

      if (!response.ok || data?.success === false) {
        return rejectWithValue(serverMsg || 'Failed to delete crop.');
      }

      const prevFarmingDetails = Array.isArray(auth.user.farmingDetails)
        ? auth.user.farmingDetails
        : [];
      let nextFarmingDetails: FarmingDetailRecord[] | null = null;

      try {
        const detailsRes = await apiFetch(
          `${AUTH_API_BASE_URL}${AUTH_ENDPOINTS.FARMING_DETAILS}`,
          {
            method: 'GET',
            headers: {
              accept: '*/*',
              ...getAuthHeaders(),
            },
            signal,
          },
          'api'
        );
        const detailsJson = await detailsRes.json().catch(() => null);
        if (detailsRes.ok && detailsJson?.success !== false) {
          const fetchedRaw =
            detailsJson?.data?.farming_details ??
            detailsJson?.farming_details ??
            (Array.isArray(detailsJson?.data) ? detailsJson.data : []);
          nextFarmingDetails = enrichFarmingDetailsWithContext(
            normalizeFarmingDetailsList(fetchedRaw),
            prevFarmingDetails,
            auth.farms,
            auth.crops
          );
        }
      } catch {
        // Fallback to local filter
      }

      if (!nextFarmingDetails) {
        nextFarmingDetails = prevFarmingDetails.filter((item) => item.id !== detailId);
      }

      const mergedUser = reconcileUserAfterFarmingDetailsChange(
        auth.user,
        nextFarmingDetails,
        auth.crops
      );

      if (auth.token) {
        saveAuthStorage(auth.token, mergedUser);
      }

      return {
        user: mergedUser,
        deletedId: detailId,
        message: serverMsg || 'Crop deleted successfully.',
      };
    } catch (err) {
      return rejectWithValue(formatNetworkError(err, 'Unable to delete crop.'));
    }
  },
  {
    condition: (id, { getState }) => {
      const { auth } = getState();
      if (
        !auth.isAuthenticated ||
        auth.deletingFarmingDetailId !== null ||
        auth.updatingFarmingDetailId !== null
      ) {
        return false;
      }
      return typeof id === 'number' && Number.isFinite(id) && id > 0;
    },
  }
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    openAuthModal(state) {
      state.isAuthModalOpen = true;
      state.error = null;
    },
    closeAuthModal(state) {
      state.isAuthModalOpen = false;
      state.error = null;
      state.statusMessage = null;
      state.authStep = 'mobile';
      state.sendingOtp = false;
      state.registering = false;
      state.verifyingOtp = false;
      state.lastFailedVerifyKey = null;
    },
    setAuthStep(
      state,
      action: PayloadAction<{ step: AuthStep; mobile?: string; countryIso?: string }>
    ) {
      state.authStep = action.payload.step;
      if (action.payload.countryIso) {
        state.pendingCountryIso = action.payload.countryIso;
      }
      if (typeof action.payload.mobile === 'string') {
        state.pendingPhone = action.payload.mobile
          ? normalizeFullPhone(action.payload.mobile, state.pendingCountryIso)
          : '';
      }
      state.error = null;
      state.statusMessage = null;
      state.lastFailedVerifyKey = null;
    },
    clearAuthMessages(state) {
      if (state.error) state.error = null;
      if (state.lastFailedVerifyKey) state.lastFailedVerifyKey = null;
    },
    logout(state) {
      clearAuthStorage();
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.authStep = 'mobile';
      state.otpOrigin = 'login';
      state.pendingPhone = '';
      state.pendingCountryIso = DEFAULT_COUNTRY_ISO;
      state.pendingRegisterData = null;
      state.statusMessage = null;
      state.error = null;
      state.lastOtpMobile = null;
      state.lastOtpSentAt = 0;
      state.lastFailedVerifyKey = null;
      state.farms = [];
      state.farmsLoading = false;
      state.farmsLoaded = false;
      state.addingFarm = false;
      state.updatingFarmId = null;
      state.deletingFarmId = null;
      state.farmsError = null;
      state.farmingDetailsLoading = false;
      state.farmingDetailsLoaded = false;
      state.farmingDetailsError = null;
      state.profileLoading = false;
      state.profileLoaded = false;
      state.profileUpdating = false;
      state.addingFarmingDetail = false;
      state.updatingFarmingDetailId = null;
      state.deletingFarmingDetailId = null;
      state.locationSyncing = false;
      state.profileError = null;
      state.lastProfileUserId = null;
    },
    updateUserProfile(state, action: PayloadAction<Partial<UserProfile>>) {
      if (!state.user) return;
      const merged: UserProfile = {
        ...state.user,
        ...action.payload,
      };
      const locationParts = [merged.village, merged.district, merged.state].filter(Boolean);
      if (locationParts.length > 0) {
        merged.location = locationParts.join(', ');
      } else if (merged.country) {
        merged.location = merged.country;
      }
      state.user = merged;
      if (state.token) {
        saveAuthStorage(state.token, merged);
      }
    },
  },
  extraReducers: (builder) => {
    builder
      // sendOtp
      .addCase(sendOtp.pending, (state) => {
        state.sendingOtp = true;
        state.error = null;
        state.statusMessage = null;
      })
      .addCase(sendOtp.fulfilled, (state, action) => {
        state.sendingOtp = false;
        state.pendingPhone = action.payload.mobile;
        state.pendingCountryIso = action.payload.countryIso;
        state.error = null;

        if (action.payload.outcome === 'needs_registration') {
          state.authStep = 'register';
          state.statusMessage = action.payload.message;
          if (
            state.pendingRegisterData &&
            normalizeFullPhone(state.pendingRegisterData.mobile, action.payload.countryIso) !==
              action.payload.mobile
          ) {
            state.pendingRegisterData = null;
          }
        } else {
          state.authStep = 'otp';
          if (!action.payload.reusedRecentOtp) {
            state.otpOrigin = 'login';
            state.lastOtpMobile = action.payload.mobile;
            state.lastOtpSentAt = Date.now();
          } else {
            const hasPendingForNumber =
              state.pendingRegisterData &&
              normalizeFullPhone(state.pendingRegisterData.mobile, action.payload.countryIso) ===
                action.payload.mobile;
            if (!hasPendingForNumber) {
              state.otpOrigin = 'login';
            }
          }
          state.statusMessage = action.payload.message;
          state.lastFailedVerifyKey = null;
        }
      })
      .addCase(sendOtp.rejected, (state, action) => {
        state.sendingOtp = false;
        if (!action.meta.condition) {
          state.error = action.payload || 'Failed to send OTP.';
        }
      })
      // registerUser
      .addCase(registerUser.pending, (state) => {
        state.registering = true;
        state.error = null;
        state.statusMessage = null;
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        state.registering = false;
        state.error = null;

        if (action.payload.outcome === 'authenticated') {
          state.token = action.payload.token;
          state.user = action.payload.user;
          state.isAuthenticated = true;
          state.isAuthModalOpen = false;
          state.authStep = 'mobile';
          state.pendingPhone = '';
          state.pendingCountryIso = DEFAULT_COUNTRY_ISO;
          state.pendingRegisterData = null;
          state.statusMessage = null;
          state.profileLoaded = false;
          state.profileError = null;
          state.farms = [];
          state.farmsLoaded = false;
          state.farmsError = null;
          state.farmingDetailsLoaded = false;
          state.farmingDetailsError = null;
        } else if (action.payload.outcome === 'already_registered') {
          state.pendingPhone = action.payload.mobile;
          state.pendingCountryIso = action.payload.countryIso;
          state.authStep = 'mobile';
          state.statusMessage = action.payload.message;
        } else {
          state.pendingPhone = action.payload.mobile;
          state.pendingCountryIso = action.payload.countryIso;
          state.pendingRegisterData = action.payload.registerData;
          state.otpOrigin = 'register';
          state.authStep = 'otp';
          state.statusMessage = action.payload.message;
          state.lastOtpMobile = action.payload.mobile;
          state.lastOtpSentAt = Date.now();
          state.lastFailedVerifyKey = null;
        }
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.registering = false;
        if (!action.meta.condition) {
          state.error = action.payload || 'Registration failed.';
        }
      })
      // verifyOtp
      .addCase(verifyOtp.pending, (state) => {
        state.verifyingOtp = true;
        state.error = null;
      })
      .addCase(verifyOtp.fulfilled, (state, action) => {
        state.verifyingOtp = false;
        state.token = action.payload.token;
        state.user = action.payload.user;
        state.isAuthenticated = true;
        state.isAuthModalOpen = false;
        state.authStep = 'mobile';
        state.otpOrigin = 'login';
        state.pendingPhone = '';
        state.pendingCountryIso = DEFAULT_COUNTRY_ISO;
        state.pendingRegisterData = null;
        state.statusMessage = null;
        state.error = null;
        state.lastOtpMobile = null;
        state.lastOtpSentAt = 0;
        state.lastFailedVerifyKey = null;
        state.profileLoaded = false;
        state.profileError = null;
        state.farms = [];
        state.farmsLoaded = false;
        state.farmsError = null;
        state.farmingDetailsLoaded = false;
        state.farmingDetailsError = null;
      })
      .addCase(verifyOtp.rejected, (state, action) => {
        state.verifyingOtp = false;
        if (action.payload) {
          state.error = action.payload.message;
          state.lastFailedVerifyKey = action.payload.verifyKey;
        } else if (!action.meta.condition) {
          state.error = 'OTP verification failed.';
        }
      })
      // fetchCropList
      .addCase(fetchCropList.pending, (state) => {
        state.cropsLoading = true;
        state.cropsError = null;
      })
      .addCase(fetchCropList.fulfilled, (state, action) => {
        state.cropsLoading = false;
        state.cropsLoaded = true;
        state.crops = action.payload;
        state.cropsError = null;
      })
      .addCase(fetchCropList.rejected, (state, action) => {
        state.cropsLoading = false;
        if (!action.meta.condition) {
          state.cropsError = action.payload || 'Failed to load crops.';
        }
      })
      // fetchUserProfile
      .addCase(fetchUserProfile.pending, (state) => {
        state.profileLoading = true;
        state.profileError = null;
      })
      .addCase(fetchUserProfile.fulfilled, (state, action) => {
        state.profileLoading = false;
        state.profileLoaded = true;
        state.profileError = null;
        state.lastProfileUserId = action.payload.userId;
        state.user = action.payload.user;
      })
      .addCase(fetchUserProfile.rejected, (state, action) => {
        state.profileLoading = false;
        if (!action.meta.condition) {
          state.profileError = action.payload || 'Failed to fetch user profile.';
        }
      })
      // saveUserProfile
      .addCase(saveUserProfile.pending, (state, action) => {
        if (!action.meta.arg.silent) {
          state.profileUpdating = true;
          state.profileError = null;
        }
      })
      .addCase(saveUserProfile.fulfilled, (state, action) => {
        if (!action.meta.arg.silent) {
          state.profileUpdating = false;
          state.profileError = null;
        }
        state.profileLoaded = true;
        state.user = action.payload.user;
        state.lastProfileUserId = action.payload.user.rawId || state.lastProfileUserId;
      })
      .addCase(saveUserProfile.rejected, (state, action) => {
        if (!action.meta.arg.silent) {
          state.profileUpdating = false;
          if (!action.meta.condition) {
            state.profileError = action.payload || 'Failed to update profile.';
          }
        }
      })
      // syncProfileWithLocation
      .addCase(syncProfileWithLocation.pending, (state) => {
        state.locationSyncing = true;
      })
      .addCase(syncProfileWithLocation.fulfilled, (state) => {
        state.locationSyncing = false;
      })
      .addCase(syncProfileWithLocation.rejected, (state) => {
        state.locationSyncing = false;
      })
      // fetchFarms
      .addCase(fetchFarms.pending, (state) => {
        state.farmsLoading = true;
        state.farmsError = null;
      })
      .addCase(fetchFarms.fulfilled, (state, action) => {
        state.farmsLoading = false;
        state.farmsLoaded = true;
        state.farms = action.payload;
        state.farmsError = null;
      })
      .addCase(fetchFarms.rejected, (state, action) => {
        state.farmsLoading = false;
        if (!action.meta.condition) {
          state.farmsError = action.payload || 'Failed to load farms.';
        }
      })
      // addFarm
      .addCase(addFarm.pending, (state) => {
        state.addingFarm = true;
        state.farmsError = null;
      })
      .addCase(addFarm.fulfilled, (state, action) => {
        state.addingFarm = false;
        state.farmsLoaded = true;
        state.farms = action.payload.farms;
        state.farmsError = null;
      })
      .addCase(addFarm.rejected, (state) => {
        state.addingFarm = false;
      })
      // updateFarm
      .addCase(updateFarm.pending, (state, action) => {
        state.updatingFarmId = Math.trunc(action.meta.arg.farm_id);
        state.farmsError = null;
      })
      .addCase(updateFarm.fulfilled, (state, action) => {
        state.updatingFarmId = null;
        state.farmsLoaded = true;
        state.farms = action.payload.farms;
        state.farmsError = null;
        if (state.user && Array.isArray(state.user.farmingDetails)) {
          const syncedFarm = action.payload.farms.find((f) => f.farm_id === action.payload.farmId);
          const renamed = state.user.farmingDetails.map((item) => {
            if (item.farm_id !== action.payload.farmId) return item;
            return {
              ...item,
              farm_name: syncedFarm?.farm_name || action.payload.farmName,
              ...(syncedFarm?.state_id ? { state_id: syncedFarm.state_id } : {}),
              ...(syncedFarm?.state ? { state_name: syncedFarm.state } : {}),
              ...(syncedFarm?.district_id ? { district_id: syncedFarm.district_id } : {}),
              ...(syncedFarm?.district ? { district_name: syncedFarm.district } : {}),
              ...(syncedFarm?.village_id ? { village_id: syncedFarm.village_id } : {}),
              ...(syncedFarm?.village ? { village_name: syncedFarm.village } : {}),
              ...(syncedFarm?.pincode ? { pincode: syncedFarm.pincode } : {}),
            };
          });
          state.user = { ...state.user, farmingDetails: renamed };
          if (state.token) {
            saveAuthStorage(state.token, state.user);
          }
        }
      })
      .addCase(updateFarm.rejected, (state) => {
        state.updatingFarmId = null;
      })
      // deleteFarm
      .addCase(deleteFarm.pending, (state, action) => {
        state.deletingFarmId = Math.trunc(action.meta.arg);
        state.farmsError = null;
      })
      .addCase(deleteFarm.fulfilled, (state, action) => {
        state.deletingFarmId = null;
        state.farmsLoaded = true;
        state.farms = action.payload.farms;
        state.farmsError = null;
        if (action.payload.nextUser) {
          state.user = action.payload.nextUser;
        }
      })
      .addCase(deleteFarm.rejected, (state) => {
        state.deletingFarmId = null;
      })
      // fetchFarmingDetails
      .addCase(fetchFarmingDetails.pending, (state) => {
        state.farmingDetailsLoading = true;
        state.farmingDetailsError = null;
      })
      .addCase(fetchFarmingDetails.fulfilled, (state, action) => {
        state.farmingDetailsLoading = false;
        state.farmingDetailsLoaded = true;
        state.farmingDetailsError = null;
        if (state.user) {
          const normalizedDetails = enforceSinglePrimaryCrop(
            action.payload,
            null,
            state.user.cropId
          );
          const nextUser = reconcileUserAfterFarmingDetailsChange(
            state.user,
            normalizedDetails,
            state.crops
          );
          state.user = nextUser;
          if (state.token) {
            saveAuthStorage(state.token, nextUser);
          }
        }
      })
      .addCase(fetchFarmingDetails.rejected, (state, action) => {
        state.farmingDetailsLoading = false;
        if (!action.meta.condition) {
          state.farmingDetailsError = action.payload || 'Failed to load crop details.';
        }
      })
      // addFarmingDetail
      .addCase(addFarmingDetail.pending, (state) => {
        state.addingFarmingDetail = true;
      })
      .addCase(addFarmingDetail.fulfilled, (state, action) => {
        state.addingFarmingDetail = false;
        state.profileLoaded = true;
        state.farmingDetailsLoaded = true;
        state.user = action.payload.user;
      })
      .addCase(addFarmingDetail.rejected, (state) => {
        state.addingFarmingDetail = false;
      })
      // updateFarmingDetail
      .addCase(updateFarmingDetail.pending, (state, action) => {
        state.updatingFarmingDetailId = Math.trunc(action.meta.arg.id);
      })
      .addCase(updateFarmingDetail.fulfilled, (state, action) => {
        state.updatingFarmingDetailId = null;
        state.profileLoaded = true;
        state.farmingDetailsLoaded = true;
        state.user = action.payload.user;
      })
      .addCase(updateFarmingDetail.rejected, (state) => {
        state.updatingFarmingDetailId = null;
      })
      // deleteFarmingDetail
      .addCase(deleteFarmingDetail.pending, (state, action) => {
        state.deletingFarmingDetailId = Math.trunc(action.meta.arg);
      })
      .addCase(deleteFarmingDetail.fulfilled, (state, action) => {
        state.deletingFarmingDetailId = null;
        state.profileLoaded = true;
        state.farmingDetailsLoaded = true;
        state.user = action.payload.user;
      })
      .addCase(deleteFarmingDetail.rejected, (state) => {
        state.deletingFarmingDetailId = null;
      });
  },
});

export const {
  openAuthModal,
  closeAuthModal,
  setAuthStep,
  clearAuthMessages,
  logout,
  updateUserProfile,
} = authSlice.actions;

// Granular primitive & memoized selectors prevent unrelated UI re-renders
export const selectIsAuthenticated = (state: { auth: AuthState }) => state.auth.isAuthenticated;
export const selectAuthUser = (state: { auth: AuthState }) => state.auth.user;
export const selectAuthToken = (state: { auth: AuthState }) => state.auth.token;

export const selectCropOptionsUi = createSelector(
  [
    (state: { auth: AuthState }) => state.auth.crops,
    (state: { auth: AuthState }) => state.auth.cropsLoading,
    (state: { auth: AuthState }) => state.auth.cropsLoaded,
    (state: { auth: AuthState }) => state.auth.cropsError,
  ],
  (crops, cropsLoading, cropsLoaded, cropsError) => ({
    crops,
    cropsLoading,
    cropsLoaded,
    cropsError,
  })
);

export const selectFarmsUi = createSelector(
  [
    (state: { auth: AuthState }) => state.auth.farms,
    (state: { auth: AuthState }) => state.auth.farmsLoading,
    (state: { auth: AuthState }) => state.auth.farmsLoaded,
    (state: { auth: AuthState }) => state.auth.addingFarm,
    (state: { auth: AuthState }) => state.auth.updatingFarmId,
    (state: { auth: AuthState }) => state.auth.deletingFarmId,
    (state: { auth: AuthState }) => state.auth.farmsError,
    (state: { auth: AuthState }) => state.auth.farmingDetailsLoading,
    (state: { auth: AuthState }) => state.auth.farmingDetailsLoaded,
    (state: { auth: AuthState }) => state.auth.farmingDetailsError,
  ],
  (
    farms,
    farmsLoading,
    farmsLoaded,
    addingFarm,
    updatingFarmId,
    deletingFarmId,
    farmsError,
    farmingDetailsLoading,
    farmingDetailsLoaded,
    farmingDetailsError
  ) => ({
    farms,
    farmsLoading,
    farmsLoaded,
    addingFarm,
    updatingFarmId,
    deletingFarmId,
    farmsError,
    farmingDetailsLoading,
    farmingDetailsLoaded,
    farmingDetailsError,
  })
);

export const selectProfileUi = createSelector(
  [
    (state: { auth: AuthState }) => state.auth.profileLoading,
    (state: { auth: AuthState }) => state.auth.profileLoaded,
    (state: { auth: AuthState }) => state.auth.profileUpdating,
    (state: { auth: AuthState }) => state.auth.addingFarmingDetail,
    (state: { auth: AuthState }) => state.auth.updatingFarmingDetailId,
    (state: { auth: AuthState }) => state.auth.deletingFarmingDetailId,
    (state: { auth: AuthState }) => state.auth.locationSyncing,
    (state: { auth: AuthState }) => state.auth.profileError,
  ],
  (
    profileLoading,
    profileLoaded,
    profileUpdating,
    addingFarmingDetail,
    updatingFarmingDetailId,
    deletingFarmingDetailId,
    locationSyncing,
    profileError
  ) => ({
    profileLoading,
    profileLoaded,
    profileUpdating,
    addingFarmingDetail,
    updatingFarmingDetailId,
    deletingFarmingDetailId,
    locationSyncing,
    profileError,
  })
);

export const selectAuthModalUi = createSelector(
  [
    (state: { auth: AuthState }) => state.auth.isAuthModalOpen,
    (state: { auth: AuthState }) => state.auth.authStep,
    (state: { auth: AuthState }) => state.auth.otpOrigin,
    (state: { auth: AuthState }) => state.auth.pendingPhone,
    (state: { auth: AuthState }) => state.auth.pendingCountryIso,
    (state: { auth: AuthState }) => state.auth.pendingRegisterData,
    (state: { auth: AuthState }) => state.auth.sendingOtp,
    (state: { auth: AuthState }) => state.auth.registering,
    (state: { auth: AuthState }) => state.auth.verifyingOtp,
    (state: { auth: AuthState }) => state.auth.statusMessage,
    (state: { auth: AuthState }) => state.auth.error,
  ],
  (
    isAuthModalOpen,
    authStep,
    otpOrigin,
    pendingPhone,
    pendingCountryIso,
    pendingRegisterData,
    sendingOtp,
    registering,
    verifyingOtp,
    statusMessage,
    error
  ) => ({
    isAuthModalOpen,
    authStep,
    otpOrigin,
    pendingPhone,
    pendingCountryIso,
    pendingRegisterData,
    sendingOtp,
    registering,
    verifyingOtp,
    statusMessage,
    error,
  })
);

export default authSlice.reducer;
