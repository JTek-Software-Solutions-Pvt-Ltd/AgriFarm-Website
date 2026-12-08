/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  ShieldCheck,
  UserPlus,
  ArrowRight,
  Loader2,
  ArrowLeft,
  CheckCircle2,
  MapPin,
} from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import {
  clearAuthMessages,
  closeAuthModal,
  fetchCropList,
  OtpOrigin,
  registerUser,
  selectAuthModalUi,
  selectCropOptionsUi,
  sendOtp,
  setAuthStep,
  verifyOtp,
} from '../store/authSlice';
import {
  COUNTRY_OPTIONS,
  DEFAULT_COUNTRY_ISO,
  extractNationalDigits,
  findCountryByDialCode,
  findCountryByIso,
  formatPhoneForDisplay,
  isValidNationalMobile,
  normalizeFullPhone,
} from '../services/authApi';
import { detectCurrentAddress } from '../../../shared/services/geolocation';
import {
  fetchDistrictListApi,
  fetchStateListApi,
  fetchVillageListApi,
  matchLocationByName,
} from '../../../shared/services/locationApi';
import { setWeatherLocation } from '../../weather/store/weatherSlice';
import { formatLocationLabel } from '../../weather/services/weatherApi';
import {
  LocationDistrictItem,
  LocationStateItem,
  LocationVillageItem,
  RegisterRequestPayload,
} from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import LogoImage from '../../../Assets/Sira_hub.png';

interface MobileStepProps {
  initialPhone: string;
  initialCountryIso: string;
  sendingOtp: boolean;
  serverError: string | null;
  statusMessage: string | null;
  onSwitchToRegister: (fullPhone: string, countryIso: string) => void;
}

