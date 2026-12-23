/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CountryOption,
  FarmingDetailRecord,
  FarmRecord,
  RegisterRequestPayload,
  UserProfile,
} from '../../../shared/types';
import { PUBLIC_PLATFORM_ASSETS } from '../../../shared/data/mockData';
import { API_BASE_URL, BACKEND_ORIGIN, DEFAULT_API_HEADERS } from '../../../shared/config/api';
import { combineHoldingParts } from '../utils/farmingSync';
import { JwtPayload } from '../utils/jwt';

export const AUTH_API_BASE_URL = API_BASE_URL;

export const AUTH_ENDPOINTS = {
  REGISTER: '/api/auth/register',
  SEND_OTP: '/api/auth/send-otp',
  VERIFY_OTP: '/api/auth/verify-otp',
  CROP_LIST: '/api/crop/cropList',
  FARM_LIST: '/api/crop/farmList',
  ADD_FARM: '/api/crop/addFarm',
  UPDATE_FARM: (farmId: string | number) =>
    `/api/crop/updateFarm/${encodeURIComponent(String(farmId))}`,
  DELETE_FARM: (farmId: string | number) =>
    `/api/crop/deleteFarm/${encodeURIComponent(String(farmId))}`,
  FARMING_DETAILS: '/api/crop/farmingDetails',
  ADD_FARMING_CROP_DETAILS: '/api/crop/addFarmingCropDetails',
  UPDATE_FARMING_CROP_DETAILS: (id: string | number) =>
    `/api/crop/updateFarmingCropDetails/${encodeURIComponent(String(id))}`,
  DELETE_FARMING_CROP_DETAILS: (id: string | number) =>
    `/api/crop/deleteFarmingCropDetails/${encodeURIComponent(String(id))}`,
  GET_PROFILE: (userId: string | number) =>
    `/api/auth/profile/${encodeURIComponent(String(userId))}`,
  UPDATE_PROFILE: (userId: string | number) =>
    `/api/auth/updateProfile/${encodeURIComponent(String(userId))}`,
} as const;

export const AUTH_REQUEST_HEADERS: HeadersInit = DEFAULT_API_HEADERS;

export const DEFAULT_COUNTRY_ISO = 'IN';

