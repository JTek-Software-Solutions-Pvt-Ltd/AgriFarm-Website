export type ActiveTab =
  | 'overview'
  | 'my-crops'
  | 'crops'
  | 'crop-calendar'
  | 'calendar'
  | 'diseases-library'
  | 'diseases'
  | 'market-prices'
  | 'market'
  | 'crop-doctor'
  | 'doctor'
  | 'weather'
  | 'notifications'
  | 'profile'
  | 'home';

export type Language = string;

export interface LanguageOption {
  code: string;
  name: string;
  nativeName: string;
  category: 'regional_india' | 'global';
  regionLabel: string;
  flag?: string;
  popular?: boolean;
}

export interface CropSummary {
  id: string;
  name: string;
  variety: string;
  field: string;
  area: string;
  status: 'healthy' | 'attention' | 'critical';
  stage: string;
  days: number;
  progressPercent: number;
  icon: string;
}

export interface MandiItem {
  id: string;
  name: string;
  grade: string;
  price: number;
  unit: string;
  change: string;
  changePercent: number;
  isPositive: boolean;
  dailyArrival: string;
  modalPrice: number;
  msp?: number;
  overMsp?: string;
  arrivalPressure?: string;
  storageAdvice?: string;
  procurementDemand?: string;
  moistureAvg?: string;
}

export interface NearbyMandiArbitrage {
  mandi: string;
  distance: string;
  variety: string;
  minRate: number;
  maxRate: number;
  modalPrice: number;
  dailyArrival: string;
  netReturn: number;
  statusTag?: string;
  diffNote?: string;
}

export type NearestMandisSearchType = 'nearest' | 'district' | 'state';

export interface NearestMandiRecord {
  crop_id: number;
  crop_name: string;
  mandi_id: number;
  mandi_name: string;
  district_id: number;
  district_name: string;
  state_id: number;
  state_name: string;
  min_price: number;
  max_price: number;
  modal_price: number;
  previous_modal_price?: number | null;
  msp?: number | null;
  arrivals?: number | null;
  trade_count?: number | null;
  market_date: string;
  price_unit: string;
  latitude: number | null;
  longitude: number | null;
  distance_km: number | null;
}

export interface NearestMandisResponse {
  success: boolean;
  searchType: NearestMandisSearchType;
  message: string;
  total: number;
  data: NearestMandiRecord[];
  statusCode?: number;
}

export interface CropPriceCompareRequest {
  crop_id: number;
  days?: number;
  state_id?: number;
  district_id?: number;
}

export type CropPriceTrend =
  | 'INCREASED'
  | 'DECREASED'
  | 'UNCHANGED'
  | 'NO_PREVIOUS_DATA'
  | string;

export interface CropPriceHistoryEntry {
  market_date: string;
  variety?: string | null;
  grade?: string | null;
  min_price: number;
  max_price: number;
  modal_price: number;
  arrival_quantity?: number | null;
  price_unit: string;
  source_name?: string | null;
  previous_market_date: string | null;
  previous_modal_price: number | null;
  price_difference: number | null;
  price_change_percentage: number | null;
  price_trend: CropPriceTrend;
}

export interface CropPriceCompareRecord {
  crop_id: number;
  crop_name: string;
  mandi_id: number;
  mandi_name: string;
  district_id: number;
  district_name: string;
  state_id: number;
  state_name: string;
  market_date: string;
  previous_market_date: string | null;
  variety?: string | null;
  grade?: string | null;
  price_unit: string;
  min_price: number;
  max_price: number;
  modal_price: number;
  previous_modal_price: number | null;
  price_difference: number | null;
  price_change_percentage: number | null;
  price_trend: CropPriceTrend;
  price_history: CropPriceHistoryEntry[];
}

export interface CropPriceCompareResponse {
  success: boolean;
  message: string;
  filters?: CropPriceCompareRequest;
  total: number;
  data: CropPriceCompareRecord[];
  statusCode?: number;
}

export interface MarketForecastRequest {
  crop_id: number;
  mandi_id: number;
  forecast_days: number;
}

