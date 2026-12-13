/**
 * Turns pasted text into something the app can open. The search box doubles as
 * a link box: a YouTube watch/shorts/embed link, a youtu.be link, or a bare
 * 11-character id goes straight to the player; a playlist link goes to the
 * playlist page; anything else stays a search.
 */
export type ContentLink = { kind: 'video'; id: string } | { kind: 'playlist'; id: string };

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = new Set(['youtube.com', 'youtube-nocookie.com']);

export function parseContentLink(input: string): ContentLink | null {
  const value = input.trim();
  if (!value) return null;

  if (VIDEO_ID.test(value)) return { kind: 'video', id: value };

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  const path = url.pathname.replace(/\/+$/, '');

  if (host === 'youtu.be') {
    const id = path.split('/')[1];
    return id && VIDEO_ID.test(id) ? { kind: 'video', id } : null;
  }

  if (!YOUTUBE_HOSTS.has(host)) return null;

  if (path === '/watch') {
    const id = url.searchParams.get('v');
    return id && VIDEO_ID.test(id) ? { kind: 'video', id } : null;
  }

  if (path === '/playlist') {
    const list = url.searchParams.get('list');
    return list ? { kind: 'playlist', id: list } : null;
  }

  const [prefix, id] = path.split('/').filter(Boolean);
  if (prefix && ['shorts', 'embed', 'live', 'v'].includes(prefix) && id && VIDEO_ID.test(id)) {
    return { kind: 'video', id };
  }

  return null;
}

/** The path a search box submission should navigate to. */
export function searchTarget(input: string): string {
  const link = parseContentLink(input);
  if (link) {
    return link.kind === 'video'
      ? `/watch/${encodeURIComponent(link.id)}`
      : `/playlist/${encodeURIComponent(link.id)}`;
  }
  return `/results?q=${encodeURIComponent(input)}`;
}

/** Canonical YouTube link, used for sharing. */
export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
}
