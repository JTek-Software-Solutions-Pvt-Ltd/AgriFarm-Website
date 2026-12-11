/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  CHAT_API_PATH,
  CHAT_HISTORY_API_PATH,
  CHAT_HISTORY_DETAIL_PATH,
  DEFAULT_API_HEADERS,
  apiFetch,
  getAiApiBaseUrl,
} from '../../../shared/config/api';

export interface AiChatRequestPayload {
  user_id: number;
  message: string;
  language: string;
  location_name: string | null;
  latitude: number | null;
  longitude: number | null;
  session_id: string | null;
}

export interface AiChatResponsePayload {
  session_id: string;
  language: string;
  intent: 'weather' | 'crop' | 'market' | 'general' | string;
  response_text: string;
  weather?: Record<string, unknown> | null;
  model_used?: string;
  speech_ready?: boolean;
  speech_note?: string;
}

export interface ChatHistoryConversationItem {
  session_id: string;
  title?: string | null;
  last_message?: string | null;
  language?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  ended_at?: string | null;
  message_count?: number;
}

export interface ChatHistoryListResponse {
  user_id: number;
  total_returned: number;
  limit: number;
  offset: number;
  has_more: boolean;
  next_offset: number | null;
  conversations: ChatHistoryConversationItem[];
}

export interface ChatHistoryDetailMessage {
  role: 'user' | 'assistant' | string;
  content: string;
  created_at?: string | null;
  intent?: string | null;
}

export interface ChatHistoryDetailsResponse {
  session_id: string;
  user_id: number;
  language?: string | null;
  total_turns_returned?: number;
  limit?: number;
  offset?: number;
  has_more?: boolean;
  next_offset?: number | null;
  messages: ChatHistoryDetailMessage[];
}

export class ChatApiError extends Error {
  status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'ChatApiError';
    this.status = status;
  }
}

function extractApiErrorDetail(json: unknown): string {
  if (!json || typeof json !== 'object') return '';
  const record = json as Record<string, unknown>;
  if (Array.isArray(record.detail)) {
    return record.detail
      .map((item) => {
        if (!item || typeof item !== 'object') return '';
        const obj = item as { msg?: string; loc?: Array<string | number> };
        return obj.msg ? `${obj.loc?.slice(-1)[0] ?? 'field'}: ${obj.msg}` : '';
      })
      .filter(Boolean)
      .join('; ');
  }
  if (typeof record.detail === 'string') return record.detail;
  if (typeof record.message === 'string') return record.message;
  return '';
}

function mapChatHistoryHttpError(status: number, detail: string, isDetail: boolean): string {
  if (status === 400) {
    return detail || 'Invalid chat history request parameters.';
  }
  if (status === 404) {
    return detail || (isDetail ? 'This conversation is no longer available.' : 'No chat history found for this user.');
  }
  if (status === 422) {
    return detail || 'Unable to validate chat history parameters.';
  }
  if (status >= 500) {
    return detail || 'SiraHub AI service encountered an error. Please retry.';
  }
  return detail || `Request failed with status ${status}.`;
}

/**
 * Calls POST /ai/api/v1/chat on the APIM AI gateway while preserving session_id continuity.
 */
export async function sendAiChatMessageApi(
  payload: AiChatRequestPayload,
  signal?: AbortSignal
): Promise<AiChatResponsePayload> {
  const requestUrl = `${getAiApiBaseUrl()}${CHAT_API_PATH}`;

  let res: Response;
  try {
    res = await apiFetch(
      requestUrl,
      {
        method: 'POST',
        headers: DEFAULT_API_HEADERS,
        body: JSON.stringify(payload),
        signal,
      },
      'ai'
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ChatApiError('Unable to reach the SiraHub AI Chat service.');
  }

  const json = await res.json().catch(() => null);
  if (!res.ok || !json || typeof json.response_text !== 'string') {
    const detailMsg = extractApiErrorDetail(json);
    throw new ChatApiError(
      detailMsg || `Chat service returned status ${res.status}.`,
      res.status
    );
  }

  return json as AiChatResponsePayload;
}

/**
 * API 1: GET /ai/api/v1/chat/history?user_id={userId}
 * Retrieves all previous chatbot conversations for the logged-in farmer.
 */
export async function fetchChatHistoryListApi(
  userId: number,
  options?: { limit?: number; offset?: number },
  signal?: AbortSignal
): Promise<ChatHistoryListResponse> {
  const params = new URLSearchParams({
    user_id: String(userId),
  });
  if (typeof options?.limit === 'number' && options.limit > 0) {
    params.set('limit', String(options.limit));
  }
  if (typeof options?.offset === 'number' && options.offset >= 0) {
    params.set('offset', String(options.offset));
  }

  const requestUrl = `${getAiApiBaseUrl()}${CHAT_HISTORY_API_PATH}?${params.toString()}`;

  let res: Response;
  try {
    res = await apiFetch(
      requestUrl,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal,
      },
      'ai'
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ChatApiError('Unable to load chat history. Check your connection and retry.');
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const detail = extractApiErrorDetail(json);
    throw new ChatApiError(mapChatHistoryHttpError(res.status, detail, false), res.status);
  }

  if (!json || !Array.isArray((json as ChatHistoryListResponse).conversations)) {
    return {
      user_id: userId,
      total_returned: 0,
      limit: options?.limit ?? 20,
      offset: options?.offset ?? 0,
      has_more: false,
      next_offset: null,
      conversations: [],
    };
  }

  return json as ChatHistoryListResponse;
}

/**
 * API 2: GET /ai/api/v1/chat/history/{session_id}?user_id={userId}
 * Retrieves all chronological messages belonging to one selected conversation.
 */
export async function fetchChatHistoryDetailsApi(
  sessionId: string,
  userId: number,
  options?: { limit?: number; offset?: number },
  signal?: AbortSignal
): Promise<ChatHistoryDetailsResponse> {
  const params = new URLSearchParams({
    user_id: String(userId),
  });
  if (typeof options?.limit === 'number' && options.limit > 0) {
    params.set('limit', String(options.limit));
  }
  if (typeof options?.offset === 'number' && options.offset >= 0) {
    params.set('offset', String(options.offset));
  }

  const requestUrl = `${getAiApiBaseUrl()}${CHAT_HISTORY_DETAIL_PATH(sessionId)}?${params.toString()}`;

  let res: Response;
  try {
    res = await apiFetch(
      requestUrl,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
        },
        signal,
      },
      'ai'
    );
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ChatApiError('Unable to load conversation messages. Check your connection and retry.');
  }

  const json = await res.json().catch(() => null);

  if (!res.ok) {
    const detail = extractApiErrorDetail(json);
    throw new ChatApiError(mapChatHistoryHttpError(res.status, detail, true), res.status);
  }

  if (!json || !Array.isArray((json as ChatHistoryDetailsResponse).messages)) {
    throw new ChatApiError('Conversation details response was empty or invalid.');
  }

  return json as ChatHistoryDetailsResponse;
}
