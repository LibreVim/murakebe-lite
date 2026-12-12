import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';

import type { Theme } from '@/hooks/useTheme';

interface MihrabBridge {
  start(): Promise<{ port: number; baseUrl: string }>;
}

const Mihrab = registerPlugin<MihrabBridge>('Mihrab');

let apiBase = '';

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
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
    const { baseUrl } = await Mihrab.start();
    apiBase = baseUrl.replace(/\/$/, '');
  } catch (error) {
    console.error('mihrab: the local API server could not start', error);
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
