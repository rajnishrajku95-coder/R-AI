import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { useState } from 'react';
import type { ChatMessage as ChatMessageType } from '../types/chat.ts';
import { formatLanguageLabel, formatMessageTime } from '../utils/language.ts';
import { MarkdownRenderer } from './MarkdownRenderer.tsx';
import { RaiLogo } from './RaiLogo.tsx';

interface ChatMessageProps {
  message: ChatMessageType;
  isStreaming?: boolean;
  isLastAssistant?: boolean;
  ttsStatus: 'idle' | 'loading' | 'playing';
  needsPlayTap?: boolean;
  onSpeak: (message: ChatMessageType) => void;
  onStopSpeaking: () => void;
  onRegenerate?: () => void;
}

export function ChatMessage({
  message,
  isStreaming = false,
  isLastAssistant = false,
  ttsStatus,
  needsPlayTap = false,
  onSpeak,
  onStopSpeaking,
  onRegenerate,
}: ChatMessageProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  if (message.role === 'user') {
    return (
      <div className="mx-auto flex w-full max-w-3xl justify-end px-3 py-2 sm:px-6 sm:py-2.5">
        <div className="flex max-w-[88%] flex-col items-end sm:max-w-[75%]">
          <div className="rounded-2xl rounded-br-md bg-slate-100 px-4 py-3 text-[15px] leading-relaxed text-slate-900 dark:bg-slate-800 dark:text-slate-100 whitespace-pre-wrap break-words">
            {message.content}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 px-1 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
            <span>You</span>
            {message.language && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatLanguageLabel(message.language)}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{formatMessageTime(message.createdAt)}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-3 py-3 sm:px-6">
      <div className="flex items-start gap-3 sm:gap-4">
        <div className="mt-0.5 shrink-0">
          <RaiLogo size={28} />
        </div>

        <div className="min-w-0 flex-1">
          {message.isError ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p className="leading-relaxed">{message.content}</p>
            </div>
          ) : !message.content && isStreaming ? (
            <div className="flex items-center gap-2 py-2 text-sm text-slate-500 dark:text-slate-400">
              <span className="inline-block h-2 w-2 rounded-full bg-teal-600 animate-pulse dark:bg-teal-400" />
              <span>R-AI is thinking…</span>
            </div>
          ) : (
            <div className="min-w-0">
              <MarkdownRenderer content={message.content} />
              {isStreaming && (
                <span
                  className="ml-1 inline-block h-4 w-1.5 translate-y-0.5 bg-teal-600 animate-pulse dark:bg-teal-400"
                  aria-hidden="true"
                />
              )}
            </div>
          )}

          {/* Footer metadata & actions */}
          {!isStreaming && message.content && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                <span className="font-medium text-slate-500 dark:text-slate-400">R-AI</span>
                {message.language && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formatLanguageLabel(message.language)}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>{formatMessageTime(message.createdAt)}</span>
              </div>

              {!message.isError && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={ttsStatus === 'playing' ? onStopSpeaking : () => onSpeak(message)}
                    disabled={ttsStatus === 'loading'}
                    className={`inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg px-3 sm:px-2.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-teal-600 whitespace-nowrap ${
                      ttsStatus === 'playing' || needsPlayTap
                        ? 'bg-teal-50 text-teal-800 dark:bg-teal-950/60 dark:text-teal-300'
                        : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                    }`}
                    aria-label={ttsStatus === 'playing' ? 'Stop voice playback' : 'Listen to reply'}
                  >
                    {ttsStatus === 'loading' ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span>Preparing…</span>
                      </>
                    ) : ttsStatus === 'playing' ? (
                      <>
                        <Square className="h-3 w-3 fill-current" />
                        <span>Stop</span>
                      </>
                    ) : needsPlayTap ? (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Tap to play</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3.5 w-3.5" />
                        <span>Listen</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg px-3 sm:px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
                    aria-label="Copy message"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  {isLastAssistant && onRegenerate && (
                    <button
                      type="button"
                      onClick={onRegenerate}
                      className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg px-3 sm:px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white whitespace-nowrap"
                      aria-label="Regenerate response"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
