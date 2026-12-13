import type {
  Channel,
  ChannelPage,
  ChannelPlaylist,
  ChannelSearchResponse,
  ChannelSummary,
  Language,
  Playlist,
  SearchResponse,
  SearchResult,
  Video,
  VideoPage,
} from '@mihrab/shared';
import { formatDuration } from '@mihrab/shared';
import { Innertube } from 'youtubei.js';
import {
  type ContinuationFeed,
  InvalidContinuationError,
  recallFeed,
  rememberFeed,
} from './pagination.js';

/**
 * One InnerTube session per language. The session's `hl` decides the language
 * of YouTube's own strings ("views", "2 days ago"), which would otherwise leak
 * English into a Turkish interface.
 */
const clients = new Map<Language, Promise<Innertube>>();

function getClient(lang: Language): Promise<Innertube> {
  let client = clients.get(lang);
  if (!client) {
    client = Innertube.create({
      lang,
      location: lang === 'tr' ? 'TR' : 'US',
      retrieve_player: false,
      generate_session_locally: true,
    });
    clients.set(lang, client);
  }
  return client;
}

type TextLike = { toString(): string } | string | null | undefined;

function text(value: TextLike): string | null {
  if (value == null) return null;
  const raw = typeof value === 'string' ? value : value.toString();
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

type ThumbnailLike = { url: string; width?: number; height?: number };

interface VideoNode {
  video_id?: string;
  title?: TextLike;
  author?: {
    id?: string;
    name?: string;
    best_thumbnail?: ThumbnailLike | null;
  } | null;
  thumbnails?: ThumbnailLike[];
  duration?: { seconds?: number; text?: string };
  view_count?: TextLike;
  short_view_count?: TextLike;
  published?: TextLike;
  is_live?: boolean;
  is_upcoming?: boolean;
}

function isVideoNode(node: unknown): node is VideoNode {
  if (node == null || typeof node !== 'object') return false;
  const candidate = node as VideoNode;
  return typeof candidate.video_id === 'string' && candidate.title != null;
}

function normalizeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('//')) return `https:${url}`;
  return url;
}

function bestThumbnail(thumbnails: ThumbnailLike[] | undefined): string | null {
  if (!thumbnails || thumbnails.length === 0) return null;
  return normalizeUrl(thumbnails[thumbnails.length - 1]?.url ?? null);
}

function toSearchResult(node: VideoNode): SearchResult | null {
  const id = node.video_id;
  if (!id) return null;

  const title = text(node.title);
  if (!title) return null;

  const seconds = node.duration?.seconds;
  const durationSeconds =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds : null;

  return {
    id,
    title,
    channel: {
      id: node.author?.id ?? null,
      name: node.author?.name ?? 'Unknown',
      avatar: normalizeUrl(node.author?.best_thumbnail?.url),
    },
    thumbnail: bestThumbnail(node.thumbnails) ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSeconds,
    durationText:
      durationSeconds != null
        ? formatDuration(durationSeconds)
        : (text(node.duration?.text) ?? null),
    viewsText: text(node.view_count) ?? text(node.short_view_count),
    publishedText: text(node.published),
    live: Boolean(node.is_live),
  };
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function isVideoId(value: string): boolean {
  return VIDEO_ID.test(value);
}

export async function searchVideos(
  query: string,
  lang: Language = 'en',
  continuation?: string,
): Promise<SearchResponse> {
  if (continuation) {
    const feed = recallFeed(continuation, 'search', lang);
    if (!feed) throw new InvalidContinuationError();
    const next = (await feed.getContinuation()) as ContinuationFeed & { results: unknown[] };
    return {
      query,
      results: collectSearchResults(next.results),
      continuation: rememberFeed(next, 'search', lang),
    };
  }

  const yt = await getClient(lang);
  const search = await yt.search(query, { type: 'video' });

  return {
    query,
    results: collectSearchResults(search.results),
    continuation: rememberFeed(search as unknown as ContinuationFeed, 'search', lang),
  };
}

function collectSearchResults(nodes: readonly unknown[]): SearchResult[] {
  const seen = new Set<string>();
  const results: SearchResult[] = [];

  for (const node of nodes) {
    if (!isVideoNode(node)) continue;
    const mapped = toSearchResult(node);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    results.push(mapped);
  }

  return results.slice(0, 24);
}

const compactNumber = new Map<Language, Intl.NumberFormat>([
  ['en', new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })],
  ['tr', new Intl.NumberFormat('tr-TR', { notation: 'compact', maximumFractionDigits: 1 })],
]);

