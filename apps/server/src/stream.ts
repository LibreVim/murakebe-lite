import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import type { StreamInfo } from '@murakebe/shared';
import { LRUCache } from 'lru-cache';

const execFileAsync = promisify(execFile);

const YTDLP = process.env.YTDLP_PATH ?? 'yt-dlp';
const YTDLP_TIMEOUT_MS = 90_000;
const CACHE_TTL_MS = 45 * 60 * 1000;

export class StreamUnavailableError extends Error {
  statusCode: number;
  /** Stable code the web app can translate instead of showing English text. */
  code: string;

  constructor(message: string, statusCode = 422, code = 'stream_unavailable') {
    super(message);
    this.name = 'StreamUnavailableError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

interface YtFormat {
  format_id: string;
  url?: string;
  ext?: string;
  protocol?: string;
  height?: number | null;
  width?: number | null;
  fps?: number | null;
  vcodec?: string;
  acodec?: string;
  tbr?: number | null;
  asr?: number | null;
  filesize?: number | null;
  filesize_approx?: number | null;
}

interface YtCaptionFormat {
  ext: string;
  url?: string;
  name?: string;
}

interface YtInfo {
  id?: string;
  title?: string;
  duration?: number;
  is_live?: boolean;
  formats?: YtFormat[];
  requested_formats?: YtFormat[];
  subtitles?: Record<string, YtCaptionFormat[]>;
  automatic_captions?: Record<string, YtCaptionFormat[]>;
}

export interface SubtitleSource {
  language: string;
  label: string;
  /** Upstream timedtext URL from yt-dlp; never sent to the browser. */
  url: string;
  ext: string;
  automatic: boolean;
}

export interface MediaTrack {
  itag: string;
  url: string;
  mimeType: string;
  codecs: string;
  height: number | null;
  width: number | null;
  fps: number | null;
  bandwidth: number;
  asr: number | null;
  initRange: string;
  indexRange: string;
}

export interface ProgressiveTrack {
  itag: string;
  url: string;
  mimeType: string;
  height: number | null;
}

export interface ResolvedStream {
  id: string;
  title: string;
  durationSeconds: number | null;
  video: MediaTrack[];
  audio: MediaTrack | null;
  progressive: ProgressiveTrack | null;
  subtitles: SubtitleSource[];
  expiresAt: number;
}

const cache = new LRUCache<string, ResolvedStream>({ max: 40, ttl: CACHE_TTL_MS });
const pending = new Map<string, Promise<ResolvedStream>>();

function pickVideoFormats(formats: YtFormat[]): YtFormat[] {
  const candidates = formats.filter((format) => {
    if (!format.url || !format.height) return false;
    if (format.protocol && format.protocol !== 'https') return false;
    if (format.ext !== 'mp4') return false;
    if (!format.vcodec || format.vcodec === 'none') return false;
    if (!format.vcodec.startsWith('avc1')) return false;
    // Only fragmented, video-only DASH renditions: progressive formats like
    // itag 18 carry audio and place their moov atom at the end of the file,
    // so they have no sidx to build a SegmentBase from.
    if (format.acodec && format.acodec !== 'none') return false;
    return format.height <= 1080;
  });

  const byHeight = new Map<number, YtFormat>();
  for (const format of candidates) {
    const height = format.height ?? 0;
    const current = byHeight.get(height);
    if (!current || (format.tbr ?? 0) > (current.tbr ?? 0)) byHeight.set(height, format);
  }

  return [...byHeight.values()].sort((a, b) => (b.height ?? 0) - (a.height ?? 0)).slice(0, 4);
}

function pickAudioFormat(formats: YtFormat[]): YtFormat | null {
  const candidates = formats.filter(
    (format) =>
      Boolean(format.url) &&
      format.ext === 'm4a' &&
      typeof format.acodec === 'string' &&
      format.acodec.startsWith('mp4a') &&
      (!format.vcodec || format.vcodec === 'none'),
  );
  candidates.sort((a, b) => (b.tbr ?? 0) - (a.tbr ?? 0));
  return candidates[0] ?? null;
}

function pickProgressiveFormat(formats: YtFormat[]): YtFormat | null {
  const usable = formats.filter(
    (format) =>
      Boolean(format.url) &&
      format.ext === 'mp4' &&
      typeof format.acodec === 'string' &&
      format.acodec !== 'none' &&
      typeof format.vcodec === 'string' &&
      format.vcodec !== 'none',
  );
  return (
    usable.find((format) => format.format_id === '22') ??
    usable.find((format) => format.format_id === '18') ??
    usable.sort((a, b) => (b.height ?? 0) - (a.height ?? 0))[0] ??
    null
  );
}

function subtitleLabel(code: string, uiLang: string): string {
  try {
    const label = new Intl.DisplayNames([uiLang], { type: 'language' }).of(code);
    if (label && label !== code) return label;
  } catch {
    // Fall through to the raw code.
  }
  return code;
}

/**
 * Manual captions win over automatic ones, and `vtt` wins over `json3`
 * because it needs no conversion. YouTube also exposes both `en` and
 * `en-orig`; the latter is redundant for the menu.
 */
function pickSubtitleSources(info: YtInfo, uiLang: string): SubtitleSource[] {
  const seen = new Set<string>();

  const pick = (formats: YtCaptionFormat[]): YtCaptionFormat | null => {
    // yt-dlp mixes HLS caption playlists into the same list. A <track> can
    // only consume plain WebVTT, so prefer the timedtext endpoint, then any
    // remaining plain-text format.
    const isHls = (format: YtCaptionFormat) => /\.m3u8(\?|$)/.test(format.url ?? '');
    const timedtext = formats.filter((format) => format.url && !isHls(format));
    return (
      timedtext.find((format) => format.ext === 'vtt') ??
      timedtext.find((format) => format.ext === 'json3') ??
      null
    );
  };

  const collect = (
    source: Record<string, YtCaptionFormat[]> | undefined,
    automatic: boolean,
  ): SubtitleSource[] => {
    if (!source) return [];
    const tracks: SubtitleSource[] = [];
    for (const [code, formats] of Object.entries(source)) {
      if (code === 'live_chat' || code.endsWith('-orig') || seen.has(code)) continue;
      if (!Array.isArray(formats)) continue;
      const chosen = pick(formats);
      if (!chosen?.url) continue;
      seen.add(code);
      tracks.push({
        language: code,
        label: subtitleLabel(code, uiLang),
        url: chosen.url,
        ext: chosen.ext,
        automatic,
      });
    }
    return tracks;
  };

  const manual = collect(info.subtitles, false);
  // Auto captions arrive in YouTube's own order, which buries some languages
  // past any sane cap. Sort them by their display name instead, so the menu
  // reads like a language list and nothing gets cut off — `tr` included.
  const automatic = collect(info.automatic_captions, true).sort((a, b) =>
    a.label.localeCompare(b.label, uiLang),
  );

  // No hard cap: the menu scrolls. The limit only guards against absurd input.
  return [...manual, ...automatic].slice(0, 400);
}

async function readByteRange(url: string, end = 262_143): Promise<Buffer> {
  const headers = {
    Range: `bytes=0-${end}`,
    'Accept-Encoding': 'identity',
    'User-Agent':
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  };

  let lastStatus = 0;
  const delays = [500, 1000, 2500, 5000];
  for (let attempt = 0; attempt <= delays.length; attempt += 1) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, delays[attempt - 1]));

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const response = await fetch(url, {
        headers,
        signal: controller.signal,
        redirect: 'follow',
      });

