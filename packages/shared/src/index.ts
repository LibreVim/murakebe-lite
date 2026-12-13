import { z } from 'zod';

/**
 * Languages the server can ask YouTube for metadata in. Keep this list in sync
 * with the web locale registry (`apps/web/src/i18n/registry.ts`).
 */
export const LANGUAGE_CODES = ['en', 'tr'] as const;

export const LanguageSchema = z.enum(LANGUAGE_CODES);

export type Language = z.infer<typeof LanguageSchema>;

export const ChannelSchema = z.object({
  id: z.string().nullable(),
  name: z.string(),
  avatar: z.string().nullable(),
});

export type Channel = z.infer<typeof ChannelSchema>;

export const SearchResultSchema = z.object({
  id: z.string(),
  title: z.string(),
  channel: ChannelSchema,
  thumbnail: z.string().nullable(),
  durationSeconds: z.number().nullable(),
  durationText: z.string().nullable(),
  viewsText: z.string().nullable(),
  publishedText: z.string().nullable(),
  live: z.boolean(),
});

export type SearchResult = z.infer<typeof SearchResultSchema>;

export const SearchResponseSchema = z.object({
  query: z.string(),
  results: z.array(SearchResultSchema),
  // Opaque token for the next page. Missing on older servers.
  continuation: z.string().nullable().default(null),
});

export type SearchResponse = z.infer<typeof SearchResponseSchema>;

export const VideoSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  channel: ChannelSchema,
  thumbnail: z.string().nullable(),
  durationSeconds: z.number().nullable(),
  durationText: z.string().nullable(),
  viewsText: z.string().nullable(),
  publishedText: z.string().nullable(),
  live: z.boolean(),
});

export type Video = z.infer<typeof VideoSchema>;

export const StreamQualitySchema = z.object({
  height: z.number().int(),
  width: z.number().int().nullable(),
  itag: z.string(),
});

export type StreamQuality = z.infer<typeof StreamQualitySchema>;

export const SubtitleTrackSchema = z.object({
  /** BCP-47-ish code from YouTube, for example `tr` or `pt-BR`. */
  language: z.string(),
  /** Human label already localised by the server. */
  label: z.string(),
  /** Same-origin proxy URL for the WebVTT file. */
  url: z.string(),
  /** Auto-generated captions rather than uploaded ones. */
  automatic: z.boolean().default(false),
});

export type SubtitleTrack = z.infer<typeof SubtitleTrackSchema>;

export const StreamInfoSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('dash'),
    manifestUrl: z.string(),
    maxHeight: z.number().nullable(),
    qualities: z.array(StreamQualitySchema).optional(),
    subtitles: z.array(SubtitleTrackSchema).default([]),
  }),
  z.object({
    mode: z.literal('progressive'),
    url: z.string(),
    mimeType: z.string(),
    height: z.number().nullable(),
    subtitles: z.array(SubtitleTrackSchema).default([]),
  }),
]);

export type StreamInfo = z.infer<typeof StreamInfoSchema>;

export const ChannelSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  avatar: z.string().nullable(),
  handle: z.string().nullable(),
  subscribersText: z.string().nullable(),
  videosText: z.string().nullable(),
  description: z.string().nullable(),
});

export type ChannelSummary = z.infer<typeof ChannelSummarySchema>;

export const ChannelSearchResponseSchema = z.object({
  query: z.string(),
  results: z.array(ChannelSummarySchema),
  continuation: z.string().nullable().default(null),
});

export type ChannelSearchResponse = z.infer<typeof ChannelSearchResponseSchema>;

export const ChannelPlaylistSchema = z.object({
  id: z.string(),
  title: z.string(),
  thumbnail: z.string().nullable(),
  /** YouTube's own badge, for example "21 videos". */
  videoCountText: z.string().nullable(),
});

export type ChannelPlaylist = z.infer<typeof ChannelPlaylistSchema>;

/** A community post shown on a channel page. Posts are read-only cards. */
export const ChannelPostSchema = z.object({
  id: z.string(),
  text: z.string(),
  publishedText: z.string().nullable(),
  likesText: z.string().nullable(),
  thumbnail: z.string().nullable(),
});

export type ChannelPost = z.infer<typeof ChannelPostSchema>;

export const ChannelPageSchema = ChannelSummarySchema.extend({
  banner: z.string().nullable(),
  videos: z.array(SearchResultSchema),
  // Optional so older/on-device servers can omit the lists without failing.
  playlists: z.array(ChannelPlaylistSchema).default([]),
  shorts: z.array(SearchResultSchema).default([]),
  posts: z.array(ChannelPostSchema).default([]),
  videosContinuation: z.string().nullable().default(null),
});

export type ChannelPage = z.infer<typeof ChannelPageSchema>;

/** One more page of a channel's video tab. */
export const VideoPageSchema = z.object({
  videos: z.array(SearchResultSchema),
  continuation: z.string().nullable().default(null),
});

export type VideoPage = z.infer<typeof VideoPageSchema>;

export const PlaylistSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  channel: ChannelSchema,
  thumbnail: z.string().nullable(),
  videoCountText: z.string().nullable(),
  viewsText: z.string().nullable(),
  updatedText: z.string().nullable(),
  videos: z.array(SearchResultSchema),
});

export type Playlist = z.infer<typeof PlaylistSchema>;

export const HealthSchema = z.object({
  ok: z.boolean(),
  version: z.string(),
  ytDlp: z.string().nullable(),
});

export type Health = z.infer<typeof HealthSchema>;

export const ToolsSchema = z.object({
  ytDlp: z.string().nullable(),
  ffmpeg: z.boolean(),
});

export type Tools = z.infer<typeof ToolsSchema>;

export const ExternalInfoSchema = z.object({
  platform: z.enum(['tiktok', 'instagram']),
  id: z.string(),
  title: z.string(),
  uploader: z.string().nullable(),
  durationSeconds: z.number().nullable(),
  thumbnail: z.string().nullable(),
  /** Same-origin, Range-capable proxy for the post's video. */
  mediaUrl: z.string(),
});

export type ExternalInfo = z.infer<typeof ExternalInfoSchema>;

export const ResolvedLinkSchema = z.object({
  url: z.string(),
});

export type ResolvedLink = z.infer<typeof ResolvedLinkSchema>;

export const YtDlpUpdateSchema = z.object({
  before: z.string().nullable(),
  after: z.string().nullable(),
  updated: z.boolean(),
  message: z.string(),
});

export type YtDlpUpdate = z.infer<typeof YtDlpUpdateSchema>;

export const ApiErrorSchema = z.object({
  error: z.string(),
  message: z.string(),
});

export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Formats a duration in seconds as `h:mm:ss` or `m:ss`. */
export function formatDuration(totalSeconds: number | null | undefined): string | null {
  if (totalSeconds == null || !Number.isFinite(totalSeconds) || totalSeconds < 0) return null;
  const seconds = Math.floor(totalSeconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