export interface MarketForecastPrediction {
  date: string;
  forecast_step?: number | null;
  predicted_price: number;
  lower_bound?: number | null;
  upper_bound?: number | null;
  confidence?: string | number | null;
  advisory_recommendation?: string | null;
  advisory_eligible?: boolean | null;
}

export interface MarketForecastResponse {
  status: string;
  message: string;
  predictions: MarketForecastPrediction[];
  crop_id?: number | null;
  crop_name?: string | null;
  mandi_id?: number | null;
  mandi_name?: string | null;
  price_unit?: string | null;
  forecast_days?: number | null;
  forecast_type?: string | null;
  aggregation_method?: string | null;
  latest_actual_modal_price?: number | null;
  latest_market_date?: string | null;
  history_count?: number | null;
  source_record_count?: number | null;
  model?: string | null;
  mae?: number | null;
  rmse?: number | null;
  smape?: number | null;
  wape?: number | null;
  evaluation_points?: number | null;
  validation_origins?: number | null;
  confidence?: string | number | null;
  advisory_recommendation?: string | null;
  advisory_eligible?: boolean | null;
}

export interface CorporateTender {
  id: string;
  company: string;
  subtitle: string;
  tags: string[];
  contractOffer: string;
  minLotSize?: string;
  paymentTerms?: string;
  targetCrop?: string;
  farmgatePickup?: string;
  targetVariety?: string;
  spotAdvance?: string;
  actionText: string;
  phone?: string;
}

export interface DiseaseThreat {
  id: string;
  name: string;
  scientificName: string;
  crop: 'paddy' | 'chilli' | 'maize' | 'groundnut';
  fieldTag: string;
  severity: 'high' | 'moderate' | 'preventative';
  severityLabel: string;
  imageUrl: string;
  symptoms: string;
  solution: string;
  preventiveCare: string;
  treatmentPrice: number;
}

export interface CalendarTask {
  id: string;
  title: string;
  description: string;
  category: 'fertilizer' | 'pest' | 'irrigation' | 'harvest' | 'general';
  categoryLabel: string;
  field: string;
  timing: string;
  dueDateLabel: string;
  isCompleted: boolean;
  actionButtonText: string;
  guideButtonText?: string;
}

export interface UserProfile {
  id: string;
  rawId?: string;
  name: string;
  phone: string;
  email?: string;
  role: string;
  farmerPartner: string;
  holding: string;
  location: string;
  country?: string;
  countryId?: number;
  state?: string;
  stateId?: number;
  stateCode?: string;
  district?: string;
  districtId?: number;
  districtCode?: string;
  village?: string;
  villageId?: number;
  pincode?: string;
  cropId?: number;
  primaryCrop?: string;
  cropVariety?: string;
  cultivationStartDate?: string;
  expectedHarvestDate?: string;
  farmingType?: string;
  irrigationMethod?: string;
  soilType?: string;
  sowingMethod?: string;
  waterSource?: string;
  farmingDetailsId?: number | null;
  farmingCropId?: number | null;
  farmingCrop?: string | null;
  farmingDetails?: FarmingDetailRecord[];
  latitude?: number;
  longitude?: number;
  imdDistrictId?: string;
  cityForecastStationCode?: string;
  imdStationId?: string;
  station: string;
  kisanId: string;
  pmfbyPolicy: string;
  insuredSum: string;
  linkedBankMask: string;
  avatar: string;
  landscape: string;
  registeredParcelsCount: number;
}

export interface RegisterRequestPayload {
  mobile: string; // International format e.g. +919876543210
  email?: string;
  full_name: string;
  crop_id: number;
  farm_holding?: string;
  country: string;
  district: string;
  state: string;
  pincode: string;
  village: string;
  latitude?: number;
  longitude?: number;
}