      if (response.ok || response.status === 206) {
        return Buffer.from(await response.arrayBuffer());
      }

      lastStatus = response.status;
      const detail = await response.text().catch(() => '');
      if (response.status !== 403 && response.status !== 429 && response.status < 500) {
        throw new StreamUnavailableError(
          `Media origin returned ${response.status}${detail ? `: ${detail.slice(0, 200)}` : ''}`,
          502,
        );
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw new StreamUnavailableError(`Media origin returned ${lastStatus || 403}`, 502);
}

interface ByteRanges {
  initRange: string;
  indexRange: string;
}

function parseSegmentRanges(buffer: Buffer): ByteRanges | null {
  let offset = 0;
  let moovEnd: number | null = null;

  while (offset + 8 <= buffer.length) {
    let size = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + 4, offset + 8);
    let headerSize = 8;

    if (size === 1) {
      if (offset + 16 > buffer.length) break;
      const large = buffer.readBigUInt64BE(offset + 8);
      if (large > BigInt(Number.MAX_SAFE_INTEGER)) break;
      size = Number(large);
      headerSize = 16;
    } else if (size === 0) {
      size = buffer.length - offset;
    }

    if (size < headerSize) break;

    if (type === 'moov') {
      moovEnd = offset + size - 1;
    } else if (type === 'sidx' && moovEnd != null) {
      return {
        initRange: `0-${moovEnd}`,
        indexRange: `${moovEnd + 1}-${offset + size - 1}`,
      };
    }

    offset += size;
  }