export const COUNTRY_OPTIONS: CountryOption[] = [
  { iso: 'IN', name: 'India', dialCode: '+91', minDigits: 10, maxDigits: 10 },
  { iso: 'US', name: 'United States', dialCode: '+1', minDigits: 10, maxDigits: 10 },
  { iso: 'GB', name: 'United Kingdom', dialCode: '+44', minDigits: 10, maxDigits: 10 },
  { iso: 'AE', name: 'United Arab Emirates', dialCode: '+971', minDigits: 9, maxDigits: 9 },
  { iso: 'SA', name: 'Saudi Arabia', dialCode: '+966', minDigits: 9, maxDigits: 9 },
  { iso: 'SG', name: 'Singapore', dialCode: '+65', minDigits: 8, maxDigits: 8 },
  { iso: 'AU', name: 'Australia', dialCode: '+61', minDigits: 9, maxDigits: 9 },
  { iso: 'CA', name: 'Canada', dialCode: '+1', minDigits: 10, maxDigits: 10 },
  { iso: 'NP', name: 'Nepal', dialCode: '+977', minDigits: 10, maxDigits: 10 },
  { iso: 'BD', name: 'Bangladesh', dialCode: '+880', minDigits: 10, maxDigits: 10 },
  { iso: 'LK', name: 'Sri Lanka', dialCode: '+94', minDigits: 9, maxDigits: 9 },
  { iso: 'MY', name: 'Malaysia', dialCode: '+60', minDigits: 9, maxDigits: 10 },
  { iso: 'ID', name: 'Indonesia', dialCode: '+62', minDigits: 9, maxDigits: 12 },
  { iso: 'TH', name: 'Thailand', dialCode: '+66', minDigits: 9, maxDigits: 9 },
  { iso: 'VN', name: 'Vietnam', dialCode: '+84', minDigits: 9, maxDigits: 10 },
  { iso: 'PH', name: 'Philippines', dialCode: '+63', minDigits: 10, maxDigits: 10 },
  { iso: 'JP', name: 'Japan', dialCode: '+81', minDigits: 10, maxDigits: 10 },
  { iso: 'KR', name: 'South Korea', dialCode: '+82', minDigits: 9, maxDigits: 10 },
  { iso: 'DE', name: 'Germany', dialCode: '+49', minDigits: 10, maxDigits: 11 },
  { iso: 'FR', name: 'France', dialCode: '+33', minDigits: 9, maxDigits: 9 },
  { iso: 'IT', name: 'Italy', dialCode: '+39', minDigits: 9, maxDigits: 10 },
  { iso: 'ES', name: 'Spain', dialCode: '+34', minDigits: 9, maxDigits: 9 },
  { iso: 'NL', name: 'Netherlands', dialCode: '+31', minDigits: 9, maxDigits: 9 },
  { iso: 'CH', name: 'Switzerland', dialCode: '+41', minDigits: 9, maxDigits: 9 },
  { iso: 'SE', name: 'Sweden', dialCode: '+46', minDigits: 7, maxDigits: 10 },
  { iso: 'QA', name: 'Qatar', dialCode: '+974', minDigits: 8, maxDigits: 8 },
  { iso: 'KW', name: 'Kuwait', dialCode: '+965', minDigits: 8, maxDigits: 8 },
  { iso: 'OM', name: 'Oman', dialCode: '+968', minDigits: 8, maxDigits: 8 },
  { iso: 'BH', name: 'Bahrain', dialCode: '+973', minDigits: 8, maxDigits: 8 },
  { iso: 'IL', name: 'Israel', dialCode: '+972', minDigits: 9, maxDigits: 9 },
  { iso: 'TR', name: 'Turkey', dialCode: '+90', minDigits: 10, maxDigits: 10 },
  { iso: 'BR', name: 'Brazil', dialCode: '+55', minDigits: 10, maxDigits: 11 },
  { iso: 'MX', name: 'Mexico', dialCode: '+52', minDigits: 10, maxDigits: 10 },
  { iso: 'ZA', name: 'South Africa', dialCode: '+27', minDigits: 9, maxDigits: 9 },
  { iso: 'KE', name: 'Kenya', dialCode: '+254', minDigits: 9, maxDigits: 9 },
  { iso: 'NG', name: 'Nigeria', dialCode: '+234', minDigits: 10, maxDigits: 10 },
  { iso: 'EG', name: 'Egypt', dialCode: '+20', minDigits: 10, maxDigits: 10 },
  { iso: 'NZ', name: 'New Zealand', dialCode: '+64', minDigits: 8, maxDigits: 10 },
  { iso: 'PK', name: 'Pakistan', dialCode: '+92', minDigits: 10, maxDigits: 10 },
  { iso: 'MM', name: 'Myanmar', dialCode: '+95', minDigits: 8, maxDigits: 10 },
  { iso: 'BT', name: 'Bhutan', dialCode: '+975', minDigits: 8, maxDigits: 8 },
];

export function findCountryByIso(iso?: string | null): CountryOption {
  if (!iso) return COUNTRY_OPTIONS[0];
  const upper = iso.trim().toUpperCase();
  return COUNTRY_OPTIONS.find((c) => c.iso === upper) || COUNTRY_OPTIONS[0];
}

export function findCountryByName(name?: string | null): CountryOption | undefined {
  if (!name) return undefined;
  const lower = name.trim().toLowerCase();
  return COUNTRY_OPTIONS.find((c) => c.name.toLowerCase() === lower);
}

export function resolveCountryId(name?: string | null): number | undefined {
  if (!name || name.trim().toLowerCase() === 'india') return 1;
  return undefined;
}

/**
 * Finds the matching CountryOption from a full E.164 number using longest dial-code match.
 */
export function findCountryByDialCode(
  rawPhone: string,
  preferredIso?: string | null
): CountryOption {
  const digits = rawPhone.replace(/\D/g, '');
  if (!digits) return findCountryByIso(preferredIso);

  const preferred = preferredIso ? findCountryByIso(preferredIso) : null;
  const matches = COUNTRY_OPTIONS.filter((c) => digits.startsWith(c.dialCode.slice(1))).sort(
    (a, b) => b.dialCode.length - a.dialCode.length
  );

  if (matches.length === 0) return preferred || COUNTRY_OPTIONS[0];
  const topLen = matches[0].dialCode.length;
  const tied = matches.filter((c) => c.dialCode.length === topLen);

  if (preferred && tied.some((c) => c.iso === preferred.iso)) {
    return preferred;
  }
  return tied[0];
}

