import type { StreamQuality } from '@murakebe/shared';
import { Check, ChevronDown, Download, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiError } from '@/lib/api';
import { translateError } from '@/lib/errors';
import {
  apiUrl,
  cancelNativeDownload,
  downloadNative,
  isNative,
  onNativeDownloadProgress,
} from '@/lib/native';
import { cn, formatBytes } from '@/lib/utils';

const FALLBACK_HEIGHTS = [1080, 720, 480, 360];
const AUDIO_BITRATES = [320, 256, 192, 128];

type Phase = 'idle' | 'preparing' | 'downloading' | 'saving' | 'done' | 'error';

type Choice = { kind: 'mp4'; height: number } | { kind: 'mp3'; bitrate: number };

interface DownloadButtonProps {
  id: string;
  qualities: StreamQuality[];
  /** When set, yt-dlp downloads the TikTok/Instagram post instead of YouTube. */
  externalUrl?: string;
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8?.[1]) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {
      return utf8[1];
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1] ?? null;
}

function downloadUrl(id: string, choice: Choice, externalUrl?: string): string {
  const params =
    choice.kind === 'mp3'
      ? `format=mp3&bitrate=${choice.bitrate}`
      : `format=mp4&height=${choice.height}`;

  if (externalUrl) {
    return apiUrl(`/api/download/external?url=${encodeURIComponent(externalUrl)}&${params}`);
  }
  return apiUrl(`/api/download/${encodeURIComponent(id)}?${params}`);
}