  return null;
}

function estimateBandwidth(format: YtFormat, durationSeconds: number | null): number {
  if (format.tbr && format.tbr > 0) return Math.round(format.tbr * 1000);
  const bytes = format.filesize ?? format.filesize_approx;
  if (bytes && durationSeconds && durationSeconds > 0) {
    return Math.round((bytes * 8) / durationSeconds);
  }
  return 1;
}

async function toMediaTrack(
  format: YtFormat,
  durationSeconds: number | null,
  kind: 'video' | 'audio',
): Promise<MediaTrack> {
  if (!format.url) throw new StreamUnavailableError('Missing media URL');

  let ranges: ByteRanges | null = null;
  try {
    const head = await readByteRange(format.url);
    ranges = parseSegmentRanges(head);
    if (!ranges) {
      console.warn(
        'Could not find sidx/moov ranges in media header:',
        format.format_id,
        head.length,
        head.toString('latin1', 4, 8),
      );
    }
  } catch (error) {
    console.warn('Could not read media header for itag', format.format_id, error);
    ranges = null;
  }

  if (!ranges) {
    throw new StreamUnavailableError('This video could not be prepared for playback');
  }

  const codecs =
    kind === 'video' ? (format.vcodec ?? 'avc1.4D401F') : (format.acodec ?? 'mp4a.40.2');

  return {
    itag: format.format_id,
    url: format.url,
    mimeType: kind === 'video' ? 'video/mp4' : 'audio/mp4',
    codecs,
    height: format.height ?? null,
    width: format.width ?? null,
    fps: format.fps ?? null,
    bandwidth: estimateBandwidth(format, durationSeconds),
    asr: format.asr ?? null,
    initRange: ranges.initRange,
    indexRange: ranges.indexRange,
  };
}

