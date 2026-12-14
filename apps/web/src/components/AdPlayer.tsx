import type { Video } from '@murakebe/shared';
import { RotateCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { StarLoader } from '@/components/StarLoader';
import { resumePosition, saveProgress } from '@/lib/history';
import { formatClock } from '@/lib/utils';

interface YouTubePlayer {
  destroy: () => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
}

interface YouTubeEvent {
  data: number;
  target: YouTubePlayer;
}

interface YouTubeNamespace {
  Player: new (
    element: HTMLElement,
    options: {
      videoId: string;
      width?: string | number;
      height?: string | number;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YouTubePlayer }) => void;
        onStateChange?: (event: YouTubeEvent) => void;
        onError?: (event: YouTubeEvent) => void;
      };
    },
  ) => YouTubePlayer;
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

const API_SRC = 'https://www.youtube.com/iframe_api';
const INIT_TIMEOUT_MS = 10_000;
const PLAYING = 1;
const ENDED = 0;

let apiPromise: Promise<YouTubeNamespace> | null = null;

/** Loads YouTube's IFrame Player API at most once per page. */
function loadYouTubeApi(): Promise<YouTubeNamespace> {
  if (typeof window === 'undefined') return Promise.reject(new Error('no window'));
  if (window.YT?.Player) return Promise.resolve(window.YT);

  apiPromise ??= new Promise<YouTubeNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      if (window.YT?.Player) resolve(window.YT);
      else reject(new Error('IFrame API did not initialize'));
    };

    const script = document.createElement('script');
    script.src = API_SRC;
    script.async = true;
    script.onerror = () => reject(new Error('IFrame API could not be loaded'));
    document.head.appendChild(script);
  });

  // Let a later video retry after a transient network failure.
  return apiPromise.catch((error: unknown) => {
    apiPromise = null;
    throw error;
  });
}

interface AdPlayerProps {
  video: Video;
  /** Called once when the embed cannot play; the page switches to clean mode. */
  onFallback: () => void;
}

/**
 * The ad-supported path: YouTube's own embedded player, with no custom quality,
 * subtitle or download controls around it. Anything unexpected — a blocked
 * embed, a removed video, a script that never loads — hands control back to the
 * clean player instead of leaving a black rectangle.
 */
export function AdPlayer({ video, onFallback }: AdPlayerProps) {
  const { t } = useTranslation();
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const startedRef = useRef(false);
  const readyRef = useRef(false);
  const fallbackRef = useRef(false);
  const onFallbackRef = useRef(onFallback);
  onFallbackRef.current = onFallback;

  const [ready, setReady] = useState(false);
  const [resumeFrom] = useState(() => resumePosition(video.id));
  const [showResume, setShowResume] = useState(() => resumeFrom != null);

  const fail = useCallback(() => {
    if (fallbackRef.current) return;
    fallbackRef.current = true;
    onFallbackRef.current();
  }, []);

  useEffect(() => {
    if (!showResume) return;
    const timer = window.setTimeout(() => setShowResume(false), 8000);
    return () => window.clearTimeout(timer);
  }, [showResume]);

  useEffect(() => {
    let cancelled = false;
    let initTimer: number | null = null;
    let saveTimer: number | null = null;

    const persist = () => {
      const player = playerRef.current;
      if (!player || !startedRef.current) return;
      const duration = player.getDuration();
      if (Number.isFinite(duration) && duration > 0) {
        saveProgress(video.id, player.getCurrentTime(), duration);
      }
    };

    initTimer = window.setTimeout(() => {
      if (!cancelled && !readyRef.current) fail();
    }, INIT_TIMEOUT_MS);

    void loadYouTubeApi()
      .then((YT) => {
        if (cancelled || !hostRef.current) return;

        playerRef.current = new YT.Player(hostRef.current, {
          videoId: video.id,
          width: '100%',
          height: '100%',
          host: 'https://www.youtube-nocookie.com',
          playerVars: {
            autoplay: 1,
            rel: 0,
            playsinline: 1,
            modestbranding: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              if (cancelled) return;
              if (initTimer != null) window.clearTimeout(initTimer);
              const frame = hostRef.current?.querySelector('iframe');
              if (frame) {
                frame.style.width = '100%';
                frame.style.height = '100%';
                frame.style.border = '0';
              }
              if (resumeFrom != null) {
                event.target.seekTo(resumeFrom, true);
              }
              readyRef.current = true;
              setReady(true);
              saveTimer = window.setInterval(persist, 5000);
            },
            onStateChange: (event) => {
              if (event.data === PLAYING) startedRef.current = true;
              if (event.data === ENDED) persist();
            },
            onError: () => {
              if (!cancelled) fail();
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) fail();
      });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') persist();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      if (initTimer != null) window.clearTimeout(initTimer);
      if (saveTimer != null) window.clearInterval(saveTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      persist();
      playerRef.current?.destroy();
      playerRef.current = null;
    };
  }, [video.id, resumeFrom, fail]);

  const restart = () => {
    playerRef.current?.seekTo(0, true);
    startedRef.current = true;
    setShowResume(false);
    saveProgress(video.id, 0, video.durationSeconds);
  };

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-[14px] border border-gold/25 bg-black">
      <div ref={hostRef} className="absolute inset-0 h-full w-full" />

      {!ready ? (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/70">
          <StarLoader label={t('watch.preparing')} size={30} />
        </div>
      ) : null}

      {showResume && ready ? (
        <div className="absolute left-2.5 top-2.5 z-10 flex max-w-[calc(100%-1.25rem)] items-center gap-2 rounded-full border border-gold/30 bg-black/70 px-3 py-1.5 text-[11px] text-white/85 backdrop-blur sm:left-3.5 sm:top-3.5">
          <RotateCcw size={12} className="shrink-0 text-gold-bright" aria-hidden="true" />
          <span className="truncate">
            {t('player.resumeNotice', { time: formatClock(resumeFrom ?? 0) })}
          </span>
          <button
            type="button"
            onClick={restart}
            className="shrink-0 rounded-full bg-white/10 px-2 py-0.5 text-[10.5px] font-medium text-gold-bright transition-colors hover:bg-white/20"
          >
            {t('player.restart')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
