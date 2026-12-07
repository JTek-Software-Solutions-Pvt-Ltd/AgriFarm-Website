/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  X,
  Mic,
  Bot,
  User,
  ArrowRight,
  Camera,
  Volume2,
  AlertCircle,
  Send,
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  Plus,
} from 'lucide-react';
import { ActiveTab, AiChatMessage, Language } from '../../../shared/types';
import { useTranslation } from '../../../shared/i18n';
import { useAppDispatch, useAppSelector } from '../../../app/store/hooks';
import { openAuthModal, selectAuthUser, selectIsAuthenticated } from '../../auth';
import { selectWeatherUi } from '../../weather';
import { formatLiveClockTime } from '../../../shared/utils/dateTime';
import { useVoiceToVoice, VoiceAgentEvent } from '../hooks/useVoiceToVoice';
import {
  ChatHistoryConversationItem,
  fetchChatHistoryDetailsApi,
  fetchChatHistoryListApi,
  sendAiChatMessageApi,
} from '../services/chatApi';
import { ChatHistorySidebar } from './ChatHistorySidebar';
// import LogoImage from '../../../assets/App_Assets/SiraHub.png';

interface DostAiModalProps {
  isOpen: boolean;
  onClose: () => void;
  setActiveTab?: (tab: ActiveTab) => void;
  language?: Language;
  onOpenScan?: () => void;
  initialSessionId?: string | null;
  welcomeMessage?: string | null;
}

function mapIntentToActions(intent?: string | null): Array<{ label: string; tab: ActiveTab }> | undefined {
  if (!intent) return undefined;
  const normalized = intent.toLowerCase();
  if (normalized === 'weather') {
    return [{ label: 'Open Weather Advisory', tab: 'weather' }];
  }
  if (normalized === 'crop') {
    return [{ label: 'Open Crop Doctor', tab: 'crop-doctor' }];
  }
  if (normalized === 'market') {
    return [{ label: 'View Mandi Prices', tab: 'market-prices' }];
  }
  return undefined;
}

function formatHistoryMessageTimestamp(isoStr?: string | null): string {
  if (!isoStr) return formatLiveClockTime(new Date());
  const parsed = new Date(isoStr);
  if (Number.isNaN(parsed.getTime())) return formatLiveClockTime(new Date());

  const now = new Date();
  const isSameDay =
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate();

  const timePart = parsed.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  if (isSameDay) return timePart;

  const datePart = parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
  });
  return `${datePart}, ${timePart}`;
}