const relativeTime = new Map<Language, Intl.RelativeTimeFormat>([
  ['en', new Intl.RelativeTimeFormat('en', { numeric: 'auto' })],
  ['tr', new Intl.RelativeTimeFormat('tr', { numeric: 'auto' })],
]);

const VIEWS_NOUN: Record<Language, string> = { en: 'views', tr: 'görüntülenme' };

/** YouTube's own metadata labels, in the languages we request. */
const LABELS: Record<Language, { subscriber: RegExp; video: RegExp; view: RegExp; date: RegExp }> =
  {
    en: {
      subscriber: /subscriber/i,
      video: /video/i,
      view: /view/i,
      date: /ago|streamed|premiere/i,
    },
    tr: {
      subscriber: /abone/i,
      video: /video/i,
      view: /görüntülenme|görüntüleme|izlenme/i,
      date: /önce|yayınlandı|canlı/i,
    },
  };

function timeAgo(isoDate: string, lang: Language): string | null {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return null;

  const formatter = relativeTime.get(lang) ?? relativeTime.get('en');
  if (!formatter) return null;

  const seconds = Math.round((timestamp - Date.now()) / 1000);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ['year', 60 * 60 * 24 * 365],
    ['month', 60 * 60 * 24 * 30],
    ['week', 60 * 60 * 24 * 7],
    ['day', 60 * 60 * 24],
    ['hour', 60 * 60],
    ['minute', 60],
  ];

  for (const [unit, size] of units) {
    if (Math.abs(seconds) >= size) {
      return formatter.format(Math.round(seconds / size), unit);
    }
  }

  return lang === 'tr' ? 'az önce' : 'just now';
}

export async function getVideo(id: string, lang: Language = 'en'): Promise<Video | null> {
  const yt = await getClient(lang);

  let info: Awaited<ReturnType<Innertube['getInfo']>>;
  try {
    info = await yt.getInfo(id);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/private|unavailable|not available|removed|404/i.test(message)) return null;
    throw error;
  }

  const basic = info.basic_info;
  if (!basic.title) return null;

  const owner = info.secondary_info?.owner?.author;
  const durationSeconds =
    typeof basic.duration === 'number' && basic.duration > 0 ? basic.duration : null;
  const views =
    text(info.primary_info?.view_count?.view_count) ??
    (typeof basic.view_count === 'number'
      ? `${(compactNumber.get(lang) ?? compactNumber.get('en'))?.format(basic.view_count)} ${VIEWS_NOUN[lang]}`
      : null);

  return {
    id,
    title: basic.title,
    description: basic.short_description ?? '',
    channel: {
      id: basic.channel?.id ?? basic.channel_id ?? null,
      name: basic.channel?.name ?? basic.author ?? owner?.name ?? 'Unknown',
      avatar: normalizeUrl(owner?.best_thumbnail?.url),
    },
    thumbnail: bestThumbnail(basic.thumbnail) ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSeconds,
    durationText: formatDuration(durationSeconds),
    viewsText: views,
    publishedText:
      text(info.primary_info?.relative_date) ??
      (basic.publish_date ? timeAgo(basic.publish_date, lang) : null),
    live: Boolean(basic.is_live),
  };
}

interface ChannelSearchNode {
  type?: string;
  id?: string;
  author?: {
    id?: string;
    name?: TextLike;
    best_thumbnail?: ThumbnailLike | null;
  } | null;
  /** youtubei.js exposes the handle in `subscriber_count` and subscribers in `video_count`. */
  subscriber_count?: TextLike;
  video_count?: TextLike;
  description_snippet?: TextLike;
}

interface ChannelHeaderLike {
  type?: string;
  content?: {
    metadata?: {
      metadata_rows?: Array<{ metadata_parts?: Array<{ text?: TextLike }> }>;
    } | null;
    banner?: { image?: ThumbnailLike[] } | null;
  } | null;
}

interface LockupNode {
  content_id?: string;
  content_type?: string;
  metadata?: {
    title?: TextLike;
    metadata?: {
      metadata_rows?: Array<{ metadata_parts?: Array<{ text?: TextLike }> }>;
    } | null;
  } | null;
  content_image?: {
    /** Channel videos put the image here. */
    image?: ThumbnailLike[];
    /** Playlists and collection thumbnails nest it one level deeper. */
    primary_thumbnail?: {
      image?: ThumbnailLike[];
      overlays?: Array<{ badges?: Array<{ text?: TextLike }> }>;
    } | null;
  } | null;
  duration?: { seconds?: number; text?: string } | number;
}

function metaParts(row?: { metadata_parts?: Array<{ text?: TextLike }> }): string[] {
  return (row?.metadata_parts ?? [])
    .map((part) => text(part.text))
    .filter((value): value is string => value != null);
}

