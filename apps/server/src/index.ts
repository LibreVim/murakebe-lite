import { existsSync } from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import {
  getManifest,
  getStreamInfo,
  getYtDlpVersion,
  proxyMedia,
  StreamUnavailableError,
} from './stream.js';
import { getVideo, isVideoId, searchVideos } from './youtube.js';

const VERSION = '0.1.0';
const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.PORT ?? 8787);

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
  },
});

await app.register(cors, {
  origin: true,
  methods: ['GET', 'HEAD', 'OPTIONS'],
  exposedHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges'],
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

  try {
    return await searchVideos(q);
  } catch (error) {
    request.log.error({ err: error }, 'search failed');
    return reply.code(502).send({
      error: 'search_failed',
      message: 'Search is unavailable right now. Try again in a moment.',
    });
  }
});

app.get('/api/video/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  if (!isVideoId(id)) {
    return reply.code(400).send({ error: 'invalid_request', message: 'Invalid video id' });
  }

  try {
    const video = await getVideo(id);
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
