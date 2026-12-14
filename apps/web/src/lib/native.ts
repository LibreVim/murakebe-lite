import { App } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle, registerPlugin } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

import type { Theme } from '@/hooks/useTheme';

export interface NativeDownloadOptions {
  id: string;
  kind: 'mp4' | 'mp3';
  height?: number;
  bitrate?: number;
}

export interface NativeDownloadResult {
  filename: string;
  location: string;
}

export interface NativeDownloadProgress {
  id: string;
  kind: 'mp4' | 'mp3';
  phase: 'preparing' | 'downloading' | 'converting';
  received: number;
  total: number;
}

interface MurakebeBridge {
  start(): Promise<{ port: number; baseUrl: string }>;
  download(options: NativeDownloadOptions): Promise<NativeDownloadResult>;
  cancelDownload(): Promise<void>;
  openLinkSettings(): Promise<void>;
  consumeSharedLink(): Promise<{ url: string | null }>;
  addListener(
    eventName: 'downloadProgress',
    listener: (progress: NativeDownloadProgress) => void,
  ): Promise<PluginListenerHandle>;
}

const Murakebe = registerPlugin<MurakebeBridge>('Murakebe');

let apiBase = '';

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

/** Hand a download to the on-device renderer (see AndroidDownloader.kt). */
export function downloadNative(options: NativeDownloadOptions): Promise<NativeDownloadResult> {
  return Murakebe.download(options);
}

export function cancelNativeDownload(): Promise<void> {
  return Murakebe.cancelDownload();
}

/** Open Android's "Open by default" screen for Murakebe (link handling). */
export function openLinkSettings(): Promise<void> {
  return Murakebe.openLinkSettings();
}

/** Read and clear a link that arrived through Android's share sheet. */
export function consumeSharedLink(): Promise<{ url: string | null }> {
  return Murakebe.consumeSharedLink();
}

export function onNativeDownloadProgress(
  listener: (progress: NativeDownloadProgress) => void,
): Promise<PluginListenerHandle> {
  return Murakebe.addListener('downloadProgress', listener);
}

/** Prefix a same-origin desktop path with the on-device server when running natively. */
export function apiUrl(path: string): string {
  if (!apiBase) return path;
  return path.startsWith('http') ? path : `${apiBase}${path}`;
}

export function syncStatusBar(theme: Theme): void {
  if (!isNative()) return;
  void StatusBar.setStyle({ style: theme === 'dark' ? Style.Dark : Style.Light }).catch(() => {
    /* the status bar is cosmetic; ignore failures */
  });
}

export async function bootstrapNative(): Promise<void> {
  if (!isNative()) return;

  document.documentElement.classList.add('capacitor-native');

  try {
    const { baseUrl } = await Murakebe.start();
    apiBase = baseUrl.replace(/\/$/, '');
  } catch (error) {
    console.error('murakebe: the local API server could not start', error);
    return;
  }

  void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => undefined);
  syncStatusBar(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');

  void App.addListener('backButton', ({ canGoBack }) => {
    if (canGoBack) {
      window.history.back();
    } else {
      void App.exitApp();
    }
  });
}