export interface UpdateProfileRequestPayload {
  userId?: string | number;
  full_name: string;
  photo_url?: string | null;
  email: string | null;
  mobile: string;
  crop_id?: number | null;
  farm_holding?: string | null;
  country: string;
  country_id?: number;
  state: string;
  state_id?: number;
  state_code?: string;
  district: string;
  district_id?: number;
  district_code?: string;
  village?: string;
  village_id?: number;
  pincode: string;
  latitude: number | null;
  longitude: number | null;
  crop_variety?: string | null;
  cultivation_start_date?: string | null;
  expected_harvest_date?: string | null;
  farming_type?: string | null;
  irrigation_method?: string | null;
  soil_type?: string | null;
  sowing_method?: string | null;
  water_source?: string | null;
}

export interface DetectedAddress {
  latitude: number;
  longitude: number;
  label?: string;
  state: string;
  district: string;
  village: string;
  pincode: string;
  country?: string;
}

export interface CropOptionItem {
  id: number;
  label: string;
  slug?: string;
  category?: string | null;
  season?: string | null;
  sourceName?: string | null;
}

export interface LocationStateItem {
  id: number;
  country_id: number;
  name: string;
  code?: string | null;
  lgd_code?: number | null;
}

export interface LocationDistrictItem {
  id: number;
  state_id: number;
  name: string;
  lgd_code?: number | null;
}

export interface LocationVillageItem {
  id: number;
  district_id: number;
  state_id?: number;
  name: string;
  village_name?: string;
  village_lgd_code?: number | null;
  subdistrict_lgd_code?: number | null;
  subdistrict_name?: string | null;
  pincode?: string | null;
  district_name?: string | null;
  state_name?: string | null;
}

export interface WeatherLocation {
  latitude: number;
  longitude: number;
  label: string;
  country?: string;
  countryId?: number;
  state?: string;
  stateId?: number;
  stateCode?: string;
  district?: string;
  districtId?: number;
  districtCode?: string;
  village?: string;
  villageId?: number;
  pincode?: string;
  source: 'default' | 'gps' | 'manual' | 'profile';
}

export interface WeatherMeta {
  latitude: number;
  longitude: number;
  timezone: string;
  timezone_abbreviation: string;
  elevation: number;
}

export interface CurrentWeatherData {
  time: string;
  interval: number;
  temperature_2m: number;
  relative_humidity_2m: number;
  apparent_temperature: number;
  is_day: number;
  precipitation: number;
  rain: number;
  weather_code: number;
  cloud_cover: number;
  wind_speed_10m: number;
  wind_direction_10m: number;
  wind_gusts_10m: number;
}

export interface DailyForecastItem {
  date: string;
  weather_code: number;
  temperature_2m_max: number;
  temperature_2m_min: number;
  apparent_temperature_max: number;
  apparent_temperature_min: number;
  precipitation_sum: number;
  precipitation_probability_max: number;
  sunrise: string;
  sunset: string;
  wind_speed_10m_max: number;
}

export interface HourlyForecastItem {
  time: string;
  temperature_2m: number;
  relative_humidity_2m: number;
  precipitation_probability: number;
  precipitation: number;
  weather_code: number;
  wind_speed_10m: number;
}

export interface CountryOption {
  iso: string;
  name: string;
  dialCode: string;
  minDigits: number;
  maxDigits: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  description?: string;
  message?: string;
  category?: 'weather' | 'mandi' | 'crops' | 'crop' | 'govt' | 'system' | string;
  categoryLabel?: string;
  type?: string;
  time: string;
  group?: 'today' | 'yesterday' | 'earlier' | string;
  isUnread?: boolean;
  read?: boolean;
  isPersonal?: boolean;
  severity?: string;
  severityTag?: string;
  actionUrlTab?: ActiveTab;
  actionPath?: string;
  actionLabel?: string;
  sparkline?: boolean;
}

export interface ApiNotificationRecord {
  id: string;
  notification_type: string;
  category: string;
  priority: string;
  title: string;
  message: string;
  action_url?: string | null;
  metadata?: Record<string, unknown> | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
  expires_at?: string | null;
}

export interface NotificationsListQuery {
  category?: string;
  unread?: boolean;
  search?: string;
  page?: number;
  limit?: number;
}

export interface NotificationsListResponse {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  notifications: ApiNotificationRecord[];
}

