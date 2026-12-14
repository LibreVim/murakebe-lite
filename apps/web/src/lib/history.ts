import { useSyncExternalStore } from 'react';

import { readStored } from '@/lib/storage';

/**
 * Watch history lives only in this browser/app storage. It exists to answer two
 * questions: "what was I watching?" and "where was I?" — nothing is uploaded.
 */
export type HistorySource = 'youtube';

export interface HistoryEntry {
  id: string;
  title: string;
  channelId: string | null;
  channelName: string;
  thumbnail: string | null;
  durationSeconds: number | null;
  positionSeconds: number;
  watchedAt: number;
  source: HistorySource;
  url: string;
}

export interface WatchInput {
  id: string;
  title: string;
  channelId: string | null;
  channelName: string;
  thumbnail: string | null;
  durationSeconds: number | null;
  source?: HistorySource;
  url?: string;
}

const STORAGE_KEY = 'murakebe-history';
const LIMIT = 300;
const RESUME_MIN_SECONDS = 10;
const RESUME_END_MARGIN = 15;

const EMPTY: HistoryEntry[] = [];
let cache: HistoryEntry[] | null = null;
const listeners = new Set<() => void>();

function finiteOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function isEntry(value: unknown): value is HistoryEntry {
  if (value == null || typeof value !== 'object') return false;
  const entry = value as Partial<HistoryEntry>;
  return (
    typeof entry.id === 'string' &&
    entry.id.length > 0 &&
    typeof entry.title === 'string' &&
    typeof entry.watchedAt === 'number' &&
    typeof entry.positionSeconds === 'number'
  );
}

function read(): HistoryEntry[] {
  if (typeof localStorage === 'undefined') return EMPTY;
  try {
    const raw = readStored(STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    const entries = Array.isArray(parsed)
      ? parsed
      : parsed != null &&
          typeof parsed === 'object' &&
          Array.isArray((parsed as { entries?: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries
        : [];
    return entries.filter(isEntry).slice(0, LIMIT);
  } catch {
    return EMPTY;
  }
}

function snapshot(): HistoryEntry[] {
  cache ??= read();
  return cache;
}

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function persist(entries: HistoryEntry[]): void {
  cache = entries;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, entries }));
  } catch {
    // History still works for this session even if storage is full or blocked.
  }
  emit();
}

function normalizePosition(position: number, duration: number | null): number {
  if (!Number.isFinite(position) || position < 0) return 0;
  if (duration != null && duration > 0 && position >= duration - RESUME_END_MARGIN) {
    // Near the end counts as finished, so the next open starts from the top.
    return 0;
  }
  return position;
}

/** Called when a video page opens. Keeps an existing position untouched. */
export function recordWatch(input: WatchInput): void {
  const entries = snapshot();
  const existing = entries.find((entry) => entry.id === input.id);
  const durationSeconds = finiteOrNull(input.durationSeconds) ?? existing?.durationSeconds ?? null;

  const entry: HistoryEntry = {
    id: input.id,
    title: input.title,
    channelId: input.channelId,
    channelName: input.channelName,
    thumbnail: input.thumbnail,
    durationSeconds,
    positionSeconds: existing?.positionSeconds ?? 0,
    watchedAt: Date.now(),
    source: input.source ?? 'youtube',
    url: input.url ?? `https://www.youtube.com/watch?v=${encodeURIComponent(input.id)}`,
  };

  persist([entry, ...entries.filter((item) => item.id !== input.id)].slice(0, LIMIT));
}

/** Called periodically while a video plays. */
export function saveProgress(id: string, position: number, duration: number | null): void {
  const entries = snapshot();
  const index = entries.findIndex((entry) => entry.id === id);
  if (index === -1) return;

  const current = entries[index];
  if (!current) return;

  const total = finiteOrNull(duration) ?? current.durationSeconds;
  const positionSeconds = normalizePosition(position, total);
  if (positionSeconds === current.positionSeconds && total === current.durationSeconds) return;

  const next = entries.slice();
  next[index] = {
    ...current,
    durationSeconds: total,
    positionSeconds,
    watchedAt: Date.now(),
  };
  persist(next);
}

export function removeHistoryEntry(id: string): void {
  persist(snapshot().filter((entry) => entry.id !== id));
}

export function clearHistory(): void {
  persist([]);
}

export function getHistoryEntry(id: string): HistoryEntry | null {
  return snapshot().find((entry) => entry.id === id) ?? null;
}

/** Seconds to seek to when reopening, or null when starting from the top. */
export function resumePosition(id: string): number | null {
  const entry = getHistoryEntry(id);
  if (!entry) return null;
  const duration = entry.durationSeconds;
  if (duration == null || duration <= 0) return null;
  if (entry.positionSeconds < RESUME_MIN_SECONDS) return null;
  if (entry.positionSeconds >= duration - RESUME_END_MARGIN) return null;
  return entry.positionSeconds;
}

export function useHistory(): HistoryEntry[] {
  return useSyncExternalStore(subscribe, snapshot, () => EMPTY);
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return;
    cache = read();
    emit();
  });
}
