import {
  AlertCircle,
  ArrowDown,
  AudioLines,
  Menu,
  PanelLeftOpen,
  SquarePen,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChatMessage } from './components/ChatMessage.tsx';
import { Composer, type SelectedImage } from './components/Composer.tsx';
import { RaiLogo } from './components/RaiLogo.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import type {
  ChatMessage as ChatMessageType,
  Conversation,
  LanguageTag,
  UserPreferences,
  VoiceName,
} from './types/chat.ts';
import { detectClientLanguage, generateConversationTitle } from './utils/language.ts';
import {
  loadActiveChatId,
  loadConversations,
  loadPreferences,
  saveActiveChatId,
  saveConversations,
  savePreferences,
} from './utils/storage.ts';

// Minimal valid silent WAV used to unlock HTMLAudioElement inside user gestures on Android/iOS
const SILENT_WAV_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

const API_BASE = 'https://r-ai-7pnx.onrender.com';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function base64ToBlobUrl(base64: string, mimeType: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

export default function App() {
  const [conversations, setConversations] = useState<Conversation[]>(() => loadConversations());
  const [activeId, setActiveId] = useState<string | null>(() => {
    const saved = loadActiveChatId();
    const list = loadConversations();
    if (saved && list.some((c) => c.id === saved)) return saved;
    return null;
  });
  const [preferences, setPreferences] = useState<UserPreferences>(() => loadPreferences());

  const [input, setInput] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Voice playback state
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [ttsState, setTtsState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [blockedMessageId, setBlockedMessageId] = useState<string | null>(null);

  // Gemini Live-style continuous voice mode state
  const [liveMode, setLiveMode] = useState(false);
  const [autoListenTrigger, setAutoListenTrigger] = useState(0);
  const liveModeRef = useRef(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const audioUnlockedRef = useRef(false);

  useEffect(() => {
    liveModeRef.current = liveMode;
  }, [liveMode]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  const getAudioElement = useCallback(() => {
    if (!audioElRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      audioElRef.current = el;
    }
    return audioElRef.current;
  }, []);

  // Synchronously unlock audio playback inside a user tap for Android Chrome
  const unlockAudioPlayback = useCallback(() => {
    if (audioUnlockedRef.current || ttsState === 'playing') return;
    try {
      const audio = getAudioElement();
      audio.src = SILENT_WAV_URI;
      audio.volume = 0.01;
      const playPromise = audio.play();
      if (playPromise) {
        playPromise
          .then(() => {
            audio.pause();
            audio.currentTime = 0;
            audio.volume = 1;
            audioUnlockedRef.current = true;
          })
          .catch(() => {
            audio.volume = 1;
          });
      }
    } catch {
      // Ignore unlock failures
    }
  }, [getAudioElement, ttsState]);

  // Sync theme to document root
  useEffect(() => {
    document.documentElement.classList.toggle('dark', preferences.theme === 'dark');
    savePreferences(preferences);
  }, [preferences]);

  // Persist conversations & active chat ID
  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    saveActiveChatId(activeId);
  }, [activeId]);

  const stopSpeaking = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
    setTtsState('idle');
    setBlockedMessageId(null);
  }, []);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, [stopSpeaking]);

  const speakWithBrowserFallback = useCallback(
    (msg: ChatMessageType): boolean => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        return false;
      }
      try {
        window.speechSynthesis.cancel();
        const plain = msg.content.replace(/```[\s\S]*?```/g, ' ').replace(/[*_`#>]/g, ' ').trim();
        if (!plain) return false;
        const utter = new SpeechSynthesisUtterance(plain.slice(0, 1200));
        utter.lang = msg.language === 'hi' || msg.language === 'hinglish' ? 'hi-IN' : 'en-US';
        utter.onend = () => {
          stopSpeaking();
          if (liveModeRef.current) {
            setAutoListenTrigger((n) => n + 1);
          }
        };
        utter.onerror = () => stopSpeaking();
        setSpeakingMessageId(msg.id);
        setTtsState('playing');
        window.speechSynthesis.speak(utter);
        return true;
      } catch {
        return false;
      }
    },
    [stopSpeaking],
  );

  const speakMessage = useCallback(
    async (msg: ChatMessageType) => {
      if (!msg.content.trim() || msg.isError) return;
      unlockAudioPlayback();
      stopSpeaking();
      setSpeakingMessageId(msg.id);
      setTtsState('loading');
      setBlockedMessageId(null);

      try {
        const res = await fetch(`${API_BASE}/api/tts`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: msg.content,
            language: msg.language,
            voice: preferences.voice,
          }),
        });

        const data = (await res.json()) as {
          audioBase64?: string;
          mimeType?: string;
          error?: string;
        };

        if (!res.ok || !data.audioBase64) {
          throw new Error(data.error || 'Could not generate voice reply.');
        }

        const url = base64ToBlobUrl(data.audioBase64, data.mimeType || 'audio/wav');
        audioUrlRef.current = url;

        const audio = getAudioElement();
        audio.volume = 1;
        audio.src = url;

        audio.onended = () => {
          stopSpeaking();
          if (liveModeRef.current) {
            setAutoListenTrigger((n) => n + 1);
          }
        };
        audio.onerror = () => {
          stopSpeaking();
          if (!speakWithBrowserFallback(msg)) {
            setBannerError('Audio playback failed on this device.');
          }
        };

        setTtsState('playing');
        try {
          await audio.play();
          audioUnlockedRef.current = true;
        } catch (playErr) {
          if (playErr instanceof DOMException && playErr.name === 'NotAllowedError') {
            setTtsState('idle');
            setSpeakingMessageId(null);
            setBlockedMessageId(msg.id);
            return;
          }
          throw playErr;
        }
      } catch (err) {
        stopSpeaking();
        if (!speakWithBrowserFallback(msg)) {
          setBannerError(err instanceof Error ? err.message : 'Voice playback failed.');
        }
      }
    },
    [getAudioElement, preferences.voice, speakWithBrowserFallback, stopSpeaking, unlockAudioPlayback],
  );

  const scrollToBottom = useCallback((smooth = true) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? 'smooth' : 'auto',
    });
  }, []);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  };

  const updateConversationMessages = useCallback(
    (convId: string, updater: (prev: ChatMessageType[]) => ChatMessageType[]) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? { ...c, messages: updater(c.messages), updatedAt: Date.now() }
            : c,
        ),
      );
    },
    [],
  );

  const streamReply = useCallback(
    async (
      convId: string,
      historyForApi: Array<{ role: 'user' | 'assistant'; content: string }>,
      assistantMsgId: string,
      image?: SelectedImage | null,
    ) => {
      const controller = new AbortController();
      abortControllerRef.current = controller;
      setIsStreaming(true);
      setStreamingMessageId(assistantMsgId);
      setBannerError(null);

      let accumulated = '';
      let finalLang: LanguageTag = detectClientLanguage(
        historyForApi[historyForApi.length - 1]?.content || '',
      );

      const processSseChunk = (rawEvent: string) => {
        const line = rawEvent
          .split('\n')
          .find((l) => l.startsWith('data: '));
        if (!line) return;

        const jsonStr = line.slice(6).trim();
        if (!jsonStr) return;

        const parsed = JSON.parse(jsonStr) as {
          type?: string;
          text?: string;
          detectedLanguage?: LanguageTag;
          error?: string;
        };

        if (parsed.type === 'delta' && parsed.text) {
          accumulated += parsed.text;
          updateConversationMessages(convId, (msgs) =>
            msgs.map((m) => (m.id === assistantMsgId ? { ...m, content: accumulated } : m)),
          );
          scrollToBottom(false);
        } else if (parsed.type === 'done') {
          if (parsed.detectedLanguage) {
            finalLang = parsed.detectedLanguage;
          }
        } else if (parsed.type === 'error') {
          throw new Error(parsed.error || 'NEXAI could not finish this reply.');
        }
      };

      try {
        const response = await fetch(`${API_BASE}/api/chat`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            messages: historyForApi,
            ...(image ? { imageBase64: image.base64, mimeType: image.mimeType } : {}),
          }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || `Request failed with status ${response.status}`);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
          const events = buffer.split('\n\n');
          buffer = events.pop() ?? '';

          for (const rawEvent of events) {
            processSseChunk(rawEvent);
          }
        }

        if (buffer.trim()) {
          processSseChunk(buffer);
        }

        const resolvedLang = accumulated ? detectClientLanguage(accumulated) : finalLang;
        updateConversationMessages(convId, (msgs) =>
          msgs.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: accumulated || 'I could not generate a response. Please try again.',
                  language: resolvedLang,
                  isError: !accumulated,
                }
              : m,
          ),
        );

        if ((preferences.autoSpeak || liveModeRef.current) && accumulated) {
          void speakMessage({
            id: assistantMsgId,
            role: 'assistant',
            content: accumulated,
            createdAt: Date.now(),
            language: resolvedLang,
          });
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (!accumulated) {
            updateConversationMessages(convId, (msgs) =>
              msgs.filter((m) => m.id !== assistantMsgId),
            );
          }
          return;
        }

        const message = err instanceof Error ? err.message : 'Something went wrong reaching NEXAI.';
        updateConversationMessages(convId, (msgs) =>
          msgs.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: accumulated || message,
                  isError: !accumulated,
                }
              : m,
          ),
        );
        if (accumulated) {
          setBannerError(message);
        }
      } finally {
        abortControllerRef.current = null;
        setIsStreaming(false);
        setStreamingMessageId(null);
      }
    },
    [preferences.autoSpeak, scrollToBottom, speakMessage, updateConversationMessages],
  );

  const handleSend = useCallback(
    async (textOverride?: string, image?: SelectedImage | null) => {
      const text = (textOverride ?? input).trim() || (image ? 'Is image mein kya hai? Detail mein batayein.' : '');
      if (!text || isStreaming) return;

      unlockAudioPlayback();
      stopSpeaking();
      setBannerError(null);
      if (!textOverride) {
        setInput('');
      }

      const userLang = detectClientLanguage(text);
      const userMsg: ChatMessageType = {
        id: createId(),
        role: 'user',
        content: text,
        createdAt: Date.now(),
        language: userLang,
      };
      const assistantMsgId = createId();
      const assistantPlaceholder: ChatMessageType = {
        id: assistantMsgId,
        role: 'assistant',
        content: '',
        createdAt: Date.now(),
      };

      let targetConvId = activeId;
      let historyForApi: Array<{ role: 'user' | 'assistant'; content: string }> = [];

      if (!targetConvId || !activeConversation) {
        const newConv: Conversation = {
          id: createId(),
          title: generateConversationTitle(text),
          messages: [userMsg, assistantPlaceholder],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        targetConvId = newConv.id;
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(targetConvId);
        historyForApi = [{ role: 'user', content: text }];
      } else {
        const priorValid = activeConversation.messages
          .filter((m) => !m.isError && m.content.trim().length > 0)
          .map((m) => ({ role: m.role, content: m.content }));

        historyForApi = [...priorValid, { role: 'user', content: text }];

        setConversations((prev) =>
          prev.map((c) => {
            if (c.id !== targetConvId) return c;
            const shouldRetitle = c.messages.length === 0 || c.title === 'New chat';
            return {
              ...c,
              title: shouldRetitle ? generateConversationTitle(text) : c.title,
              messages: [...c.messages, userMsg, assistantPlaceholder],
              updatedAt: Date.now(),
            };
          }),
        );
      }

      window.setTimeout(() => scrollToBottom(true), 40);
      await streamReply(targetConvId, historyForApi, assistantMsgId, image);
    },
    [
      activeConversation,
      activeId,
      input,
      isStreaming,
      scrollToBottom,
      stopSpeaking,
      streamReply,
      unlockAudioPlayback,
    ],
  );

  const handleRegenerate = useCallback(async () => {
    if (!activeConversation || isStreaming) return;
    unlockAudioPlayback();
    stopSpeaking();

    const msgs = activeConversation.messages;
    if (msgs.length === 0) return;

    let lastUserIndex = -1;
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (msgs[i].role === 'user') {
        lastUserIndex = i;
        break;
      }
    }
    if (lastUserIndex === -1) return;

    const trimmedMsgs = msgs.slice(0, lastUserIndex + 1);
    const assistantMsgId = createId();
    const assistantPlaceholder: ChatMessageType = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: Date.now(),
    };

    const historyForApi = trimmedMsgs
      .filter((m) => !m.isError && m.content.trim().length > 0)
      .map((m) => ({ role: m.role, content: m.content }));

    updateConversationMessages(activeConversation.id, () => [
      ...trimmedMsgs,
      assistantPlaceholder,
    ]);

    await streamReply(activeConversation.id, historyForApi, assistantMsgId);
  }, [
    activeConversation,
    isStreaming,
    stopSpeaking,
    streamReply,
    unlockAudioPlayback,
    updateConversationMessages,
  ]);

  const handleStopStreaming = () => {
    abortControllerRef.current?.abort();
  };

  const handleNewChat = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    setLiveMode(false);
    stopSpeaking();
    setBannerError(null);
    setActiveId(null);
    setInput('');
  };

  const handleSelectChat = (id: string) => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    setLiveMode(false);
    stopSpeaking();
    setBannerError(null);
    setActiveId(id);
  };

  const handleDeleteChat = (id: string) => {
    if (id === activeId && isStreaming) {
      abortControllerRef.current?.abort();
    }
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
    }
  };

  const handleRenameChat = (id: string, title: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title } : c)),
    );
  };

  const handleClearAll = () => {
    if (isStreaming) {
      abortControllerRef.current?.abort();
    }
    setLiveMode(false);
    stopSpeaking();
    setConversations([]);
    setActiveId(null);
  };

  const lastAssistantId = useMemo(() => {
    if (!activeConversation) return null;
    for (let i = activeConversation.messages.length - 1; i >= 0; i -= 1) {
      if (activeConversation.messages[i].role === 'assistant') {
        return activeConversation.messages[i].id;
      }
    }
    return null;
  }, [activeConversation]);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <Sidebar
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        desktopOpen={desktopSidebarOpen}
        onToggleDesktop={() => setDesktopSidebarOpen((v) => !v)}
        conversations={conversations}
        activeId={activeId}
        onSelectChat={handleSelectChat}
        onNewChat={handleNewChat}
        onDeleteChat={handleDeleteChat}
        onRenameChat={handleRenameChat}
        onClearAll={handleClearAll}
        theme={preferences.theme}
        onToggleTheme={() =>
          setPreferences((p) => ({ ...p, theme: p.theme === 'dark' ? 'light' : 'dark' }))
        }
        voice={preferences.voice}
        onChangeVoice={(voice: VoiceName) => setPreferences((p) => ({ ...p, voice }))}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean responsive top bar */}
        <header className="flex min-h-[3.5rem] shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-2.5 pt-10 pb-2 backdrop-blur-sm dark:border-slate-800 dark:bg-slate-950/95 sm:gap-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            {/* Mobile menu button */}
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white lg:hidden"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Desktop expand sidebar button when collapsed */}
            {!desktopSidebarOpen && (
              <button
                type="button"
                onClick={() => setDesktopSidebarOpen(true)}
                className="hidden min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white lg:flex"
                aria-label="Open sidebar"
                title="Open sidebar"
              >
                <PanelLeftOpen className="h-5 w-5" />
              </button>
            )}

            <div className={`flex min-w-0 items-center gap-2 ${desktopSidebarOpen ? 'lg:hidden' : ''}`}>
              <RaiLogo size={26} />
              <span className="font-display text-base font-bold text-slate-900 dark:text-white whitespace-nowrap">
                NEXAI
              </span>
            </div>

            <span className="hidden truncate text-sm font-medium text-slate-600 dark:text-slate-300 lg:inline">
              {activeConversation ? activeConversation.title : 'NEXAI · Hindi, English & Hinglish'}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Gemini Live-style continuous voice button */}
            <button
              type="button"
              onClick={() => {
                unlockAudioPlayback();
                if (liveMode) {
                  setLiveMode(false);
                  stopSpeaking();
                } else {
                  setLiveMode(true);
                  setPreferences((p) => ({ ...p, autoSpeak: true }));
                  setAutoListenTrigger((n) => n + 1);
                }
              }}
              className={`inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                liveMode
                  ? 'border-rose-500/40 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
              }`}
              aria-pressed={liveMode}
              aria-label="Toggle live voice conversation mode"
              title="Hands-free live voice conversation"
            >
              <AudioLines className={`h-4 w-4 shrink-0 ${liveMode ? 'animate-pulse' : ''}`} />
              <span>{liveMode ? 'Live: On' : 'Live'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (preferences.autoSpeak) {
                  stopSpeaking();
                } else {
                  unlockAudioPlayback();
                }
                setPreferences((p) => ({ ...p, autoSpeak: !p.autoSpeak }));
              }}
              className={`inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                preferences.autoSpeak
                  ? 'border-teal-600/30 bg-teal-50 text-teal-800 dark:border-teal-500/30 dark:bg-teal-950/60 dark:text-teal-300'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              aria-pressed={preferences.autoSpeak}
              aria-label="Toggle automatic voice replies"
              title="Automatically read NEXAI replies aloud"
            >
              {preferences.autoSpeak ? (
                <Volume2 className="h-4 w-4 shrink-0" />
              ) : (
                <VolumeX className="h-4 w-4 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {preferences.autoSpeak ? 'Voice reply: On' : 'Voice reply: Off'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleNewChat}
              className={`inline-flex min-h-[44px] sm:min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 ${
                desktopSidebarOpen ? 'lg:hidden' : ''
              }`}
              aria-label="Start new chat"
            >
              <SquarePen className="h-4 w-4" />
              <span>New</span>
            </button>
          </div>
        </header>

        {/* Inline error banner */}
        {bannerError && (
          <div className="mx-auto mt-3 flex w-full max-w-3xl items-center justify-between gap-3 px-3 sm:px-6">
            <div className="flex w-full items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{bannerError}</span>
              </div>
              <button
                type="button"
                onClick={() => setBannerError(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-red-100 dark:hover:bg-red-900/40"
                aria-label="Dismiss error"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Messages viewport */}
        <main
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="relative flex flex-1 flex-col overflow-y-auto overscroll-y-contain"
        >
          {!activeConversation || activeConversation.messages.length === 0 ? (
            <WelcomeScreen onSelectPrompt={(prompt) => void handleSend(prompt)} />
          ) : (
            <div className="flex-1 py-4 sm:py-6">
              {activeConversation.messages.map((msg) => {
                const msgTtsStatus = speakingMessageId === msg.id ? ttsState : 'idle';
                return (
                  <ChatMessage
                    key={msg.id}
                    message={msg}
                    isStreaming={isStreaming && streamingMessageId === msg.id}
                    isLastAssistant={msg.id === lastAssistantId}
                    ttsStatus={msgTtsStatus}
                    needsPlayTap={blockedMessageId === msg.id}
                    onSpeak={(m) => void speakMessage(m)}
                    onStopSpeaking={stopSpeaking}
                    onRegenerate={
                      msg.id === lastAssistantId && !isStreaming
                        ? () => void handleRegenerate()
                        : undefined
                    }
                  />
                );
              })}
            </div>
          )}

          {showScrollBottom && activeConversation && activeConversation.messages.length > 0 && (
            <div className="pointer-events-none sticky bottom-3 z-10 mx-auto flex justify-center">
              <button
                type="button"
                onClick={() => scrollToBottom(true)}
                className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-md transition-colors hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                aria-label="Scroll to latest message"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </div>
          )}
        </main>

        <Composer
          input={input}
          onChangeInput={setInput}
          onSend={(override, image) => void handleSend(override, image)}
          onStopStreaming={handleStopStreaming}
          onUnlockAudio={unlockAudioPlayback}
          isStreaming={isStreaming}
          onVoiceError={(msg) => setBannerError(msg)}
          liveMode={liveMode}
          autoListenTrigger={autoListenTrigger}
        />
      </div>
    </div>
  );
}