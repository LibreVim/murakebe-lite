import { createReadStream, existsSync } from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import { type Language, LanguageSchema } from '@mihrab/shared';
import Fastify from 'fastify';
import { contentDisposition, normalizeDownloadHeight, prepareDownload } from './download.js';
import {
  getManifest,
  getStreamInfo,
  getYtDlpVersion,
  proxyMedia,
  StreamUnavailableError,
} from './stream.js';
import {
  getChannel,
  getPlaylist,
  getVideo,
  isChannelId,
  isPlaylistId,
  isVideoId,
  searchChannels,
  searchVideos,
} from './youtube.js';

const VERSION = '0.1.0';
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 8787);

/** Unknown or missing languages fall back to English instead of failing. */
function readLanguage(query: unknown): Language {
  const value = (query as { lang?: unknown } | null | undefined)?.lang;
  const parsed = LanguageSchema.safeParse(value);
  return parsed.success ? parsed.data : 'en';
}

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
  },
});

await app.register(cors, {
  origin: true,
  methods: ['GET', 'HEAD', 'OPTIONS'],
  exposedHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges', 'Content-Disposition'],
});

app.get('/api/health', async () => ({
  ok: true,
  version: VERSION,
  ytDlp: await getYtDlpVersion(),
}));

app.get('/api/search', async (request, reply) => {
  const query = (request.query as { q?: unknown }).q;
  if (typeof query !== 'string' || query.trim().length === 0) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Missing search query' });
  }

  const q = query.trim().slice(0, 200);
  const lang = readLanguage(request.query);

  try {
    return await searchVideos(q, lang);
  } catch (error) {
    request.log.error({ err: error }, 'search failed');
    return reply.code(502).send({
      error: 'search_failed',
      message: 'Search is unavailable right now. Try again in a moment.',
    });
  }
});

app.get('/api/channels', async (request, reply) => {
  const query = (request.query as { q?: unknown }).q;
  if (typeof query !== 'string' || query.trim().length === 0) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Missing search query' });
  }

  const q = query.trim().slice(0, 200);
  const lang = readLanguage(request.query);

  try {
    return await searchChannels(q, lang);
  } catch (error) {
    request.log.error({ err: error }, 'channel search failed');
    return reply.code(502).send({
      error: 'search_failed',
      message: 'Channel search is unavailable right now. Try again in a moment.',
    });
  }
});

app.get('/api/channel/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  if (!isChannelId(id)) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid channel id' });
  }

  const lang = readLanguage(request.query);

  try {
    const channel = await getChannel(id, lang);
    if (!channel) {
      return reply.code(404).send({ error: 'not_found', message: 'This channel is not available' });
    }
    return channel;
  } catch (error) {
    request.log.error({ err: error, id }, 'channel lookup failed');
    return reply.code(502).send({
      error: 'channel_failed',
      message: 'Could not load this channel. Try again in a moment.',
    });
  }
});

app.get('/api/playlist/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  if (!isPlaylistId(id)) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid playlist id' });
  }

  const lang = readLanguage(request.query);

  try {
    const playlist = await getPlaylist(id, lang);
    if (!playlist) {
      return reply
        .code(404)
        .send({ error: 'not_found', message: 'This playlist is not available' });
    }
    return playlist;
  } catch (error) {
    request.log.error({ err: error, id }, 'playlist lookup failed');
    return reply.code(502).send({
      error: 'playlist_failed',
      message: 'Could not load this playlist. Try again in a moment.',
    });
  }
});

app.get('/api/video/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  if (!isVideoId(id)) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid video id' });
  }

  const lang = readLanguage(request.query);

  try {
    const video = await getVideo(id, lang);
    if (!video) {
      return reply.code(404).send({ error: 'not_found', message: 'This video is not available' });
    }
    return video;
  } catch (error) {
    request.log.error({ err: error }, 'video lookup failed');
    return reply.code(502).send({
      error: 'video_failed',
      message: 'Could not load this video. Try again in a moment.',
    });
  }
});