export function DownloadButton({ id, qualities, externalUrl }: DownloadButtonProps) {
  const { t } = useTranslation();
  const native = isNative();
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [choice, setChoice] = useState<Choice | null>(null);
  const [received, setReceived] = useState(0);
  const [total, setTotal] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [location, setLocation] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);

  const heights = useMemo(() => {
    const available = qualities
      .map((quality) => quality.height)
      .filter((value) => Number.isFinite(value) && value > 0);
    const unique = [...new Set(available)].sort((a, b) => b - a);
    return unique.length > 0 ? unique : FALLBACK_HEIGHTS;
  }, [qualities]);

  const best: Choice = { kind: 'mp4', height: heights[0] ?? 1080 };
  const selected = choice ?? best;
  const percent = total > 0 ? Math.round((received / total) * 100) : null;
  const active = phase === 'preparing' || phase === 'downloading';

  const label = (value: Choice) =>
    value.kind === 'mp3'
      ? t('download.audioLabel', { bitrate: value.bitrate })
      : t('download.videoLabel', { height: value.height });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  useEffect(() => {
    return () => controllerRef.current?.abort();
  }, []);

  useEffect(() => {
    if (!native) return;
    let handle: { remove: () => Promise<void> } | undefined;
    let mounted = true;

    void onNativeDownloadProgress((progress) => {
      if (progress.id !== id) return;
      if (progress.phase === 'preparing') {
        setPhase('preparing');
        setReceived(0);
        setTotal(0);
      } else if (progress.phase === 'downloading') {
        setPhase('downloading');
        setReceived(progress.received);
        setTotal(progress.total);
      } else {
        setPhase('saving');
      }
    }).then((listener) => {
      if (mounted) handle = listener;
      else void listener.remove();
    });

    return () => {
      mounted = false;
      void handle?.remove();
    };
  }, [id, native]);

  const reset = () => {
    controllerRef.current = null;
    setPhase('idle');
    setReceived(0);
    setTotal(0);
    setMessage(null);
    setLocation(null);
  };

  const cancel = () => {
    runRef.current += 1;
    controllerRef.current?.abort();
    if (native) void cancelNativeDownload().catch(() => undefined);
    reset();
  };

  const start = async (next: Choice) => {
    setOpen(false);
    const run = ++runRef.current;

    if (native && !externalUrl) {
      setChoice(next);
      setPhase('preparing');
      setReceived(0);
      setTotal(0);
      setMessage(null);
      setLocation(null);

      try {
        const result = await downloadNative({
          id,
          kind: next.kind,
          ...(next.kind === 'mp4' ? { height: next.height } : { bitrate: next.bitrate }),
        });
        if (run !== runRef.current) return;
        setPhase('done');
        setMessage(result.filename);
        setLocation(result.location);
      } catch (error) {
        if (run !== runRef.current) return;
        setPhase('error');
        setMessage(translateError(t, error));
      }
      return;
    }

    controllerRef.current?.abort();

    const controller = new AbortController();
    controllerRef.current = controller;
    setChoice(next);
    setPhase('preparing');
    setReceived(0);
    setTotal(0);
    setMessage(null);
    setLocation(null);

    let response: Response;
    try {
      response = await fetch(downloadUrl(id, next, externalUrl), { signal: controller.signal });
    } catch {
      if (controller.signal.aborted) return;
      setPhase('error');
      setMessage(translateError(t, new ApiError('network', 0, 'network')));
      return;
    }

    if (!response.ok) {
      let code = 'download_failed';
      let text = '';
      try {
        const body = (await response.json()) as { error?: unknown; message?: unknown };
        if (typeof body.error === 'string') code = body.error;
        if (typeof body.message === 'string') text = body.message;
      } catch {
        // Keep the generic download message.
      }
      setPhase('error');
      setMessage(translateError(t, new ApiError(text || 'download_failed', response.status, code)));
      return;
    }

    const length = Number(response.headers.get('content-length') ?? 0);
    const expected = Number.isFinite(length) && length > 0 ? length : 0;
    setTotal(expected);
    setPhase('downloading');

    const reader = response.body?.getReader();
    if (!reader) {
      setPhase('error');
      setMessage(t('download.failed'));
      return;
    }

    const chunks: Uint8Array[] = [];
    let receivedBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          receivedBytes += value.byteLength;
          setReceived(receivedBytes);
        }
      }
    } catch {
      if (controller.signal.aborted) return;
      setPhase('error');
      setMessage(t('download.failed'));
      return;
    }

    const fallbackName =
      next.kind === 'mp3' ? `${id}-${next.bitrate}kbps.mp3` : `${id}-${next.height}p.mp4`;
    const filename =
      filenameFromDisposition(response.headers.get('content-disposition')) ?? fallbackName;
    const blob = new Blob(chunks as BlobPart[], {
      type: next.kind === 'mp3' ? 'audio/mpeg' : 'video/mp4',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);

    reset();
  };

  const onMainClick = () => {
    if (active) {
      cancel();
      return;
    }
    void start(selected);
  };

  return (
    <div ref={menuRef} className="relative flex items-stretch">
      <button
        type="button"
        onClick={onMainClick}
        aria-label={
          phase === 'error'
            ? t('download.again')
            : phase === 'done'
              ? t('download.done')
              : phase === 'downloading'
                ? t('download.downloading', { quality: label(selected) })
                : t('download.download')
        }
        className="flex min-w-[92px] items-center justify-center gap-2 rounded-l-full border border-r-0 border-gold/35 px-3.5 py-2 text-[12px] font-medium text-gold-bright transition-colors hover:bg-gold/10 hover:text-fg sm:min-w-0 sm:px-4"
      >
        <Download
          size={14}
          strokeWidth={1.8}
          aria-hidden="true"
          className={cn(active && 'animate-pulse')}
        />
        <span className="whitespace-nowrap">
          {phase === 'preparing'
            ? t('download.preparing', { quality: label(selected) })
            : phase === 'downloading'
              ? `${percent ?? 0}%`
              : phase === 'done'
                ? t('download.doneShort')
                : t('download.download')}
        </span>
        {phase === 'idle' ? (
          <span className="hidden text-[10.5px] text-gold/60 sm:inline">
            {selected.kind === 'mp3' ? 'MP3' : `${selected.height}p`}
          </span>
        ) : null}
      </button>

      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-label={t('download.chooseQuality')}
        aria-haspopup="menu"
        aria-expanded={open}
        className="grid w-8 place-items-center rounded-r-full border border-gold/35 text-gold-bright transition-colors hover:bg-gold/10 hover:text-fg"
      >
        <ChevronDown
          size={14}
          strokeWidth={1.9}
          aria-hidden="true"
          className={cn('transition-transform duration-200', open && 'rotate-180')}
        />
      </button>

      {open ? (
        <div
          role="menu"
          aria-label={t('download.chooseQuality')}
          className="absolute right-0 top-full z-40 mt-2 w-48 overflow-hidden rounded-xl border border-line-strong bg-bg/95 py-1 shadow-[var(--shadow)] backdrop-blur"
        >
          <p className="px-3 py-1.5 text-[9px] font-medium uppercase tracking-[0.2em] text-faint">
            {t('download.videoGroup')}
          </p>
          {heights.map((height, index) => (
            <button
              key={`v-${height}`}
              type="button"
              role="menuitemradio"
              aria-checked={choice?.kind === 'mp4' && choice.height === height}
              onClick={() => void start({ kind: 'mp4', height })}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-[12px] text-muted transition-colors hover:bg-surface/70 hover:text-fg"
            >
              <span>{height}p</span>
              {index === 0 ? (
                <span className="text-[9.5px] uppercase tracking-wide text-gold/65">
                  {t('download.best')}
                </span>
              ) : choice?.kind === 'mp4' && choice.height === height && active ? (
                <Check size={13} strokeWidth={2.2} className="text-gold" aria-hidden="true" />
              ) : null}
            </button>
          ))}

          <div className="my-1 h-px bg-line" />
          <p className="px-3 py-1.5 text-[9px] font-medium uppercase tracking-[0.2em] text-faint">
            {t('download.audioGroup')}
          </p>
          {AUDIO_BITRATES.map((bitrate) => (
            <button
              key={`a-${bitrate}`}
              type="button"
              role="menuitemradio"
              aria-checked={choice?.kind === 'mp3' && choice.bitrate === bitrate}
              onClick={() => void start({ kind: 'mp3', bitrate })}
              className="flex w-full items-center justify-between px-3 py-2 text-left text-[12px] text-muted transition-colors hover:bg-surface/70 hover:text-fg"
            >
              <span>{t('download.bitrate', { bitrate })}</span>
              {choice?.kind === 'mp3' && choice.bitrate === bitrate && active ? (
                <Check size={13} strokeWidth={2.2} className="text-gold" aria-hidden="true" />
              ) : null}
            </button>
          ))}
        </div>
      ) : null}

      {phase !== 'idle' ? (
        <div
          role="status"
          aria-live="polite"
          className="absolute right-0 top-full z-40 mt-2 w-64 rounded-xl border border-line-strong bg-bg/95 p-3 shadow-[var(--shadow)] backdrop-blur"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-fg">
              {phase === 'error'
                ? t('download.failed')
                : phase === 'done'
                  ? t('download.done')
                  : label(selected)}
            </p>
            <button
              type="button"
              onClick={cancel}
              aria-label={t('download.cancel')}
              title={t('download.cancel')}
              className="grid h-5 w-5 place-items-center rounded-full text-faint transition-colors hover:bg-surface hover:text-fg"
            >
              <X size={12} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>

          {phase === 'error' ? (
            <>
              <p className="mt-1.5 text-[10.5px] leading-relaxed text-muted">
                {message ?? t('download.failed')}
              </p>
              <button
                type="button"
                onClick={() => void start(selected)}
                className="mt-2.5 w-full rounded-full border border-gold/35 px-3 py-1.5 text-[11px] font-medium text-gold-bright transition-colors hover:bg-gold/10 hover:text-fg"
              >
                {t('download.again')}
              </button>
            </>
          ) : phase === 'done' ? (
            <>
              <p className="mt-1.5 break-all text-[10.5px] leading-relaxed text-muted">{message}</p>
              {location ? (
                <p className="mt-1 break-all text-[10px] leading-relaxed text-faint">
                  {t('download.savedTo', { location })}
                </p>
              ) : null}
            </>
          ) : (
            <>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-surface-2">
                {phase === 'preparing' || phase === 'saving' || percent == null ? (
                  <div className="animate-progress-indeterminate h-full w-1/3 rounded-full bg-gold/80" />
                ) : (
                  <div
                    className="h-full rounded-full bg-gold transition-[width] duration-200"
                    style={{ width: `${percent}%` }}
                  />
                )}
              </div>
              <p className="mt-1.5 text-[10px] tabular-nums leading-relaxed text-faint">
                {phase === 'preparing'
                  ? t('download.preparing', { quality: label(selected) })
                  : phase === 'saving'
                    ? t('download.converting')
                    : total > 0
                      ? `${t('download.received', {
                          received: formatBytes(received),
                          total: formatBytes(total),
                        })}${percent != null ? ` · ${percent}%` : ''}`
                      : t('download.saving')}
              </p>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
