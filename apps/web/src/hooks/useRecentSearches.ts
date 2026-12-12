import { useCallback, useState } from 'react';

const STORAGE_KEY = 'mihrab-recent-searches';
const MAX_ITEMS = 5;

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string').slice(0, MAX_ITEMS);
  } catch {
    return [];
  }
}

function writeRecent(items: string[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage failures.
  }
}

export function useRecentSearches() {
  const [recent, setRecent] = useState<string[]>(readRecent);

  const add = useCallback((query: string) => {
    const value = query.trim();
    if (!value) return;

    setRecent((previous) => {
      const next = [
        value,
        ...previous.filter((item) => item.toLowerCase() !== value.toLowerCase()),
      ].slice(0, MAX_ITEMS);
      writeRecent(next);
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    writeRecent([]);
    setRecent([]);
  }, []);

  return { recent, add, clear };
}