export interface AiChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: { label: string; tab?: ActiveTab; actionType?: string }[];
}

export interface WeatherAdvisoryRequest {
  user_id: number;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  crop_stage: string | null;
  language: string;
  forecast_days: number;
}

export interface WeatherAdvisoryAlertWindow {
  window: string;
  expected_time: string;
  forecast_based: boolean;
  official_warning: boolean;
  source_type: string;
}

export interface WeatherAdvisoryAlert {
  type: string;
  severity: 'HIGH' | 'MEDIUM' | 'LOW' | string;
  window: string;
  expected_time: string;
  description: string;
  potential_crop_impact: string;
  farmer_action: string;
  observed_metrics?: Record<string, number | string | null>;
  forecast_based?: boolean;
  official_warning?: boolean;
  windows?: WeatherAdvisoryAlertWindow[];
  source_types?: string[];
  expected_times?: string[];
}

export interface WeatherAdvisoryEvidence {
  title: string;
  url?: string;
  supports?: string;
}

export interface WeatherAdvisoryCropIdentity {
  status: string;
  common_name: string | null;
  scientific_name: string | null;
  matched_database_name?: string | null;
  production_purpose: string;
  purpose_confidence?: string;
  confidence: string;
  resolution_basis?: string[];
  evidence?: WeatherAdvisoryEvidence[];
  farmer_confirmation_required?: boolean;
  note?: string;
}

export interface WeatherAdvisoryBasedAction {
  action: string;
  trigger: string;
  observed_value?: string;
  priority: 'high' | 'medium' | 'low' | string;
  basis: string;
}

export interface WeatherAdvisoryCropSpecificRecommendations {
  status: string;
  crop_name: string | null;
  crop_identity: WeatherAdvisoryCropIdentity;
  weather_based_actions: WeatherAdvisoryBasedAction[];
  verified_agronomic_recommendations: Array<string | Record<string, unknown>>;
  evidence_status?: string;
  note?: string;
}

export interface FarmerActionPlanItem {
  action: string;
  reason: string;
  priority: 'high' | 'medium' | 'low' | string;
  alert_type?: string;
  expected_time?: string;
  source_type: string;
}

export interface FarmerActionPlan {
  immediate: FarmerActionPlanItem[];
  next_24_hours: FarmerActionPlanItem[];
  next_3_7_days: FarmerActionPlanItem[];
}

export interface WeatherAdvisoryDataQuality {
  weather_data_timestamp: string;
  soil_data_timestamp: string | null;
  advisory_generated_at: string;
  missing_information: string[];
  confidence: string;
}

export interface WeatherAdvisoryResponse {
  success: boolean;
  farmer_type: string;
  language: string;
  last_updated: string;
  next_update: string;
  location: {
    village: string | null;
    district: string | null;
    state: string | null;
    label: string | null;
  };
  weather: {
    current: {
      temperature_c: number;
      feels_like_c: number;
      humidity_percent: number;
      rainfall_mm: number;
      wind_speed_kmh: number;
      wind_gust_kmh: number;
      weather_code: number;
      observed_at: string;
    };
    temperature_forecast: {
      current_c: number;
      apparent_c: number;
      today_min_c: number;
      today_max_c: number;
      tomorrow_min_c: number;
      tomorrow_max_c: number;
      next_24h_min_c: number;
      next_24h_max_c: number;
    };
    daily_forecast: Array<{
      date: string;
      minimum_temperature_c: number;
      maximum_temperature_c: number;
      rainfall_mm: number;
      rain_probability_percent: number;
      maximum_wind_gust_kmh: number;
    }>;
    hourly_forecast_available: boolean;
    timezone: string;
    forecast_retrieved_at: string;
  };
  crop_information: {
    crop_name: string | null;
    scientific_name: string | null;
    crop_identity_status: string;
    production_purpose: string;
    database_crop_season: string | null;
    growth_stage: string | null;
    soil_type: string | null;
    soil_ph: string | number | null;
    soil_moisture: string | number | null;
    current_season: string;
    upcoming_season: string;
  };
  advisory: {
    crop_name: string | null;
    crop_stage: string | null;
    current_season: string;
    upcoming_season: string;
    season_note: string;
    weather_summary: string;
    weather_alerts: WeatherAdvisoryAlert[];
    crop_protection: string[];
    irrigation_recommendations: string[];
    crop_care_recommendations: string[];
    preventive_measures: string[];
    summary: string;
    crop_identity?: WeatherAdvisoryCropIdentity;
    crop_specific_recommendations?: WeatherAdvisoryCropSpecificRecommendations;
    suitable_crops?: Array<string | { crop_name?: string; name?: string; reason?: string; note?: string; season?: string }>;
    alternative_crops?: Array<string | { crop_name?: string; name?: string; reason?: string; note?: string; season?: string }>;
    crop_recommendation_status?: string;
    crop_recommendation_note?: string;
  };
  farmer_action_plan: FarmerActionPlan;
  data_quality: WeatherAdvisoryDataQuality;
}