/**
 * Converts a local or E.164 phone input into full E.164 format with country code (e.g. "+919553737309").
 */
export function normalizeFullPhone(
  rawPhone: string,
  countryIso: string = DEFAULT_COUNTRY_ISO
): string {
  const trimmed = (rawPhone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  if (trimmed.startsWith('+')) {
    return `+${digits}`;
  }

  const country = findCountryByIso(countryIso);
  return `${country.dialCode}${digits}`;
}

/**
 * Extracts national subscriber digits (without country dial code) for editing inside form inputs.
 */
export function extractNationalDigits(
  rawPhone: string,
  countryIso?: string | null
): string {
  const trimmed = (rawPhone || '').trim();
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';

  if (trimmed.startsWith('+')) {
    const matched = findCountryByDialCode(trimmed, countryIso);
    const dialDigits = matched.dialCode.slice(1);
    return digits.startsWith(dialDigits) ? digits.slice(dialDigits.length) : digits;
  }

  return digits;
}

export function isValidNationalMobile(
  rawDigits: string,
  countryIso: string = DEFAULT_COUNTRY_ISO
): boolean {
  const clean = rawDigits.replace(/\D/g, '');
  const country = findCountryByIso(countryIso);
  return clean.length >= country.minDigits && clean.length <= country.maxDigits;
}

export function isValidE164Mobile(phone: string): boolean {
  return /^\+[1-9]\d{6,14}$/.test((phone || '').trim());
}

/**
 * Formats an E.164 or national mobile string nicely for display (e.g. "+91 95537 37309").
 */
export function formatPhoneForDisplay(
  rawPhone: string,
  preferredIso?: string | null
): string {
  const full = normalizeFullPhone(rawPhone, preferredIso || DEFAULT_COUNTRY_ISO);
  if (!full) return '';

  const country = findCountryByDialCode(full, preferredIso);
  const national = extractNationalDigits(full, country.iso);

  if (country.dialCode === '+91' && national.length === 10) {
    return `+91 ${national.slice(0, 5)} ${national.slice(5)}`;
  }
  return national ? `${country.dialCode} ${national}` : full;
}

/**
 * Safely extracts JWT string across standard Node/Express response shapes.
 */
export function extractJwtToken(payload: any): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const candidate =
    payload.token ||
    payload.accessToken ||
    payload.access_token ||
    payload.jwt ||
    payload.data?.token ||
    payload.data?.accessToken ||
    payload.data?.access_token ||
    payload.data?.jwt ||
    payload.tokens?.accessToken ||
    payload.data?.tokens?.accessToken;

  if (typeof candidate !== 'string') return null;
  const cleaned = candidate.replace(/^Bearer\s+/i, '').trim();
  return cleaned.length > 0 ? cleaned : null;
}

function parseOptionalCoord(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) ? num : undefined;
}