async function runYtDlp(id: string): Promise<YtInfo> {
  const args = [
    '-J',
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--socket-timeout',
    '20',
    '--retries',
    '2',
    '-f',
    'bv*[height<=1080][ext=mp4][vcodec^=avc1]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b',
    `https://www.youtube.com/watch?v=${id}`,
  ];

  try {
    const { stdout } = await execFileAsync(YTDLP, args, {
      timeout: YTDLP_TIMEOUT_MS,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    return JSON.parse(stdout) as YtInfo;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (
      /private video|video unavailable|this video is unavailable|has been removed|not available|does not exist|removed by the uploader/i.test(
        message,
      )
    ) {
      throw new StreamUnavailableError('This video is not available', 404, 'not_found');
    }
    // YouTube treats datacenter/VPN addresses as suspicious and asks for a
    // sign-in it cannot complete without cookies. This is not a broken video,
    // so tell the viewer what actually happened.
    if (/sign in to confirm|not a bot/i.test(message)) {
      throw new StreamUnavailableError(
        'YouTube requires bot verification from this network',
        503,
        'stream_blocked',
      );
    }
    throw new StreamUnavailableError(`Could not resolve this video (${message})`, 502);
  }
}

async function resolveStreamUncached(id: string): Promise<ResolvedStream> {
  const info = await runYtDlp(id);
  const formats = info.formats ?? [];
  const durationSeconds =
    typeof info.duration === 'number' && info.duration > 0 ? info.duration : null;

  const videoFormats = pickVideoFormats(formats);
  const audioFormat = pickAudioFormat(formats);
  const progressiveFormat = pickProgressiveFormat(formats);

  let video: MediaTrack[] = [];
  let audio: MediaTrack | null = null;

  if (videoFormats.length > 0 && audioFormat) {
    // Each track needs one small range request for its moov/sidx index. Run
    // them together instead of serially; resolving five renditions one after
    // another was the slow part of the first play.
    const [videoResults, audioResult] = await Promise.all([
      Promise.allSettled(
        videoFormats.map((format) => toMediaTrack(format, durationSeconds, 'video')),
      ),
      toMediaTrack(audioFormat, durationSeconds, 'audio').catch((error: unknown) => {
        console.warn('Skipping audio rendition', audioFormat.format_id, error);
        return null;
      }),
    ]);

    for (let index = 0; index < videoResults.length; index += 1) {
      const result = videoResults[index];
      if (result?.status === 'fulfilled') {
        video.push(result.value);
      } else {
        console.warn(
          'Skipping video rendition',
          videoFormats[index]?.format_id,
          result?.reason,
        );
      }
    }
    audio = audioResult;

    if (video.length === 0 || !audio) {
      video = [];
      audio = null;
    }
  }

  const progressive =
    progressiveFormat?.url != null
      ? {
          itag: progressiveFormat.format_id,
          url: progressiveFormat.url,
          mimeType: 'video/mp4',
          height: progressiveFormat.height ?? null,
        }
      : null;

  if (video.length === 0 && !progressive) {
    throw new StreamUnavailableError(
      info.is_live
        ? 'Live streams are not supported yet'
        : 'No playable stream was found for this video',
    );
  }

  const resolved: ResolvedStream = {
    id,
    title: info.title ?? '',
    durationSeconds,
    video,
    audio,
    progressive,
    // Labels are localised in the client; English is only a fallback.
    subtitles: pickSubtitleSources(info, 'en'),
    expiresAt: Date.now() + CACHE_TTL_MS,
  };

  cache.set(id, resolved);
  return resolved;
}

export function resolveStream(id: string): Promise<ResolvedStream> {
  const hit = cache.get(id);
  if (hit) return Promise.resolve(hit);

  const inFlight = pending.get(id);
  if (inFlight) return inFlight;

  const promise = resolveStreamUncached(id).finally(() => pending.delete(id));
  pending.set(id, promise);
  return promise;
}

export async function refreshStream(id: string): Promise<ResolvedStream> {
  cache.delete(id);
  return resolveStreamUncached(id);
}

function findTrack(
  stream: ResolvedStream,
  itag: string,
): { url: string; kind: 'video' | 'audio' | 'progressive' } | null {
  const video = stream.video.find((track) => track.itag === itag);
  if (video) return { url: video.url, kind: 'video' };

  if (stream.audio?.itag === itag) return { url: stream.audio.url, kind: 'audio' };

  if (stream.progressive?.itag === itag) {
    return { url: stream.progressive.url, kind: 'progressive' };
  }

  return null;
}

export interface StreamResponse {
  info: StreamInfo;
}

export async function getStreamInfo(id: string): Promise<StreamInfo> {
  const stream = await resolveStream(id);

  if (stream.video.length > 0 && stream.audio) {
    const maxHeight = Math.max(...stream.video.map((track) => track.height ?? 0));
    return {
      mode: 'dash',
      manifestUrl: `/api/stream/${id}/manifest.mpd`,
      maxHeight: maxHeight > 0 ? maxHeight : null,
      qualities: stream.video
        .filter((track) => track.height != null && track.height > 0)
        .map((track) => ({
          height: track.height as number,
          width: track.width,
          itag: track.itag,
        })),
      subtitles: subtitleInfo(id, stream),
    };
  }

  if (stream.progressive) {
    return {
      mode: 'progressive',
      url: `/api/stream/${id}/media?itag=${encodeURIComponent(stream.progressive.itag)}`,
      mimeType: stream.progressive.mimeType,
      height: stream.progressive.height,
      subtitles: subtitleInfo(id, stream),
    };
  }

  throw new StreamUnavailableError('No playable stream was found for this video');
}

function subtitleInfo(id: string, stream: ResolvedStream) {
  return stream.subtitles.map((track) => ({
    language: track.language,
    label: track.label,
    url: `/api/subtitles/${id}/${encodeURIComponent(track.language)}`,
    automatic: track.automatic,
  }));
}

const subtitleCache = new LRUCache<string, string>({ max: 120, ttl: CACHE_TTL_MS });

function vttTime(milliseconds: number): string {
  const total = Math.max(0, Math.round(milliseconds));
  const hours = Math.floor(total / 3_600_000);
  const minutes = Math.floor((total % 3_600_000) / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const millis = total % 1000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds,
  ).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function json3ToVtt(body: string): string | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }

  if (parsed == null || typeof parsed !== 'object') return null;
  const events = (parsed as { events?: unknown }).events;
  if (!Array.isArray(events)) return null;

  const cues: string[] = [];
  for (const event of events) {
    if (event == null || typeof event !== 'object') continue;
    const { tStartMs, dDurationMs, segs } = event as {
      tStartMs?: number;
      dDurationMs?: number;
      segs?: Array<{ utf8?: string }>;
    };
    if (typeof tStartMs !== 'number' || !Array.isArray(segs)) continue;
    const text = segs
      .map((seg) => seg.utf8 ?? '')
      .join('')
      .replace(/\s+/g, ' ')
      .trim();
    if (!text) continue;
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const duration = typeof dDurationMs === 'number' && dDurationMs > 0 ? dDurationMs : 2000;
    cues.push(`${vttTime(tStartMs)} --> ${vttTime(tStartMs + duration)}\n${escaped}`);
  }

  return cues.length > 0 ? `WEBVTT\n\n${cues.join('\n\n')}\n` : null;
}

const CAPTION_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';

/** 429 from timedtext is common when a menu is opened; give it a moment. */
const CAPTION_RETRY_DELAYS_MS = [500, 1500, 3000];

async function fetchCaption(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    return await fetch(url, {
      headers: {
        'User-Agent': CAPTION_USER_AGENT,
        'Accept-Encoding': 'identity',
        Referer: 'https://www.youtube.com/',
      },
      signal: controller.signal,
      redirect: 'follow',
    });
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Concurrent requests for the same track share one upstream fetch. */
const subtitlePending = new Map<string, Promise<string | null>>();

async function resolveSubtitleVtt(id: string, language: string): Promise<string | null> {
  let stream = await resolveStream(id);
  let track = stream.subtitles.find((entry) => entry.language === language);
  if (!track) return null;

  let refreshed = false;

  for (let attempt = 0; ; attempt += 1) {
    const response = await fetchCaption(track.url);

    if (response.ok) {
      const raw = await response.text();
      const body = raw.trimStart().startsWith('WEBVTT') ? raw : json3ToVtt(raw);
      if (!body) throw new StreamUnavailableError('Caption track could not be converted', 502);
      return body;
    }

    const status = response.status;
    const expired = status === 403 || status === 404 || status === 410;

    // A signed timedtext URL can expire while the stream info is still cached.
    // Ask yt-dlp for a fresh one once before giving up.
    if (expired && !refreshed) {
      refreshed = true;
      try {
        stream = await refreshStream(id);
        const fresh = stream.subtitles.find((entry) => entry.language === language);
        if (fresh) track = fresh;
      } catch {
        // Keep the old URL and let the retry/throw logic below decide.
      }
      continue;
    }

    const delay = CAPTION_RETRY_DELAYS_MS[attempt];
    if ((status === 429 || status >= 500) && delay != null) {
      await sleep(delay);
      continue;
    }

    throw new StreamUnavailableError(`Caption origin returned ${status}`, 502);
  }
}

/** Fetches one caption track and normalises it to WebVTT. */
export async function getSubtitleVtt(id: string, language: string): Promise<string | null> {
  const key = `${id}:${language}`;
  const cached = subtitleCache.get(key);
  if (cached) return cached;

  const inFlight = subtitlePending.get(key);
  if (inFlight) return inFlight;

  const promise = resolveSubtitleVtt(id, language)
    .then((body) => {
      if (body) subtitleCache.set(key, body);
      return body;
    })
    .finally(() => subtitlePending.delete(key));
  subtitlePending.set(key, promise);
  return promise;
}

function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function durationAttribute(seconds: number | null): string {
  const value = seconds && seconds > 0 ? seconds : 0;
  return `PT${value.toFixed(3)}S`;
}

function representation(track: MediaTrack, id: string, videoId: string): string {
  const attrs = [
    `id="${id}"`,
    `bandwidth="${track.bandwidth}"`,
    `codecs="${xmlEscape(track.codecs)}"`,
  ];

  if (track.width) attrs.push(`width="${track.width}"`);
  if (track.height) attrs.push(`height="${track.height}"`);
  if (track.fps) attrs.push(`frameRate="${track.fps}"`);
  if (track.asr) attrs.push(`audioSamplingRate="${track.asr}"`);

  return `<Representation ${attrs.join(' ')}>
<BaseURL>/api/stream/${videoId}/media?itag=${encodeURIComponent(track.itag)}</BaseURL>
<SegmentBase indexRange="${track.indexRange}" indexRangeExact="true"><Initialization range="${track.initRange}"/></SegmentBase>
</Representation>`;
}

export async function getManifest(id: string): Promise<string> {
  const stream = await resolveStream(id);

  if (stream.video.length === 0 || !stream.audio) {
    throw new StreamUnavailableError('Adaptive playback is not available for this video');
  }

  const maxHeight = Math.max(...stream.video.map((track) => track.height ?? 0));
  const maxWidth = Math.max(...stream.video.map((track) => track.width ?? 0));

  const videoRepresentations = stream.video
    .map((track) => representation(track, `v${track.height ?? track.itag}`, id))
    .join('\n');

  const audio = stream.audio;

  return `<?xml version="1.0" encoding="utf-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011" type="static" mediaPresentationDuration="${durationAttribute(stream.durationSeconds)}" minBufferTime="PT4S">
<Period id="0" start="PT0S">
<AdaptationSet id="1" contentType="video" mimeType="video/mp4" segmentAlignment="true" startWithSAP="1" subsegmentAlignment="true" subsegmentStartsWithSAP="1"${maxWidth ? ` maxWidth="${maxWidth}"` : ''}${maxHeight ? ` maxHeight="${maxHeight}"` : ''}>
${videoRepresentations}
</AdaptationSet>
<AdaptationSet id="2" contentType="audio" mimeType="audio/mp4" segmentAlignment="true" startWithSAP="1" subsegmentAlignment="true" subsegmentStartsWithSAP="1">
${representation(audio, `a${audio.itag}`, id)}
</AdaptationSet>
</Period>
</MPD>
`;
}

export interface ProxyResult {
  status: number;
  headers: Record<string, string>;
  body: ReadableStream<Uint8Array> | null;
}

async function fetchMedia(
  url: string,
  range: string | undefined,
): Promise<{ response: Response; abort: AbortController | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);

  const headers: Record<string, string> = {
    'Accept-Encoding': 'identity',
    'User-Agent':
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36',
  };
  if (range) headers.Range = range;

  try {
    const response = await fetch(url, {
      headers,
      signal: controller.signal,
      redirect: 'follow',
    });
    clearTimeout(timer);
    return { response, abort: controller };
  } catch (error) {
    clearTimeout(timer);
    throw error;
  }
}

const MEDIA_RETRY_DELAYS = [400, 1200];
const REFRESH_RETRY_DELAYS = [600, 1500, 3000, 5000];

async function fetchMediaWithRetry(
  url: string,
  range: string | undefined,
  delays: number[],
): Promise<{ response: Response; abort: AbortController | null }> {
  let upstream = await fetchMedia(url, range);
  for (const delay of delays) {
    const status = upstream.response.status;
    if (status !== 403 && status !== 410) return upstream;
    await upstream.response.body?.cancel().catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, delay));
    upstream = await fetchMedia(url, range);
  }
  return upstream;
}

