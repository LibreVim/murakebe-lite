import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import type { Language, SearchResult } from '@murakebe/shared';
import { formatDuration } from '@murakebe/shared';

const execFileAsync = promisify(execFile);

const YTDLP = process.env.YTDLP_PATH ?? 'yt-dlp';
const TIMEOUT_MS = 30_000;
const SEARCH_LIMIT = 24;

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const VIEWS_NOUN: Record<Language, string> = { en: 'views', tr: 'görüntülenme' };

const compactNumber = new Map<Language, Intl.NumberFormat>([
  ['en', new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })],
  ['tr', new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 })],
]);

interface YtDlpEntry {
  id?: unknown;
  title?: unknown;
  channel?: unknown;
  channel_id?: unknown;
  uploader?: unknown;
  duration?: unknown;
  view_count?: unknown;
  thumbnails?: unknown;
  live_status?: unknown;
}

interface YtDlpPlaylist {
  entries?: unknown;
}

function stringValue(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function thumbnailUrl(value: unknown): string | null {
  if (!Array.isArray(value)) return null;
  for (let index = value.length - 1; index >= 0; index -= 1) {
    const candidate = value[index] as { url?: unknown } | null;
    const url = stringValue(candidate?.url);
    if (url) return url;
  }
  return null;
}

function viewsText(count: number | null, lang: Language): string | null {
  if (count == null || count <= 0) return null;
  const formatter = compactNumber.get(lang) ?? compactNumber.get('en');
  if (!formatter) return null;
  return `${formatter.format(count)} ${VIEWS_NOUN[lang] ?? VIEWS_NOUN.en}`;
}

function toSearchResult(entry: YtDlpEntry, lang: Language): SearchResult | null {
  const id = stringValue(entry.id);
  const title = stringValue(entry.title);
  if (!id || !VIDEO_ID.test(id) || !title) return null;

  const seconds = numberValue(entry.duration);
  const durationSeconds =
    seconds != null && Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : null;

  return {
    id,
    title,
    channel: {
      id: stringValue(entry.channel_id),
      name: stringValue(entry.channel) ?? stringValue(entry.uploader) ?? 'Unknown',
      avatar: null,
    },
    thumbnail: thumbnailUrl(entry.thumbnails) ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSeconds,
    durationText: formatDuration(durationSeconds),
    viewsText: viewsText(numberValue(entry.view_count), lang),
    // Flat search entries carry no publish date; a date is not worth one
    // extraction per result.
    publishedText: null,
    live: entry.live_status === 'is_live',
  };
}

/**
 * Last-resort search. `ytsearch` uses YouTube's HTML/`ytInitialData` path
 * instead of InnerTube, so it keeps discovery working when the Innertube
 * client breaks. It is slower (one `yt-dlp` process, ~3 s) and cannot page,
 * which is why it only runs after `searchVideos` throws.
 */
export async function searchWithYtDlp(
  query: string,
  lang: Language = 'en',
  limit = SEARCH_LIMIT,
): Promise<SearchResult[]> {
  const { stdout } = await execFileAsync(
    YTDLP,
    [
      '--flat-playlist',
      '--dump-single-json',
      '--no-warnings',
      '--ignore-errors',
      '--socket-timeout',
      '10',
      '--retries',
      '1',
      `ytsearch${limit}:${query}`,
    ],
    {
      timeout: TIMEOUT_MS,
      maxBuffer: 8 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    },
  );

  let playlist: YtDlpPlaylist;
  try {
    playlist = JSON.parse(stdout) as YtDlpPlaylist;
  } catch {
    throw new Error('yt-dlp search returned unreadable output');
  }

  if (!Array.isArray(playlist.entries)) {
    throw new Error('yt-dlp search returned no entries');
  }

  const seen = new Set<string>();
  const results: SearchResult[] = [];

  for (const entry of playlist.entries) {
    if (entry == null || typeof entry !== 'object') continue;
    const mapped = toSearchResult(entry as YtDlpEntry, lang);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    results.push(mapped);
  }

  return results.slice(0, limit);
}
