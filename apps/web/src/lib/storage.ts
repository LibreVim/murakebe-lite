/**
 * Storage keys moved from the old `mihrab-*` names to `murakebe-*`. Anything
 * written before the rename is carried across exactly once, so a returning
 * user keeps their theme, language, settings and watch history.
 */
const PREFIX = 'murakebe-';
const LEGACY_PREFIX = 'mihrab-';

export function readStored(key: string): string | null {
  try {
    const current = localStorage.getItem(key);
    if (current != null) return current;
    if (!key.startsWith(PREFIX)) return null;
    const legacyKey = LEGACY_PREFIX + key.slice(PREFIX.length);
    const legacy = localStorage.getItem(legacyKey);
    if (legacy == null) return null;
    localStorage.setItem(key, legacy);
    localStorage.removeItem(legacyKey);
    return legacy;
  } catch {
    return null;
  }
}
