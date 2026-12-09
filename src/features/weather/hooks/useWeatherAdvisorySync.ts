/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useMemo } from 'react';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { useTranslation } from '../../../shared/i18n';
import {
  selectAuthUser,
  selectIsAuthenticated,
  selectProfileUi,
} from '../../auth/store/authSlice';
import { resolveProfileImdIds } from '../services/imdWeatherApi';
import {
  fetchImdDistrictBundle,
  fetchWeatherAdvisory,
  selectWeatherLocation,
} from '../store/weatherSlice';

export interface UseWeatherAdvisorySyncOptions {
  includeImdDistrict?: boolean;
  cropStageOverride?: string;
}

/**
 * Shared hook synchronizing AI weather advisory and optional IMD district warnings/rainfall
 * while waiting for profile/location readiness so redundant pre-profile API calls never fire.
 */
export function useWeatherAdvisorySync(options: UseWeatherAdvisorySyncOptions = {}) {
  const { includeImdDistrict = false, cropStageOverride } = options;
  const dispatch = useAppDispatch();
  const { language } = useTranslation();

  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { profileLoaded, profileError, locationSyncing } = useAppSelector(selectProfileUi);
  const location = useAppSelector(selectWeatherLocation);
  const advisoryCropStage = useAppSelector((state) => state.weather.advisoryCropStage);

  const rawUserId =
    isAuthenticated && user
      ? (user.rawId || user.id.replace(/^farmer-/, '')).trim() || undefined
      : undefined;

  const { districtId: effectiveDistrictId } = useMemo(
    () => resolveProfileImdIds(location, isAuthenticated ? user : null),
    [isAuthenticated, location, user]
  );

  const waitingForProfileIds = Boolean(
    isAuthenticated && (locationSyncing || (!profileLoaded && !profileError))
  );

  const effectiveStage = cropStageOverride || advisoryCropStage;
  const advisoryLocationName = location.district || location.village || location.label;

  useEffect(() => {
    if (waitingForProfileIds) return;
    dispatch(
      fetchWeatherAdvisory({
        userId: rawUserId,
        locationName: advisoryLocationName,
        latitude: location.latitude,
        longitude: location.longitude,
        cropStage: effectiveStage,
        language,
        forecastDays: 7,
      })
    );
  }, [
    dispatch,
    waitingForProfileIds,
    rawUserId,
    advisoryLocationName,
    location.latitude,
    location.longitude,
    effectiveStage,
    language,
  ]);

  useEffect(() => {
    if (!includeImdDistrict || !isAuthenticated || waitingForProfileIds) return;
    dispatch(
      fetchImdDistrictBundle({
        userId: rawUserId,
        districtId: effectiveDistrictId,
        latitude: location.latitude,
        longitude: location.longitude,
      })
    );
  }, [
    dispatch,
    includeImdDistrict,
    isAuthenticated,
    waitingForProfileIds,
    rawUserId,
    effectiveDistrictId,
    location.latitude,
    location.longitude,
  ]);

  return {
    rawUserId,
    waitingForProfileIds,
    effectiveDistrictId,
  };
}