app.get('/api/download/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  if (!isVideoId(id)) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid video id' });
  }

  const height = normalizeDownloadHeight((request.query as { height?: unknown }).height);

  try {
    const file = await prepareDownload(id, height);
    reply.raw.on('close', () => void file.cleanup());

    return reply
      .header('content-type', 'video/mp4')
      .header('content-length', String(file.size))
      .header('content-disposition', contentDisposition(file.filename))
      .header('cache-control', 'no-store')
      .send(createReadStream(file.path));
  } catch (error) {
    request.log.warn({ err: error, id, height }, 'download failed');
    const status = error instanceof StreamUnavailableError ? error.statusCode : 502;
    return reply.code(status).send({
      error: 'download_failed',
      message: error instanceof Error ? error.message : 'The download could not be prepared.',
    });
  }
});

app.get('/api/stream/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  if (!isVideoId(id)) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid video id' });
  }

  try {
    return await getStreamInfo(id);
  } catch (error) {
    request.log.warn({ err: error, id }, 'stream info failed');
    const status = error instanceof StreamUnavailableError ? error.statusCode : 502;
    return reply.code(status).send({
      error: 'stream_unavailable',
      message: error instanceof Error ? error.message : 'Could not prepare this video',
    });
  }
});

app.get('/api/stream/:id/manifest.mpd', async (request, reply) => {
  const { id } = request.params as { id: string };
  if (!isVideoId(id)) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid video id' });
  }

  try {
    const manifest = await getManifest(id);
    return reply
      .header('content-type', 'application/dash+xml; charset=utf-8')
      .header('cache-control', 'private, max-age=300')
      .send(manifest);
  } catch (error) {
    request.log.warn({ err: error, id }, 'manifest failed');
    const status = error instanceof StreamUnavailableError ? error.statusCode : 502;
    return reply.code(status).send({
      error: 'stream_unavailable',
      message: error instanceof Error ? error.message : 'Could not prepare this video',
    });
  }
});

app.get('/api/stream/:id/media', async (request, reply) => {
  const { id } = request.params as { id: string };
  const itag = (request.query as { itag?: unknown }).itag;

  if (!isVideoId(id) || typeof itag !== 'string' || itag.length === 0) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid media request' });
  }

  const range = typeof request.headers.range === 'string' ? request.headers.range : undefined;

  try {
    const result = await proxyMedia(id, itag, range);
    if (!result.body) {
      return reply.code(502).send({ error: 'stream_unavailable', message: 'Empty response' });
    }

    if (result.abort) {
      reply.raw.on('close', () => result.abort?.abort());
    }

    reply.code(result.status);
    for (const [name, value] of Object.entries(result.headers)) {
      reply.header(name, value);
    }

    return reply.send(Readable.fromWeb(result.body as Parameters<typeof Readable.fromWeb>[0]));
  } catch (error) {
    request.log.warn({ err: error, id, itag }, 'media proxy failed');
    const status = error instanceof StreamUnavailableError ? error.statusCode : 502;
    return reply.code(status).send({
      error: 'stream_unavailable',
      message: error instanceof Error ? error.message : 'Could not load this video',
    });
  }
});

const webDist = fileURLToPath(new URL('../../web/dist', import.meta.url));

if (existsSync(webDist)) {
  await app.register(fastifyStatic, {
    root: webDist,
    prefix: '/assets/',
    decorateReply: true,
  });

  app.get('/', (_request, reply) => reply.sendFile('index.html'));

  app.setNotFoundHandler((request, reply) => {
    if (request.raw.url?.startsWith('/api/')) {
      return reply.code(404).send({ error: 'not_found', message: 'Not found' });
    }
    return reply.sendFile('index.html');
  });
}

try {
  await app.listen({ host: HOST, port: PORT });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    app.close().finally(() => process.exit(0));
  });
}