export interface WelcomeRequest {
  user_id: number;
  language: string;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface WelcomeFarmerCrop {
  id?: number | null;
  name?: string | null;
  scientific_name?: string | null;
  category?: string | null;
  season?: string | null;
  crop_details?: Record<string, unknown> | string | null;
}

export interface WelcomeFarmerLocation {
  village?: string | null;
  district?: string | null;
  state?: string | null;
  label?: string | null;
}

export interface WelcomeVoicePayload {
  available?: boolean;
  language?: string | null;
  format?: string | null;
  audio_base64?: string | null;
}

export interface WelcomeResponse {
  success: boolean;
  session_id?: string | null;
  message: string;
  farmer?: {
    user_id?: number;
    name?: string | null;
    crop?: WelcomeFarmerCrop | null;
    location?: WelcomeFarmerLocation | null;
  } | null;
  weather?: Record<string, unknown> | null;
  weather_alerts?: Array<Record<string, unknown> | string>;
  voice?: WelcomeVoicePayload | null;
  generated_at?: string | null;
}

export interface ImdCurrentObservation {
  'Station Id': string;
  Station: string;
  'Date of Observation'?: string | null;
  Time?: string | number | null;
  'Mean Sea Level Pressure'?: string | number | null;
  'Wind Direction'?: string | number | null;
  'Wind Speed KMPH'?: string | number | null;
  Temperature?: string | number | null;
  'Weather Code'?: string | number | null;
  Nebulosity?: string | number | null;
  Humidity?: string | number | null;
  'Last 24 hrs Rainfall'?: string | number | null;
  'Feel Like'?: string | number | null;
  WEATHER_ICON?: number | null;
  WEATHER_MESSAGE?: string | null;
  BACKGROUND?: string | null;
  BACKGROUND_URL?: string | null;
  Sunrise?: string | null;
  Sunset?: string | null;
  Moonrise?: string | null;
  Moonset?: string | null;
}

export interface ImdForecastObservation {
  Date?: string | null;
  Station_Code?: string | null;
  Station_Name?: string | null;
  Today_Max_temp?: string | number | null;
  Today_Max_Departure_from_Normal?: string | number | null;
  Previous_Day_Max_temp?: string | number | null;
  Previous_Day_Max_Departure_from_Normal?: string | number | null;
  Today_Min_temp?: string | number | null;
  Today_Min_Departure_from_Normal?: string | number | null;
  Past_24_hrs_Rainfall?: string | number | null;
  Relative_Humidity_at_0830?: string | number | null;
  Relative_Humidity_at_1730?: string | number | null;
  Previous_Day_Relative_Humidity_at_1730?: string | number | null;
  Sunset_time?: string | null;
  Sunrise_time?: string | null;
  Moonset_time?: string | null;
  Moonrise_time?: string | null;
  Todays_Forecast_Max_Temp?: string | number | null;
  Todays_Forecast_Min_temp?: string | number | null;
  Todays_Forecast?: string | null;
  Day_2_Max_Temp?: string | number | null;
  Day_2_Min_temp?: string | number | null;
  Day_2_Forecast?: string | null;
  Day_3_Max_Temp?: string | number | null;
  Day_3_Min_temp?: string | number | null;
  Day_3_Forecast?: string | null;
  Day_4_Max_Temp?: string | number | null;
  Day_4_Min_temp?: string | number | null;
  Day_4_Forecast?: string | null;
  Day_5_Max_Temp?: string | number | null;
  Day_5_Min_temp?: string | number | null;
  Day_5_Forecast?: string | null;
  Day_6_Max_Temp?: string | number | null;
  Day_6_Min_temp?: string | number | null;
  Day_6_Forecast?: string | null;
  Day_7_Max_Temp?: string | number | null;
  Day_7_Min_temp?: string | number | null;
  Day_7_Forecast?: string | null;
  Latitude?: string | number | null;
  Longitude?: string | number | null;
}

export interface ImdDistrictWarning {
  Obj_id?: string | null;
  Date?: string | null;
  District?: string | null;
  Day_1?: string | null;
  Day_2?: string | null;
  Day_3?: string | null;
  Day_4?: string | null;
  Day_5?: string | null;
  Day1_Color?: string | null;
  Day2_Color?: string | null;
  Day3_Color?: string | null;
  Day4_Color?: string | null;
  Day5_Color?: string | null;
  updated_at?: string | null;
}

export interface ImdDistrictRainfall {
  OBJ_ID?: string | null;
  District?: string | null;
  State?: string | null;
  Date?: string | null;
  'Daily Actual'?: string | number | null;
  'Daily Normal'?: string | number | null;
  'Daily Departure Per'?: string | null;
  'Daily Category'?: string | null;
  'Week Date'?: string | null;
  'Weekly Actual'?: string | number | null;
  'Weekly Normal'?: string | number | null;
  'Weekly Departure Per'?: string | null;
  'Weekly Category'?: string | null;
  'Cumulative Date'?: string | null;
  'Cumulative Actual'?: string | number | null;
  'Cumulative Normal'?: string | number | null;
  'Cumulative Departue Per'?: string | null;
  'Cumulative Departure Per'?: string | null;
  'Cumulative Category'?: string | null;
  'Monthly Date'?: string | null;
  'Monthly Acutual'?: string | number | null;
  'Monthly Actual'?: string | number | null;
  'Monthly Normal'?: string | number | null;
  'Monthly Departure Per'?: string | null;
  'Monthly Category'?: string | null;
}

export interface ImdWeatherErrors {
  current?: string;
  forecast?: string;
  warnings?: string;
  rainfall?: string;
}

export interface FarmRecord {
  farm_id: number;
  user_id?: number;
  farm_name: string;
  farm_holding: string | null;
  farm_holding_decimal?: number | null;
  farm_holding_unit: string;
  state_id?: number | null;
  state?: string | null;
  district_id?: number | null;
  district?: string | null;
  village_id?: number | null;
  village?: string | null;
  pincode?: string | null;
  farm_status?: number;
  created_at?: string;
  updated_at?: string;
}

export interface AddFarmPayload {
  farm_name: string;
  farm_holding: number;
  farm_holding_decimal?: number;
  farm_holding_unit?: string;
  state_id?: number;
  district_id?: number;
  village_id?: number;
  pincode?: string;
  state_name?: string;
  district_name?: string;
  village_name?: string;
}

export interface UpdateFarmPayload {
  farm_id: number;
  farm_name: string;
  farm_holding: number;
  farm_holding_decimal?: number;
  farm_holding_unit?: string;
  state_id?: number;
  district_id?: number;
  village_id?: number;
  pincode?: string;
  state_name?: string;
  district_name?: string;
  village_name?: string;
}

export interface FarmingDetailRecord {
  id: number;
  farm_id?: number;
  farm_name?: string;
  total_farm_holding?: number | null;
  total_farm_holding_decimal?: number | null;
  farm_holding_unit?: string;
  crop_id: number;
  crop_name: string;
  farm_holding: string;
  farm_holding_decimal?: number | null;
  crop_variety: string;
  cultivation_start_date: string;
  expected_harvest_date: string;
  farming_type: string;
  irrigation_method: string;
  soil_type: string;
  sowing_method: string;
  water_source: string;
  agriculture_year?: string;
  season?: string;
  primary_crop?: number;
  crop_category?: string;
  state_id?: number;
  state_name?: string;
  district_id?: number;
  district_name?: string;
  village_id?: number;
  village_name?: string;
  pincode?: string;
}

export interface AddFarmingDetailPayload {
  farm_id: number;
  crop_id: number;
  crop_variety?: string;
  cultivation_start_date?: string;
  expected_harvest_date?: string;
  farming_type?: string;
  irrigation_method?: string;
  soil_type?: string;
  sowing_method?: string;
  water_source?: string;
  farm_holding?: number;
  farm_holding_decimal?: number;
  agriculture_year?: string;
  season?: string;
  primary_crop?: number;
  crop_category?: string;
  farm_name?: string;
}

export interface UpdateFarmingDetailPayload {
  id: number;
  farm_id?: number;
  crop_id?: number;
  crop_variety?: string;
  cultivation_start_date?: string;
  expected_harvest_date?: string;
  farming_type?: string;
  irrigation_method?: string;
  soil_type?: string;
  sowing_method?: string;
  water_source?: string;
  farm_holding?: number;
  farm_holding_decimal?: number;
  agriculture_year?: string;
  season?: string;
  primary_crop?: number;
  crop_category?: string;
  farm_name?: string;
}

export interface CropRecommendRequest {
  user_id: number;
  farm_id?: number | null;
  location?: string | null;
  state?: string | null;
  district?: string | null;
  soil_type?: string | null;
  season?: string | null;
  crop_plan?: string | null;
  water_availability?: string | null;
  land_size_acres?: number | null;
  budget_inr?: number | null;
  previous_crops?: string[];
  farming_preferences?: string | null;
  language: string;
  additional_information?: string | null;
  top_n?: number;
}

export interface CropRecommendationItem {
  rank: number;
  crop_id: number;
  crop_name: string;
  suitability: string;
  fit_score: number;
  reasons: string[];
  considerations: string[];
  water_and_soil_note: string | null;
  rotation_or_intercrop_tip: string | null;
  first_steps: string[];
}

export interface CropRecommendResponse {
  success: boolean;
  user_id: number;
  farmer_profile?: Record<string, unknown> | null;
  current_crop?: {
    crop_id?: number | null;
    crop_name?: string | null;
    cultivation_status?: string | null;
  } | null;
  previous_crops?: string[];
  season_used?: string | null;
  season_resolution?: {
    resolved_season?: string | null;
    detection_method?: string | null;
    farmer_provided_season?: boolean;
    crop_plan?: string | null;
    confidence?: string | null;
    explanation?: string | null;
  } | null;
  current_crop_excluded_from_candidates?: boolean;
  total_crops_considered?: number;
  recommendation: {
    summary: string;
    recommendations: CropRecommendationItem[];
    crops_to_avoid: Array<string | { crop_name?: string; name?: string; reason?: string }>;
    assumptions_made: string[];
    confidence: string;
    missing_information: string[];
    questions_for_farmer: string[];
    next_steps: string[];
    disclaimer?: string;
    model?: string;
    provider?: string;
  };
}

export type CalendarTaskPriority = 'low' | 'normal' | 'high';

export interface CropCalendarTaskRecord {
  task_id: number;
  user_id?: number;
  farm_id: number;
  farm_name: string;
  crop_id: number;
  crop_name: string;
  title: string;
  category: string;
  priority: CalendarTaskPriority | string;
  task_status: number;
  due_date: string;
  due_time: string;
  reminder_date: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface AddCalendarTaskPayload {
  farmId: number;
  cropId: number;
  title: string;
  category: string;
  priority?: CalendarTaskPriority;
  due_date: string;
  due_time?: string;
  reminder_date?: string | null;
}

export interface ListCalendarTasksQuery {
  farmId?: number;
  cropId?: number;
  priority?: CalendarTaskPriority;
  fromDate?: string;
  toDate?: string;
}


