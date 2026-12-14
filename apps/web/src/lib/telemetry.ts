import { Capacitor } from '@capacitor/core';
import { useSyncExternalStore } from 'react';

import { readStored } from '@/lib/storage';

/**
 * The counter.
 *
 * What leaves the device: a random install id, the platform, the app version,
 * the language and nothing else. The server derives the country from the
 * request at Cloudflare's edge and never stores the IP address. No search
 * terms, no video ids, no watch history, ever.
 *
 * It is on by default and can be switched off in Settings. One request per
 * calendar day (UTC), four seconds at most, and a failure is silent.
 */
export const TELEMETRY_ENDPOINT = (
  (import.meta.env.VITE_TELEMETRY_ENDPOINT as string | undefined) ??
  'https://murakebe-telemetry.murakebe.workers.dev'
).replace(/\/+$/, '');

const STORAGE_KEY = 'murakebe-telemetry';
const TIMEOUT_MS = 4_000;

export interface TelemetryState {
  version: 1;
  enabled: boolean;
  install: string;
  lastPing: string | null;
}

export interface TelemetryPayload {
  install: string;
  platform: string;
  version: string;
  locale: string;
}

function newInstallId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // Fall through to the manual generator below.
  }
  const bytes = new Uint8Array(16);
  try {
    crypto.getRandomValues(bytes);
  } catch {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function fresh(): TelemetryState {
  return { version: 1, enabled: true, install: newInstallId(), lastPing: null };
}

function read(): TelemetryState {
  const raw = readStored(STORAGE_KEY);
  if (!raw) {
    const created = fresh();
    persist(created);
    return created;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed == null || typeof parsed !== 'object') return fresh();
    const state = parsed as Partial<TelemetryState>;
    return {
      version: 1,
      // An explicit "off" is respected forever; only a missing value defaults on.
      enabled: state.enabled !== false,
      install:
        typeof state.install === 'string' && state.install.length >= 16
          ? state.install
          : newInstallId(),
      lastPing: typeof state.lastPing === 'string' ? state.lastPing : null,
    };
  } catch {
    return fresh();
  }
}

let cache: TelemetryState | null = null;
const listeners = new Set<() => void>();

function snapshot(): TelemetryState {
  cache ??= read();
  return cache;
}

function persist(next: TelemetryState): void {
  cache = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The counter still works for this session.
  }
}

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function platform(): string {
  try {
    const native = Capacitor.getPlatform();
    if (native === 'android' || native === 'ios') return native;
  } catch {
    // Plain browser or an older WebView without the bridge.
  }
  if (typeof navigator === 'undefined') return 'web';
  const agentData = (navigator as Navigator & { userAgentData?: { platform?: string } })
    .userAgentData;
  const hint = agentData?.platform ?? navigator.platform ?? '';
  if (/win/i.test(hint)) return 'windows';
  if (/mac/i.test(hint)) return 'macos';
  if (/linux|android/i.test(hint)) return 'linux';
  return 'web';
}

function locale(): string {
  if (typeof document !== 'undefined' && document.documentElement.lang) {
    return document.documentElement.lang;
  }
  return 'en';
}

function utcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Exactly what a ping would contain right now; also used by the settings view. */
export function telemetryPayload(state: TelemetryState = snapshot()): TelemetryPayload {
  return {
    install: state.install,
    platform: platform(),
    version: __APP_VERSION__,
    locale: locale(),
  };
}

export function setTelemetryEnabled(enabled: boolean): void {
  persist({ ...snapshot(), enabled });
  emit();
}

export function resetInstallId(): void {
  persist({ ...snapshot(), install: newInstallId(), lastPing: null });
  emit();
}

export function useTelemetry(): TelemetryState {
  return useSyncExternalStore(subscribe, snapshot, () => snapshot());
}

/** Fire-and-forget. Never blocks the UI and never retries within a day. */
export async function sendPingIfDue(): Promise<void> {
  if (import.meta.env.DEV) return;
  if (!TELEMETRY_ENDPOINT) return;

  const state = snapshot();
  if (!state.enabled) return;

  const day = utcDay();
  if (state.lastPing === day) return;

  // Recorded before the request so a hung network cannot cause a retry storm.
  persist({ ...state, lastPing: day });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    await fetch(`${TELEMETRY_ENDPOINT}/v1/ping`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(telemetryPayload(state)),
      keepalive: true,
      signal: controller.signal,
    });
  } catch {
    // Offline, blocked or slow: the counter is never worth an error message.
  } finally {
    clearTimeout(timer);
  }
}
