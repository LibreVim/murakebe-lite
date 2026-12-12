import { z } from 'zod';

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

export const StreamInfoSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('dash'),
    manifestUrl: z.string(),
    maxHeight: z.number().nullable(),
  }),
  z.object({
    mode: z.literal('progressive'),
    url: z.string(),
    mimeType: z.string(),
    height: z.number().nullable(),
  }),
]);

export type StreamInfo = z.infer<typeof StreamInfoSchema>;

export const HealthSchema = z.object({
  ok: z.boolean(),
  version: z.string(),
  ytDlp: z.string().nullable(),
});

export type Health = z.infer<typeof HealthSchema>;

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
