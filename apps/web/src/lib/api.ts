import {
  type ChannelPage,
  ChannelPageSchema,
  type ChannelSearchResponse,
  ChannelSearchResponseSchema,
  type ExternalInfo,
  ExternalInfoSchema,
  type Health,
  HealthSchema,
  type Playlist,
  PlaylistSchema,
  type ResolvedLink,
  ResolvedLinkSchema,
  type SearchResponse,
  SearchResponseSchema,
  type StreamInfo,
  StreamInfoSchema,
  type Tools,
  ToolsSchema,
  type Video,
  type VideoPage,
  VideoPageSchema,
  VideoSchema,
  type YtDlpUpdate,
  YtDlpUpdateSchema,
} from '@murakebe/shared';
import type { ZodType } from 'zod';

import { apiLanguage } from '@/lib/language';
import { apiUrl } from '@/lib/native';

export class ApiError extends Error {
  status: number;
  code: string | null;

  constructor(message: string, status: number, code: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Every data request carries the interface language so YouTube text matches the UI. */
function withLanguage(path: string): string {
  const separator = path.includes('?') ? '&' : '?';
  return `${path}${separator}lang=${encodeURIComponent(apiLanguage())}`;
}

async function request<T>(path: string, schema: ZodType<T>, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(withLanguage(path)), {
      ...init,
      headers: { Accept: 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiError('network', 0, 'network');
  }

  const body = await response.text();

  let data: unknown = null;
  if (body) {
    try {
      data = JSON.parse(body);
    } catch {
      throw new ApiError('bad_response', response.status, 'bad_response');
    }
  }

  if (!response.ok) {
    const payload = (data ?? {}) as { message?: unknown; error?: unknown };
    throw new ApiError(
      typeof payload.message === 'string' ? payload.message : 'request_failed',
      response.status,
      typeof payload.error === 'string' ? payload.error : null,
    );
  }

  return schema.parse(data);
}

export const api = {
  search: (query: string, continuation?: string | null): Promise<SearchResponse> =>
    request(
      `/api/search?q=${encodeURIComponent(query)}${
        continuation ? `&continuation=${encodeURIComponent(continuation)}` : ''
      }`,
      SearchResponseSchema,
    ),

  searchChannels: (query: string, continuation?: string | null): Promise<ChannelSearchResponse> =>
    request(
      `/api/channels?q=${encodeURIComponent(query)}${
        continuation ? `&continuation=${encodeURIComponent(continuation)}` : ''
      }`,
      ChannelSearchResponseSchema,
    ),

  channel: (id: string): Promise<ChannelPage> =>
    request(`/api/channel/${encodeURIComponent(id)}`, ChannelPageSchema),

  channelVideos: (id: string, continuation: string): Promise<VideoPage> =>
    request(
      `/api/channel/${encodeURIComponent(id)}/videos?continuation=${encodeURIComponent(
        continuation,
      )}`,
      VideoPageSchema,
    ),

  video: (id: string): Promise<Video> =>
    request(`/api/video/${encodeURIComponent(id)}`, VideoSchema),

  playlist: (id: string): Promise<Playlist> =>
    request(`/api/playlist/${encodeURIComponent(id)}`, PlaylistSchema),

  external: (url: string): Promise<ExternalInfo> =>
    request(`/api/external?url=${encodeURIComponent(url)}`, ExternalInfoSchema),

  resolveLink: (url: string): Promise<ResolvedLink> =>
    request(`/api/resolve?url=${encodeURIComponent(url)}`, ResolvedLinkSchema),

  stream: (id: string): Promise<StreamInfo> =>
    request(`/api/stream/${encodeURIComponent(id)}`, StreamInfoSchema),

  health: (): Promise<Health> => request('/api/health', HealthSchema),

  tools: (): Promise<Tools> => request('/api/tools', ToolsSchema),

  updateYtDlp: (): Promise<YtDlpUpdate> =>
    request('/api/tools/ytdlp/update', YtDlpUpdateSchema, { method: 'POST' }),
};

/** React Query retry policy: never retry a client error, retry server errors once. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}