export async function proxyMedia(
  id: string,
  itag: string,
  range: string | undefined,
): Promise<ProxyResult & { abort: AbortController | null }> {
  let stream = await resolveStream(id);
  let track = findTrack(stream, itag);

  if (!track) throw new StreamUnavailableError('Unknown stream format', 404);

  let upstream = await fetchMediaWithRetry(track.url, range, MEDIA_RETRY_DELAYS);

  if (upstream.response.status === 403 || upstream.response.status === 410) {
    await upstream.response.body?.cancel().catch(() => undefined);
    stream = await refreshStream(id);
    track = findTrack(stream, itag);
    if (!track) throw new StreamUnavailableError('Unknown stream format', 404);
    upstream = await fetchMediaWithRetry(track.url, range, REFRESH_RETRY_DELAYS);
  }

  const response = upstream.response;

  if (!response.ok && response.status !== 206) {
    await response.body?.cancel();
    throw new StreamUnavailableError(`Media origin returned ${response.status}`, 502);
  }

  const headers: Record<string, string> = {
    'content-type': response.headers.get('content-type') ?? 'video/mp4',
    'accept-ranges': response.headers.get('accept-ranges') ?? 'bytes',
    'cache-control': 'private, max-age=3600',
  };

  const contentLength = response.headers.get('content-length');
  if (contentLength) headers['content-length'] = contentLength;
  const contentRange = response.headers.get('content-range');
  if (contentRange) headers['content-range'] = contentRange;

  return {
    status: response.status,
    headers,
    body: response.body,
    abort: upstream.abort,
  };
}