function parseOptionalCropId(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const num = Number(value);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

/**
 * Resolves the backend numeric/string user_id from UserProfile or JWT claims.
 */
export function resolveNumericUserId(
  user: UserProfile | null,
  decodedJwt?: JwtPayload | null
): string | null {
  const fromRaw = user?.rawId?.trim();
  if (fromRaw) return fromRaw;

  const fromId = user?.id?.replace(/^farmer-/, '').trim();
  if (fromId) return fromId;

  const fromJwt = decodedJwt?.userId ?? decodedJwt?.user_id ?? decodedJwt?.sub ?? decodedJwt?.id;
  if (fromJwt !== undefined && fromJwt !== null && String(fromJwt).trim()) {
    return String(fromJwt).trim();
  }
  return null;
}

const pendingPhotoBlobs = new Map<string, Blob>();
let pendingPhotoSeq = 0;

export function registerPendingPhotoBlob(blob: Blob): string {
  pendingPhotoSeq += 1;
  const key = `profile-photo-${Date.now()}-${pendingPhotoSeq}`;
  pendingPhotoBlobs.set(key, blob);
  return key;
}

export function consumePendingPhotoBlob(key?: string | null): Blob | null {
  if (!key) return null;
  const blob = pendingPhotoBlobs.get(key) ?? null;
  pendingPhotoBlobs.delete(key);
  return blob;
}

export function releasePendingPhotoBlob(key?: string | null): void {
  if (!key) return;
  pendingPhotoBlobs.delete(key);
}

export function resolveProfilePhotoUrl(rawUrl?: unknown): string {
  if (typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('blob:')) return '';
  if (/^(https?:\/\/|data:)/i.test(trimmed)) {
    return trimmed;
  }
  const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return `${BACKEND_ORIGIN}${normalizedPath}`;
}

/**
 * Normalizes backend user objects (register / verify-otp / profile / JWT claims) into UI UserProfile.
 */
export function mapApiUserToProfile(
  rawUser: any,
  mobileInput: string,
  registerFallback?: RegisterRequestPayload | null,
  decodedJwt?: JwtPayload | null
): UserProfile {
  const apiObj =
    rawUser?.user ||
    rawUser?.data?.user ||
    (rawUser?.data && typeof rawUser.data === 'object' && !Array.isArray(rawUser.data)
      ? rawUser.data
      : null) ||
    (rawUser && typeof rawUser === 'object' ? rawUser : {});

  const fullName =
    apiObj.full_name ||
    apiObj.fullName ||
    apiObj.name ||
    registerFallback?.full_name ||
    (typeof decodedJwt?.full_name === 'string' ? decodedJwt.full_name : '') ||
    (typeof decodedJwt?.name === 'string' ? decodedJwt.name : '') ||
    'Farmer';

  const rawMobile = String(apiObj.mobile || apiObj.phone || mobileInput || '');
  const detectedCountry =
    findCountryByName(apiObj.country || registerFallback?.country) ||
    findCountryByDialCode(rawMobile);

  const village = typeof apiObj.village === 'string' ? apiObj.village : registerFallback?.village || '';
  const district = typeof apiObj.district === 'string' ? apiObj.district : registerFallback?.district || '';
  const state = typeof apiObj.state === 'string' ? apiObj.state : registerFallback?.state || '';
  const rawCountryStr =
    typeof apiObj.country === 'string' && apiObj.country.trim()
      ? apiObj.country.trim()
      : typeof apiObj.country_id === 'string' &&
          apiObj.country_id.trim() &&
          !/^\d+$/.test(apiObj.country_id.trim())
        ? apiObj.country_id.trim()
        : '';
  const country = rawCountryStr || registerFallback?.country || detectedCountry.name || 'India';
  const pincode = apiObj.pincode ? String(apiObj.pincode) : registerFallback?.pincode || '';
  const email = typeof apiObj.email === 'string' ? apiObj.email : registerFallback?.email || '';
  const cropId =
    parseOptionalCropId(apiObj.crop_id) ?? parseOptionalCropId(registerFallback?.crop_id);
  const stateId = parseOptionalCropId(apiObj.state_id ?? apiObj.stateId);
  const districtId = parseOptionalCropId(apiObj.district_id ?? apiObj.districtId);
  const villageId = parseOptionalCropId(apiObj.village_id ?? apiObj.villageId);
  const rawStateCode = apiObj.state_code ?? apiObj.stateCode;
  const stateCode =
    rawStateCode !== undefined && rawStateCode !== null && String(rawStateCode).trim() !== ''
      ? String(rawStateCode).trim()
      : undefined;
  const rawDistrictCode = apiObj.district_code ?? apiObj.districtCode;
  const districtCode =
    rawDistrictCode !== undefined &&
    rawDistrictCode !== null &&
    String(rawDistrictCode).trim() !== ''
      ? String(rawDistrictCode).trim()
      : undefined;
  const primaryCrop =
    typeof apiObj.primary_crop === 'string' && apiObj.primary_crop.trim()
      ? apiObj.primary_crop.trim()
      : typeof apiObj.primaryCrop === 'string' && apiObj.primaryCrop.trim()
        ? apiObj.primaryCrop.trim()
        : undefined;

  const latCandidate =
    parseOptionalCoord(apiObj.latitude) ?? parseOptionalCoord(registerFallback?.latitude);
  const lngCandidate =
    parseOptionalCoord(apiObj.longitude) ?? parseOptionalCoord(registerFallback?.longitude);
  const hasCoords = latCandidate !== undefined && lngCandidate !== undefined;

  const locationParts = [village, district, state].filter(Boolean);
  const location =
    locationParts.length > 0
      ? locationParts.join(', ')
      : country || 'India';
  const stationCity = village || district || state || country || 'India';
  const formattedPhone = formatPhoneForDisplay(rawMobile, detectedCountry.iso);
  const nationalDigits = extractNationalDigits(rawMobile, detectedCountry.iso);

  const rawIdCandidate =
    apiObj.user_id ??
    apiObj.id ??
    decodedJwt?.userId ??
    decodedJwt?.user_id ??
    decodedJwt?.sub ??
    nationalDigits;
  const rawIdStr = String(rawIdCandidate);

  const avatarCandidate =
    resolveProfilePhotoUrl(apiObj.photo_url) ||
    resolveProfilePhotoUrl(apiObj.photoUrl) ||
    resolveProfilePhotoUrl(apiObj.avatar);

  const imdDistrictIdRaw = apiObj.imd_district_id ?? apiObj.imdDistrictId;
  const imdDistrictId =
    imdDistrictIdRaw !== undefined &&
    imdDistrictIdRaw !== null &&
    String(imdDistrictIdRaw).trim() !== ''
      ? String(imdDistrictIdRaw).trim()
      : undefined;

  const cityForecastRaw =
    apiObj.city_forecast_station_code ?? apiObj.cityForecastStationCode;
  const cityForecastStationCode =
    cityForecastRaw !== undefined &&
    cityForecastRaw !== null &&
    String(cityForecastRaw).trim() !== ''
      ? String(cityForecastRaw).trim()
      : undefined;

  const imdStationRaw =
    apiObj.imd_station_id ??
    apiObj.imdStationId ??
    apiObj.current_weather_station_id ??
    apiObj.station_id;
  const imdStationId =
    imdStationRaw !== undefined &&
    imdStationRaw !== null &&
    String(imdStationRaw).trim() !== ''
      ? String(imdStationRaw).trim()
      : undefined;

  const parseIsoDateOnly = (val: unknown): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    const m = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    return m ? m[1] : trimmed;
  };
  const parseOptStr = (val: unknown): string | undefined => {
    if (typeof val !== 'string') return undefined;
    const trimmed = val.trim();
    return trimmed || undefined;
  };
  const farmingDetails = normalizeFarmingDetailsList(apiObj.farming_details);
  const matchedCropFarming =
    (cropId ? farmingDetails.find((f) => f.crop_id === cropId) : undefined) ?? null;
  const primaryFarming = matchedCropFarming ?? farmingDetails[0] ?? null;

  const resolvedCropId = cropId ?? primaryFarming?.crop_id;
  const resolvedPrimaryCrop =
    primaryCrop ?? (primaryFarming?.crop_name || undefined);

  const countryId =
    parseOptionalCropId(apiObj.country_id ?? apiObj.countryId) ??
    parseOptionalCropId(apiObj.country) ??
    resolveCountryId(country);
  const cropVariety = parseOptStr(apiObj.crop_variety ?? primaryFarming?.crop_variety);
  const cultivationStartDate = parseIsoDateOnly(
    apiObj.cultivation_start_date ?? primaryFarming?.cultivation_start_date
  );
  const expectedHarvestDate = parseIsoDateOnly(
    apiObj.expected_harvest_date ?? primaryFarming?.expected_harvest_date
  );
  const farmingType = parseOptStr(apiObj.farming_type ?? primaryFarming?.farming_type);
  const irrigationMethod = parseOptStr(
    apiObj.irrigation_method ?? primaryFarming?.irrigation_method
  );
  const soilType = parseOptStr(apiObj.soil_type ?? primaryFarming?.soil_type);
  const sowingMethod = parseOptStr(apiObj.sowing_method ?? primaryFarming?.sowing_method);
  const waterSource = parseOptStr(apiObj.water_source ?? primaryFarming?.water_source);
  const farmingDetailsId = parseOptionalCropId(
    apiObj.farming_details_id ?? primaryFarming?.id
  );
  const farmingCropId = parseOptionalCropId(
    apiObj.farming_crop_id ?? primaryFarming?.crop_id
  );
  const farmingCrop = parseOptStr(apiObj.farming_crop ?? primaryFarming?.crop_name);

  const rawServerHolding =
    apiObj.farm_holding ??
    apiObj.farmHolding ??
    apiObj.holding ??
    registerFallback?.farm_holding;
  const farmHolding =
    rawServerHolding !== undefined &&
    rawServerHolding !== null &&
    String(rawServerHolding).trim() !== ''
      ? String(rawServerHolding).trim()
      : '';

  return {
    id: `farmer-${rawIdStr}`,
    rawId: rawIdStr,
    name: String(fullName).trim(),
    phone: formattedPhone,
    email: email || undefined,
    role: apiObj.role || 'Farmer account',
    farmerPartner: apiObj.farmerPartner || 'Farmer Partner',
    holding: farmHolding,
    location,
    country,
    ...(countryId ? { countryId } : {}),
    state: state || undefined,
    ...(stateId ? { stateId } : {}),
    ...(stateCode ? { stateCode } : {}),
    district: district || undefined,
    ...(districtId ? { districtId } : {}),
    ...(districtCode ? { districtCode } : {}),
    village: village || undefined,
    ...(villageId ? { villageId } : {}),
    pincode: pincode || undefined,
    ...(resolvedCropId ? { cropId: resolvedCropId } : {}),
    ...(resolvedPrimaryCrop ? { primaryCrop: resolvedPrimaryCrop } : {}),
    ...(cropVariety ? { cropVariety } : {}),
    ...(cultivationStartDate ? { cultivationStartDate } : {}),
    ...(expectedHarvestDate ? { expectedHarvestDate } : {}),
    ...(farmingType ? { farmingType } : {}),
    ...(irrigationMethod ? { irrigationMethod } : {}),
    ...(soilType ? { soilType } : {}),
    ...(sowingMethod ? { sowingMethod } : {}),
    ...(waterSource ? { waterSource } : {}),
    ...(farmingDetailsId ? { farmingDetailsId } : {}),
    ...(farmingCropId ? { farmingCropId } : {}),
    ...(farmingCrop ? { farmingCrop } : {}),
    ...(farmingDetails.length > 0 ? { farmingDetails } : {}),
    ...(hasCoords ? { latitude: latCandidate, longitude: lngCandidate } : {}),
    ...(imdDistrictId ? { imdDistrictId } : {}),
    ...(cityForecastStationCode ? { cityForecastStationCode } : {}),
    ...(imdStationId ? { imdStationId } : {}),
    station: apiObj.station || `Ag-Weather Station • ${stationCity}`,
    kisanId:
      apiObj.kisanId ||
      (apiObj.user_id || apiObj.id
        ? `KD-${String(apiObj.user_id ?? apiObj.id).padStart(6, '0')}`
        : ''),
    pmfbyPolicy: apiObj.pmfbyPolicy || '',
    insuredSum: apiObj.insuredSum || '',
    linkedBankMask: apiObj.linkedBankMask || '',
    registeredParcelsCount:
      typeof apiObj.registeredParcelsCount === 'number'
        ? apiObj.registeredParcelsCount
        : farmingDetails.length,
    avatar: avatarCandidate,
    landscape: apiObj.landscape || PUBLIC_PLATFORM_ASSETS.landscape,
  };
}

