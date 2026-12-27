import { ArrowUp, Check, ImagePlus, Loader2, Mic, Square, X } from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';

const API_BASE = 'https://r-ai-7pnx.onrender.com';

export interface SelectedImage {
  base64: string;
  mimeType: string;
  preview: string;
}

interface ComposerProps {
  input: string;
  onChangeInput: (val: string) => void;
  onSend: (textOverride?: string, image?: SelectedImage | null) => void;
  onStopStreaming: () => void;
  onUnlockAudio: () => void;
  isStreaming: boolean;
  onVoiceError: (message: string) => void;
  liveMode: boolean;
  autoListenTrigger: number;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}
interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function formatSeconds(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function Composer({
  input,
  onChangeInput,
  onSend,
  onStopStreaming,
  onUnlockAudio,
  isStreaming,
  onVoiceError,
  liveMode,
  autoListenTrigger,
}: ComposerProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const timerRef = useRef<number | null>(null);
  const shouldTranscribeRef = useRef(true);
  const speechTranscriptRef = useRef('');

  // Silence detection refs for Gemini Live-style auto-stop
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const hasSpokenRef = useRef(false);
  const lastSoundTimeRef = useRef(0);

  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [selectedImage, setSelectedImage] = useState<SelectedImage | null>(null);

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [input]);

  const stopSilenceDetector = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    hasSpokenRef.current = false;
  };

  const stopTracks = () => {
    stopSilenceDetector();
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  // Cleanup mic stream on unmount
  useEffect(() => {
    return () => {
      stopTracks();
      recognitionRef.current?.abort();
    };
  }, []);

  const handleImageSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      onVoiceError('Please select a valid image file (JPG, PNG, etc.).');
      return;
    }

    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      if (!result) return;
      const base64Data = result.includes(',') ? result.split(',')[1] : result;
      setSelectedImage({
        base64: base64Data,
        mimeType: file.type,
        preview: result,
      });
    };
    reader.readAsDataURL(file);

    // Same photo dubara select kar sake isliye reset
    e.target.value = '';
  };

  const clearSelectedImage = () => {
    setSelectedImage(null);
  };

  const handleSendClick = () => {
    if (isStreaming || isTranscribing) return;
    if (!input.trim() && !selectedImage) return;

    onUnlockAudio();
    const textToSend = input.trim() || (selectedImage ? 'Is image mein kya hai? Detail mein batayein.' : '');
    onSend(textToSend, selectedImage);
    setSelectedImage(null);
  };

  const transcribeBlob = async (blob: Blob, mimeType: string, hadExistingText: boolean) => {
    setIsTranscribing(true);
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          resolve(result);
        };
        reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
        reader.readAsDataURL(blob);
      });

      const response = await fetch(`${API_BASE}/api/transcribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64,
          mimeType: mimeType || blob.type || 'audio/webm',
        }),
      });

      const data = (await response.json()) as { text?: string; error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Could not transcribe voice recording.');
      }

      const transcript = (data.text || '').trim();
      if (!transcript) {
        if (!liveMode) {
          onVoiceError('No speech was detected. Please speak clearly close to your microphone.');
        }
        return;
      }

      if (!hadExistingText || liveMode) {
        onSend(transcript, selectedImage);
        setSelectedImage(null);
      } else {
        const combined = `${input.trim()} ${transcript}`.trim();
        onChangeInput(combined);
        textareaRef.current?.focus();
      }
    } catch (err) {
      onVoiceError(err instanceof Error ? err.message : 'Voice transcription failed.');
    } finally {
      setIsTranscribing(false);
    }
  };

  const finishRecording = () => {
    onUnlockAudio();
    shouldTranscribeRef.current = true;
    stopSilenceDetector();
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  };

  const startSilenceDetector = (stream: MediaStream) => {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      audioCtxRef.current = ctx;
      hasSpokenRef.current = false;
      lastSoundTimeRef.current = Date.now();

      const checkVolume = () => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') {
          return;
        }
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          sum += data[i];
        }
        const avg = sum / data.length;

        if (avg > 18) {
          hasSpokenRef.current = true;
          lastSoundTimeRef.current = Date.now();
        } else if (hasSpokenRef.current && Date.now() - lastSoundTimeRef.current > 1500) {
          finishRecording();
          return;
        }

        rafRef.current = requestAnimationFrame(checkVolume);
      };

      rafRef.current = requestAnimationFrame(checkVolume);
    } catch {
      // Ignore if AudioContext is blocked
    }
  };

  const startFallbackSpeechRecognition = (hadExistingText: boolean) => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechRec) {
      onVoiceError('Voice input requires microphone access on a modern browser (Chrome, Edge, or Safari).');
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'hi-IN';
    rec.interimResults = true;
    rec.continuous = !liveMode;
    speechTranscriptRef.current = '';
    shouldTranscribeRef.current = true;

    rec.onresult = (event) => {
      let text = '';
      for (let i = 0; i < event.results.length; i += 1) {
        text += event.results[i][0]?.transcript || '';
      }
      speechTranscriptRef.current = text.trim();
    };

    rec.onerror = (ev) => {
      stopTracks();
      setIsRecording(false);
      setElapsedSec(0);
      if (ev.error === 'not-allowed') {
        onVoiceError('Microphone access was denied. Please allow microphone permission in your browser settings.');
      } else if (ev.error !== 'aborted' && !liveMode) {
        onVoiceError('Voice recognition could not hear anything. Please try again.');
      }
    };

    rec.onend = () => {
      stopTracks();
      setIsRecording(false);
      setElapsedSec(0);
      const finalText = speechTranscriptRef.current.trim();
      if (!shouldTranscribeRef.current || !finalText) return;
      if (!hadExistingText || liveMode) {
        onSend(finalText, selectedImage);
        setSelectedImage(null);
      } else {
        onChangeInput(`${input.trim()} ${finalText}`.trim());
      }
    };

    recognitionRef.current = rec;
    rec.start();
    setIsRecording(true);
    setElapsedSec(0);
    timerRef.current = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
  };

  const startRecording = async () => {
    if (isRecording || isTranscribing || isStreaming) return;
    onUnlockAudio();

    const hadExistingText = input.trim().length > 0;

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      startFallbackSpeechRecognition(hadExistingText);
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      }
      streamRef.current = stream;

      const mimeType = getSupportedMimeType();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

      chunksRef.current = [];
      shouldTranscribeRef.current = true;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = () => {
        stopTracks();
        setIsRecording(false);
        setElapsedSec(0);

        if (!shouldTranscribeRef.current) {
          chunksRef.current = [];
          return;
        }

        const finalMime = recorder.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: finalMime });
        chunksRef.current = [];

        if (blob.size < 350) {
          if (!liveMode) {
            onVoiceError('Recording was too short. Please try again.');
          }
          return;
        }
        void transcribeBlob(blob, finalMime, hadExistingText);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setElapsedSec(0);

      if (liveMode) {
        startSilenceDetector(stream);
      }

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => {
          if (prev >= 119) {
            finishRecording();
            return prev;
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      stopTracks();
      setIsRecording(false);
      if (err instanceof DOMException && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        onVoiceError('Microphone permission was denied. Please allow microphone access in your browser.');
      } else {
        onVoiceError('Could not access your microphone on this device.');
      }
    }
  };

  // Auto-start listening when liveMode triggers it
  useEffect(() => {
    if (liveMode && autoListenTrigger > 0 && !isRecording && !isTranscribing && !isStreaming) {
      const t = window.setTimeout(() => {
        void startRecording();
      }, 300);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [liveMode, autoListenTrigger]);

  const cancelRecording = () => {
    shouldTranscribeRef.current = false;
    stopSilenceDetector();
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      stopTracks();
      setIsRecording(false);
      setElapsedSec(0);
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendClick();
    }
  };

  const canSend = (input.trim().length > 0 || Boolean(selectedImage)) && !isStreaming && !isTranscribing;

  return (
    <div className="shrink-0 bg-gradient-to-t from-white via-white to-white/80 px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:from-slate-950 dark:via-slate-950 dark:to-slate-950/80 sm:px-6 sm:pb-5">
      <div className="mx-auto max-w-3xl">
        {/* Hidden file input for gallery/camera */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleImageSelect}
          className="hidden"
        />

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm transition-colors focus-within:border-teal-600/70 dark:border-slate-800 dark:bg-slate-900 dark:focus-within:border-teal-500/70">
          {/* Selected image preview */}
          {selectedImage && !isRecording && !isTranscribing && (
            <div className="flex items-center gap-2 px-3 pt-2.5">
              <div className="relative inline-block">
                <img
                  src={selectedImage.preview}
                  alt="Selected preview"
                  className="h-16 w-16 rounded-xl border border-slate-200 object-cover dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={clearSelectedImage}
                  className="absolute -top-1.5 -right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-white shadow hover:bg-red-600 dark:bg-slate-100 dark:text-slate-900"
                  aria-label="Remove image"
                  title="Remove image"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          {isRecording ? (
            <div className="flex min-h-[60px] items-center justify-between gap-2 px-2.5 py-2 sm:gap-3 sm:px-3">
              <button
                type="button"
                onClick={cancelRecording}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                aria-label="Cancel voice recording"
              >
                <X className="h-5 w-5" />
              </button>

              <div className="flex min-w-0 flex-1 items-center justify-center gap-2.5 sm:gap-3">
                <div className="flex h-6 shrink-0 items-center gap-1" aria-hidden="true">
                  <span className="h-5 w-1 rounded-full bg-teal-600 animate-rai-wave dark:bg-teal-400" />
                  <span
                    className="h-6 w-1 rounded-full bg-teal-600 animate-rai-wave dark:bg-teal-400"
                    style={{ animationDelay: '0.15s' }}
                  />
                  <span
                    className="h-4 w-1 rounded-full bg-teal-600 animate-rai-wave dark:bg-teal-400"
                    style={{ animationDelay: '0.3s' }}
                  />
                  <span
                    className="h-6 w-1 rounded-full bg-teal-600 animate-rai-wave dark:bg-teal-400"
                    style={{ animationDelay: '0.45s' }}
                  />
                </div>
                <span className="truncate text-sm font-medium text-slate-700 dark:text-slate-200">
                  {liveMode ? 'Live listening…' : 'Listening…'}
                </span>
                <span className="shrink-0 font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {formatSeconds(elapsedSec)}
                </span>
              </div>

              <button
                type="button"
                onClick={finishRecording}
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 text-sm font-medium text-white transition-colors hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 whitespace-nowrap shrink-0"
                aria-label="Finish recording and send"
              >
                <Check className="h-4 w-4" />
                <span>Send</span>
              </button>
            </div>
          ) : isTranscribing ? (
            <div className="flex min-h-[60px] items-center justify-center gap-2.5 px-4 py-3 text-sm font-medium text-slate-600 dark:text-slate-300">
              <Loader2 className="h-4 w-4 animate-spin text-teal-600 dark:text-teal-400" />
              <span>Transcribing your voice…</span>
            </div>
          ) : (
            <div className="flex items-end gap-1.5 p-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isStreaming}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-teal-700 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-teal-400"
                aria-label="Upload photo"
                title="Upload photo"
              >
                <ImagePlus className="h-5 w-5" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={input}
                onChange={(e) => onChangeInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask NEXAI in English, हिन्दी, or Hinglish…"
                aria-label="Message NEXAI"
                className="max-h-[168px] min-h-[44px] flex-1 resize-none bg-transparent px-1.5 py-2.5 text-[16px] sm:text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
              />

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  disabled={isStreaming}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-teal-700 disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-teal-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-teal-400"
                  aria-label="Speak in Hindi or English"
                  title="Voice input (Hindi, English & Hinglish)"
                >
                  <Mic className="h-5 w-5" />
                </button>

                {isStreaming ? (
                  <button
                    type="button"
                    onClick={onStopStreaming}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-slate-900 text-white transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-teal-600 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-white"
                    aria-label="Stop generating"
                    title="Stop generating"
                  >
                    <Square className="h-4 w-4 fill-current" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSendClick}
                    disabled={!canSend}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl bg-teal-700 text-white transition-colors hover:bg-teal-800 active:scale-[0.97] disabled:bg-slate-200 disabled:text-slate-400 focus-visible:outline-2 focus-visible:outline-teal-600 dark:bg-teal-600 dark:hover:bg-teal-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-600"
                    aria-label="Send message"
                    title="Send message"
                  >
                    <ArrowUp className="h-5 w-5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <p className="mt-2 hidden text-center text-xs text-slate-400 dark:text-slate-500 sm:block">
          NEXAI automatically detects English, हिन्दी, and Hinglish · Chat history is saved in your browser
        </p>
      </div>
    </div>
  );
}