/**
 * `/api/health` is polled while the desktop shell boots, and `/api/tools`
 * asks again. Spawning `yt-dlp --version` takes about a second on this class
 * of machine, so cache the answer and share one in-flight lookup. A failed
 * lookup is retried sooner because the binary may simply not be installed yet.
 */
const VERSION_TTL_MS = 5 * 60 * 1000;
const VERSION_MISS_TTL_MS = 15 * 1000;
let ytDlpVersionCache: { value: string | null; expiresAt: number } | null = null;
let ytDlpVersionPending: Promise<string | null> | null = null;

export function invalidateYtDlpVersion(): void {
  ytDlpVersionCache = null;
}

export async function getYtDlpVersion(force = false): Promise<string | null> {
  if (!force && ytDlpVersionCache && ytDlpVersionCache.expiresAt > Date.now()) {
    return ytDlpVersionCache.value;
  }
  if (!force && ytDlpVersionPending) return ytDlpVersionPending;

  const lookup = execFileAsync(YTDLP, ['--version'], { timeout: 10_000 })
    .then(({ stdout }) => stdout.trim() || null)
    .catch(() => null)
    .then((value) => {
      if (ytDlpVersionPending === lookup) ytDlpVersionPending = null;
      ytDlpVersionCache = {
        value,
        expiresAt: Date.now() + (value ? VERSION_TTL_MS : VERSION_MISS_TTL_MS),
      };
      return value;
    });

  if (force) return lookup;
  ytDlpVersionPending = lookup;
  return lookup;
}
