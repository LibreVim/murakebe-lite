import {
  type ChannelPage,
  ChannelPageSchema,
  type ChannelSearchResponse,
  ChannelSearchResponseSchema,
  type Health,
  HealthSchema,
  type SearchResponse,
  SearchResponseSchema,
  type StreamInfo,
  StreamInfoSchema,
  type Video,
  VideoSchema,
} from '@mihrab/shared';
import type { ZodType } from 'zod';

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

async function request<T>(path: string, schema: ZodType<T>): Promise<T> {
  const response = await fetch(apiUrl(path), { headers: { Accept: 'application/json' } });
  const body = await response.text();

  let data: unknown = null;
  if (body) {
    try {
      data = JSON.parse(body);
    } catch {
      throw new ApiError('The server returned an unexpected response.', response.status);
    }
  }

  if (!response.ok) {
    const payload = (data ?? {}) as { message?: unknown; error?: unknown };
    throw new ApiError(
      typeof payload.message === 'string' ? payload.message : `Request failed (${response.status})`,
      response.status,
      typeof payload.error === 'string' ? payload.error : null,
    );
  }

  return schema.parse(data);
}

export const api = {
  search: (query: string): Promise<SearchResponse> =>
    request(`/api/search?q=${encodeURIComponent(query)}`, SearchResponseSchema),

  searchChannels: (query: string): Promise<ChannelSearchResponse> =>
    request(`/api/channels?q=${encodeURIComponent(query)}`, ChannelSearchResponseSchema),

  channel: (id: string): Promise<ChannelPage> =>
    request(`/api/channel/${encodeURIComponent(id)}`, ChannelPageSchema),

  video: (id: string): Promise<Video> =>
    request(`/api/video/${encodeURIComponent(id)}`, VideoSchema),

  stream: (id: string): Promise<StreamInfo> =>
    request(`/api/stream/${encodeURIComponent(id)}`, StreamInfoSchema),

  health: (): Promise<Health> => request('/api/health', HealthSchema),
};

/** React Query retry policy: never retry a client error, retry server errors once. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < 1;
}
