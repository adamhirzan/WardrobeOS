import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  Square,
  Send,
  Sparkles,
  CloudSun,
  ExternalLink,
  X,
  Check,
  Loader2,
  AlertCircle,
  MessageSquareQuote,
} from 'lucide-react';
import { StylistRecommendation, WardrobeItem } from '../types';
import { api } from '../lib/api';
import { blobToDataUrl } from '../lib/format';

interface VoiceStylistModalProps {
  open: boolean;
  onClose: () => void;
  items: WardrobeItem[];
  onApplyOutfit: (recommendation: StylistRecommendation) => void;
}

const QUICK_PROMPTS = [
  'Humid outdoor dinner in Singapore',
  'Rainy creative studio day in London',
  'Minimalist art gallery opening',
];

const SUPPORTED_AUDIO_MIMES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
];

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function describeMicError(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
      return 'Microphone permission was denied. Please allow microphone access in your browser site settings, or type your occasion below.';
    }
    if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
      return 'No microphone was detected on this device. Connect a microphone or type your occasion below.';
    }
    if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
      return 'Your microphone is currently in use by another application. Close the other app or type your occasion below.';
    }
    return `Microphone error (${err.name}): ${err.message}. You can type your occasion below.`;
  }
  if (err instanceof Error) {
    return `Microphone access unavailable (${err.message}). You can type your occasion below.`;
  }
  return 'Microphone access failed. You can type your occasion below.';
}