const MobileStepForm = memo<MobileStepProps>(
  ({
    initialPhone,
    initialCountryIso,
    sendingOtp,
    serverError,
    statusMessage,
    onSwitchToRegister,
  }) => {
    const dispatch = useAppDispatch();
    const { t } = useTranslation();

    const [countryIso, setCountryIso] = useState(
      () => initialCountryIso || DEFAULT_COUNTRY_ISO
    );
    const [mobileInput, setMobileInput] = useState(() =>
      extractNationalDigits(initialPhone, initialCountryIso)
    );
    const [localError, setLocalError] = useState<string | null>(null);
    const [googleNotice, setGoogleNotice] = useState(false);
    const mobileInputRef = useRef<HTMLInputElement | null>(null);

    const selectedCountry = useMemo(() => findCountryByIso(countryIso), [countryIso]);

    useEffect(() => {
      if (initialCountryIso) {
        setCountryIso(initialCountryIso);
      }
      if (initialPhone) {
        setMobileInput(extractNationalDigits(initialPhone, initialCountryIso));
      }
    }, [initialPhone, initialCountryIso]);

    useEffect(() => {
      const timer = setTimeout(() => mobileInputRef.current?.focus(), 60);
      return () => clearTimeout(timer);
    }, []);

    const activeError = localError || serverError;

    const handleCountryCodeChange = useCallback(
      (e: React.ChangeEvent<HTMLSelectElement>) => {
        const nextIso = e.target.value;
        const nextCountry = findCountryByIso(nextIso);
        setCountryIso(nextIso);
        setMobileInput((prev) => prev.slice(0, nextCountry.maxDigits));
        if (localError) setLocalError(null);
        if (serverError) dispatch(clearAuthMessages());
      },
      [dispatch, localError, serverError]
    );

    const handleMobileChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        const raw = e.target.value;
        let cleaned = raw.replace(/\D/g, '');
        let activeCountry = selectedCountry;

        if (raw.trim().startsWith('+') && cleaned.length > 0) {
          const matched = findCountryByDialCode(`+${cleaned}`, countryIso);
          const dialDigits = matched.dialCode.slice(1);
          if (cleaned.startsWith(dialDigits)) {
            cleaned = cleaned.slice(dialDigits.length);
            activeCountry = matched;
            if (matched.iso !== countryIso) {
              setCountryIso(matched.iso);
            }
          }
        } else if (
          cleaned.length > selectedCountry.maxDigits &&
          cleaned.startsWith(selectedCountry.dialCode.slice(1))
        ) {
          cleaned = cleaned.slice(selectedCountry.dialCode.slice(1).length);
        }

        setMobileInput(cleaned.slice(0, activeCountry.maxDigits));
        if (localError) setLocalError(null);
        if (serverError) dispatch(clearAuthMessages());
      },
      [countryIso, dispatch, localError, selectedCountry, serverError]
    );

    const handleSubmit = useCallback(
      (e: React.FormEvent) => {
        e.preventDefault();
        setGoogleNotice(false);
        const cleanDigits = mobileInput.replace(/\D/g, '');
        if (!isValidNationalMobile(cleanDigits, countryIso)) {
          setLocalError(
            selectedCountry.minDigits === selectedCountry.maxDigits
              ? `Please enter a valid ${selectedCountry.minDigits}-digit mobile number for ${selectedCountry.name}.`
              : `Please enter a valid ${selectedCountry.minDigits}-${selectedCountry.maxDigits} digit mobile number for ${selectedCountry.name}.`
          );
          return;
        }
        setLocalError(null);
        const fullPhone = normalizeFullPhone(cleanDigits, countryIso);
        dispatch(sendOtp({ mobile: fullPhone, countryIso }));
      },
      [countryIso, dispatch, mobileInput, selectedCountry]
    );

    return (
      <div className="space-y-4">
        {statusMessage && !activeError && (
          <p className="text-xs font-medium text-[#175638] bg-[#F0F7F2] rounded-xl px-3.5 py-2.5">
            {statusMessage}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="auth-mobile-input"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              {t('auth.mobileLabel')}
            </label>
            <div className="flex items-center rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus-within:border-[#113E2E] focus-within:bg-white transition overflow-hidden">
              <select
                id="auth-mobile-country-code"
                aria-label="Country code"
                value={countryIso}
                onChange={handleCountryCodeChange}
                className="pl-3 pr-2 py-2.5 text-xs font-semibold text-[#113E2E] border-r border-[#d5e7db] bg-[#F0F7F2] focus:outline-none cursor-pointer shrink-0 tabular-nums notranslate"
                translate="no"
              >
                {COUNTRY_OPTIONS.map((c) => (
                  <option key={c.iso} value={c.iso}>
                    {`${c.iso} (${c.dialCode})`}
                  </option>
                ))}
              </select>
              <input
                ref={mobileInputRef}
                id="auth-mobile-input"
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                maxLength={selectedCountry.maxDigits + 4}
                value={mobileInput}
                onChange={handleMobileChange}
                placeholder={
                  selectedCountry.iso === 'IN'
                    ? '10-digit mobile number'
                    : t('auth.mobilePlaceholder')
                }
                className="w-full px-3.5 py-2.5 bg-transparent text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none tabular-nums"
              />
            </div>
          </div>

          {activeError && (
            <p
              role="alert"
              className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
            >
              {activeError}
            </p>
          )}

          <button
            type="submit"
            disabled={sendingOtp}
            className="w-full py-2.5 px-5 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] disabled:opacity-60 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
          >
            {sendingOtp ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>{t('auth.sendingOtp')}</span>
              </>
            ) : (
              <>
                <span>{t('auth.sendOtp')}</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="relative flex items-center py-0.5">
          <div className="flex-grow border-t border-slate-100" />
          <span className="shrink-0 mx-3 text-[11px] text-slate-400">
            {t('auth.orContinueWith')}
          </span>
          <div className="flex-grow border-t border-slate-100" />
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setGoogleNotice(true)}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs sm:text-sm font-semibold transition flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            <span>{t('auth.continueWithGoogle')}</span>
          </button>

          {googleNotice && (
            <p className="text-xs text-slate-500 text-center pt-0.5">
              {t('auth.googleComingSoon')}
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => {
              const digits = mobileInput.replace(/\D/g, '');
              onSwitchToRegister(
                digits ? normalizeFullPhone(digits, countryIso) : '',
                countryIso
              );
            }}
            className="text-xs font-semibold text-[#175638] hover:underline cursor-pointer"
          >
            {t('auth.newHereRegister')}
          </button>
        </div>
      </div>
    );
  }
);

interface PrimaryCropSelectProps {
  value: number;
  disabled?: boolean;
  onChange: (cropId: number) => void;
  label: string;
  loadingText: string;
}

const PrimaryCropSelect = memo<PrimaryCropSelectProps>(
  ({ value, disabled, onChange, label, loadingText }) => {
    const dispatch = useAppDispatch();
    const { crops, cropsLoading, cropsLoaded, cropsError } = useAppSelector(selectCropOptionsUi);

    useEffect(() => {
      if (!cropsLoaded && !cropsLoading && !cropsError) {
        dispatch(fetchCropList());
      }
    }, [dispatch, cropsLoaded, cropsLoading, cropsError]);

    const options = crops;

    useEffect(() => {
      if (crops.length > 0 && !crops.some((c) => c.id === value)) {
        onChange(crops[0].id);
      }
    }, [crops, value, onChange]);

    const effectiveValue = options.some((c) => c.id === value)
      ? value
      : (options[0]?.id ?? '');

    return (
      <div>
        <label htmlFor="reg-crop" className="block text-xs font-semibold text-slate-700 mb-1.5">
          {label}
        </label>
        <select
          id="reg-crop"
          value={effectiveValue}
          disabled={disabled || cropsLoading || options.length === 0}
          onChange={(e) => {
            const nextVal = Number(e.target.value);
            if (Number.isFinite(nextVal) && nextVal > 0) {
              onChange(nextVal);
            }
          }}
          className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm font-medium text-slate-900 disabled:opacity-70"
        >
          {cropsLoading && options.length === 0 ? (
            <option value="">{loadingText}</option>
          ) : options.length === 0 ? (
            <option value="">No crops loaded</option>
          ) : (
            options.map((crop) => (
              <option key={crop.id} value={crop.id}>
                {crop.label}
              </option>
            ))
          )}
        </select>
        {cropsError && crops.length === 0 && (
          <div className="mt-1 flex items-center justify-between text-[11px] text-amber-800">
            <span>Unable to load crops</span>
            <button
              type="button"
              onClick={() => dispatch(fetchCropList({ force: true }))}
              className="font-semibold text-[#113E2E] hover:underline cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}
      </div>
    );
  }
);

interface RegisterStepProps {
  initialPhone: string;
  initialCountryIso: string;
  initialRegisterData: RegisterRequestPayload | null;
  registering: boolean;
  serverError: string | null;
  statusMessage: string | null;
  onBackToMobile: (fullPhone: string, countryIso: string) => void;
}

const RegisterStepForm = memo<RegisterStepProps>(
  ({
    initialPhone,
    initialCountryIso,
    initialRegisterData,
    registering,
    serverError,
    statusMessage,
    onBackToMobile,
  }) => {
    const dispatch = useAppDispatch();
    const { t } = useTranslation();

    const resolvedInitIso = useMemo(() => {
      if (initialRegisterData?.mobile) {
        return findCountryByDialCode(initialRegisterData.mobile, initialCountryIso).iso;
      }
      if (initialPhone?.trim().startsWith('+')) {
        return findCountryByDialCode(initialPhone, initialCountryIso).iso;
      }
      return initialCountryIso || DEFAULT_COUNTRY_ISO;
    }, [initialCountryIso, initialPhone, initialRegisterData]);

    const [subStep, setSubStep] = useState<1 | 2>(1);
    const [phoneCountryIso, setPhoneCountryIso] = useState(resolvedInitIso);
    const [mobileDigits, setMobileDigits] = useState(() =>
      extractNationalDigits(initialRegisterData?.mobile || initialPhone, resolvedInitIso)
    );
    const [fullName, setFullName] = useState(initialRegisterData?.full_name || '');
    const [cropId, setCropId] = useState<number>(initialRegisterData?.crop_id || 0);
    const [farmHolding, setFarmHolding] = useState(initialRegisterData?.farm_holding || '');
    const [stateName, setStateName] = useState(() => initialRegisterData?.state || '');
    const [district, setDistrict] = useState(initialRegisterData?.district || '');
    const [village, setVillage] = useState(initialRegisterData?.village || '');
    const [pincode, setPincode] = useState(initialRegisterData?.pincode || '');
    const [statesList, setStatesList] = useState<LocationStateItem[]>([]);
    const [statesLoading, setStatesLoading] = useState(false);
    const [districtsList, setDistrictsList] = useState<LocationDistrictItem[]>([]);
    const [districtsLoading, setDistrictsLoading] = useState(false);
    const [villagesList, setVillagesList] = useState<LocationVillageItem[]>([]);
    const [villagesLoading, setVillagesLoading] = useState(false);
    const [selectedStateId, setSelectedStateId] = useState<number | undefined>(undefined);
    const [selectedDistrictId, setSelectedDistrictId] = useState<number | undefined>(undefined);
    const [customVillageMode, setCustomVillageMode] = useState(false);
    const [capturedCoords, setCapturedCoords] = useState<{
      latitude: number;
      longitude: number;
      label: string;
      state?: string;
      district?: string;
      village?: string;
      pincode?: string;
    } | null>(() => {
      if (
        typeof initialRegisterData?.latitude === 'number' &&
        Number.isFinite(initialRegisterData.latitude) &&
        typeof initialRegisterData?.longitude === 'number' &&
        Number.isFinite(initialRegisterData.longitude)
      ) {
        return {
          latitude: initialRegisterData.latitude,
          longitude: initialRegisterData.longitude,
          label: formatLocationLabel({
            village: initialRegisterData.village,
            district: initialRegisterData.district,
            state: initialRegisterData.state,
            country: initialRegisterData.country,
            latitude: initialRegisterData.latitude,
            longitude: initialRegisterData.longitude,
          }),
          state: initialRegisterData.state,
          district: initialRegisterData.district,
          village: initialRegisterData.village,
          pincode: initialRegisterData.pincode,
        };
      }
      return null;
    });
    const [locatingAddress, setLocatingAddress] = useState(false);
    const [locationFeedback, setLocationFeedback] = useState<string | null>(null);
    const [localError, setLocalError] = useState<string | null>(null);

    const nameInputRef = useRef<HTMLInputElement | null>(null);
    const selectedPhoneCountry = useMemo(
      () => findCountryByIso(phoneCountryIso),
      [phoneCountryIso]
    );
    const isIndiaSelected = selectedPhoneCountry.iso === 'IN';

    useEffect(() => {
      if (!isIndiaSelected) {
        setStatesList([]);
        setSelectedStateId(undefined);
        setSelectedDistrictId(undefined);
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

    useEffect(() => {
      if (!isIndiaSelected || statesList.length === 0 || !stateName.trim()) return;
      if (selectedStateId && statesList.some((s) => s.id === selectedStateId)) return;
      const matched = matchLocationByName(statesList, stateName);
      if (matched) {
        setSelectedStateId(matched.id);
      }
    }, [isIndiaSelected, selectedStateId, stateName, statesList]);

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

    useEffect(() => {
      if (!isIndiaSelected || districtsList.length === 0 || !district.trim()) return;
      if (selectedDistrictId && districtsList.some((d) => d.id === selectedDistrictId)) return;
      const matched = matchLocationByName(districtsList, district);
      if (matched) {
        setSelectedDistrictId(matched.id);
      }
    }, [district, districtsList, isIndiaSelected, selectedDistrictId]);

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

    useEffect(() => {
      if (initialPhone) {
        const nextIso = initialPhone.trim().startsWith('+')
          ? findCountryByDialCode(initialPhone, initialCountryIso).iso
          : initialCountryIso || DEFAULT_COUNTRY_ISO;
        setPhoneCountryIso(nextIso);
        setMobileDigits(extractNationalDigits(initialPhone, nextIso));
      } else if (initialCountryIso) {
        setPhoneCountryIso(initialCountryIso);
      }
    }, [initialPhone, initialCountryIso]);

    useEffect(() => {
      if (subStep === 1) {
        const timer = setTimeout(() => nameInputRef.current?.focus(), 60);
        return () => clearTimeout(timer);
      }
    }, [subStep]);

    const activeError = localError || serverError;

    const clearErr = useCallback(() => {
      if (localError) setLocalError(null);
      if (serverError) dispatch(clearAuthMessages());
    }, [dispatch, localError, serverError]);

    const handlePhoneCountryChange = useCallback(
      (e: React.ChangeEvent<HTMLSelectElement>) => {
        const nextIso = e.target.value;
        const nextCountryObj = findCountryByIso(nextIso);
        setPhoneCountryIso(nextIso);
        setMobileDigits((prev) => prev.slice(0, nextCountryObj.maxDigits));
        setSelectedStateId(undefined);
        setSelectedDistrictId(undefined);
        setCustomVillageMode(false);
        setStateName('');
        setDistrict('');
        setVillage('');
        setCapturedCoords(null);
        clearErr();
      },
      [clearErr]
    );

    const handleRegMobileChange = useCallback(
      (e: React.ChangeEvent<HTMLInputElement>) => {
        const raw = e.target.value;
        let cleaned = raw.replace(/\D/g, '');
        let activeCountry = selectedPhoneCountry;

        if (raw.trim().startsWith('+') && cleaned.length > 0) {
          const matched = findCountryByDialCode(`+${cleaned}`, phoneCountryIso);
          const dialDigits = matched.dialCode.slice(1);
          if (cleaned.startsWith(dialDigits)) {
            cleaned = cleaned.slice(dialDigits.length);
            activeCountry = matched;
            if (matched.iso !== phoneCountryIso) {
              setPhoneCountryIso(matched.iso);
            }
          }
        } else if (
          cleaned.length > selectedPhoneCountry.maxDigits &&
          cleaned.startsWith(selectedPhoneCountry.dialCode.slice(1))
        ) {
          cleaned = cleaned.slice(selectedPhoneCountry.dialCode.slice(1).length);
        }

        setMobileDigits(cleaned.slice(0, activeCountry.maxDigits));
        clearErr();
      },
      [clearErr, phoneCountryIso, selectedPhoneCountry]
    );

    const handleCropChange = useCallback(
      (nextCropId: number) => {
        setCropId(nextCropId);
        clearErr();
      },
      [clearErr]
    );

    const handleNextStep = useCallback(() => {
      const cleanDigits = mobileDigits.replace(/\D/g, '');
      if (!isValidNationalMobile(cleanDigits, phoneCountryIso)) {
        setLocalError(
          selectedPhoneCountry.minDigits === selectedPhoneCountry.maxDigits
            ? `Please enter a valid ${selectedPhoneCountry.minDigits}-digit mobile number for ${selectedPhoneCountry.name}.`
            : `Please enter a valid ${selectedPhoneCountry.minDigits}-${selectedPhoneCountry.maxDigits} digit mobile number for ${selectedPhoneCountry.name}.`
        );
        return;
      }
      if (!fullName.trim()) {
        setLocalError('Please enter your full name.');
        return;
      }
      if (!cropId || cropId <= 0) {
        setLocalError('Please select your primary crop.');
        return;
      }
      clearErr();
      setSubStep(2);
    }, [clearErr, cropId, fullName, mobileDigits, phoneCountryIso, selectedPhoneCountry]);

    const handleUseCurrentAddress = useCallback(async () => {
      if (locatingAddress || registering) return;
      clearErr();
      setLocationFeedback(null);
      setLocatingAddress(true);

      try {
        const detected = await detectCurrentAddress();
        const matchedState = matchLocationByName(statesList, detected.state);
        if (matchedState) {
          setSelectedStateId(matchedState.id);
          setStateName(matchedState.name);
        } else {
          setSelectedStateId(undefined);
          if (detected.state) setStateName(detected.state);
        }
        setSelectedDistrictId(undefined);
        setCustomVillageMode(false);

        if (detected.district) setDistrict(detected.district);
        if (detected.village) setVillage(detected.village);
        let normalizedPin = '';
        if (detected.pincode) {
          normalizedPin = isIndiaSelected
            ? detected.pincode.replace(/\D/g, '').slice(0, 6)
            : detected.pincode.slice(0, 10);
          if (normalizedPin) setPincode(normalizedPin);
        }

        const resolvedLabel =
          detected.label ||
          formatLocationLabel({
            village: detected.village,
            district: detected.district,
            state: matchedState?.name || detected.state,
            country: detected.country,
            latitude: detected.latitude,
            longitude: detected.longitude,
          });

        setCapturedCoords({
          latitude: detected.latitude,
          longitude: detected.longitude,
          label: resolvedLabel,
          state: (matchedState?.name || detected.state) || undefined,
          district: detected.district || undefined,
          village: detected.village || undefined,
          pincode: normalizedPin || undefined,
        });

        dispatch(
          setWeatherLocation({
            latitude: detected.latitude,
            longitude: detected.longitude,
            label: resolvedLabel,
            state: (matchedState?.name || detected.state) || undefined,
            district: detected.district || undefined,
            village: detected.village || undefined,
            pincode: normalizedPin || undefined,
            source: 'gps',
          })
        );

        setLocationFeedback(t('auth.addressDetected'));
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to detect your current location.';
        setLocalError(message);
      } finally {
        setLocatingAddress(false);
      }
    }, [clearErr, dispatch, isIndiaSelected, locatingAddress, registering, statesList, t]);

    const handleSubmit = useCallback(
      (e: React.FormEvent) => {
        e.preventDefault();
        const cleanDigits = mobileDigits.replace(/\D/g, '');
        if (!isValidNationalMobile(cleanDigits, phoneCountryIso)) {
          setSubStep(1);
          setLocalError(
            selectedPhoneCountry.minDigits === selectedPhoneCountry.maxDigits
              ? `Please enter a valid ${selectedPhoneCountry.minDigits}-digit mobile number for ${selectedPhoneCountry.name}.`
              : `Please enter a valid ${selectedPhoneCountry.minDigits}-${selectedPhoneCountry.maxDigits} digit mobile number for ${selectedPhoneCountry.name}.`
          );
          return;
        }
        if (!fullName.trim()) {
          setSubStep(1);
          setLocalError('Please enter your full name.');
          return;
        }
        if (!cropId || cropId <= 0) {
          setSubStep(1);
          setLocalError('Please select your primary crop.');
          return;
        }

        const hasGpsCoords = Boolean(capturedCoords);
        const finalState = (stateName.trim() || capturedCoords?.state || '').trim();
        const finalDistrict = (district.trim() || capturedCoords?.district || '').trim();
        const finalVillage = (village.trim() || capturedCoords?.village || '').trim();
        const trimmedPin = pincode.trim();
        let finalPin = trimmedPin;

        if (!finalState || !finalDistrict || !finalVillage) {
          setLocalError('Please select or enter your state, district, and village.');
          return;
        }

        if (trimmedPin) {
          if (isIndiaSelected) {
            const cleanPin = trimmedPin.replace(/\D/g, '');
            if (cleanPin.length !== 6) {
              setLocalError('Please enter a valid 6-digit Indian pincode.');
              return;
            }
            finalPin = cleanPin;
          } else if (!/^[A-Za-z0-9\s-]{3,10}$/.test(trimmedPin)) {
            setLocalError('Please enter a valid postal code (3-10 characters).');
            return;
          }
        } else if (hasGpsCoords && capturedCoords?.pincode) {
          finalPin = capturedCoords.pincode;
        } else {
          setLocalError(
            isIndiaSelected
              ? 'Please enter a valid 6-digit Indian pincode.'
              : 'Please enter a valid postal code.'
          );
          return;
        }

        setLocalError(null);
        const fullPhone = normalizeFullPhone(cleanDigits, phoneCountryIso);
        const trimmedHolding = farmHolding.trim();
        dispatch(
          registerUser({
            mobile: fullPhone,
            full_name: fullName.trim(),
            crop_id: Number(cropId),
            ...(trimmedHolding ? { farm_holding: trimmedHolding } : {}),
            country: selectedPhoneCountry.name || 'India',
            district: finalDistrict,
            state: finalState,
            pincode: finalPin,
            village: finalVillage,
            ...(capturedCoords
              ? {
                  latitude: capturedCoords.latitude,
                  longitude: capturedCoords.longitude,
                }
              : {}),
          })
        );
      },
      [
        capturedCoords,
        cropId,
        dispatch,
        district,
        farmHolding,
        fullName,
        isIndiaSelected,
        mobileDigits,
        phoneCountryIso,
        pincode,
        selectedPhoneCountry,
        stateName,
        village,
      ]
    );

    return (
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Clean 2-Step Progress Indicator */}
        <div className="flex items-center justify-between text-xs pb-2 border-b border-slate-100">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setSubStep(1)}
              className={`font-semibold cursor-pointer ${
                subStep === 1 ? 'text-[#113E2E]' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              1. Account
            </button>
            <span className="text-slate-300">/</span>
            <span className={subStep === 2 ? 'font-semibold text-[#113E2E]' : 'text-slate-400'}>
              2. Farm Location
            </span>
          </div>
          <span className="text-[11px] text-slate-400 tabular-nums">Step {subStep} of 2</span>
        </div>

        {statusMessage && !activeError && (
          <p className="text-xs font-medium text-amber-900 bg-amber-50 rounded-xl px-3.5 py-2.5">
            {statusMessage}
          </p>
        )}

        {subStep === 1 ? (
          <div className="space-y-3.5">
            <div>
              <label htmlFor="reg-fullname" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('auth.fullNameLabel')}
              </label>
              <input
                ref={nameInputRef}
                id="reg-fullname"
                type="text"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  clearErr();
                }}
                placeholder={t('auth.fullNamePlaceholder')}
                className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="reg-mobile" className="block text-xs font-semibold text-slate-700 mb-1.5">
                {t('auth.mobileLabel')}
              </label>
              <div className="flex items-center rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus-within:border-[#113E2E] focus-within:bg-white transition overflow-hidden">
                <select
                  id="reg-mobile-country-code"
                  aria-label="Registration country code"
                  value={phoneCountryIso}
                  onChange={handlePhoneCountryChange}
                  className="pl-2.5 pr-1.5 py-2.5 text-xs font-semibold text-[#113E2E] border-r border-[#d5e7db] bg-[#F0F7F2] focus:outline-none cursor-pointer shrink-0 tabular-nums notranslate"
                  translate="no"
                >
                  {COUNTRY_OPTIONS.map((c) => (
                    <option key={c.iso} value={c.iso}>
                      {`${c.iso} (${c.dialCode})`}
                    </option>
                  ))}
                </select>
                <input
                  id="reg-mobile"
                  type="tel"
                  inputMode="numeric"
                  maxLength={selectedPhoneCountry.maxDigits + 4}
                  value={mobileDigits}
                  onChange={handleRegMobileChange}
                  placeholder={isIndiaSelected ? '10-digit mobile number' : 'Mobile number'}
                  className="w-full px-3 py-2.5 bg-transparent text-xs sm:text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <PrimaryCropSelect
                value={cropId}
                disabled={registering}
                onChange={handleCropChange}
                label={t('auth.cropLabel')}
                loadingText={t('auth.loadingCrops')}
              />

              <div>
                <label htmlFor="reg-farm-holding" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Farm Holding (Optional)
                </label>
                <input
                  id="reg-farm-holding"
                  type="text"
                  value={farmHolding}
                  onChange={(e) => {
                    setFarmHolding(e.target.value);
                    clearErr();
                  }}
                  placeholder="e.g. 2.5 Acres"
                  className="w-full px-3 py-2.5 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm font-medium text-slate-900"
                />
              </div>
            </div>

            {activeError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
              >
                {activeError}
              </p>
            )}

            <button
              type="button"
              onClick={handleNextStep}
              className="w-full py-2.5 px-5 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continue to Location</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700">
                {t('auth.farmAddressLabel')}
              </span>
              <button
                type="button"
                onClick={handleUseCurrentAddress}
                disabled={locatingAddress || registering}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F0F7F2] hover:bg-[#e1efe6] text-xs font-semibold text-[#113E2E] transition disabled:opacity-60 cursor-pointer"
              >
                {locatingAddress ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#175638]" />
                    <span>{t('auth.detectingAddress')}</span>
                  </>
                ) : (
                  <>
                    <MapPin className="w-3.5 h-3.5 text-[#175638]" />
                    <span>{t('auth.useCurrentAddress')}</span>
                  </>
                )}
              </button>
            </div>

            {(locationFeedback || capturedCoords) && !activeError && (
              <p className="text-xs font-medium text-[#175638] flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{locationFeedback || t('auth.addressDetected')}</span>
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="reg-state" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('auth.stateLabel')}
                </label>
                {isIndiaSelected && statesList.length > 0 ? (
                  <select
                    id="reg-state"
                    value={selectedStateId ?? ''}
                    disabled={statesLoading || registering}
                    onChange={(e) => {
                      const nextId = e.target.value ? Number(e.target.value) : undefined;
                      const found = statesList.find((s) => s.id === nextId);
                      setSelectedStateId(nextId);
                      setSelectedDistrictId(undefined);
                      setCustomVillageMode(false);
                      setStateName(found?.name || '');
                      setDistrict('');
                      setVillage('');
                      setCapturedCoords(null);
                      setLocationFeedback(null);
                      clearErr();
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900 cursor-pointer"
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
                    id="reg-state"
                    type="text"
                    value={stateName}
                    onChange={(e) => {
                      setStateName(e.target.value);
                      clearErr();
                    }}
                    placeholder={isIndiaSelected && statesLoading ? 'Loading states...' : 'Enter state / province'}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900"
                  />
                )}
              </div>

              <div>
                <label htmlFor="reg-district" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('auth.districtLabel')}
                </label>
                {isIndiaSelected && (districtsList.length > 0 || Boolean(selectedStateId)) ? (
                  <select
                    id="reg-district"
                    value={selectedDistrictId ?? ''}
                    disabled={!selectedStateId || districtsLoading || registering}
                    onChange={(e) => {
                      const nextId = e.target.value ? Number(e.target.value) : undefined;
                      const found = districtsList.find((d) => d.id === nextId);
                      setSelectedDistrictId(nextId);
                      setCustomVillageMode(false);
                      setDistrict(found?.name || '');
                      setVillage('');
                      setCapturedCoords(null);
                      setLocationFeedback(null);
                      clearErr();
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900 cursor-pointer disabled:opacity-60"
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
                    id="reg-district"
                    type="text"
                    value={district}
                    onChange={(e) => {
                      setDistrict(e.target.value);
                      clearErr();
                    }}
                    placeholder="Enter district / county"
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900"
                  />
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="reg-village" className="block text-xs font-semibold text-slate-700">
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
                    id="reg-village"
                    value={
                      villagesList.some(
                        (v) => v.name.toLowerCase() === village.trim().toLowerCase()
                      )
                        ? villagesList.find(
                            (v) => v.name.toLowerCase() === village.trim().toLowerCase()
                          )!.name
                        : village
                          ? '__custom_saved__'
                          : ''
                    }
                    disabled={!selectedDistrictId || villagesLoading || registering}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__custom__') {
                        setCustomVillageMode(true);
                        return;
                      }
                      if (val === '__custom_saved__') return;
                      setVillage(val);
                      setCapturedCoords(null);
                      setLocationFeedback(null);
                      clearErr();
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900 cursor-pointer disabled:opacity-60"
                  >
                    <option value="">
                      {villagesLoading ? 'Loading villages...' : 'Select village'}
                    </option>
                    {village &&
                      !villagesList.some(
                        (v) => v.name.toLowerCase() === village.trim().toLowerCase()
                      ) && <option value="__custom_saved__">{village}</option>}
                    {villagesList.map((v) => (
                      <option key={v.id} value={v.name}>
                        {v.name}
                      </option>
                    ))}
                    <option value="__custom__">Other (Enter manually)</option>
                  </select>
                ) : (
                  <input
                    id="reg-village"
                    type="text"
                    value={village}
                    onChange={(e) => {
                      setVillage(e.target.value);
                      clearErr();
                    }}
                    placeholder={villagesLoading ? 'Loading villages...' : 'Enter village / city'}
                    className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900"
                  />
                )}
              </div>

              <div>
                <label htmlFor="reg-pincode" className="block text-xs font-semibold text-slate-700 mb-1">
                  {t('auth.pincodeLabel')}
                </label>
                <input
                  id="reg-pincode"
                  type="text"
                  inputMode={isIndiaSelected ? 'numeric' : 'text'}
                  maxLength={isIndiaSelected ? 6 : 10}
                  value={pincode}
                  onChange={(e) => {
                    const val = isIndiaSelected
                      ? e.target.value.replace(/\D/g, '').slice(0, 6)
                      : e.target.value.slice(0, 10);
                    setPincode(val);
                    clearErr();
                  }}
                  placeholder={isIndiaSelected ? '6-digit pincode' : 'Postal code'}
                  className="w-full px-3 py-2 rounded-xl border border-[#d5e7db] bg-[#F8FAF7] focus:bg-white focus:border-[#113E2E] focus:outline-none text-xs sm:text-sm text-slate-900 tabular-nums"
                />
              </div>
            </div>

            {activeError && (
              <p
                role="alert"
                className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
              >
                {activeError}
              </p>
            )}

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  clearErr();
                  setSubStep(1);
                }}
                disabled={registering}
                className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={registering}
                className="flex-1 py-2.5 px-5 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] disabled:opacity-60 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
              >
                {registering ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{t('auth.registering')}</span>
                  </>
                ) : (
                  <>
                    <span>{t('auth.createAccountAndSendOtp')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={() => {
              const digits = mobileDigits.replace(/\D/g, '');
              onBackToMobile(
                digits ? normalizeFullPhone(digits, phoneCountryIso) : '',
                phoneCountryIso
              );
            }}
            className="text-xs font-semibold text-[#175638] hover:underline cursor-pointer"
          >
            {t('auth.alreadyHaveAccount')}
          </button>
        </div>
      </form>
    );
  }
);

interface OtpStepProps {
  pendingPhone: string;
  pendingCountryIso: string;
  otpOrigin: OtpOrigin;
  pendingRegisterData: RegisterRequestPayload | null;
  sendingOtp: boolean;
  registering: boolean;
  verifyingOtp: boolean;
  serverError: string | null;
  statusMessage: string | null;
}

const OtpStepForm = memo<OtpStepProps>(
  ({
    pendingPhone,
    pendingCountryIso,
    otpOrigin,
    pendingRegisterData,
    sendingOtp,
    registering,
    verifyingOtp,
    serverError,
    statusMessage,
  }) => {
    const dispatch = useAppDispatch();
    const { t } = useTranslation();

    const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
    const [localError, setLocalError] = useState<string | null>(null);
    const [resendSeconds, setResendSeconds] = useState(30);
    const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

    useEffect(() => {
      setOtpDigits(['', '', '', '', '', '']);
      setResendSeconds(30);
      setLocalError(null);
      const timer = setTimeout(() => otpInputRefs.current[0]?.focus(), 60);
      return () => clearTimeout(timer);
    }, [pendingPhone]);

    useEffect(() => {
      if (resendSeconds <= 0) return;
      const timer = setInterval(() => {
        setResendSeconds((prev) => Math.max(0, prev - 1));
      }, 1000);
      return () => clearInterval(timer);
    }, [resendSeconds]);

    const activeError = localError || serverError;

    const handleOtpDigitChange = useCallback(
      (index: number, rawVal: string) => {
        const clean = rawVal.replace(/\D/g, '');
        if (localError) setLocalError(null);
        if (serverError) dispatch(clearAuthMessages());

        if (!clean) {
          setOtpDigits((prev) => {
            const next = [...prev];
            next[index] = '';
            return next;
          });
          return;
        }

        if (clean.length === 2 && otpDigits[index].length === 1) {
          const replacement = clean[0] === otpDigits[index] ? clean[1] : clean[0];
          setOtpDigits((prev) => {
            const next = [...prev];
            next[index] = replacement;
            return next;
          });
          if (index < 5) {
            otpInputRefs.current[index + 1]?.focus();
          }
          return;
        }

        if (clean.length > 1) {
          const chars = clean.slice(0, 6).split('');
          setOtpDigits((prev) => {
            if (clean.length >= 6 || index === 0) {
              const next = ['', '', '', '', '', ''];
              chars.forEach((ch, idx) => {
                next[idx] = ch;
              });
              return next;
            }
            const next = [...prev];
            chars.forEach((ch, offset) => {
              if (index + offset < 6) {
                next[index + offset] = ch;
              }
            });
            return next;
          });
          const focusIndex =
            clean.length >= 6 || index === 0
              ? Math.min(chars.length, 5)
              : Math.min(index + chars.length, 5);
          otpInputRefs.current[focusIndex]?.focus();
          return;
        }

        setOtpDigits((prev) => {
          const next = [...prev];
          next[index] = clean;
          return next;
        });
        if (index < 5) {
          otpInputRefs.current[index + 1]?.focus();
        }
      },
      [dispatch, localError, otpDigits, serverError]
    );

    const handleOtpKeyDown = useCallback(
      (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
        if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
          if (localError) setLocalError(null);
          if (serverError) dispatch(clearAuthMessages());
          setOtpDigits((prev) => {
            const next = [...prev];
            next[index - 1] = '';
            return next;
          });
          otpInputRefs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowLeft' && index > 0) {
          otpInputRefs.current[index - 1]?.focus();
        } else if (e.key === 'ArrowRight' && index < 5) {
          otpInputRefs.current[index + 1]?.focus();
        }
      },
      [dispatch, localError, otpDigits, serverError]
    );

    const handleOtpPaste = useCallback(
      (e: React.ClipboardEvent<HTMLInputElement>) => {
        const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
        if (!pasted) return;
        e.preventDefault();
        if (localError) setLocalError(null);
        if (serverError) dispatch(clearAuthMessages());
        const next = ['', '', '', '', '', ''];
        pasted.split('').forEach((ch, idx) => {
          next[idx] = ch;
        });
        setOtpDigits(next);
        otpInputRefs.current[Math.min(pasted.length, 5)]?.focus();
      },
      [dispatch, localError, serverError]
    );

    const handleVerify = useCallback(
      (e: React.FormEvent) => {
        e.preventDefault();
        const code = otpDigits.join('');
        if (code.length !== 6) {
          setLocalError('Please enter all 6 digits of your OTP.');
          return;
        }
        setLocalError(null);
        dispatch(verifyOtp({ mobile: pendingPhone, otp: code }));
      },
      [dispatch, otpDigits, pendingPhone]
    );

    const handleResend = useCallback(async () => {
      if (resendSeconds > 0 || sendingOtp || registering || !pendingPhone) return;
      setLocalError(null);
      setOtpDigits(['', '', '', '', '', '']);

      if (otpOrigin === 'register' && pendingRegisterData) {
        const result = await dispatch(registerUser(pendingRegisterData));
        if (registerUser.fulfilled.match(result)) {
          setResendSeconds(30);
          setTimeout(() => otpInputRefs.current[0]?.focus(), 50);
        }
      } else {
        const result = await dispatch(
          sendOtp({ mobile: pendingPhone, countryIso: pendingCountryIso, force: true })
        );
        if (sendOtp.fulfilled.match(result)) {
          setResendSeconds(30);
          setTimeout(() => otpInputRefs.current[0]?.focus(), 50);
        }
      }
    }, [
      dispatch,
      otpOrigin,
      pendingCountryIso,
      pendingPhone,
      pendingRegisterData,
      registering,
      resendSeconds,
      sendingOtp,
    ]);

    const resending = sendingOtp || registering;

    return (
      <form onSubmit={handleVerify} className="space-y-4">
        <div className="flex items-center justify-between text-xs">
          <button
            type="button"
            onClick={() =>
              dispatch(
                setAuthStep({
                  step: otpOrigin === 'register' ? 'register' : 'mobile',
                  mobile: pendingPhone,
                  countryIso: pendingCountryIso,
                })
              )
            }
            className="inline-flex items-center gap-1 font-semibold text-[#113E2E] hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('auth.changeNumber')}</span>
          </button>
          <span className="text-slate-500 tabular-nums notranslate" translate="no">
            {formatPhoneForDisplay(pendingPhone, pendingCountryIso)}
          </span>
        </div>

        {statusMessage && !activeError && (
          <p className="text-xs font-medium text-[#175638] bg-[#F0F7F2] rounded-xl px-3.5 py-2.5">
            {statusMessage}
          </p>
        )}

        <div className="grid grid-cols-6 gap-2 notranslate" translate="no">
          {otpDigits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => {
                otpInputRefs.current[index] = el;
              }}
              type="text"
              inputMode="numeric"
              autoComplete={index === 0 ? 'one-time-code' : 'off'}
              maxLength={6}
              value={digit}
              onChange={(e) => handleOtpDigitChange(index, e.target.value)}
              onKeyDown={(e) => handleOtpKeyDown(index, e)}
              onPaste={handleOtpPaste}
              aria-label={`OTP digit ${index + 1}`}
              className="w-full h-12 text-center text-lg font-bold text-[#113E2E] bg-[#F8FAF7] border border-[#d5e7db] rounded-xl focus:bg-white focus:border-[#113E2E] focus:outline-none transition tabular-nums"
            />
          ))}
        </div>

        {activeError && (
          <p
            role="alert"
            className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5"
          >
            {activeError}
          </p>
        )}

        <button
          type="submit"
          disabled={verifyingOtp || otpDigits.join('').length !== 6}
          className="w-full py-2.5 px-5 rounded-xl bg-[#113E2E] hover:bg-[#0a291f] disabled:opacity-60 text-white text-sm font-semibold transition flex items-center justify-center gap-2 cursor-pointer"
        >
          {verifyingOtp ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>{t('auth.verifyingOtp')}</span>
            </>
          ) : (
            <>
              <span>{t('auth.verifyAndLogin')}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>

        <div className="flex items-center justify-center pt-1 text-xs text-slate-500">
          {resendSeconds > 0 ? (
            <span className="tabular-nums">
              {t('auth.resendIn')}{' '}
              <strong className="text-[#113E2E] notranslate" translate="no">
                {resendSeconds}s
              </strong>
            </span>
          ) : (
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="font-semibold text-[#113E2E] hover:underline cursor-pointer"
            >
              {resending ? t('auth.sendingOtp') : t('auth.resendOtp')}
            </button>
          )}
        </div>
      </form>
    );
  }
);

export const AuthModal: React.FC = memo(() => {
  const dispatch = useAppDispatch();
  const { t } = useTranslation();
  const {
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
  } = useAppSelector(selectAuthModalUi);

  useEffect(() => {
    if (!isAuthModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        dispatch(closeAuthModal());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAuthModalOpen, dispatch]);

  const handleClose = useCallback(() => dispatch(closeAuthModal()), [dispatch]);
  const handleSwitchToRegister = useCallback(
    (fullPhone: string, countryIso: string) =>
      dispatch(setAuthStep({ step: 'register', mobile: fullPhone, countryIso })),
    [dispatch]
  );
  const handleBackToMobile = useCallback(
    (fullPhone: string, countryIso: string) =>
      dispatch(setAuthStep({ step: 'mobile', mobile: fullPhone, countryIso })),
    [dispatch]
  );

  if (!isAuthModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={handleClose}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-[#dce7de]"
      >
        {/* Clean Light Modal Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#f0f7f2] border border-[#d5e7db] flex items-center justify-center shrink-0 overflow-hidden">
              {authStep === 'mobile' && (
                <img src={LogoImage} alt="SiraHub" className="w-full h-full object-cover" />
              )}
              {authStep === 'register' && <UserPlus className="w-4 h-4 text-[#113E2E]" />}
              {authStep === 'otp' && <ShieldCheck className="w-4 h-4 text-[#113E2E]" />}
            </div>
            <div className="min-w-0">
              <h2 id="auth-modal-title" className="text-base font-bold font-serif text-[#113E2E] leading-tight">
                {authStep === 'mobile' && t('auth.loginTitle')}
                {authStep === 'register' && t('auth.registerTitle')}
                {authStep === 'otp' && t('auth.verifyTitle')}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 truncate">
                {authStep === 'mobile' && t('auth.loginSubtitle')}
                {authStep === 'register' && t('auth.registerSubtitle')}
                {authStep === 'otp' &&
                  `${t('auth.otpSentTo')} ${formatPhoneForDisplay(pendingPhone, pendingCountryIso)}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close sign in dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {authStep === 'mobile' && (
            <MobileStepForm
              initialPhone={pendingPhone}
              initialCountryIso={pendingCountryIso}
              sendingOtp={sendingOtp}
              serverError={error}
              statusMessage={statusMessage}
              onSwitchToRegister={handleSwitchToRegister}
            />
          )}

          {authStep === 'register' && (
            <RegisterStepForm
              initialPhone={pendingPhone}
              initialCountryIso={pendingCountryIso}
              initialRegisterData={pendingRegisterData}
              registering={registering}
              serverError={error}
              statusMessage={statusMessage}
              onBackToMobile={handleBackToMobile}
            />
          )}

          {authStep === 'otp' && (
            <OtpStepForm
              pendingPhone={pendingPhone}
              pendingCountryIso={pendingCountryIso}
              otpOrigin={otpOrigin}
              pendingRegisterData={pendingRegisterData}
              sendingOtp={sendingOtp}
              registering={registering}
              verifyingOtp={verifyingOtp}
              serverError={error}
              statusMessage={statusMessage}
            />
          )}
        </div>
      </div>
    </div>
  );
});
