import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';

import { StreamUnavailableError } from './stream.js';

const execFileAsync = promisify(execFile);

const YTDLP = process.env.YTDLP_PATH ?? 'yt-dlp';
const FFMPEG = process.env.FFMPEG_PATH ?? 'ffmpeg';
const DOWNLOAD_TIMEOUT_MS = 30 * 60 * 1000;

export interface PreparedDownload {
  path: string;
  filename: string;
  size: number;
  cleanup: () => Promise<void>;
}

let ffmpegAvailable: Promise<boolean> | null = null;

function hasFfmpeg(): Promise<boolean> {
  ffmpegAvailable ??= execFileAsync(FFMPEG, ['-version'], { timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  return ffmpegAvailable;
}

export function normalizeDownloadHeight(value: unknown): number {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : Number(value);
  if (!Number.isFinite(parsed)) return 1080;
  return Math.min(1080, Math.max(144, Math.round(parsed)));
}

export async function prepareDownload(id: string, height: number): Promise<PreparedDownload> {
  const dir = await mkdtemp(join(tmpdir(), 'mihrab-download-'));
  const cleanup = () => rm(dir, { recursive: true, force: true }).catch(() => undefined);

  try {
    const merge = await hasFfmpeg();
    const format = merge
      ? `bv*[height<=${height}][ext=mp4][vcodec^=avc1]+ba[ext=m4a]/b[height<=${height}][ext=mp4]/b`
      : `b[height<=${Math.min(height, 720)}][ext=mp4]/b`;

    const args = [
      '--no-playlist',
      '--no-warnings',
      '--no-progress',
      '--socket-timeout',
      '20',
      '--retries',
      '2',
      ...(merge ? ['--merge-output-format', 'mp4'] : []),
      '-f',
      format,
      '-o',
      join(dir, '%(title).120B [%(id)s].%(ext)s'),
      `https://www.youtube.com/watch?v=${id}`,
    ];

    try {
      await execFileAsync(YTDLP, args, {
        timeout: DOWNLOAD_TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn('yt-dlp download failed for', id, message);
      if (
        /private video|video unavailable|this video is unavailable|has been removed|not available|does not exist|removed by the uploader|members-only/i.test(
          message,
        )
      ) {
        throw new StreamUnavailableError('This video is not available', 404);
      }
      if (/timed out/i.test(message)) {
        throw new StreamUnavailableError('The download took too long. Try a lower quality.', 504);
      }
      throw new StreamUnavailableError('The download could not be prepared. Try again.', 502);
    }

    const files = (await readdir(dir)).filter((name) => name.endsWith('.mp4'));
    const filename = files[0];
    if (!filename) {
      throw new StreamUnavailableError('The download could not be prepared. Try again.', 502);
    }

    const path = join(dir, filename);
    const { size } = await stat(path);
    if (size <= 0) {
      throw new StreamUnavailableError('The download was empty. Try again.', 502);
    }

    return {
      path,
      filename: basename(filename),
      size,
      cleanup,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

/** Build a Content-Disposition value that survives non-ASCII video titles. */
export function contentDisposition(filename: string): string {
  const fallback = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
