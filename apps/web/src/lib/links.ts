/**
 * Turns pasted text into something the app can open. The search box doubles as
 * a link box: a YouTube watch/shorts/embed link, a youtu.be link, or a bare
 * 11-character id goes straight to the player; a playlist link goes to the
 * playlist page; a single TikTok or Instagram post opens in the clean external
 * player; anything else stays a search.
 */
export type ContentLink =
  | { kind: 'video'; id: string }
  | { kind: 'playlist'; id: string }
  | { kind: 'external'; platform: 'tiktok' | 'instagram'; url: string };

function externalLink(host: string, url: URL): ContentLink | null {
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);
  const normalized = new URL(url.toString());
  normalized.protocol = 'https:';

  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    const isPost =
      parts.includes('video') ||
      parts.includes('photo') ||
      host === 'vm.tiktok.com' ||
      host === 'vt.tiktok.com' ||
      (parts[0] === 't' && parts.length >= 2) ||
      (parts[0] === 'embed' && parts[1] === 'v2' && parts.length >= 3);
    return isPost ? { kind: 'external', platform: 'tiktok', url: normalized.toString() } : null;
  }

  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    const isPost =
      (parts[0] === 'p' && parts.length >= 2) ||
      (parts[0] === 'reel' && parts.length >= 2) ||
      (parts[0] === 'reels' && parts.length >= 2) ||
      (parts[0] === 'tv' && parts.length >= 2) ||
      (parts[0] === 'share' && parts.length >= 2) ||
      (parts.length >= 3 && ['p', 'reel', 'reels', 'tv'].includes(parts[1] ?? ''));
    return isPost ? { kind: 'external', platform: 'instagram', url: normalized.toString() } : null;
  }

  return null;
}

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

  const external = externalLink(host, url);
  if (external) return external;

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
    if (link.kind === 'video') return `/watch/${encodeURIComponent(link.id)}`;
    if (link.kind === 'playlist') return `/playlist/${encodeURIComponent(link.id)}`;
    return `/external?url=${encodeURIComponent(link.url)}`;
  }
  return `/results?q=${encodeURIComponent(input)}`;
}

/** Canonical YouTube link, used for sharing. */
export function youtubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
}

/**
 * The official single-post embed, used on Android where no local extractor is
 * available. It shows one post, never a feed.
 */
export function externalEmbedUrl(input: string): string | null {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const parts = url.pathname.replace(/\/+$/, '').split('/').filter(Boolean);

  if (host.endsWith('tiktok.com')) {
    const index = parts.findIndex((part) => part === 'video' || part === 'photo');
    const id = index >= 0 ? parts[index + 1] : undefined;
    return id && /^\d{6,}$/.test(id) ? `https://www.tiktok.com/embed/v2/${id}` : null;
  }

  if (host.endsWith('instagram.com')) {
    const index = parts.findIndex((part) => ['p', 'reel', 'reels', 'tv'].includes(part));
    const kind = index >= 0 ? parts[index] : undefined;
    const code = index >= 0 ? parts[index + 1] : undefined;
    if (!kind || !code || !/^[A-Za-z0-9_-]+$/.test(code)) return null;
    const normalized = kind === 'reels' ? 'reel' : kind;
    return `https://www.instagram.com/${normalized}/${code}/embed/`;
  }

  return null;
}
