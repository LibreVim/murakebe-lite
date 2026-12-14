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

export type DownloadKind = 'mp4' | 'mp3';

export const AUDIO_BITRATES = [320, 256, 192, 128] as const;

export interface DownloadRequest {
  kind: DownloadKind;
  /** MP4 only. */
  height?: number;
  /** MP3 only, in kbps. */
  bitrate?: number;
}

export interface PreparedDownload {
  path: string;
  filename: string;
  size: number;
  kind: DownloadKind;
  mimeType: string;
  cleanup: () => Promise<void>;
}

let ffmpegAvailable: Promise<boolean> | null = null;

export function hasFfmpeg(): Promise<boolean> {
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

export function normalizeAudioBitrate(value: unknown): number {
  const parsed = typeof value === 'string' ? Number.parseInt(value, 10) : Number(value);
  if (!Number.isFinite(parsed)) return 192;
  return AUDIO_BITRATES.reduce((closest, bitrate) =>
    Math.abs(bitrate - parsed) < Math.abs(closest - parsed) ? bitrate : closest,
  );
}

function isYouTubeUrl(sourceUrl: string): boolean {
  return /^https?:\/\/(?:www\.|m\.|music\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\//i.test(
    sourceUrl,
  );
}

function downloadArgs(
  dir: string,
  sourceUrl: string,
  request: DownloadRequest,
  merge: boolean,
): string[] {
  const output = join(dir, '%(title).120B [%(id)s].%(ext)s');
  const common = [
    '--no-playlist',
    '--no-warnings',
    '--no-progress',
    '--socket-timeout',
    '20',
    '--retries',
    '2',
  ];

  if (request.kind === 'mp3') {
    return [
      ...common,
      '-f',
      'ba/b',
      '--extract-audio',
      '--audio-format',
      'mp3',
      '--audio-quality',
      `${normalizeAudioBitrate(request.bitrate)}K`,
      '-o',
      output,
      sourceUrl,
    ];
  }

  const height = normalizeDownloadHeight(request.height);
  // TikTok and Instagram serve combined progressive files. Prefer H.264 so the
  // result plays in common browsers; the requested height is only a hint.
  const external = !isYouTubeUrl(sourceUrl);
  const format = external
    ? 'b[ext=mp4][vcodec=h264]/b[ext=mp4]/b'
    : merge
      ? `bv*[height<=${height}][ext=mp4][vcodec^=avc1]+ba[ext=m4a]/b[height<=${height}][ext=mp4]/b`
      : `b[height<=${Math.min(height, 720)}][ext=mp4]/b`;
  const useMerge = !external && merge;

  return [
    ...common,
    ...(useMerge ? ['--merge-output-format', 'mp4'] : []),
    '-f',
    format,
    '-o',
    output,
    sourceUrl,
  ];
}

export async function prepareDownload(
  sourceUrl: string,
  request: DownloadRequest,
): Promise<PreparedDownload> {
  const dir = await mkdtemp(join(tmpdir(), 'murakebe-download-'));
  const cleanup = () => rm(dir, { recursive: true, force: true }).catch(() => undefined);

  try {
    const merge = await hasFfmpeg();
    if (request.kind === 'mp3' && !merge) {
      throw new StreamUnavailableError('MP3 downloads need ffmpeg on this machine', 503);
    }

    try {
      await execFileAsync(YTDLP, downloadArgs(dir, sourceUrl, request, merge), {
        timeout: DOWNLOAD_TIMEOUT_MS,
        maxBuffer: 16 * 1024 * 1024,
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.warn('yt-dlp download failed for', sourceUrl, message);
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

    const extension = request.kind === 'mp3' ? '.mp3' : '.mp4';
    const files = (await readdir(dir)).filter((name) => name.endsWith(extension));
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
      kind: request.kind,
      mimeType: request.kind === 'mp3' ? 'audio/mpeg' : 'video/mp4',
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
