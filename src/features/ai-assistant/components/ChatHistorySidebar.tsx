/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { memo } from 'react';
import {
  AlertCircle,
  Loader2,
  LogIn,
  MessageSquare,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { ChatHistoryConversationItem } from '../services/chatApi';

interface ChatHistorySidebarProps {
  isAuthenticated: boolean;
  conversations: ChatHistoryConversationItem[];
  activeSessionId: string | null;
  loadingSessionId: string | null;
  isLoading: boolean;
  isRefreshing: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  errorMessage: string | null;
  onNewChat: () => void;
  onSelectConversation: (conversation: ChatHistoryConversationItem) => void;
  onRefresh: () => void;
  onLoadMore: () => void;
  onSignIn?: () => void;
  onCloseMobile?: () => void;
}

function formatConversationTimestamp(isoStr?: string | null): string {
  if (!isoStr) return '';
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return '';

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(
    parsed.getFullYear(),
    parsed.getMonth(),
    parsed.getDate()
  ).getTime();
  const dayDiff = Math.round((todayStart - targetStart) / 86_400_000);

  if (dayDiff === 0) {
    return parsed.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  }
  if (dayDiff === 1) {
    return 'Yesterday';
  }
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
}

export const ChatHistorySidebar: React.FC<ChatHistorySidebarProps> = memo(
  ({
    isAuthenticated,
    conversations,
    activeSessionId,
    loadingSessionId,
    isLoading,
    isRefreshing,
    isLoadingMore,
    hasMore,
    errorMessage,
    onNewChat,
    onSelectConversation,
    onRefresh,
    onLoadMore,
    onSignIn,
    onCloseMobile,
  }) => {
    return (
      <div className="flex flex-col h-full bg-[#f4f7f4] text-[#1A2821] select-none">
        {/* Sidebar Header: New Chat + Refresh */}
        <div className="p-3 border-b border-[#dce7de] bg-white/80 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#3d634b]">
              Chat History
            </span>
            <div className="flex items-center gap-1">
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={isLoading || isRefreshing}
                  title="Refresh conversations"
                  aria-label="Refresh conversations"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#113e2e] hover:bg-[#e8f2ea] transition disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`}
                  />
                </button>
              )}
              {onCloseMobile && (
                <button
                  type="button"
                  onClick={onCloseMobile}
                  aria-label="Close history sidebar"
                  className="p-1.5 rounded-lg text-slate-500 hover:text-[#113e2e] hover:bg-[#e8f2ea] transition md:hidden cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onNewChat}
            className="w-full py-2 px-3 rounded-xl bg-[#113e2e] hover:bg-[#0b2a1f] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
            <span>New Chat</span>
          </button>
        </div>

        {/* Conversations List / States */}
        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {!isAuthenticated ? (
            <div className="rounded-2xl bg-white border border-[#dce7de] p-4 text-center space-y-3 mt-2">
              <div className="w-9 h-9 rounded-xl bg-[#eef6f0] text-[#113e2e] flex items-center justify-center mx-auto">
                <MessageSquare className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <p className="text-xs font-bold text-[#113e2e]">Saved Conversations</p>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Sign in to SiraHub to view and resume your previous AI conversations.
                </p>
              </div>
              {onSignIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="w-full py-2 px-3 rounded-xl bg-[#113e2e] hover:bg-[#0b2a1f] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5 text-[#e5b54f]" />
                  <span>Sign In</span>
                </button>
              )}
            </div>
          ) : isLoading && conversations.length === 0 ? (
            <div className="space-y-2 py-2" aria-label="Loading chat history">
              <div className="flex items-center gap-2 px-2 py-1 text-xs text-slate-500">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#113e2e]" />
                <span>Loading conversations...</span>
              </div>
              {[0, 1, 2, 3].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-white/80 border border-[#e3ece5] p-3 space-y-2 animate-pulse"
                >
                  <div className="h-3 bg-slate-200 rounded w-3/4" />
                  <div className="h-2.5 bg-slate-100 rounded w-full" />
                  <div className="h-2 bg-slate-100 rounded w-1/3" />
                </div>
              ))}
            </div>
          ) : errorMessage && conversations.length === 0 ? (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 space-y-2.5 mt-1">
              <div className="flex items-start gap-2 text-red-800 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                <p className="leading-snug">{errorMessage}</p>
              </div>
              <button
                type="button"
                onClick={onRefresh}
                className="w-full py-1.5 px-3 rounded-lg bg-white hover:bg-red-100/60 text-red-800 border border-red-200 text-xs font-semibold transition cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : conversations.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#dce7de] p-4 text-center space-y-1.5 mt-2">
              <div className="w-9 h-9 rounded-xl bg-[#eef6f0] text-[#113e2e] flex items-center justify-center mx-auto">
                <MessageSquare className="w-4 h-4" />
              </div>
              <p className="text-xs font-semibold text-[#113e2e]">No previous conversations</p>
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Start chatting or use voice above to save your SiraHub AI sessions here.
              </p>
            </div>
          ) : (
            <>
              {errorMessage && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-2.5 py-2 flex items-center justify-between gap-2 text-[11px] text-amber-900 mb-1">
                  <span className="truncate">{errorMessage}</span>
                  <button
                    type="button"
                    onClick={onRefresh}
                    className="font-semibold underline shrink-0 cursor-pointer"
                  >
                    Retry
                  </button>
                </div>
              )}

              {conversations.map((conv) => {
                const isActive = activeSessionId === conv.session_id;
                const isSelecting = loadingSessionId === conv.session_id;
                const title = conv.title?.trim() || 'SiraHub Farm Chat';
                const preview = conv.last_message?.trim() || '';
                const dateLabel = formatConversationTimestamp(conv.updated_at || conv.created_at);
                const langCode = conv.language ? conv.language.trim().toUpperCase() : '';
                const turnCount =
                  typeof conv.message_count === 'number' && conv.message_count > 0
                    ? `${conv.message_count} ${conv.message_count === 1 ? 'turn' : 'turns'}`
                    : '';

                const metaParts = [dateLabel, langCode, turnCount].filter(Boolean);

                return (
                  <button
                    key={conv.session_id}
                    type="button"
                    onClick={() => onSelectConversation(conv)}
                    className={`w-full text-left rounded-xl px-3 py-2.5 border transition cursor-pointer group ${
                      isActive
                        ? 'bg-[#e6f2ea] border-[#1b5e40] shadow-xs'
                        : 'bg-white hover:bg-[#f0f7f2] border-[#e2ebe4] hover:border-[#c3dac9]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs font-semibold line-clamp-1 leading-snug notranslate ${
                          isActive ? 'text-[#0e3526]' : 'text-slate-800 group-hover:text-[#113e2e]'
                        }`}
                        translate="no"
                      >
                        {title}
                      </p>
                      {isSelecting && (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#113e2e] shrink-0 mt-0.5" />
                      )}
                    </div>

                    {preview && (
                      <p
                        className="text-[11px] text-slate-500 line-clamp-1 mt-0.5 leading-snug notranslate"
                        translate="no"
                      >
                        {preview}
                      </p>
                    )}

                    {metaParts.length > 0 && (
                      <p className="text-[10px] text-slate-400 font-medium mt-1 truncate">
                        {metaParts.join(' • ')}
                      </p>
                    )}
                  </button>
                );
              })}

              {hasMore && (
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={isLoadingMore}
                  className="w-full py-2 px-3 mt-1 rounded-xl bg-white hover:bg-[#eef6f0] text-[#113e2e] border border-[#dce7de] text-[11px] font-semibold flex items-center justify-center gap-1.5 transition disabled:opacity-60 cursor-pointer"
                >
                  {isLoadingMore && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>{isLoadingMore ? 'Loading...' : 'Load older chats'}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }
);