export const DostAiModal: React.FC<DostAiModalProps> = ({
  isOpen,
  onClose,
  setActiveTab = () => {},
  onOpenScan,
  initialSessionId = null,
  welcomeMessage = null,
}) => {
  const { t, language, currentLanguage } = useTranslation();
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const user = useAppSelector(selectAuthUser);
  const { location: weatherLocation } = useAppSelector(selectWeatherUi);
  const farmerName = isAuthenticated && user ? user.name : 'Farmer';
  const activeDistrict =
    weatherLocation.district ||
    user?.district ||
    weatherLocation.label.split(',')[0].trim() ||
    'Your Region';

  const parsedUserId = Number(user?.rawId || user?.id);
  const authenticatedUserId =
    isAuthenticated && Number.isInteger(parsedUserId) && parsedUserId > 0 ? parsedUserId : null;
  const voiceUserId = authenticatedUserId ?? 1;

  const getLocalizedGreeting = useCallback((): string => {
    const code = language.toLowerCase();
    if (!isAuthenticated || !user) {
      if (code === 'te') {
        return 'నమస్కారం! వాతావరణ సూచనలు, పంట తెగుళ్ల నివారణ మరియు మార్కెట్ ధరల గురించి మీకు ఏ వ్యవసాయ సలహా కావాలి?';
      }
      if (code === 'hi') {
        return 'नमस्ते! मौसम पूर्वानुमान, फसल रोग निवारण और मंडी भाव के बारे में आज मैं आपकी क्या सहायता कर सकता हूँ?';
      }
      return `Namaste! Ask SiraHub AI about seasonal crop management, weather advisories, pest symptoms, or mandi market prices in ${currentLanguage.nativeName} (${currentLanguage.name}).`;
    }

    if (code === 'te') {
      return `నమస్కారం ${farmerName} గారు! ${activeDistrict} ప్రాంత వాతావరణం మరియు మీ పంటల స్థితిని దృష్టిలో ఉంచుకుని నేను సహాయం చేయడానికి సిద్ధంగా ఉన్నాను. ఈ రోజు మీకు ఏ వ్యవసాయ సలహా కావాలి?`;
    }
    if (code === 'hi') {
      return `नमस्ते ${farmerName} जी! ${activeDistrict} के मौसम और आपकी फसलों की स्थिति के अनुसार मैं आपकी सहायता के लिए तैयार हूँ। आज मैं आपकी क्या मदद कर सकता हूँ?`;
    }
    if (code === 'ta') {
      return `வணக்கம் ${farmerName}! ${activeDistrict} வானிலை மற்றும் உங்கள் பயிர் நிலவரத்திற்கேற்ப ஆலோசனை வழங்கத் தயாராக உள்ளேன். இன்று உங்களுக்கு என்ன உதவி தேவை?`;
    }
    if (code === 'kn') {
      return `ನಮಸ್ಕಾರ ${farmerName}! ${activeDistrict} ಹವಾಮಾನ ಮತ್ತು ನಿಮ್ಮ ಬೆಳೆಗಳ ಮಾಹಿತಿಗೆ ಅನುಗುಣವಾಗಿ ಸಹಾಯ ಮಾಡಲು ಸಿದ್ಧನಿದ್ದೇನೆ. ಇಂದು ನಿಮಗೆ ಯಾವ ಕೃಷಿ ಸಲಹೆ ಬೇಕು?`;
    }
    if (code === 'mr') {
      return `नमस्कार ${farmerName} जी! ${activeDistrict} मधील हवामान आणि आपल्या पिकांच्या स्थितीनुसार मी मदतीसाठी तयार आहे. आज मी आपल्याला काय मदत करू शकेन?`;
    }
    if (code === 'bn') {
      return `নমস্কার ${farmerName}! ${activeDistrict}-এর আবহাওয়া ও আপনার ফসলের অবস্থা অনুযায়ী সাহায্য করতে আমি প্রস্তুত। আজ আপনাকে কী কৃষি পরামর্শ দিতে পারি?`;
    }

    return `Namaste ${farmerName}! SiraHub AI is ready to help with farm weather advisories, crop protection, irrigation, and market prices around ${activeDistrict}. How can I assist your farm today?`;
  }, [activeDistrict, currentLanguage.name, currentLanguage.nativeName, farmerName, isAuthenticated, language, user]);

  const suggestedQuestions = useMemo(() => {
    const code = language.toLowerCase();
    const cropLabel = user?.primaryCrop || 'my crop';
    if (code === 'te') {
      return [
        `${activeDistrict} వాతావరణం ఎలా ఉంటుంది?`,
        `${cropLabel} పంటకు పురుగు మందు ఎప్పుడు పిచికారీ చేయాలి?`,
        'ఈరోజు నీటిపారుదల మరియు ఎరువుల సూచన ఇవ్వండి',
      ];
    }
    if (code === 'hi') {
      return [
        `${activeDistrict} में आज और कल का मौसम कैसा रहेगा?`,
        `${cropLabel} की फसल में कीट नियंत्रण कब करें?`,
        'सिंचाई और खाद डालने का सही समय बताएं',
      ];
    }
    return [
      `What is the weather forecast for ${activeDistrict}?`,
      `Best spraying & irrigation advice for ${cropLabel}?`,
      'How should I protect crops from fungal disease?',
    ];
  }, [activeDistrict, language, user?.primaryCrop]);

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(initialSessionId ?? null);
  const [inputValue, setInputValue] = useState('');
  const [textSending, setTextSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // Chat History Sidebar & Conversation Detail states
  const [conversations, setConversations] = useState<ChatHistoryConversationItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyNextOffset, setHistoryNextOffset] = useState<number | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const [loadingSessionId, setLoadingSessionId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<{ sessionId: string; message: string } | null>(null);
  const [isDesktopSidebarOpen, setIsDesktopSidebarOpen] = useState(true);
  const [isMobileHistoryOpen, setIsMobileHistoryOpen] = useState(false);

  const sessionIdRef = useRef<string | null>(initialSessionId ?? null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const historyAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const wasOpenRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const syncSessionId = useCallback((nextId: string | null) => {
    const cleaned = nextId?.trim() || null;
    sessionIdRef.current = cleaned;
    setSessionId(cleaned);
  }, []);

  // API 1: Load / refresh / paginate previous conversations for authenticated user
  const loadHistoryList = useCallback(
    async (mode: 'initial' | 'refresh' | 'more' = 'initial', offsetOverride?: number) => {
      if (!authenticatedUserId) return;

      if (mode !== 'more' && historyAbortRef.current) {
        historyAbortRef.current.abort();
      }
      const controller = new AbortController();
      historyAbortRef.current = controller;

      if (mode === 'initial') {
        setHistoryLoading(true);
        setHistoryError(null);
      } else if (mode === 'refresh') {
        setHistoryRefreshing(true);
        setHistoryError(null);
      } else {
        setHistoryLoadingMore(true);
      }

      try {
        const res = await fetchChatHistoryListApi(
          authenticatedUserId,
          {
            limit: 20,
            offset: mode === 'more' ? (offsetOverride ?? 0) : 0,
          },
          controller.signal
        );

        if (controller.signal.aborted) return;

        if (mode === 'more') {
          setConversations((prev) => {
            const seen = new Set(prev.map((c) => c.session_id));
            const appended = res.conversations.filter((c) => !seen.has(c.session_id));
            return [...prev, ...appended];
          });
        } else {
          setConversations(res.conversations);
        }

        setHistoryHasMore(Boolean(res.has_more && res.next_offset !== null));
        setHistoryNextOffset(res.next_offset ?? null);
        setHistoryError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to load chat history.';
        if (mode !== 'refresh') {
          setHistoryError(msg);
        }
      } finally {
        if (historyAbortRef.current === controller) {
          historyAbortRef.current = null;
        }
        setHistoryLoading(false);
        setHistoryRefreshing(false);
        setHistoryLoadingMore(false);
      }
    },
    [authenticatedUserId]
  );

  const handleVoiceFinalTranscript = useCallback((transcript: string) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `user-voice-${Date.now()}`,
        sender: 'user',
        text: transcript,
        timestamp: formatLiveClockTime(new Date()),
      },
    ]);
  }, []);

  const handleVoiceAgentResponse = useCallback(
    (event: VoiceAgentEvent) => {
      const actions = mapIntentToActions(event.intent);

      setMessages((prev) => [
        ...prev,
        {
          id: `ai-voice-${Date.now()}`,
          sender: 'assistant',
          text: event.text || 'Voice advisory received.',
          timestamp: `${formatLiveClockTime(new Date())}${event.intent ? ` • ${event.intent}` : ''}`,
          actions,
        },
      ]);

      if (authenticatedUserId) {
        void loadHistoryList('refresh');
      }
    },
    [authenticatedUserId, loadHistoryList]
  );

  const {
    status: voiceStatus,
    isVoiceActive,
    partialTranscript,
    errorMessage: voiceError,
    noticeMessage: voiceNotice,
    startVoice,
    stopVoice,
    resetSession,
    dismissError: dismissVoiceError,
  } = useVoiceToVoice({
    language,
    userId: voiceUserId,
    locationName: weatherLocation.label || activeDistrict,
    latitude: weatherLocation.latitude,
    longitude: weatherLocation.longitude,
    initialSessionId: sessionId,
    onSessionIdChange: syncSessionId,
    onFinalTranscript: handleVoiceFinalTranscript,
    onAgentResponse: handleVoiceAgentResponse,
  });

  // API 2: Retrieve full message list for a selected conversation session_id
  const loadConversationDetails = useCallback(
    async (targetSessionId: string) => {
      if (!authenticatedUserId) return;

      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
      }
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }

      stopVoice();
      setTextSending(false);
      setChatError(null);
      setDetailError(null);
      setLoadingSessionId(targetSessionId);
      syncSessionId(targetSessionId);
      setIsMobileHistoryOpen(false);

      const controller = new AbortController();
      detailAbortRef.current = controller;

      try {
        const res = await fetchChatHistoryDetailsApi(
          targetSessionId,
          authenticatedUserId,
          { limit: 100, offset: 0 },
          controller.signal
        );

        if (controller.signal.aborted) return;

        const restoredMessages: AiChatMessage[] = res.messages.map((item, idx) => {
          const isUser = String(item.role || '').toLowerCase() === 'user';
          const timeLabel = formatHistoryMessageTimestamp(item.created_at);
          return {
            id: `hist-${res.session_id}-${idx}`,
            sender: isUser ? 'user' : 'assistant',
            text: item.content,
            timestamp: !isUser && item.intent ? `${timeLabel} • ${item.intent}` : timeLabel,
            actions: !isUser ? mapIntentToActions(item.intent) : undefined,
          };
        });

        setMessages(
          restoredMessages.length > 0
            ? restoredMessages
            : [
                {
                  id: `hist-empty-${res.session_id}`,
                  sender: 'assistant',
                  text: 'Conversation loaded. Send a message or start voice chat below to continue.',
                  timestamp: formatLiveClockTime(new Date()),
                },
              ]
        );
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to load conversation messages.';
        setDetailError({ sessionId: targetSessionId, message: msg });
        setMessages([]);
      } finally {
        if (detailAbortRef.current === controller) {
          detailAbortRef.current = null;
        }
        setLoadingSessionId((prev) => (prev === targetSessionId ? null : prev));
      }
    },
    [authenticatedUserId, stopVoice, syncSessionId]
  );

  // Start a clean New Chat (never calls history details API)
  const handleStartNewChat = useCallback(() => {
    if (detailAbortRef.current) {
      detailAbortRef.current.abort();
      detailAbortRef.current = null;
    }
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    stopVoice();
    resetSession();
    syncSessionId(null);
    setLoadingSessionId(null);
    setDetailError(null);
    setChatError(null);
    setTextSending(false);
    setInputValue('');
    setIsMobileHistoryOpen(false);
    setMessages([
      {
        id: `msg-initial-${Date.now()}`,
        sender: 'assistant',
        text: getLocalizedGreeting(),
        timestamp: formatLiveClockTime(new Date()),
      },
    ]);
    setTimeout(() => inputRef.current?.focus(), 60);
  }, [getLocalizedGreeting, resetSession, stopVoice, syncSessionId]);

  // Initialize on modal open; abort & reset cleanly on close
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true;
      const incomingSessionId = initialSessionId?.trim() || null;
      syncSessionId(incomingSessionId);
      setInputValue('');
      setChatError(null);
      setDetailError(null);
      setLoadingSessionId(null);
      setTextSending(false);
      setIsMobileHistoryOpen(false);

      if (authenticatedUserId) {
        void loadHistoryList('initial');
      } else {
        setConversations([]);
        setHistoryHasMore(false);
        setHistoryNextOffset(null);
        setHistoryError(null);
      }

      if (incomingSessionId && !welcomeMessage?.trim() && authenticatedUserId) {
        void loadConversationDetails(incomingSessionId);
      } else {
        const initialText = welcomeMessage?.trim()
          ? welcomeMessage.trim()
          : getLocalizedGreeting();
        setMessages([
          {
            id: 'msg-initial',
            sender: 'assistant',
            text: initialText,
            timestamp: formatLiveClockTime(new Date()),
          },
        ]);
      }
      return;
    }

    if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false;
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }
      if (historyAbortRef.current) {
        historyAbortRef.current.abort();
        historyAbortRef.current = null;
      }
      if (detailAbortRef.current) {
        detailAbortRef.current.abort();
        detailAbortRef.current = null;
      }
      stopVoice();
      resetSession();
      syncSessionId(null);
      setInputValue('');
      setChatError(null);
      setDetailError(null);
      setLoadingSessionId(null);
      setTextSending(false);
      setMessages([]);
      setIsMobileHistoryOpen(false);
    }
  }, [
    authenticatedUserId,
    getLocalizedGreeting,
    initialSessionId,
    isOpen,
    loadConversationDetails,
    loadHistoryList,
    resetSession,
    stopVoice,
    syncSessionId,
    welcomeMessage,
  ]);

  useEffect(() => {
    return () => {
      chatAbortRef.current?.abort();
      historyAbortRef.current?.abort();
      detailAbortRef.current?.abort();
    };
  }, []);

  // Keep latest transcript & AI response visible in chat feed
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, partialTranscript, voiceStatus, textSending, loadingSessionId]);

  const handleSendTextMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || textSending || loadingSessionId) return;

      setChatError(null);
      setDetailError(null);
      setInputValue('');
      setTextSending(true);

      const userMsgId = `user-text-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          sender: 'user',
          text: trimmed,
          timestamp: formatLiveClockTime(new Date()),
        },
      ]);

      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
      }
      const controller = new AbortController();
      chatAbortRef.current = controller;

      try {
        const res = await sendAiChatMessageApi(
          {
            user_id: voiceUserId,
            message: trimmed,
            language: (language || 'en').toLowerCase(),
            location_name: weatherLocation.label || activeDistrict || null,
            latitude: Number.isFinite(weatherLocation.latitude) ? weatherLocation.latitude : null,
            longitude: Number.isFinite(weatherLocation.longitude) ? weatherLocation.longitude : null,
            session_id: sessionIdRef.current,
          },
          controller.signal
        );

        if (res.session_id) {
          syncSessionId(res.session_id);
        }

        const actions = mapIntentToActions(res.intent);
        setMessages((prev) => [
          ...prev,
          {
            id: `ai-text-${Date.now()}`,
            sender: 'assistant',
            text: res.response_text,
            timestamp: `${formatLiveClockTime(new Date())}${res.intent ? ` • ${res.intent}` : ''}`,
            actions,
          },
        ]);

        if (authenticatedUserId) {
          void loadHistoryList('refresh');
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to send message to SiraHub AI.';
        setChatError(msg);
      } finally {
        if (chatAbortRef.current === controller) {
          chatAbortRef.current = null;
        }
        setTextSending(false);
      }
    },
    [
      activeDistrict,
      authenticatedUserId,
      language,
      loadHistoryList,
      loadingSessionId,
      syncSessionId,
      textSending,
      voiceUserId,
      weatherLocation.label,
      weatherLocation.latitude,
      weatherLocation.longitude,
    ]
  );

  if (!isOpen) return null;

  const voiceStatusLabel = (() => {
    switch (voiceStatus) {
      case 'connecting':
        return 'Requesting mic & connecting voice session...';
      case 'listening':
        return 'Connected & listening continuously — speak naturally';
      case 'speaking_user':
        return 'Recording your voice (will send when you pause)...';
      case 'processing':
        return 'Analyzing your question (mic paused)...';
      case 'playing_ai':
        return 'Playing AI answer (mic paused)...';
      case 'reconnecting':
        return 'Connection lost — reconnecting voice session...';
      default:
        return voiceNotice || '';
    }
  })();

  const activeHistoryConversation = sessionId
    ? conversations.find((c) => c.session_id === sessionId)
    : undefined;

  return (
    <div
      aria-modal="true"
      role="dialog"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 animate-in fade-in duration-200"
    >
      <div className="bg-white rounded-3xl max-w-5xl w-full h-[min(88vh,700px)] flex flex-col shadow-2xl overflow-hidden relative border border-[#d5e7db]">
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-[#113e2e] to-[#1b5e40] text-white px-4 py-3.5 sm:px-5 sm:py-4 flex items-center justify-between shadow-sm shrink-0">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {/* Desktop sidebar toggle */}
            <button
              type="button"
              onClick={() => setIsDesktopSidebarOpen((prev) => !prev)}
              className="hidden md:flex p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/90 hover:text-white border border-white/15 transition cursor-pointer shrink-0"
              title={isDesktopSidebarOpen ? 'Hide chat history' : 'Show chat history'}
              aria-label={isDesktopSidebarOpen ? 'Hide chat history' : 'Show chat history'}
            >
              {isDesktopSidebarOpen ? (
                <PanelLeftClose className="w-4 h-4" />
              ) : (
                <PanelLeftOpen className="w-4 h-4" />
              )}
            </button>

            {/* Mobile history drawer toggle */}
            <button
              type="button"
              onClick={() => setIsMobileHistoryOpen(true)}
              className="md:hidden flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/20 text-xs font-semibold transition cursor-pointer shrink-0"
              aria-label="Open chat history"
            >
              <History className="w-4 h-4 text-[#e5b54f]" />
              <span>History</span>
            </button>

            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#16c216] border border-white/25 flex items-center justify-center overflow-hidden shrink-0 shadow-xs">
              <img
                // src={LogoImage}
                alt="SiraHub"
                className="w-full h-full object-cover scale-[1.04]"
              />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h2 className="text-sm sm:text-lg font-bold font-serif truncate">
                  {t('modals.dostAiTitle')}
                </h2>
                <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 text-[10px] font-bold uppercase tracking-wider border border-emerald-400/30 items-center gap-1 shrink-0">
                  <span>{currentLanguage.flag || '🌐'}</span>
                  <span>{currentLanguage.nativeName}</span>
                </span>
              </div>
              <p className="text-[11px] sm:text-xs text-emerald-200 flex items-center gap-1.5 mt-0.5 truncate">
                <span className="w-2 h-2 rounded-full bg-[#3fb968] animate-pulse shrink-0" />
                <span className="truncate">
                  {activeHistoryConversation?.title?.trim()
                    ? `Resumed: ${activeHistoryConversation.title.trim()}`
                    : t('modals.dostAiStatus')}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleStartNewChat}
              className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-white/20 transition cursor-pointer"
              title="Start new chat"
            >
              <Plus className="w-3.5 h-3.5 text-[#e5b54f]" />
              <span>New</span>
            </button>

            {onOpenScan && (
              <button
                type="button"
                onClick={onOpenScan}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold text-white border border-white/20 transition cursor-pointer"
              >
                <Camera className="w-4 h-4 text-[#e5b54f]" />
                <span>{t('overview.scanAction')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full hover:bg-white/15 text-white/80 hover:text-white transition cursor-pointer"
              aria-label="Close Assistant"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Main Split Body: Left History Sidebar + Right Chat Window */}
        <div className="flex-1 min-h-0 flex relative overflow-hidden">
          {/* Desktop Left Sidebar */}
          {isDesktopSidebarOpen && (
            <aside
              aria-label="Chat history sidebar"
              className="hidden md:flex w-72 shrink-0 border-r border-[#dce7de] flex-col min-h-0"
            >
              <ChatHistorySidebar
                isAuthenticated={Boolean(authenticatedUserId)}
                conversations={conversations}
                activeSessionId={sessionId}
                loadingSessionId={loadingSessionId}
                isLoading={historyLoading}
                isRefreshing={historyRefreshing}
                isLoadingMore={historyLoadingMore}
                hasMore={historyHasMore}
                errorMessage={historyError}
                onNewChat={handleStartNewChat}
                onSelectConversation={(conv) => {
                  void loadConversationDetails(conv.session_id);
                }}
                onRefresh={() => {
                  void loadHistoryList(conversations.length > 0 ? 'refresh' : 'initial');
                }}
                onLoadMore={() => {
                  if (historyNextOffset !== null && !historyLoadingMore) {
                    void loadHistoryList('more', historyNextOffset);
                  }
                }}
                onSignIn={() => {
                  onClose();
                  dispatch(openAuthModal());
                }}
              />
            </aside>
          )}

          {/* Mobile Slide-Over History Drawer */}
          {isMobileHistoryOpen && (
            <div className="md:hidden absolute inset-0 z-30 flex">
              <div className="w-72 max-w-[85%] h-full bg-[#f4f7f4] border-r border-[#dce7de] shadow-2xl flex flex-col">
                <ChatHistorySidebar
                  isAuthenticated={Boolean(authenticatedUserId)}
                  conversations={conversations}
                  activeSessionId={sessionId}
                  loadingSessionId={loadingSessionId}
                  isLoading={historyLoading}
                  isRefreshing={historyRefreshing}
                  isLoadingMore={historyLoadingMore}
                  hasMore={historyHasMore}
                  errorMessage={historyError}
                  onNewChat={handleStartNewChat}
                  onSelectConversation={(conv) => {
                    void loadConversationDetails(conv.session_id);
                  }}
                  onRefresh={() => {
                    void loadHistoryList(conversations.length > 0 ? 'refresh' : 'initial');
                  }}
                  onLoadMore={() => {
                    if (historyNextOffset !== null && !historyLoadingMore) {
                      void loadHistoryList('more', historyNextOffset);
                    }
                  }}
                  onSignIn={() => {
                    onClose();
                    dispatch(openAuthModal());
                  }}
                  onCloseMobile={() => setIsMobileHistoryOpen(false)}
                />
              </div>
              <button
                type="button"
                aria-label="Close history overlay"
                onClick={() => setIsMobileHistoryOpen(false)}
                className="flex-1 bg-black/40"
              />
            </div>
          )}

          {/* Right Panel: Chat Window */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-[#f8faf8]">
            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {loadingSessionId ? (
                <div className="h-full flex flex-col items-center justify-center gap-3 text-center py-12">
                  <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-[#113e2e] flex items-center justify-center border border-emerald-200">
                    <Loader2 className="w-5 h-5 animate-spin" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#113e2e]">
                      Loading conversation messages...
                    </p>
                    <p className="text-xs text-slate-500">
                      Restoring your SiraHub AI chat history
                    </p>
                  </div>
                </div>
              ) : detailError ? (
                <div className="max-w-md mx-auto mt-10 rounded-2xl bg-red-50 border border-red-200 p-5 text-center space-y-3">
                  <div className="w-10 h-10 rounded-xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
                    <AlertCircle className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-red-900">Unable to load conversation</p>
                    <p className="text-xs text-red-800 leading-relaxed">{detailError.message}</p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        void loadConversationDetails(detailError.sessionId);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white text-xs font-semibold transition cursor-pointer"
                    >
                      Retry
                    </button>
                    <button
                      type="button"
                      onClick={handleStartNewChat}
                      className="px-4 py-2 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold transition cursor-pointer"
                    >
                      New Chat
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-3 ${
                        msg.sender === 'user' ? 'flex-row-reverse' : 'flex-row'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center text-xs shrink-0 ${
                          msg.sender === 'user'
                            ? 'bg-[#1b5e40] text-white'
                            : 'bg-emerald-100 text-[#113e2e] border border-emerald-200'
                        }`}
                      >
                        {msg.sender === 'user' ? (
                          <User className="w-4 h-4" />
                        ) : (
                          <Bot className="w-4 h-4" />
                        )}
                      </div>

                      <div
                        className={`max-w-[85%] sm:max-w-[78%] rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed ${
                          msg.sender === 'user'
                            ? 'bg-[#113e2e] text-white rounded-tr-xs shadow-xs'
                            : 'bg-white text-slate-800 rounded-tl-xs border border-[#dce7de] shadow-xs'
                        }`}
                      >
                        <p className="whitespace-pre-line">{msg.text}</p>
                        <div
                          className={`mt-1 text-[10px] ${
                            msg.sender === 'user' ? 'text-emerald-200 text-right' : 'text-slate-400'
                          }`}
                        >
                          {msg.timestamp}
                        </div>

                        {/* Interactive Action Shortcuts attached to AI message */}
                        {msg.actions && msg.actions.length > 0 && (
                          <div className="mt-3 pt-2.5 border-t border-[#eaf2eb] flex flex-wrap gap-2">
                            {msg.actions.map((act, i) => (
                              <button
                                key={i}
                                type="button"
                                onClick={() => {
                                  if (act.tab) {
                                    setActiveTab(act.tab);
                                    onClose();
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-[#f0f7f2] hover:bg-[#e0efe3] text-[#113e2e] text-xs font-semibold border border-[#cbe1d2] transition flex items-center gap-1 group cursor-pointer"
                              >
                                <span>{act.label}</span>
                                <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}

                  {(partialTranscript || voiceStatus === 'speaking_user') && (
                    <div className="flex items-start gap-3 flex-row-reverse">
                      <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs shrink-0 bg-[#1b5e40] text-white">
                        <User className="w-4 h-4" />
                      </div>
                      <div
                        className="max-w-[85%] sm:max-w-[78%] rounded-2xl p-3.5 text-xs sm:text-sm leading-relaxed bg-[#113e2e]/85 text-white rounded-tr-xs shadow-xs notranslate"
                        translate="no"
                      >
                        <p className="whitespace-pre-line italic">
                          {partialTranscript || 'Listening...'}
                        </p>
                        <div className="mt-1 text-[10px] text-emerald-200 text-right">
                          Live transcript
                        </div>
                      </div>
                    </div>
                  )}

                  {(voiceStatus === 'processing' || textSending) && (
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-full bg-emerald-100 text-[#113e2e] flex items-center justify-center shrink-0">
                        <Bot className="w-4 h-4 animate-spin" />
                      </div>
                      <div
                        className="bg-white rounded-2xl rounded-tl-xs p-3 text-xs text-slate-500 border border-[#dce7de] flex items-center gap-1.5 shadow-xs notranslate"
                        translate="no"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-[#113e2e] animate-bounce" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#113e2e] animate-bounce [animation-delay:0.2s]" />
                        <span className="w-1.5 h-1.5 rounded-full bg-[#113e2e] animate-bounce [animation-delay:0.4s]" />
                        <span className="ml-1 text-[11px] text-slate-600 font-medium">
                          {voiceStatus === 'processing'
                            ? 'SiraHub AI is analyzing your voice...'
                            : 'SiraHub AI is thinking...'}
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Suggested Quick Questions + Text Input + Voice Chat Controls */}
            <div className="p-3 sm:p-4 bg-white border-t border-[#dce7de] space-y-2.5 shrink-0">
              {/* Quick Questions Strip */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
                  {t('modals.quickQuestions') || 'Quick Questions:'}
                </span>
                {suggestedQuestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={textSending || Boolean(loadingSessionId)}
                    onClick={() => {
                      void handleSendTextMessage(q);
                    }}
                    className="px-3 py-1 rounded-full bg-[#f4f8f5] hover:bg-[#e5f1e8] text-[#113e2e] text-[11px] font-medium border border-[#d5e7db] whitespace-nowrap transition shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {(voiceError || chatError) && (
                <div
                  role="alert"
                  className="px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between gap-2 notranslate"
                  translate="no"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertCircle className="w-4 h-4 shrink-0 text-red-600" />
                    <span className="truncate">{voiceError || chatError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (voiceError) dismissVoiceError();
                      if (chatError) setChatError(null);
                    }}
                    className="text-red-500 hover:text-red-700 p-0.5 shrink-0 cursor-pointer"
                    aria-label="Dismiss error"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {!voiceError && (isVoiceActive || voiceNotice) && (
                <div
                  role="status"
                  className="px-3 py-1.5 rounded-xl bg-[#f0f7f2] border border-[#cde0d1] text-[#113e2e] text-xs flex items-center justify-between gap-2 notranslate"
                  translate="no"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {voiceStatus === 'playing_ai' ? (
                      <Volume2 className="w-4 h-4 shrink-0 text-[#1b5e40] animate-pulse" />
                    ) : (
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                          voiceStatus === 'speaking_user'
                            ? 'bg-red-500 animate-ping'
                            : voiceStatus === 'reconnecting' || voiceStatus === 'processing'
                              ? 'bg-amber-500 animate-pulse'
                              : 'bg-[#1b5e40] animate-pulse'
                        }`}
                      />
                    )}
                    <span className="truncate font-medium">
                      {voiceNotice && voiceStatus === 'listening' ? voiceNotice : voiceStatusLabel}
                    </span>
                  </div>
                </div>
              )}

              {/* Unified Voice + Text Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSendTextMessage(inputValue);
                }}
                className="flex items-center gap-2"
              >
                <button
                  type="button"
                  disabled={Boolean(loadingSessionId)}
                  onClick={() => {
                    void startVoice();
                  }}
                  className={`p-2.5 sm:p-3 rounded-xl border transition flex items-center justify-center gap-1.5 shrink-0 shadow-xs cursor-pointer disabled:opacity-50 ${
                    isVoiceActive
                      ? 'bg-[#113e2e] text-[#e5b54f] border-[#113e2e] ring-2 ring-emerald-400/40'
                      : 'bg-[#f4f8f5] hover:bg-[#e5f1e8] text-[#113e2e] border-[#cbe1d2]'
                  }`}
                  title={
                    isVoiceActive
                      ? 'Voice session active (click Stop X to end)'
                      : 'Start Voice Chat'
                  }
                  aria-label={isVoiceActive ? 'Voice session active' : 'Start voice chat'}
                >
                  <Mic className={`w-4 h-4 ${isVoiceActive ? 'animate-pulse' : ''}`} />
                  <span className="hidden sm:inline text-xs font-bold">
                    {isVoiceActive
                      ? voiceStatus === 'speaking_user'
                        ? 'Listening'
                        : voiceStatus === 'processing'
                          ? 'Analyzing'
                          : voiceStatus === 'playing_ai'
                            ? 'Speaking'
                            : 'Live'
                      : 'Voice'}
                  </span>
                </button>

                {isVoiceActive && (
                  <button
                    type="button"
                    onClick={stopVoice}
                    className="p-2.5 sm:p-3 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 transition shadow-xs shrink-0 cursor-pointer"
                    title="Stop voice chat"
                    aria-label="Stop voice chat"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}

                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={
                    t('modals.dostAiPlaceholder') ||
                    'Ask about weather, crops, pests, or mandi prices...'
                  }
                  disabled={textSending || Boolean(loadingSessionId)}
                  className="flex-1 min-w-0 px-3.5 py-2.5 sm:py-3 rounded-xl border border-[#cde0d1] bg-white text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1b5e40]/30 focus:border-[#1b5e40] disabled:bg-slate-50"
                />

                <button
                  type="submit"
                  disabled={textSending || Boolean(loadingSessionId) || !inputValue.trim()}
                  className="p-2.5 sm:p-3 rounded-xl bg-[#113e2e] hover:bg-[#0a291f] text-white transition shadow-xs shrink-0 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  aria-label="Send message"
                  title="Send message"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
