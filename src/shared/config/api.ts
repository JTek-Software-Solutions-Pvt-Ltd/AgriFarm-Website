/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Canonical remote origin for resolving non-proxied asset paths (such as profile photo uploads).
 */
export const BACKEND_ORIGIN = (
  import.meta.env.VITE_API_BASE_URL || 'https://ksheerabdidairy.com'
).replace(/\/$/, '');

/**
 * Defaults to same-origin relative URLs ('') so browser requests go through the Express/Vite proxy
 * without triggering cross-origin 204 OPTIONS CORS preflight double-entries on every API call.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

export const AI_BACKEND_BASE_URL = 'https://apim-kisandost-dev.azure-api.net';

/**
 * Defaults to same-origin relative URLs ('') so AI HTTP requests go through the /ai proxy
 * without browser CORS preflights (or VITE_AI_API_BASE_URL if explicitly overridden).
 */
export function getAiApiBaseUrl(): string {
  return (import.meta.env.VITE_AI_API_BASE_URL || '').replace(/\/$/, '');
}

export const AI_API_BASE_URL = getAiApiBaseUrl();

/**
 * Resolves base URL for IMD weather endpoints (/api/weather/imd/*).
 */
export function getImdApiBaseUrl(): string {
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
export const CROP_RECOMMEND_API_PATH = '/ai/api/v1/crops/recommend';
export const VOICE_WS_PATH = '/ai/api/v1/voice/ws';
export const NEAREST_MANDIS_API_PATH = '/api/cropPrice/nearest-mandis';
export const CROP_PRICE_COMPARE_API_PATH = '/api/cropPrice/compare';
export const MARKET_FORECAST_PREDICT_API_PATH = '/ai/api/v1/market/forecast/predict-aggregated';
export const MARKET_FORECAST_PREDICT_PROXY_PATH = '/api/market-forecast/predict-aggregated';
export const LOCATION_STATE_LIST_PATH = '/api/location/stateList';
export const LOCATION_DISTRICT_LIST_PATH = '/api/location/districtList';
export const LOCATION_VILLAGE_LIST_PATH = '/api/location/villageList';
export const NOTIFICATIONS_LIST_API_PATH = '/api/notifications/list';
export const NOTIFICATIONS_UNREAD_COUNT_API_PATH = '/api/notifications/unread-count';
export const NOTIFICATION_READ_API_PATH = (id: string | number) =>
  `/api/notifications/${encodeURIComponent(String(id))}/read`;
export const NOTIFICATIONS_READ_ALL_API_PATH = '/api/notifications/read-all';
export const NOTIFICATION_DISMISS_API_PATH = (id: string | number) =>
  `/api/notifications/${encodeURIComponent(String(id))}/dismiss`;
export const VOICE_WS_BACKEND_URL = `wss://apim-kisandost-dev.azure-api.net${VOICE_WS_PATH}`;

/**
 * Resolves the WebSocket URL for the Voice-to-Voice assistant directly to
 * wss://apim-kisandost-dev.azure-api.net/ai/api/v1/voice/ws (or VITE_VOICE_WS_URL if overridden).
 */
export function getVoiceWebSocketUrl(): string {
  const explicitWs = (import.meta.env.VITE_VOICE_WS_URL || '').trim();
  if (explicitWs) return explicitWs;

  const aiBase = getAiApiBaseUrl();
  if (aiBase) {
    const wsBase = aiBase.replace(/^http/i, 'ws');
    return `${wsBase}${VOICE_WS_PATH}`;
  }
  return VOICE_WS_BACKEND_URL;
}

const proxyHtmlDetected: Record<'api' | 'ai', boolean> = {
  api: false,
  ai: false,
};

async function isHtmlFallbackResponse(res: Response): Promise<boolean> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('text/html')) {
    return true;
  }
  if (res.status === 204) return false;
  if (res.status === 304) return true;
  try {
    const snippet = (await res.clone().text()).trimStart().slice(0, 64).toLowerCase();
    return snippet.startsWith('<!doctype html') || snippet.startsWith('<html');
  } catch {
    return false;
  }
}

/**
 * Unified fetch for /api/* and /ai/* endpoints.
 * - Uses same-origin proxy with cache: 'no-store' to eliminate CORS preflights and stale 304 HTML cache.
 * - If the local server returns SPA HTML instead of JSON (e.g. unproxied Vite/static host),
 *   automatically switches to the live backend origin for this session and retries transparently.
 */
export async function apiFetch(
  pathOrUrl: string,
  init?: RequestInit,
  kind?: 'api' | 'ai'
): Promise<Response> {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return fetch(pathOrUrl, init);
  }

  const resolvedKind: 'api' | 'ai' =
    kind ?? (pathOrUrl.startsWith('/ai') ? 'ai' : 'api');
  const primaryBase = resolvedKind === 'ai' ? getAiApiBaseUrl() : API_BASE_URL;
  const fallbackOrigin = resolvedKind === 'ai' ? AI_BACKEND_BASE_URL : BACKEND_ORIGIN;

  if (primaryBase) {
    return fetch(`${primaryBase}${pathOrUrl}`, init);
  }

  if (proxyHtmlDetected[resolvedKind] && fallbackOrigin) {
    return fetch(`${fallbackOrigin}${pathOrUrl}`, init);
  }

  const sameOriginInit: RequestInit = {
    ...(init || {}),
    cache: 'no-store',
  };

  const primaryRes = await fetch(pathOrUrl, sameOriginInit);
  if (fallbackOrigin && (await isHtmlFallbackResponse(primaryRes))) {
    proxyHtmlDetected[resolvedKind] = true;
    return fetch(`${fallbackOrigin}${pathOrUrl}`, init);
  }

  return primaryRes;
}