export function VoiceStylistModal({
  open,
  onClose,
  items,
  onApplyOutfit,
}: VoiceStylistModalProps) {
  const [recording, setRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [textQuery, setTextQuery] = useState('');
  const [loadingMode, setLoadingMode] = useState<'voice' | 'text' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<StylistRecommendation | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const recordingStartRef = useRef<number>(0);
  const discardOnStopRef = useRef<boolean>(false);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      discardOnStopRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      cleanupAudioResources();
    } else {
      discardOnStopRef.current = false;
    }
    return () => {
      discardOnStopRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      cleanupAudioResources();
    };
  }, [open]);

  function cleanupAudioResources() {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
      analyserRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setAudioLevel(0);
    setRecording(false);
  }

  function startLevelMeter(stream: MediaStream) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.75;
      source.connect(analyser);

      audioContextRef.current = ctx;
      analyserRef.current = analyser;

      const buffer = new Uint8Array(analyser.fftSize);
      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteTimeDomainData(buffer);
        let sumSquares = 0;
        for (let i = 0; i < buffer.length; i++) {
          const centered = (buffer[i] - 128) / 128;
          sumSquares += centered * centered;
        }
        const rms = Math.sqrt(sumSquares / buffer.length);
        const scaled = Math.min(100, Math.max(4, Math.round(rms * 380)));
        setAudioLevel(scaled);
        rafRef.current = window.requestAnimationFrame(tick);
      };
      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Non-fatal if Web Audio API analyser cannot initialize
    }
  }

  async function startRecording() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError(
        'Microphone recording is not supported in this browser. Please use Chrome, Safari, Edge, or type your occasion below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      discardOnStopRef.current = false;

      const detectedMime =
        SUPPORTED_AUDIO_MIMES.find((type) => MediaRecorder.isTypeSupported(type)) || '';

      const recorder = detectedMime
        ? new MediaRecorder(stream, { mimeType: detectedMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      recorder.onstop = async () => {
        const shouldDiscard = discardOnStopRef.current;
        const durationMs = performance.now() - recordingStartRef.current;
        const recordedMime =
          recorder.mimeType || detectedMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedMime });

        cleanupAudioResources();

        if (shouldDiscard) {
          return;
        }

        if (durationMs < 500 || blob.size === 0) {
          setError(
            'Recording was shorter than 0.5 seconds. Tap the mic, speak your occasion clearly, then tap again to stop.'
          );
          return;
        }

        await submitVoiceBlob(blob, recordedMime);
      };

      mediaRecorderRef.current = recorder;
      recordingStartRef.current = performance.now();
      recorder.start(100);
      setRecording(true);
      setElapsedSec(0);
      startLevelMeter(stream);

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      cleanupAudioResources();
      setError(describeMicError(err));
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupAudioResources();
    }
  }

  async function submitVoiceBlob(blob: Blob, mimeType: string) {
    setLoadingMode('voice');
    setError(null);
    try {
      const audioDataUrl = await blobToDataUrl(blob);
      const { recommendation } = await api.askStylist({
        audioDataUrl,
        mimeType,
      });
      setResult(recommendation);
      onApplyOutfit(recommendation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to consult Gemini Stylist');
    } finally {
      setLoadingMode(null);
    }
  }

  async function submitTextQuery(query: string) {
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoadingMode('text');
    setError(null);
    try {
      const { recommendation } = await api.askStylist({ textQuery: trimmed });
      setResult(recommendation);
      onApplyOutfit(recommendation);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to consult Gemini Stylist');
    } finally {
      setLoadingMode(null);
    }
  }

  if (!open) return null;

  const loading = loadingMode !== null;
  const itemMap = new Map(items.map((it) => [it.id, it]));
  const recommendedItems = (result?.selectedItemIds || [])
    .map((id) => itemMap.get(id))
    .filter((it): it is WardrobeItem => Boolean(it));

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#1A1918]/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-[#E5E0D8] bg-[#FAF8F5] shadow-2xl sm:rounded-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[#E5E0D8] bg-[#FAF8F5]/95 px-5 py-4 backdrop-blur-md">
          <div>
            <p className="text-[10px] font-medium uppercase tracking-[0.2em] text-[#6B655D]">
              Gemini Audio + Google Search Grounding
            </p>
            <h2 className="font-editorial text-2xl font-medium text-[#1A1918]">
              Hands-Free Voice Stylist
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close voice stylist"
            className="rounded-full border border-[#E5E0D8] bg-white p-2 text-[#6B655D] hover:text-[#1A1918]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5 sm:p-6">
          {/* Voice capture control */}
          <div className="rounded-xl border border-[#E5E0D8] bg-white p-5 text-center">
            <div className="flex flex-col items-center gap-3.5">
              {recording ? (
                <button
                  type="button"
                  onClick={stopRecording}
                  aria-label="Stop recording and style outfit"
                  className="relative flex h-20 w-20 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-transform hover:scale-105"
                >
                  <span className="absolute inset-0 animate-ping rounded-full bg-red-500/45" />
                  <Square className="relative h-6 w-6 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={loading}
                  onClick={startRecording}
                  aria-label="Start voice recording"
                  className="flex h-20 w-20 items-center justify-center rounded-full bg-[#1A1918] text-[#FAF8F5] shadow-md transition-transform hover:scale-105 disabled:opacity-50"
                >
                  {loading ? (
                    <Loader2 className="h-7 w-7 animate-spin" />
                  ) : (
                    <Mic className="h-7 w-7" />
                  )}
                </button>
              )}

              {recording ? (
                <div className="w-full max-w-xs space-y-2.5">
                  <div className="flex items-center justify-center gap-2">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-red-600" />
                    <p className="text-sm font-semibold text-red-600">
                      Listening...{' '}
                      <span className="font-tabular">{formatTimer(elapsedSec)}</span>
                    </p>
                  </div>

                  {/* Live Web Audio AnalyserNode level bar */}
                  <div
                    aria-label="Live microphone audio level"
                    className="mx-auto h-2.5 w-full overflow-hidden rounded-full border border-[#E5E0D8] bg-[#FAF8F5]"
                  >
                    <div
                      className="h-full rounded-full bg-red-500 transition-[width] duration-75"
                      style={{ width: `${audioLevel}%` }}
                    />
                  </div>

                  <p className="text-xs font-medium text-[#6B655D]">
                    Tap again to stop &amp; style
                  </p>
                </div>
              ) : loading ? (
                <p className="text-sm font-medium text-[#1A1918]">
                  {loadingMode === 'voice'
                    ? 'Analyzing your voice & checking local weather...'
                    : `Checking live weather & curating from your ${items.length} pieces...`}
                </p>
              ) : (
                <p className="text-sm text-[#6B655D]">
                  Tap microphone and speak an occasion, e.g.{' '}
                  <span className="italic text-[#1A1918]">
                    “Humid outdoor dinner in Singapore”
                  </span>
                </p>
              )}
            </div>

            {/* Text fallback & occasion presets */}
            <div className="mt-5 border-t border-[#E5E0D8] pt-4">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitTextQuery(textQuery);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={textQuery}
                  onChange={(e) => setTextQuery(e.target.value)}
                  placeholder="Or type an occasion & city..."
                  className="flex-1 rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-3.5 py-2 text-sm text-[#1A1918] placeholder:text-[#9A9288] focus:border-[#1A1918] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || recording || !textQuery.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1A1918] px-4 py-2 text-xs font-medium text-[#FAF8F5] hover:bg-[#33312E] disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>Style</span>
                </button>
              </form>

              <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                {QUICK_PROMPTS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    disabled={loading || recording}
                    onClick={() => {
                      setTextQuery(sample);
                      submitTextQuery(sample);
                    }}
                    className="rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-3 py-1 text-[11px] text-[#6B655D] transition-colors hover:border-[#1A1918] hover:text-[#1A1918] disabled:opacity-50"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {error ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#D4A753]/60 bg-[#FDF8EC] p-4 text-sm text-[#7A5617]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>{error}</p>
            </div>
          ) : null}

          {result ? (
            <div className="space-y-4 rounded-xl border border-[#E5E0D8] bg-white p-5">
              {/* Prominent Transcript Block */}
              <div className="flex items-start gap-2.5 rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-3.5 py-2.5">
                <MessageSquareQuote className="mt-0.5 h-4 w-4 shrink-0 text-[#6B655D]" />
                <div className="min-w-0">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#6B655D]">
                    Gemini Heard
                  </p>
                  <p className="text-sm font-medium italic text-[#1A1918]">
                    “{result.transcript}”
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E5E0D8] pb-3.5">
                <div>
                  <h3 className="font-editorial text-2xl font-medium text-[#1A1918]">
                    {result.outfitName}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#E5E0D8] bg-[#F3EFE9] px-3 py-1 text-xs font-medium text-[#1A1918]">
                  <CloudSun className="h-3.5 w-3.5 text-[#3D6B4F]" />
                  <span>{result.weatherSummary}</span>
                </span>
              </div>

              <p className="text-sm leading-relaxed text-[#1A1918]">{result.reasoning}</p>

              {result.stylingTip ? (
                <div className="rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] px-3.5 py-2.5 text-xs text-[#6B655D]">
                  <span className="font-semibold uppercase tracking-wider text-[#1A1918]">
                    Styling Note:{' '}
                  </span>
                  {result.stylingTip}
                </div>
              ) : null}

              <div>
                <p className="mb-2 text-[11px] font-medium uppercase tracking-[0.15em] text-[#6B655D]">
                  Selected From Your Wardrobe ({recommendedItems.length} Pieces)
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {recommendedItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-2.5 rounded-lg border border-[#E5E0D8] bg-[#FAF8F5] p-2"
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="h-12 w-12 shrink-0 rounded border border-[#E5E0D8] bg-[#F5F2EC] object-cover"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[10px] font-medium uppercase tracking-wider text-[#6B655D]">
                          {item.category}
                        </p>
                        <p className="truncate text-xs font-medium text-[#1A1918]">
                          {item.name}
                        </p>
                        <p className="truncate text-[11px] text-[#6B655D]">
                          {item.brand} · {item.size}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {result.sources.length > 0 ? (
                <div className="border-t border-[#E5E0D8] pt-3">
                  <p className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.16em] text-[#6B655D]">
                    Weather Grounding Sources
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {result.sources.map((src) => (
                      <a
                        key={src.uri}
                        href={src.uri}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-[#E5E0D8] bg-[#FAF8F5] px-2.5 py-1 text-[11px] text-[#6B655D] hover:border-[#1A1918] hover:text-[#1A1918]"
                      >
                        <span className="max-w-[200px] truncate">{src.title}</span>
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    onApplyOutfit(result);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#1A1918] px-5 py-2 text-xs font-medium text-[#FAF8F5] hover:bg-[#33312E]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Loaded in Studio — Done</span>
                </button>
              </div>
            </div>
          ) : null}

          {!result && !loading ? (
            <div className="flex items-center justify-center gap-2 text-xs text-[#6B655D]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Strictly recommends pieces you already own.</span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