function metaRows(node: LockupNode): string[][] {
  return (node.metadata?.metadata?.metadata_rows ?? []).map(metaParts);
}

function toChannelSummary(node: ChannelSearchNode, lang: Language): ChannelSummary | null {
  const id = node.id;
  const name = text(node.author?.name);
  if (!id || !name) return null;

  const first = text(node.subscriber_count);
  const second = text(node.video_count);
  // The parser swaps the labels: handle ends up in `subscriber_count` and the
  // subscriber total in `video_count`. Accept either ordering defensively.
  const handle = first?.startsWith('@') ? first : second?.startsWith('@') ? second : null;
  const stats = [first, second].filter(
    (value): value is string => value != null && !value.startsWith('@'),
  );
  const labels = LABELS[lang];
  const subscribersText = stats.find((value) => labels.subscriber.test(value)) ?? stats[0] ?? null;
  const videosText = stats.find((value) => labels.video.test(value)) ?? null;

  return {
    id,
    name,
    avatar: normalizeUrl(node.author?.best_thumbnail?.url),
    handle,
    subscribersText,
    videosText,
    description: text(node.description_snippet),
  };
}

export async function searchChannels(
  query: string,
  lang: Language = 'en',
  continuation?: string,
): Promise<ChannelSearchResponse> {
  if (continuation) {
    const feed = recallFeed(continuation, 'channels', lang);
    if (!feed) throw new InvalidContinuationError();
    const next = (await feed.getContinuation()) as ContinuationFeed & { results: unknown[] };
    return {
      query,
      results: collectChannels(next.results, lang),
      continuation: rememberFeed(next, 'channels', lang),
    };
  }

  const yt = await getClient(lang);
  const search = await yt.search(query, { type: 'channel' });

  return {
    query,
    results: collectChannels(search.results, lang),
    continuation: rememberFeed(search as unknown as ContinuationFeed, 'channels', lang),
  };
}

function collectChannels(nodes: readonly unknown[], lang: Language): ChannelSummary[] {
  const seen = new Set<string>();
  const results: ChannelSummary[] = [];

  for (const node of nodes) {
    if (node == null || typeof node !== 'object') continue;
    if ((node as { type?: string }).type !== 'Channel') continue;
    const mapped = toChannelSummary(node as ChannelSearchNode, lang);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    results.push(mapped);
  }

  return results.slice(0, 20);
}

