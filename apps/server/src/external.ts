import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';

import { StreamUnavailableError } from './stream.js';

const execFileAsync = promisify(execFile);

const YTDLP = process.env.YTDLP_PATH ?? 'yt-dlp';
const INFO_TIMEOUT_MS = 60_000;
const CACHE_TTL_MS = 25 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;

/**
 * Prefer a progressive H.264 MP4 so the browser can decode it without HEVC.
 * Instagram reports no codecs on its progressive formats, so the fallback
 * still picks a combined MP4 there.
 */
const FORMAT = 'b[ext=mp4][vcodec=h264]/b[ext=mp4]/b';

const COOKIE_ATTRIBUTES = new Set([
  'domain',
  'path',
  'expires',
  'max-age',
  'secure',
  'httponly',
  'samesite',
  'priority',
  'partitioned',
]);

/** Headers that must not be forwarded by the proxy. */
const HEADER_DENYLIST = new Set(['host', 'content-length', 'connection', 'transfer-encoding']);

export type ExternalPlatform = 'tiktok' | 'instagram';

export interface ExternalLink {
  url: string;
  platform: ExternalPlatform;
}

export interface ExternalMedia {
  url: string;
  headers: Record<string, string>;
  expiresAt: number;
}

export interface ExternalInfo {
  platform: ExternalPlatform;
  id: string;
  title: string;
  uploader: string | null;
  durationSeconds: number | null;
  thumbnail: string | null;
  mediaUrl: string;
}

interface YtDlpFormat {
  url?: unknown;
}

interface YtDlpInfo {
  id?: unknown;
  title?: unknown;
  uploader?: unknown;
  channel?: unknown;
  creator?: unknown;
  duration?: unknown;
  thumbnail?: unknown;
  webpage_url?: unknown;
  url?: unknown;
  http_headers?: unknown;
  cookies?: unknown;
  requested_downloads?: unknown;
  _type?: unknown;
  entries?: unknown;
}

const mediaCache = new Map<string, ExternalMedia>();

function pruneCache(): void {
  const now = Date.now();
  for (const [token, entry] of mediaCache) {
    if (entry.expiresAt <= now) mediaCache.delete(token);
  }
  while (mediaCache.size > MAX_CACHE_ENTRIES) {
    const oldest = mediaCache.keys().next().value;
    if (oldest == null) break;
    mediaCache.delete(oldest);
  }
}

function rememberMedia(url: string, headers: Record<string, string>): string {
  pruneCache();
  const token = randomUUID();
  mediaCache.set(token, {
    url,
    headers,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });
  return token;
}

export function getExternalMedia(token: string): ExternalMedia | null {
  const entry = mediaCache.get(token);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    mediaCache.delete(token);
    return null;
  }
  return entry;
}

