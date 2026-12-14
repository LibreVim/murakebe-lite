import { randomUUID } from 'node:crypto';

import type { Language } from '@murakebe/shared';
import { LRUCache } from 'lru-cache';

/**
 * Continuations are live youtubei.js feed objects, not serialisable strings.
 * The client only ever sees a random token; the feed stays here, in memory,
 * and dies with the process. That also keeps the extraction details off the
 * client and out of URLs.
 */
export interface ContinuationFeed {
  readonly has_continuation: boolean;
  getContinuation(): Promise<ContinuationFeed>;
}

export type FeedKind = 'search' | 'channels' | 'channel-videos';

interface StoredFeed {
  feed: ContinuationFeed;
  kind: FeedKind;
  lang: Language;
}

const TOKEN_TTL_MS = 15 * 60 * 1000;

const feeds = new LRUCache<string, StoredFeed>({ max: 300, ttl: TOKEN_TTL_MS });

export class InvalidContinuationError extends Error {
  constructor() {
    super('This continuation is no longer valid');
    this.name = 'InvalidContinuationError';
  }
}

/** Stores a feed and returns the token that will fetch its next page. */
export function rememberFeed(
  feed: ContinuationFeed,
  kind: FeedKind,
  lang: Language,
): string | null {
  let hasMore = false;
  try {
    hasMore = feed.has_continuation;
  } catch {
    hasMore = false;
  }
  if (!hasMore) return null;

  const token = randomUUID();
  feeds.set(token, { feed, kind, lang });
  return token;
}

/** Looks up a token, checking that it belongs to this kind and language. */
export function recallFeed(token: string, kind: FeedKind, lang: Language): ContinuationFeed | null {
  const entry = feeds.get(token);
  if (!entry || entry.kind !== kind || entry.lang !== lang) return null;
  return entry.feed;
}
