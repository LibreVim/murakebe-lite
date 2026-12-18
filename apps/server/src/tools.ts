import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { hasFfmpeg } from './download.js';
import { getYtDlpVersion, invalidateYtDlpVersion } from './stream.js';

const execFileAsync = promisify(execFile);

const YTDLP = process.env.YTDLP_PATH ?? 'yt-dlp';
const UPDATE_TIMEOUT_MS = 3 * 60 * 1000;
const AUTO_UPDATE_DELAY_MS = 20_000;
const AUTO_UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;

export interface ToolStatus {
  ytDlp: string | null;
  ffmpeg: boolean;
}

export interface UpdateResult {
  before: string | null;
  after: string | null;
  updated: boolean;
  message: string;
}

export async function getToolStatus(): Promise<ToolStatus> {
  const [ytDlp, ffmpeg] = await Promise.all([getYtDlpVersion(), hasFfmpeg()]);
  return { ytDlp, ffmpeg };
}

/**
 * `yt-dlp -U` upgrades a standalone binary in place. Package-manager installs
 * (pip, distro packages) usually refuse and ask for their own upgrade path, so
 * a refusal is reported as a message, not as a failed request.
 */
export async function updateYtDlp(): Promise<UpdateResult> {
  const before = await getYtDlpVersion(true);

  let message = '';
  try {
    const { stdout, stderr } = await execFileAsync(YTDLP, ['-U'], {
      timeout: UPDATE_TIMEOUT_MS,
      maxBuffer: 4 * 1024 * 1024,
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });
    message = `${stdout}\n${stderr}`.trim();
  } catch (error) {
    const parts = [error instanceof Error ? error.message : String(error)];
    if (error != null && typeof error === 'object') {
      const { stdout, stderr } = error as { stdout?: string; stderr?: string };
      if (stdout) parts.unshift(stdout);
      if (stderr) parts.unshift(stderr);
    }
    message = parts.join('\n').trim();
  }

  invalidateYtDlpVersion();
  const after = await getYtDlpVersion(true);
  return {
    before,
    after,
    updated: before !== after,
    message: message.split('\n').slice(-4).join('\n').slice(0, 600),
  };
}

/**
 * One attempt shortly after launch, then daily. Errors stay in the log: an
 * unavailable or read-only install must never keep the app from starting.
 */
export function scheduleYtDlpUpdate(log: {
  info: (message: string) => void;
  warn: (message: string, error?: unknown) => void;
}): void {
  if (process.env.MURAKABE_AUTO_UPDATE === 'off') return;

  const run = async () => {
    try {
      const result = await updateYtDlp();
      if (result.updated) {
        log.info(`yt-dlp updated ${result.before ?? '?'} → ${result.after ?? '?'}`);
      } else {
        log.info(`yt-dlp is current (${result.after ?? 'unknown'})`);
      }
    } catch (error) {
      log.warn('yt-dlp auto-update failed', error);
    }
  };

  const first = setTimeout(() => void run(), AUTO_UPDATE_DELAY_MS);
  first.unref?.();
  const daily = setInterval(() => void run(), AUTO_UPDATE_INTERVAL_MS);
  daily.unref?.();
}
