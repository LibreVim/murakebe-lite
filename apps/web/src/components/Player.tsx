import type { StreamInfo, Video } from '@murakebe/shared';
import type { MediaPlayerClass } from 'dashjs';
import {
  Captions,
  Check,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { MurakebeMark } from '@/components/MurakebeMark';
import { StarLoader } from '@/components/StarLoader';
import { resumePosition, saveProgress } from '@/lib/history';
import { apiUrl } from '@/lib/native';
import { useSettings } from '@/lib/settings';
import { cn, formatClock, isEditableTarget } from '@/lib/utils';

interface PlayerProps {
  video: Video;
  stream: StreamInfo;
}

const HIDE_DELAY_MS = 2600;

export function Player({ video, stream }: PlayerProps) {
  const { t, i18n } = useTranslation();
  const settings = useSettings();

  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const playerRef = useRef<MediaPlayerClass | null>(null);
  const qualityMenuRef = useRef<HTMLDivElement>(null);
  const subtitleMenuRef = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | null>(null);
  const clickTimer = useRef<number | null>(null);
  const seekBarRef = useRef<HTMLDivElement>(null);

  const [attempt, setAttempt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [waiting, setWaiting] = useState(true);
  const [ended, setEnded] = useState(false);
  const [duration, setDuration] = useState(video.durationSeconds ?? 0);
  const [current, setCurrent] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quality, setQuality] = useState<number | 'auto'>(settings.defaultQuality);
  const [qualityMenuOpen, setQualityMenuOpen] = useState(false);
  const [subtitle, setSubtitle] = useState<string | null>(null);
  const [subtitleMenuOpen, setSubtitleMenuOpen] = useState(false);
  const [subtitleFailed, setSubtitleFailed] = useState(false);
  const subtitles = stream.subtitles ?? [];

  const defaultQualityRef = useRef(settings.defaultQuality);
  defaultQualityRef.current = settings.defaultQuality;

  // Read once per video (the page remounts the player with a key).
  const [resumeFrom] = useState(() => resumePosition(video.id));
  const [showResume, setShowResume] = useState(() => resumeFrom != null);
  const resumeTarget = useRef<number | null>(resumeFrom);
  const resumeApplied = useRef(false);

  const currentRef = useRef(0);
  const durationRef = useRef(video.durationSeconds ?? 0);
  currentRef.current = current;
  durationRef.current = duration;
  // Opening a video and leaving again must not wipe a saved resume position.
  const startedRef = useRef(false);

  const progress = duration > 0 ? Math.min(1, current / duration) : 0;
  const bufferedRatio = duration > 0 ? Math.min(1, buffered / duration) : 0;
  const qualities = stream.mode === 'dash' ? (stream.qualities ?? []) : [];
  const activeSubtitle = subtitles.find((track) => track.language === subtitle) ?? null;

  const subtitleName = (track: (typeof subtitles)[number]): string => {
    let label = track.label;
    try {
      label =
        new Intl.DisplayNames([i18n.language], { type: 'language' }).of(track.language) ?? label;
    } catch {
      // Keep the server label.
    }
    return track.automatic ? `${label} · ${t('player.subtitleAuto')}` : label;
  };

  const clearHideTimer = useCallback(() => {
    if (hideTimer.current != null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    clearHideTimer();
    const element = videoRef.current;
    if (element && !element.paused) {
      hideTimer.current = window.setTimeout(() => {
        setControlsVisible(false);
      }, HIDE_DELAY_MS);
    }
  }, [clearHideTimer]);

  // A new stream starts from the preferred quality, when that height exists.
  // biome-ignore lint/correctness/useExhaustiveDependencies: stream identity marks a new video
  useEffect(() => {
    setQuality(defaultQualityRef.current);
  }, [stream]);

  // The resume notice is a hint, not a modal: it steps aside on its own.
  useEffect(() => {
    if (!showResume) return;
    const timer = window.setTimeout(() => setShowResume(false), 8000);
    return () => window.clearTimeout(timer);
  }, [showResume]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt forces a fresh player on reload
  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;

    setError(null);
    setWaiting(true);
    setEnded(false);
    setCurrent(0);
    setBuffered(0);
    resumeApplied.current = false;

    if (stream.mode === 'progressive') {
      element.src = apiUrl(stream.url);
      element.load();
      return () => {
        element.removeAttribute('src');
        element.load();
      };
    }

    let cancelled = false;
    let player: MediaPlayerClass | null = null;

    const applyPreferredQuality = (target: MediaPlayerClass) => {
      const wanted = defaultQualityRef.current;
      if (wanted === 'auto') return;

      const available = (stream.qualities ?? [])
        .filter((option) => option.height <= wanted)
        .sort((a, b) => b.height - a.height);
      const best = available[0];
      if (!best) return;

      target.updateSettings({
        streaming: { abr: { autoSwitchBitrate: { video: false } } },
      });
      try {
        target.setRepresentationForTypeById('video', `v${best.height}`, true);
        setQuality(best.height);
      } catch {
        // The manifest may not be ready yet; adaptive playback continues.
      }
    };

    void import('dashjs')
      .then((module) => {
        if (cancelled) return;
        player = module.MediaPlayer().create();
        playerRef.current = player;

        const compact = window.matchMedia('(max-width: 640px)').matches;
        player.updateSettings({
          streaming: {
            abr: {
              initialBitrate: {
                video: compact ? 500_000 : 1_000_000,
                audio: 128_000,
              },
            },
          },
        });

        player.on('streamInitialized', () => {
          setWaiting(false);
          if (player) applyPreferredQuality(player);
        });

        player.on('error', (event: unknown) => {
          const message =
            event != null &&
            typeof event === 'object' &&
            'error' in event &&
            event.error != null &&
            typeof event.error === 'object' &&
            'message' in event.error &&
            typeof event.error.message === 'string'
              ? event.error.message
              : t('player.errorLoad');
          setError(message);
          setWaiting(false);
        });

        player.initialize(element, apiUrl(stream.manifestUrl), false);
      })
      .catch(() => {
        if (!cancelled) {
          setError(t('player.errorPlayer'));
          setWaiting(false);
        }
      });

    return () => {
      cancelled = true;
      player?.reset();
      playerRef.current = null;
    };
  }, [stream, attempt, t]);

  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;

    const syncDuration = () => {
      if (Number.isFinite(element.duration) && element.duration > 0) {
        setDuration(element.duration);
      }
    };

    const applyResume = () => {
      if (resumeApplied.current) return;
      const target = resumeTarget.current;
      if (target == null) return;
      if (!Number.isFinite(element.duration) || element.duration <= 0) return;
      resumeApplied.current = true;
      const position = Math.min(target, Math.max(0, element.duration - 1));
      element.currentTime = position;
      setCurrent(position);
    };

    const persist = () => {
      if (Number.isFinite(element.duration) && element.duration > 0) {
        saveProgress(video.id, element.currentTime, element.duration);
      }
    };

    let lastSaved = Date.now();

    const syncBuffered = () => {
      const ranges = element.buffered;
      if (ranges.length > 0) {
        setBuffered(ranges.end(ranges.length - 1));
      }
    };

    const onPlay = () => {
      startedRef.current = true;
      setPlaying(true);
      setEnded(false);
      revealControls();
    };
    const onPause = () => {
      setPlaying(false);
      setControlsVisible(true);
      clearHideTimer();
      persist();
    };
    const onTimeUpdate = () => {
      setCurrent(element.currentTime);
      syncBuffered();
      if (!element.paused) {
        const now = Date.now();
        if (now - lastSaved >= 5000) {
          lastSaved = now;
          persist();
        }
      }
    };
    const onWaiting = () => setWaiting(true);
    const onPlaying = () => {
      setWaiting(false);
    };
    const onCanPlay = () => {
      setWaiting(false);
      syncDuration();
      applyResume();
    };
    const onEnded = () => {
      setEnded(true);
      setPlaying(false);
      setControlsVisible(true);
      clearHideTimer();
      // A finished video starts from the top next time.
      if (Number.isFinite(element.duration) && element.duration > 0) {
        saveProgress(video.id, element.duration, element.duration);
      }
      setShowResume(false);
    };
    const onVolume = () => {
      setVolume(element.volume);
      setMuted(element.muted);
    };
    const onError = () => {
      if (stream.mode === 'progressive' && element.error) {
        setError(t('player.errorMedia'));
        setWaiting(false);
      }
    };

    element.addEventListener('loadedmetadata', syncDuration);
    element.addEventListener('loadedmetadata', applyResume);
    element.addEventListener('durationchange', syncDuration);
    element.addEventListener('progress', syncBuffered);
    element.addEventListener('play', onPlay);
    element.addEventListener('pause', onPause);
    element.addEventListener('timeupdate', onTimeUpdate);
    element.addEventListener('waiting', onWaiting);
    element.addEventListener('playing', onPlaying);
    element.addEventListener('canplay', onCanPlay);
    element.addEventListener('ended', onEnded);
    element.addEventListener('volumechange', onVolume);
    element.addEventListener('error', onError);

    return () => {
      element.removeEventListener('loadedmetadata', syncDuration);
      element.removeEventListener('loadedmetadata', applyResume);
      element.removeEventListener('durationchange', syncDuration);
      element.removeEventListener('progress', syncBuffered);
      element.removeEventListener('play', onPlay);
      element.removeEventListener('pause', onPause);
      element.removeEventListener('timeupdate', onTimeUpdate);
      element.removeEventListener('waiting', onWaiting);
      element.removeEventListener('playing', onPlaying);
      element.removeEventListener('canplay', onCanPlay);
      element.removeEventListener('ended', onEnded);
      element.removeEventListener('volumechange', onVolume);
      element.removeEventListener('error', onError);
    };
  }, [clearHideTimer, revealControls, stream.mode, t, video.id]);

  useEffect(() => {
    const onChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  useEffect(() => {
    if (!qualityMenuOpen && !subtitleMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (qualityMenuOpen && !qualityMenuRef.current?.contains(target)) {
        setQualityMenuOpen(false);
      }
      if (subtitleMenuOpen && !subtitleMenuRef.current?.contains(target)) {
        setSubtitleMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [qualityMenuOpen, subtitleMenuOpen]);

  // Native <track> elements need the mode set after React has rendered them.
  useEffect(() => {
    const element = videoRef.current;
    if (!element) return;
    const list = element.textTracks;
    for (let index = 0; index < list.length; index += 1) {
      const track = list[index];
      if (!track) continue;
      track.mode = subtitle != null && track.language === subtitle ? 'showing' : 'disabled';
    }
  }, [subtitle]);

  // A caption track can fail (expired URL, upstream throttling). Say so once
  // instead of leaving the viewer wondering why nothing appears.
  useEffect(() => {
    if (!subtitleFailed) return;
    const timer = window.setTimeout(() => setSubtitleFailed(false), 6000);
    return () => window.clearTimeout(timer);
  }, [subtitleFailed]);

  useEffect(() => {
    return () => {
      clearHideTimer();
      if (clickTimer.current != null) window.clearTimeout(clickTimer.current);
    };
  }, [clearHideTimer]);

  // Leaving the page, backgrounding the app, or switching tabs must not lose
  // the last few seconds before the next periodic save.
  useEffect(() => {
    const save = () => {
      if (!startedRef.current) return;
      if (durationRef.current > 0) {
        saveProgress(video.id, currentRef.current, durationRef.current);
      }
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') save();
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      save();
    };
  }, [video.id]);

  const restart = useCallback(() => {
    const element = videoRef.current;
    resumeTarget.current = null;
    resumeApplied.current = true;
    if (element) element.currentTime = 0;
    setCurrent(0);
    setEnded(false);
    setShowResume(false);
    saveProgress(video.id, 0, duration > 0 ? duration : null);
  }, [duration, video.id]);

  const togglePlay = useCallback(() => {
    const element = videoRef.current;
    if (!element) return;

    if (element.paused || element.ended) {
      if (element.ended || (duration > 0 && element.currentTime >= duration - 0.25)) {
        element.currentTime = 0;
      }
      void element.play().catch(() => {
        setError(t('player.errorBlocked'));
      });
    } else {
      element.pause();
    }
  }, [duration, t]);

  const applyQuality = useCallback(
    (value: number | 'auto') => {
      setQuality(value);
      setQualityMenuOpen(false);
      revealControls();

      const player = playerRef.current;
      if (!player) return;

      player.updateSettings({
        streaming: { abr: { autoSwitchBitrate: { video: value === 'auto' } } },
      });

      if (value !== 'auto') {
        try {
          player.setRepresentationForTypeById('video', `v${value}`, true);
        } catch {
          // The player may not have initialized the stream yet; auto continues.
        }
      }
    },
    [revealControls],
  );

  const seekTo = useCallback(
    (seconds: number) => {
      const element = videoRef.current;
      if (!element || duration <= 0) return;
      const next = Math.min(Math.max(seconds, 0), duration);
      element.currentTime = next;
      setCurrent(next);
    },
    [duration],
  );

  const ratioFromClientX = (clientX: number): number => {
    const bar = seekBarRef.current;
    if (!bar) return 0;
    const rect = bar.getBoundingClientRect();
    if (rect.width === 0) return 0;
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  };

  const seekFromClientX = (clientX: number) => {
    if (duration <= 0) return;
    seekTo(ratioFromClientX(clientX) * duration);
  };

  const onSeekPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    seekFromClientX(event.clientX);
  };

  const onSeekPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    seekFromClientX(event.clientX);
  };

  const endSeek = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setDragging(false);
  };

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await container.requestFullscreen();
      }
    } catch {
      // Fullscreen can be rejected (for example on some iOS browsers).
    }
  }, []);

  const onSurfaceClick = () => {
    if (clickTimer.current != null) {
      window.clearTimeout(clickTimer.current);
      clickTimer.current = null;
      void toggleFullscreen();
      return;
    }
    clickTimer.current = window.setTimeout(() => {
      clickTimer.current = null;
      togglePlay();
    }, 220);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (isEditableTarget(event.target)) return;

    switch (event.key) {
      case ' ':
      case 'k':
      case 'K':
        event.preventDefault();
        togglePlay();
        break;
      case 'ArrowLeft':
        event.preventDefault();
        seekTo(current - 5);
        break;
      case 'ArrowRight':
        event.preventDefault();
        seekTo(current + 5);
        break;
      case 'm':
      case 'M': {
        event.preventDefault();
        const element = videoRef.current;
        if (element) element.muted = !element.muted;
        break;
      }
      case 'f':
      case 'F':
        event.preventDefault();
        void toggleFullscreen();
        break;
      default:
        break;
    }
    revealControls();
  };

  const volumeLabel = useMemo(() => {
    if (muted || volume === 0) return t('player.unmute');
    return t('player.mute');
  }, [muted, volume, t]);

  const playLabel = ended ? t('player.replay') : t('player.play');

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label={t('player.region')}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: the player captures keyboard shortcuts
      tabIndex={0}
      onKeyDown={onKeyDown}
      onPointerMove={revealControls}
      onPointerDown={revealControls}
      className={cn(
        'group/player relative isolate aspect-video w-full overflow-hidden rounded-[14px] border border-gold/25 bg-black shadow-[var(--shadow)]',
        'outline-none focus-visible:border-gold/60',
      )}
    >
      {/* biome-ignore lint/a11y/useMediaCaption: videos are watched without captions */}
      <video
        ref={videoRef}
        poster={video.thumbnail ?? undefined}
        playsInline
        preload="metadata"
        aria-label={video.title}
        className="h-full w-full bg-black object-contain"
        onClick={onSurfaceClick}
        onDoubleClick={(event) => {
          event.preventDefault();
          void toggleFullscreen();
        }}
      >
        {activeSubtitle ? (
          <track
            key={activeSubtitle.language}
            kind="subtitles"
            srcLang={activeSubtitle.language}
            label={subtitleName(activeSubtitle)}
            src={apiUrl(activeSubtitle.url)}
            default
            onError={() => setSubtitleFailed(true)}
          />
        ) : null}
      </video>

      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <span className="absolute left-2.5 top-2.5 h-3.5 w-3.5 border-l border-t border-gold/45" />
        <span className="absolute right-2.5 top-2.5 h-3.5 w-3.5 border-r border-t border-gold/45" />
        <span className="absolute bottom-2.5 left-2.5 h-3.5 w-3.5 border-b border-l border-gold/45" />
        <span className="absolute bottom-2.5 right-2.5 h-3.5 w-3.5 border-b border-r border-gold/45" />
      </div>

      {waiting && !error ? (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center bg-black/25">
          <StarLoader size={34} />
        </div>
      ) : null}

      {!playing && !waiting && !error ? (
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playLabel}
          className="group/play absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-200 hover:scale-105 focus-visible:scale-105"
        >
          <MurakebeMark
            size={78}
            className="drop-shadow-[0_12px_44px_rgb(0_0_0/0.65)] transition-[filter] duration-300 group-hover/play:drop-shadow-[0_0_36px_rgb(201_164_92/0.35)] sm:h-[86px] sm:w-[86px]"
          />
        </button>
      ) : null}

      {showResume && !error ? (
        <div className="absolute left-2.5 top-2.5 z-20 flex max-w-[calc(100%-1.25rem)] items-center gap-2 rounded-full border border-gold/30 bg-black/70 px-3 py-1.5 text-[11px] text-white/85 backdrop-blur sm:left-3.5 sm:top-3.5">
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

      {subtitleFailed ? (
        <div
          role="status"
          className="absolute bottom-16 right-2.5 z-20 max-w-[min(80%,320px)] rounded-lg border border-white/15 bg-black/85 px-3 py-1.5 text-[11px] leading-snug text-white/75 backdrop-blur sm:bottom-20 sm:right-3.5"
        >
          {t('player.subtitleError')}
        </div>
      ) : null}

      {error ? (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center">
          <MurakebeMark size={40} variant="compact" />
          <p className="font-serif text-[24px] leading-tight text-[#f2ead9]">
            {t('player.errorTitle')}
          </p>
          <p className="max-w-md text-[12.5px] leading-relaxed text-white/55">{error}</p>
          <button
            type="button"
            onClick={() => {
              setError(null);
              setAttempt((value) => value + 1);
            }}
            className="mt-2 rounded-full border border-gold/40 px-4 py-2 text-[12px] font-medium text-[#e0bf7a] transition-colors hover:bg-gold/10 hover:text-white"
          >
            {t('player.errorReload')}
          </button>
        </div>
      ) : null}

      <div
        className={cn(
          'absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/90 via-black/55 to-transparent px-2.5 pb-2 pt-12 transition-opacity duration-300 sm:px-4 sm:pb-3 sm:pt-16',
          controlsVisible || !playing || qualityMenuOpen || subtitleMenuOpen
            ? 'opacity-100'
            : 'pointer-events-none opacity-0',
        )}
      >
        <div
          ref={seekBarRef}
          role="slider"
          tabIndex={0}
          aria-label={t('player.seek')}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(current)}
          aria-valuetext={t('player.seekValue', {
            current: formatClock(current),
            total: formatClock(duration),
          })}
          onPointerDown={onSeekPointerDown}
          onPointerMove={onSeekPointerMove}
          onPointerUp={endSeek}
          onPointerCancel={endSeek}
          onKeyDown={(event) => {
            if (event.key === 'ArrowLeft') {
              event.preventDefault();
              seekTo(current - 5);
            } else if (event.key === 'ArrowRight') {
              event.preventDefault();
              seekTo(current + 5);
            } else if (event.key === 'Home') {
              event.preventDefault();
              seekTo(0);
            } else if (event.key === 'End') {
              event.preventDefault();
              seekTo(duration);
            }
          }}
          className="group/seek relative flex h-4 w-full cursor-pointer touch-none items-center"
        >
          <div className="relative h-[3px] w-full overflow-visible rounded-full bg-white/20">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-white/30"
              style={{ width: `${bufferedRatio * 100}%` }}
            />
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gold"
              style={{ width: `${progress * 100}%` }}
            />
            <div
              className={cn(
                'absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold shadow-[0_0_0_3px_rgb(0_0_0/0.25)] transition-opacity',
                dragging ? 'opacity-100' : 'opacity-0 group-hover/seek:opacity-100',
              )}
              style={{ left: `${progress * 100}%` }}
            />
          </div>
        </div>

        <div className="mt-1.5 flex items-center gap-1.5 text-white sm:gap-2.5">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? t('player.pause') : playLabel}
            className="grid h-8 w-8 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          >
            {playing ? (
              <Pause size={17} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={17} fill="currentColor" className="ml-0.5" aria-hidden="true" />
            )}
          </button>

          <span className="select-none text-[11px] tabular-nums tracking-wide text-white/75">
            {formatClock(current)} <span className="mx-0.5 text-white/35">/</span>{' '}
            {formatClock(duration)}
          </span>

          <div className="ml-auto flex items-center gap-1 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                const element = videoRef.current;
                if (element) element.muted = !element.muted;
              }}
              aria-label={volumeLabel}
              className="grid h-8 w-8 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            >
              {muted || volume === 0 ? (
                <VolumeX size={17} aria-hidden="true" />
              ) : (
                <Volume2 size={17} aria-hidden="true" />
              )}
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              aria-label={t('player.volume')}
              onChange={(event) => {
                const element = videoRef.current;
                if (!element) return;
                const value = Number(event.target.value);
                element.volume = value;
                element.muted = value === 0;
              }}
              className="volume-range hidden w-20 cursor-pointer sm:block"
            />

            {subtitles.length > 0 ? (
              <div ref={subtitleMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setSubtitleMenuOpen((value) => !value);
                    setQualityMenuOpen(false);
                    revealControls();
                  }}
                  aria-label={t('player.subtitles')}
                  aria-haspopup="menu"
                  aria-expanded={subtitleMenuOpen}
                  className={cn(
                    'flex h-8 items-center gap-1 rounded-full px-2 text-[11px] font-medium tabular-nums transition-colors hover:bg-white/10 hover:text-white',
                    subtitle ? 'text-gold-bright' : 'text-white/85',
                  )}
                >
                  <Captions size={16} strokeWidth={1.8} aria-hidden="true" />
                </button>

                {subtitleMenuOpen ? (
                  <div
                    role="menu"
                    aria-label={t('player.subtitles')}
                    className="absolute bottom-full right-0 z-40 mb-2 max-h-[min(60vh,320px)] w-48 overflow-y-auto rounded-xl border border-white/15 bg-black/95 py-1 shadow-[0_12px_40px_rgb(0_0_0/0.6)] backdrop-blur"
                  >
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={subtitle == null}
                      onClick={() => {
                        setSubtitle(null);
                        setSubtitleFailed(false);
                        setSubtitleMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-[12px] text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      {t('player.subtitlesOff')}
                      {subtitle == null ? (
                        <Check
                          size={13}
                          strokeWidth={2.2}
                          className="text-gold"
                          aria-hidden="true"
                        />
                      ) : null}
                    </button>

                    {subtitles.map((track) => (
                      <button
                        key={track.language}
                        type="button"
                        role="menuitemradio"
                        aria-checked={subtitle === track.language}
                        onClick={() => {
                          setSubtitle(track.language);
                          setSubtitleFailed(false);
                          setSubtitleMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] text-white/80 transition-colors hover:bg-white/10 hover:text-white"
                      >
                        <span className="truncate">{subtitleName(track)}</span>
                        {subtitle === track.language ? (
                          <Check
                            size={13}
                            strokeWidth={2.2}
                            className="shrink-0 text-gold"
                            aria-hidden="true"
                          />
                        ) : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            {qualities.length > 0 ? (
              <div ref={qualityMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setQualityMenuOpen((value) => !value);
                    setSubtitleMenuOpen(false);
                    revealControls();
                  }}
                  aria-label={t('player.quality')}
                  aria-haspopup="menu"
                  aria-expanded={qualityMenuOpen}
                  className="flex h-8 items-center gap-1 rounded-full px-2 text-[11px] font-medium tabular-nums text-white/85 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <SlidersHorizontal size={14} strokeWidth={1.9} aria-hidden="true" />
                  <span>{quality === 'auto' ? t('player.auto') : `${quality}p`}</span>
                </button>

                {qualityMenuOpen ? (
                  <div
                    role="menu"
                    aria-label={t('player.quality')}
                    className="absolute bottom-full right-0 z-40 mb-2 w-32 overflow-hidden rounded-xl border border-white/15 bg-black/95 py-1 shadow-[0_12px_40px_rgb(0_0_0/0.6)] backdrop-blur"
                  >
                    {[
                      { label: t('player.auto'), value: 'auto' as const },
                      ...qualities.map((option) => ({
                        label: `${option.height}p`,
                        value: option.height as number,
                      })),
                    ].map((option) => (
                      <button
                        key={String(option.value)}
                        type="button"
                        role="menuitemradio"
                        aria-checked={quality === option.value}
                        onClick={() => applyQuality(option.value)}
                        className={cn(
                          'flex w-full items-center justify-between px-3 py-2 text-left text-[12px] transition-colors hover:bg-white/10',
                          quality === option.value ? 'text-gold-bright' : 'text-white/80',
                        )}
                      >
                        <span>{option.label}</span>
                        {quality === option.value ? (
                          <Check size={13} strokeWidth={2.2} aria-hidden="true" />
                        ) : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-label={fullscreen ? t('player.exitFullscreen') : t('player.fullscreen')}
              className="grid h-8 w-8 place-items-center rounded-full text-white/85 transition-colors hover:bg-white/10 hover:text-white"
            >
              {fullscreen ? (
                <Minimize size={17} aria-hidden="true" />
              ) : (
                <Maximize size={17} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