export function normalizeFarmingDetailRecord(raw: any): FarmingDetailRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const idNum = Number(raw.id ?? raw.farming_details_id);
  const cropIdNum = Number(raw.crop_id ?? raw.farming_crop_id);
  if (!Number.isFinite(idNum) || idNum <= 0 || !Number.isFinite(cropIdNum) || cropIdNum <= 0) {
    return null;
  }

  const formatDate = (val: unknown): string => {
    if (typeof val !== 'string') return '';
    const trimmed = val.trim();
    if (!trimmed) return '';
    const match = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
    return match ? match[1] : trimmed;
  };
  const toText = (val: unknown): string =>
    val !== null && val !== undefined ? String(val).trim() : '';
  const parseOptionalPositiveInt = (val: unknown): number | undefined => {
    if (val === null || val === undefined || val === '') return undefined;
    const num = Number(val);
    return Number.isFinite(num) && num > 0 ? Math.trunc(num) : undefined;
  };

  const farmId = parseOptionalPositiveInt(raw.farm_id ?? raw.farmId);
  const farmName = toText(raw.farm_name ?? raw.farmName);
  const stateObj = raw.state && typeof raw.state === 'object' ? raw.state : null;
  const districtObj = raw.district && typeof raw.district === 'object' ? raw.district : null;
  const villageObj = raw.village && typeof raw.village === 'object' ? raw.village : null;

  const stateId = parseOptionalPositiveInt(raw.state_id ?? raw.stateId ?? stateObj?.id);
  const stateName = toText(
    raw.state_name ?? raw.stateName ?? (typeof raw.state === 'string' ? raw.state : stateObj?.name)
  );
  const districtId = parseOptionalPositiveInt(
    raw.district_id ?? raw.districtId ?? districtObj?.id
  );
  const districtName = toText(
    raw.district_name ??
      raw.districtName ??
      (typeof raw.district === 'string' ? raw.district : districtObj?.name)
  );
  const villageId = parseOptionalPositiveInt(
    raw.village_id ?? raw.villageId ?? villageObj?.id
  );
  const villageName = toText(
    raw.village_name ??
      raw.villageName ??
      (typeof raw.village === 'string' ? raw.village : villageObj?.name)
  );
  const pincode = toText(raw.pincode ?? raw.pin_code ?? raw.postal_code);

  const agricultureYear = toText(raw.agriculture_year ?? raw.agricultureYear);
  const season = toText(raw.season);
  const cropCategory = toText(raw.crop_category ?? raw.cropCategory);
  const primaryCropRaw = raw.primary_crop ?? raw.primaryCrop;
  const primaryCropFlag =
    primaryCropRaw !== null &&
    primaryCropRaw !== undefined &&
    primaryCropRaw !== '' &&
    Number.isFinite(Number(primaryCropRaw))
      ? Math.trunc(Number(primaryCropRaw))
      : undefined;

  const combinedCropHolding = combineHoldingParts(raw.farm_holding, raw.farm_holding_decimal);
  const holdingDecimalRaw = raw.farm_holding_decimal ?? raw.farmHoldingDecimal;
  const holdingDecimal =
    holdingDecimalRaw !== null &&
    holdingDecimalRaw !== undefined &&
    holdingDecimalRaw !== '' &&
    Number.isFinite(Number(holdingDecimalRaw))
      ? Math.max(0, Math.min(99, Math.trunc(Number(holdingDecimalRaw))))
      : undefined;
  const totalFarmHoldingRaw = raw.total_farm_holding ?? raw.totalFarmHolding;
  const totalFarmHolding =
    totalFarmHoldingRaw !== null &&
    totalFarmHoldingRaw !== undefined &&
    totalFarmHoldingRaw !== '' &&
    Number.isFinite(Number(totalFarmHoldingRaw))
      ? Math.trunc(Number(totalFarmHoldingRaw))
      : undefined;
  const totalFarmHoldingDecRaw =
    raw.total_farm_holding_decimal ?? raw.totalFarmHoldingDecimal;
  const totalFarmHoldingDec =
    totalFarmHoldingDecRaw !== null &&
    totalFarmHoldingDecRaw !== undefined &&
    totalFarmHoldingDecRaw !== '' &&
    Number.isFinite(Number(totalFarmHoldingDecRaw))
      ? Math.max(0, Math.min(99, Math.trunc(Number(totalFarmHoldingDecRaw))))
      : undefined;
  const farmHoldingUnit = toText(raw.farm_holding_unit ?? raw.farmHoldingUnit);

  return {
    id: Math.trunc(idNum),
    ...(farmId ? { farm_id: farmId } : {}),
    ...(farmName ? { farm_name: farmName } : {}),
    ...(totalFarmHolding !== undefined ? { total_farm_holding: totalFarmHolding } : {}),
    ...(totalFarmHoldingDec !== undefined
      ? { total_farm_holding_decimal: totalFarmHoldingDec }
      : {}),
    ...(farmHoldingUnit ? { farm_holding_unit: farmHoldingUnit } : {}),
    crop_id: Math.trunc(cropIdNum),
    crop_name: toText(raw.crop_name ?? raw.farming_crop),
    farm_holding:
      combinedCropHolding !== null && combinedCropHolding > 0
        ? String(combinedCropHolding)
        : toText(raw.farm_holding),
    ...(holdingDecimal !== undefined ? { farm_holding_decimal: holdingDecimal } : {}),
    crop_variety: toText(raw.crop_variety),
    cultivation_start_date: formatDate(raw.cultivation_start_date),
    expected_harvest_date: formatDate(raw.expected_harvest_date),
    farming_type: toText(raw.farming_type),
    irrigation_method: toText(raw.irrigation_method),
    soil_type: toText(raw.soil_type),
    sowing_method: toText(raw.sowing_method),
    water_source: toText(raw.water_source),
    ...(agricultureYear ? { agriculture_year: agricultureYear } : {}),
    ...(season ? { season } : {}),
    ...(primaryCropFlag !== undefined ? { primary_crop: primaryCropFlag } : {}),
    ...(cropCategory ? { crop_category: cropCategory } : {}),
    ...(stateId ? { state_id: stateId } : {}),
    ...(stateName ? { state_name: stateName } : {}),
    ...(districtId ? { district_id: districtId } : {}),
    ...(districtName ? { district_name: districtName } : {}),
    ...(villageId ? { village_id: villageId } : {}),
    ...(villageName ? { village_name: villageName } : {}),
    ...(pincode ? { pincode } : {}),
  };
}

