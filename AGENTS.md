# Murakebe — agent instructions

Read `docs/handoff.md` first, then `docs/roadmap.md`. One task per session.
At the end of a session, update `docs/handoff.md` (status, next single task,
blockers) and commit. If a decision changes architecture, add one line to
`docs/decisions.md`.

## What this is

A quiet YouTube client: search, watch, leave.

- **Deep Focus:** no feed, no recommendations, comments, or autoplay. Ever.
- **No ads / no account:** clean playback never loads ads; playback choice is
  shown per video (clean vs ads). Ads mode is the official IFrame player — it
  is the agreed fallback when extraction breaks, never the default.
- **No GApps:** the APK has no Google Play Services / Firebase dependency
  (no `google-services.json` → plugin not applied), one permission
  (`INTERNET`), `minSdk 26`. Do not add GMS/Firebase.
- **Telemetry:** anonymous install ping only (platform, version, locale,
  day-derived country computed at the edge). IP is never stored. Blocked
  keywords (see roadmap) must never enter telemetry.

## Layout

| Path | What |
|---|---|
| `apps/web` | Vite + React UI (`@murakebe/web`) |
| `apps/server` | Fastify server, `/api/*` contract (`@murakebe/server`) |
| `apps/desktop` | Electron shell (`murakebe-desktop`); `src/main.cjs`, vendor `yt-dlp`/`ffmpeg` |
| `apps/android` | Capacitor app; native server in `MurakebeServer.kt` (NanoHTTPD + NewPipeExtractor) |
| `apps/telemetry` | Cloudflare Worker, anonymous counter |
| `packages/shared` | `@murakebe/shared` |
| `docs/` | GitHub Pages site (`index.html`, `privacy.html`) |

The Android native server must keep the same `/api` contract as
`apps/server`. Desktop injects tools via `YTDLP_PATH` / `FFMPEG_PATH`
(see `apps/desktop/src/main.cjs`).

## Commands

```bash
pnpm install
pnpm typecheck                 # tsc --noEmit in every package
pnpm build                     # web only
pnpm dev                       # web + server in parallel
pnpm --filter @murakebe/server start   # server on :8787 (HOST/PORT env)
bash scripts/smoke.sh          # ← verify a change: health + search + assets
pnpm --filter murakebe-desktop dist:linux   # AppImage + deb
pnpm --filter murakebe-desktop dist:win     # Windows portable exe
```

Node >= 22, `pnpm@12.29.0` (pinned by `packageManager`). License GPL-3.0.

## Verify before claiming done

1. `pnpm typecheck`
2. `bash scripts/smoke.sh` (boots the server on a free port, checks
   `/api/health`, `/api/search?q=lofi`, `/` and a static asset)
3. For desktop changes, actually run the built artifact and curl `/api/health`.

## Release invariants

- Permanent asset names, no version in them:
  `murakebe.apk`, `Murakebe.AppImage`, `Murakebe.deb`, `Murakebe.exe`,
  plus `SHA256SUMS.txt`. Users install via `releases/latest/download/<name>`.
- `appId` / package: `io.github.subhanmammadli.murakebe`. Name: **Murakebe**.
- Version lives in root `package.json` and per-package `version` fields
  (currently 0.1.2) — bump all of them together.

## Known traps

- Windows build needs `ELECTRON_BUILDER_COMPRESSION_LEVEL=5` on this
  7.6 GB machine, otherwise electron-builder OOMs at `-mx=9`.
- electron-builder 26.18 spawns `pnpm` directly; this machine's global pnpm
  is a shebang-less shim, so the build dies with `spawn ENOEXEC`. Prepend a
  tiny wrapper to `PATH`: `#!/bin/sh` + `exec node
  /usr/lib/node_modules/pnpm/bin/pnpm.mjs "$@"`. Both desktop targets use it.
- AppImage tests need `--no-sandbox`.
- Do not push `.github/workflows/*` — the token lacks the `workflow`
  scope. `docs/ci/android.yml` is the staged copy.
- Vendor binaries under `apps/desktop/vendor/` are downloaded artifacts,
  not source. The Windows exe cannot be fully verified under Wine
  (PyInstaller one-file rejects Wine); `/api/health` + UI load is the
  Wine-level check.
- Electron 45 is Windows 10+ / 64-bit only. yt-dlp needs Python 3.9+.
  NewPipeExtractor 0.27.1 jar is Java 17 bytecode (major 61). These three
  facts decide platform support — see `docs/decisions.md`.

## Platform support (do not promise more than this)

| Platform | Main app | Murakebe Lite (planned) |
|---|---|---|
| Windows 10/11 64-bit | yes | yes |
| Windows 8.1 / 8.0 | no | yes (32/64-bit) |
| Windows 7 SP1 | no | yes (32/64-bit, needs .NET 4.8 + SHA-2 updates) |
| Windows Vista | no | experimental / untested |
| Windows XP | no | no |

## Planned work

See `docs/roadmap.md`. Headlines: keyword filter with protected terms,
resilience fallbacks, then Lite (C# / .NET Framework 4.8 WinForms +
YoutubeExplode + LibVLCSharp) under `apps/lite`.