function lockupDurationSeconds(node: LockupNode): number | null {
  const raw = node.duration;
  const seconds = typeof raw === 'number' ? raw : raw?.seconds;
  return typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

function lockupThumbnail(node: LockupNode): string | null {
  const image = node.content_image?.image ?? node.content_image?.primary_thumbnail?.image;
  return normalizeUrl(image?.[0]?.url);
}

function lockupToResult(
  node: LockupNode,
  lang: Language,
  fallbackChannel: Channel = { id: null, name: '', avatar: null },
): SearchResult | null {
  const id = node.content_id;
  const title = text(node.metadata?.title);
  if (!id || !title) return null;

  if (node.content_type && node.content_type !== 'VIDEO' && node.content_type !== 'SHORT') {
    return null;
  }

  // Playlist rows carry the author on one row and the stats on the next, so
  // scan every row instead of trusting the first one.
  const rows = metaRows(node).flat();
  const labels = LABELS[lang];
  const durationSeconds = lockupDurationSeconds(node);

  return {
    id,
    title,
    channel: fallbackChannel,
    thumbnail: lockupThumbnail(node) ?? `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSeconds,
    durationText: durationSeconds != null ? formatDuration(durationSeconds) : null,
    viewsText: rows.find((value) => labels.view.test(value)) ?? null,
    publishedText: rows.find((value) => labels.date.test(value)) ?? null,
    live: false,
  };
}

function toChannelPlaylist(node: LockupNode): ChannelPlaylist | null {
  const id = node.content_id;
  const title = text(node.metadata?.title);
  if (!id || !title) return null;

  const badge = node.content_image?.primary_thumbnail?.overlays
    ?.flatMap((overlay) => overlay.badges ?? [])
    .map((entry) => text(entry.text))
    .find((value): value is string => value != null && /\d/.test(value));

  return {
    id,
    title,
    thumbnail: lockupThumbnail(node),
    videoCountText: badge ?? null,
  };
}

const CHANNEL_ID = /^[A-Za-z0-9_-]{10,64}$/;

export function isChannelId(value: string): boolean {
  return CHANNEL_ID.test(value);
}

export async function getChannel(id: string, lang: Language = 'en'): Promise<ChannelPage | null> {
  const yt = await getClient(lang);

  let channel: Awaited<ReturnType<Innertube['getChannel']>>;
  try {
    channel = await yt.getChannel(id);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/404|not found|unavailable|does not exist/i.test(message)) return null;
    throw error;
  }

  const name = channel.metadata.title;
  if (!name) return null;

  const header = channel.header as ChannelHeaderLike | undefined;
  const rows = header?.content?.metadata?.metadata_rows ?? [];
  const firstRow = metaParts(rows[0]);
  const secondRow = metaParts(rows[1]);
  const stats = secondRow.length > 0 ? secondRow : firstRow.filter((v) => !v.startsWith('@'));
  const handle = firstRow.find((value) => value.startsWith('@')) ?? null;
  const labels = LABELS[lang];
  const subscribersText = stats.find((value) => labels.subscriber.test(value)) ?? stats[0] ?? null;
  const videosText = stats.find((value) => labels.video.test(value)) ?? null;

  const summary = {
    id,
    name,
    avatar: bestThumbnail(channel.metadata.avatar),
    handle,
    subscribersText,
    videosText,
    description: channel.metadata.description ?? null,
    banner: bestThumbnail(header?.content?.banner?.image),
  };

  const channelInfo = { id, name, avatar: summary.avatar };

  // Videos and playlists are separate browse requests. Run them together and
  // let either one fail without taking the whole channel down.
  const [videosFeed, playlistsFeed] = await Promise.allSettled([
    channel.getVideos(),
    channel.getPlaylists(),
  ]);

  const videos: SearchResult[] = [];
  let videosContinuation: string | null = null;
  if (videosFeed.status === 'fulfilled') {
    videos.push(...mapChannelVideos(videosFeed.value.videos, lang, channelInfo));
    videosContinuation = rememberFeed(
      videosFeed.value as unknown as ContinuationFeed,
      'channel-videos',
      lang,
    );
  } else {
    console.warn('Could not load channel videos for', id, videosFeed.reason);
  }

  const playlists: ChannelPlaylist[] = [];
  if (playlistsFeed.status === 'fulfilled') {
    const seen = new Set<string>();
    for (const item of playlistsFeed.value.playlists) {
      const mapped = toChannelPlaylist(item as unknown as LockupNode);
      if (!mapped || seen.has(mapped.id)) continue;
      seen.add(mapped.id);
      playlists.push(mapped);
      if (playlists.length >= 24) break;
    }
  } else {
    console.warn('Could not load channel playlists for', id, playlistsFeed.reason);
  }

  return { ...summary, videos, playlists, videosContinuation };
}

function mapChannelVideos(
  items: readonly unknown[],
  lang: Language,
  channel: Channel,
  limit = 40,
): SearchResult[] {
  const seen = new Set<string>();
  const videos: SearchResult[] = [];

  for (const item of items) {
    const mapped = lockupToResult(item as unknown as LockupNode, lang, channel);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    videos.push(mapped);
    if (videos.length >= limit) break;
  }

  return videos;
}

export async function getChannelVideos(
  id: string,
  lang: Language,
  continuation: string,
): Promise<VideoPage> {
  const feed = recallFeed(continuation, 'channel-videos', lang);
  if (!feed) throw new InvalidContinuationError();

  const next = (await feed.getContinuation()) as ContinuationFeed & { videos: unknown[] };

  return {
    videos: mapChannelVideos(next.videos, lang, { id, name: '', avatar: null }),
    continuation: rememberFeed(next, 'channel-videos', lang),
  };
}

const PLAYLIST_ID = /^[A-Za-z0-9_-]{10,128}$/;

export function isPlaylistId(value: string): boolean {
  return PLAYLIST_ID.test(value);
}

export async function getPlaylist(id: string, lang: Language = 'en'): Promise<Playlist | null> {
  const yt = await getClient(lang);

  let playlist: Awaited<ReturnType<Innertube['getPlaylist']>>;
  try {
    playlist = await yt.getPlaylist(id);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/private|unavailable|not found|does not exist|404/i.test(message)) return null;
    throw error;
  }

  const info = playlist.info;
  if (!info.title) return null;

  const channel = {
    id: info.author?.id ?? null,
    name: text(info.author?.name) ?? '',
    avatar: null,
  };

  const videos: SearchResult[] = [];
  const seen = new Set<string>();
  for (const item of playlist.videos) {
    const mapped = lockupToResult(item as unknown as LockupNode, lang, channel);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    videos.push(mapped);
    if (videos.length >= 200) break;
  }

  return {
    id,
    title: info.title,
    description: info.description ?? null,
    channel,
    thumbnail: bestThumbnail(info.thumbnails),
    videoCountText: text(info.total_items),
    viewsText: text(info.views),
    updatedText: text(info.last_updated),
    videos,
  };
}
