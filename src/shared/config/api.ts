/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Uses VITE_API_BASE_URL from .env when set, otherwise defaults to the backend API.
 */
export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || 'https://ksheerabdidairy.com'
).replace(/\/$/, '');

export const AI_BACKEND_BASE_URL = 'https://apim-kisandost-dev.azure-api.net';

/**
 * Always resolves AI endpoints directly to https://apim-kisandost-dev.azure-api.net
 * (or VITE_AI_API_BASE_URL if explicitly overridden), never localhost:3000.
 */
export function getAiApiBaseUrl(): string {
  const explicit = (import.meta.env.VITE_AI_API_BASE_URL || '').replace(/\/$/, '');
  return explicit || AI_BACKEND_BASE_URL;
}

export const AI_API_BASE_URL = getAiApiBaseUrl();

/**
 * Resolves base URL for IMD weather endpoints (/api/weather/imd/*).
 */
export function getImdApiBaseUrl(): string {
  const explicit = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
  if (explicit) return explicit;

  return API_BASE_URL;
}

export const DEFAULT_API_HEADERS: HeadersInit = {
  accept: '*/*',
  'Content-Type': 'application/json',
};

export const WELCOME_API_PATH = '/ai/api/v1/welcome';
export const CHAT_API_PATH = '/ai/api/v1/chat';
export const CHAT_HISTORY_API_PATH = '/ai/api/v1/chat/history';
export const CHAT_HISTORY_DETAIL_PATH = (sessionId: string) =>
  `/ai/api/v1/chat/history/${encodeURIComponent(sessionId)}`;
export const VOICE_WS_PATH = '/ai/api/v1/voice/ws';
export const NEAREST_MANDIS_API_PATH = '/api/cropPrice/nearest-mandis';
export const LOCATION_STATE_LIST_PATH = '/api/location/stateList';
export const LOCATION_DISTRICT_LIST_PATH = '/api/location/districtList';
export const LOCATION_VILLAGE_LIST_PATH = '/api/location/villageList';
export const VOICE_WS_BACKEND_URL = `wss://apim-kisandost-dev.azure-api.net${VOICE_WS_PATH}`;

/**
 * Resolves the WebSocket URL for the Voice-to-Voice assistant directly to
 * wss://apim-kisandost-dev.azure-api.net/ai/api/v1/voice/ws (or VITE_VOICE_WS_URL if overridden).
 */
export function getVoiceWebSocketUrl(): string {
  const explicitWs = (import.meta.env.VITE_VOICE_WS_URL || '').trim();
  if (explicitWs) return explicitWs;

  const aiBase = getAiApiBaseUrl();
  const wsBase = aiBase.replace(/^http/i, 'ws');
  return `${wsBase}${VOICE_WS_PATH}`;
}
