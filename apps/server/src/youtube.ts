import type {
  ChannelPage,
  ChannelSearchResponse,
  ChannelSummary,
  SearchResponse,
  SearchResult,
  Video,
} from '@mihrab/shared';
import { formatDuration } from '@mihrab/shared';
import { Innertube } from 'youtubei.js';

let client: Promise<Innertube> | null = null;

function getClient(): Promise<Innertube> {
  client ??= Innertube.create({
    retrieve_player: false,
    generate_session_locally: true,
  });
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

export async function searchVideos(query: string): Promise<SearchResponse> {
  const yt = await getClient();
  const search = await yt.search(query, { type: 'video' });

  const seen = new Set<string>();
  const results: SearchResult[] = [];

  for (const node of search.results) {
    if (!isVideoNode(node)) continue;
    const mapped = toSearchResult(node);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    results.push(mapped);
    if (results.length >= 24) break;
  }

  return { query, results };
}

const compactNumber = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

function timeAgo(isoDate: string): string | null {
  const timestamp = Date.parse(isoDate);
  if (Number.isNaN(timestamp)) return null;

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
      return relativeTime.format(Math.round(seconds / size), unit);
    }
  }

  return 'just now';
}

export async function getVideo(id: string): Promise<Video | null> {
  const yt = await getClient();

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
      ? `${compactNumber.format(basic.view_count)} views`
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
      (basic.publish_date ? timeAgo(basic.publish_date) : null),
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
  content_image?: { image?: ThumbnailLike[] } | null;
  duration?: { seconds?: number; text?: string };
}

function metaParts(row?: { metadata_parts?: Array<{ text?: TextLike }> }): string[] {
  return (row?.metadata_parts ?? [])
    .map((part) => text(part.text))
    .filter((value): value is string => value != null);
}

function metaRows(node: LockupNode): string[][] {
  return (node.metadata?.metadata?.metadata_rows ?? []).map(metaParts);
}

function toChannelSummary(node: ChannelSearchNode): ChannelSummary | null {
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
  const subscribersText = stats.find((value) => /subscriber/i.test(value)) ?? stats[0] ?? null;
  const videosText = stats.find((value) => /video/i.test(value)) ?? null;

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

export async function searchChannels(query: string): Promise<ChannelSearchResponse> {
  const yt = await getClient();
  const search = await yt.search(query, { type: 'channel' });

  const seen = new Set<string>();
  const results: ChannelSummary[] = [];

  for (const node of search.results) {
    if (node.type !== 'Channel') continue;
    const mapped = toChannelSummary(node as ChannelSearchNode);
    if (!mapped || seen.has(mapped.id)) continue;
    seen.add(mapped.id);
    results.push(mapped);
    if (results.length >= 20) break;
  }

  return { query, results };
}

function lockupToResult(node: LockupNode): SearchResult | null {
  const id = node.content_id;
  const title = text(node.metadata?.title);
  if (!id || !title) return null;

  if (node.content_type && node.content_type !== 'VIDEO' && node.content_type !== 'SHORT') {
    return null;
  }

  const rows = metaRows(node);
  const firstRow = rows[0] ?? [];
  const seconds = node.duration?.seconds;
  const durationSeconds =
    typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0 ? seconds : null;

  return {
    id,
    title,
    channel: { id: null, name: '', avatar: null },
    thumbnail:
      normalizeUrl(node.content_image?.image?.[0]?.url) ??
      `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    durationSeconds,
    durationText: durationSeconds != null ? formatDuration(durationSeconds) : null,
    viewsText: firstRow.find((value) => /view/i.test(value)) ?? firstRow[0] ?? null,
    publishedText: firstRow.find((value) => /ago|streamed|premiere/i.test(value)) ?? null,
    live: false,
  };
}

const CHANNEL_ID = /^[A-Za-z0-9_-]{10,64}$/;

export function isChannelId(value: string): boolean {
  return CHANNEL_ID.test(value);
}

export async function getChannel(id: string): Promise<ChannelPage | null> {
  const yt = await getClient();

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
  const subscribersText = stats.find((value) => /subscriber/i.test(value)) ?? stats[0] ?? null;
  const videosText = stats.find((value) => /video/i.test(value)) ?? null;

  const videos: SearchResult[] = [];
  try {
    const feed = await channel.getVideos();
    const seen = new Set<string>();

    for (const item of feed.videos) {
      const node = item as unknown as LockupNode;
      const mapped = lockupToResult(node);
      if (!mapped || seen.has(mapped.id)) continue;
      seen.add(mapped.id);
      videos.push(mapped);
      if (videos.length >= 40) break;
    }
  } catch (error) {
    console.warn('Could not load channel videos for', id, error);
  }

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

  return {
    ...summary,
    videos: videos.map((video) => ({
      ...video,
      channel: video.channel.name === '' ? channelInfo : video.channel,
    })),
  };
}