/** Only single-post TikTok and Instagram links are accepted. */
export function normalizeExternalUrl(raw: string): ExternalLink | null {
  const value = raw.trim();
  if (!value) return null;

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const host = url.hostname.toLowerCase();
  const path = url.pathname.replace(/\/+$/, '');
  const parts = path.split('/').filter(Boolean);

  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const isPost =
      parts.includes('video') ||
      parts.includes('photo') ||
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com' ||
      (parts[0] === 't' && parts.length >= 2) ||
      (parts[0] === 'embed' && parts[1] === 'v2' && parts.length >= 3);
    if (!isPost) return null;
    url.protocol = 'https:';
    return { url: url.toString(), platform: 'tiktok' };
  }

  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    const isPost =
      (parts[0] === 'p' && parts.length >= 2) ||
      (parts[0] === 'reel' && parts.length >= 2) ||
      (parts[0] === 'reels' && parts.length >= 2) ||
      (parts[0] === 'tv' && parts.length >= 2) ||
      (parts[0] === 'share' && parts.length >= 2) ||
      (parts.length >= 3 && ['p', 'reel', 'reels', 'tv'].includes(parts[1] ?? ''));
    if (!isPost) return null;
    url.protocol = 'https:';
    return { url: url.toString(), platform: 'instagram' };
  }

  return null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function number(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function firstInfo(info: YtDlpInfo): YtDlpInfo {
  if (info._type === 'playlist' && Array.isArray(info.entries)) {
    const entries = info.entries as YtDlpInfo[];
    return entries.find((entry) => entry != null) ?? info;
  }
  return info;
}

function friendlyError(message: string): StreamUnavailableError {
  if (
    /login|cookie|cookies|private|empty media response|rate.?limit|429|not available|unavailable|removed/i.test(
      message,
    )
  ) {
    return new StreamUnavailableError(
      'This post is private, removed, or needs a signed-in session.',
      422,
    );
  }
  return new StreamUnavailableError('This post could not be opened right now.', 502);
}

/** yt-dlp serializes its jar as `name=value; Domain=...; Path=...`. */
function cookieHeader(raw: unknown): string | null {
  const value = text(raw);
  if (!value) return null;

  const pairs: string[] = [];
  for (const chunk of value.split(';')) {
    const piece = chunk.trim();
    const separator = piece.indexOf('=');
    if (separator <= 0) continue;
    const name = piece.slice(0, separator).trim();
    if (!name || COOKIE_ATTRIBUTES.has(name.toLowerCase())) continue;
    const cookieValue = piece
      .slice(separator + 1)
      .trim()
      .replace(/^"(.*)"$/, '$1');
    pairs.push(`${name}=${cookieValue}`);
  }

  return pairs.length > 0 ? pairs.join('; ') : null;
}

function proxyHeaders(info: YtDlpInfo, platform: ExternalPlatform): Record<string, string> {
  const headers: Record<string, string> = {};
  const source = info.http_headers;
  if (source && typeof source === 'object') {
    for (const [name, value] of Object.entries(source as Record<string, unknown>)) {
      if (typeof value !== 'string' || !value) continue;
      const key = name.toLowerCase();
      if (HEADER_DENYLIST.has(key)) continue;
      headers[key] = value;
    }
  }

  const cookies = cookieHeader(info.cookies);
  if (cookies) headers.cookie = cookies;

  if (!headers.referer) {
    headers.referer =
      platform === 'tiktok' ? 'https://www.tiktok.com/' : 'https://www.instagram.com/';
  }
  headers['accept-encoding'] = 'identity';
  return headers;
}

function mediaUrl(info: YtDlpInfo): string | null {
  const direct = text(info.url);
  if (direct) return direct;

  if (Array.isArray(info.requested_downloads)) {
    for (const entry of info.requested_downloads as YtDlpFormat[]) {
      const candidate = text(entry?.url);
      if (candidate) return candidate;
    }
  }
  return null;
}

export async function resolveExternal(link: ExternalLink): Promise<ExternalInfo> {
  let info: YtDlpInfo;
  try {
    const { stdout } = await execFileAsync(
      YTDLP,
      [
        '--no-playlist',
        '--no-warnings',
        '--no-progress',
        '--socket-timeout',
        '20',
        '--retries',
        '2',
        '-f',
        FORMAT,
        '-J',
        link.url,
      ],
      {
        timeout: INFO_TIMEOUT_MS,
        maxBuffer: 32 * 1024 * 1024,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      },
    );
    info = firstInfo(JSON.parse(stdout) as YtDlpInfo);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw friendlyError(message);
  }

  const url = mediaUrl(info);
  if (!url) {
    throw new StreamUnavailableError('This post has no downloadable video.', 422);
  }

  const token = rememberMedia(url, proxyHeaders(info, link.platform));

  return {
    platform: link.platform,
    id: text(info.id) ?? token,
    title: text(info.title) ?? 'Untitled',
    uploader: text(info.uploader) ?? text(info.channel) ?? text(info.creator),
    durationSeconds: number(info.duration),
    thumbnail: text(info.thumbnail),
    mediaUrl: `/api/external/media/${token}`,
  };
}

/** Headers the origin expects; mostly for the mobile CDNs. */
export function externalMediaHeaders(entry: ExternalMedia): Record<string, string> {
  return { ...entry.headers };
}