export function normalizeFarmingDetailsList(rawList: unknown): FarmingDetailRecord[] {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set<number>();
  const items: FarmingDetailRecord[] = [];
  for (const raw of rawList) {
    const normalized = normalizeFarmingDetailRecord(raw);
    if (!normalized || seenIds.has(normalized.id)) continue;
    seenIds.add(normalized.id);
    items.push(normalized);
  }
  return items;
}

export function normalizeFarmRecord(raw: any): FarmRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const farmIdNum = Number(raw.farm_id ?? raw.id ?? raw.farmId);
  const farmName = typeof raw.farm_name === 'string'
    ? raw.farm_name.trim()
    : typeof raw.farmName === 'string'
      ? raw.farmName.trim()
      : '';
  if (!Number.isFinite(farmIdNum) || farmIdNum <= 0 || !farmName) {
    return null;
  }

  const rawHolding = raw.farm_holding ?? raw.farmHolding;
  const rawHoldingDec = raw.farm_holding_decimal ?? raw.farmHoldingDecimal;
  const combinedHolding = combineHoldingParts(rawHolding, rawHoldingDec);
  const holdingStr =
    combinedHolding !== null && combinedHolding > 0
      ? String(combinedHolding)
      : rawHolding !== null && rawHolding !== undefined && String(rawHolding).trim() !== ''
        ? String(rawHolding).trim()
        : null;
  const holdingDecimal =
    rawHoldingDec !== null &&
    rawHoldingDec !== undefined &&
    rawHoldingDec !== '' &&
    Number.isFinite(Number(rawHoldingDec))
      ? Math.max(0, Math.min(99, Math.trunc(Number(rawHoldingDec))))
      : null;

  const parseOptInt = (val: unknown): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
  };
  const parseOptStr = (val: unknown): string | null => {
    if (val === null || val === undefined) return null;
    const s = String(val).trim();
    return s || null;
  };

  const unit =
    typeof raw.farm_holding_unit === 'string' && raw.farm_holding_unit.trim()
      ? raw.farm_holding_unit.trim()
      : 'Acre';

  return {
    farm_id: Math.trunc(farmIdNum),
    ...(Number.isFinite(Number(raw.user_id)) && Number(raw.user_id) > 0
      ? { user_id: Math.trunc(Number(raw.user_id)) }
      : {}),
    farm_name: farmName,
    farm_holding: holdingStr,
    farm_holding_decimal: holdingDecimal,
    farm_holding_unit: unit,
    state_id: parseOptInt(raw.state_id ?? raw.stateId),
    state: parseOptStr(raw.state ?? raw.state_name ?? raw.stateName),
    district_id: parseOptInt(raw.district_id ?? raw.districtId),
    district: parseOptStr(raw.district ?? raw.district_name ?? raw.districtName),
    village_id: parseOptInt(raw.village_id ?? raw.villageId),
    village: parseOptStr(raw.village ?? raw.village_name ?? raw.villageName),
    pincode: parseOptStr(raw.pincode ?? raw.pin_code ?? raw.postal_code),
    ...(Number.isFinite(Number(raw.farm_status))
      ? { farm_status: Number(raw.farm_status) }
      : {}),
    ...(typeof raw.created_at === 'string' ? { created_at: raw.created_at } : {}),
    ...(typeof raw.updated_at === 'string' ? { updated_at: raw.updated_at } : {}),
  };
}

export function normalizeFarmsList(rawList: unknown): FarmRecord[] {
  if (!Array.isArray(rawList)) return [];
  const seenIds = new Set<number>();
  const items: FarmRecord[] = [];
  for (const raw of rawList) {
    const normalized = normalizeFarmRecord(raw);
    if (!normalized || seenIds.has(normalized.farm_id)) continue;
    seenIds.add(normalized.farm_id);
    items.push(normalized);
  }
  return items;
}

export { detectCurrentAddress } from '../../../shared/services/geolocation';
