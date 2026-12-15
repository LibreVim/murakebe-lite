# Handoff — start every new session here

## Status
- v0.1.2 published: <https://github.com/subhan-mammadli/murakebe/releases/tag/v0.1.2>
  with `murakebe.apk`, `Murakebe.AppImage`, `Murakebe.deb`, `Murakebe.exe` +
  `SHA256SUMS.txt` (permanent names, latest-download URLs). This release
  carries the resilience fallbacks (roadmap #1). Latest URLs return 200 and
  the downloaded APK hash matches `SHA256SUMS.txt`; the Pages site shows
  v0.1.2.
- Site + README download tables cover 4 platforms. Telemetry counter: 2
  installs (1 windows, 1 android), all AZ. APK verified GMS-free:
  single `INTERNET` permission, `minSdk 26`, `versionCode 3`, signed with the
  `murakebe` release key (cert SHA-256 `07:77:6D:CE:…:B5`).
- This file + `AGENTS.md` + `scripts/smoke.sh` were added so a fresh session
  can continue without re-deriving context. Verify with `bash scripts/smoke.sh`.
- Resilience fallbacks (roadmap #1) done: clean-mode error screen offers
  "watch with ads", and `/api/search` retries through `yt-dlp ytsearch` when
  InnerTube fails. `yt-dlp -U` updates already run independently of releases
  (`/api/tools/ytdlp/update`, daily auto-update), so that optional part needed
  no new code.
- v0.1.2 checks: `pnpm typecheck`, `bash scripts/smoke.sh`, AppImage boot
  (`/api/health`, `/`, hashed asset, `/api/search` all 200), packaged
  `server.mjs` health = 0.1.2, APK signature + `aapt` badging, deb metadata.
  The Windows exe was built but not runtime-tested (same Wine limit as below).

## Next single task
1. **Keyword filter** (roadmap #2) in the main app.
2. Then **Lite spike** (roadmap #4), in `apps/lite`.

## Blockers / known limits
- Fallback search (`yt-dlp ytsearch`) returns one page only, without publish
  dates or channel avatars, and cannot continue paging. It is a safety net,
  not a replacement for InnerTube search.
- `.github/workflows/*` cannot be pushed (token lacks `workflow` scope);
  staged copy at `docs/ci/android.yml`.
- Windows `ytDlp: null` cannot be verified under Wine (PyInstaller one-file
  rejects Wine). Real Windows is expected to work; Wine check = server up,
  UI loads, telemetry ping lands as windows.
- No legal Win7/Vista test machine here. Lite v0.1.0 ships as **beta**.
- Cloudflare token seen in chat logs — rotation recommended (valid to 2027-03-14).

## Decided (do not re-litigate)
- Name **Murakebe**, package `io.github.subhanmammadli.murakebe`.
  EN slogan "Between looking and seeing." / TR "Bakmak ile görmek arasında."
- Lite = C# / .NET Framework 4.8 WinForms + YoutubeExplode + LibVLCSharp,
  itag 18 (360p combined MP4) first, download as first-class.
  Base: Win7 SP1 32/64-bit, 8.1, 10, 11. XP out of scope, Vista experimental.
  Separate release, e.g. `lite-v0.1.0`, `MurakebeLite-…-win32.zip` / `-win64.zip`.
  Do not touch the main app for Lite. See `docs/decisions.md`.
- Keyword filter: one embedded protected list, everything else free text.
  Protected terms cannot be blocked; no built-in terrorism list, no
  ready-made "sect packs", no marketing copy about it. List lives in the
  repo (`apps/shared/blocking/protected.json` when built) with one README line.
  Person names (Mevlânâ, Yunus Emre, Hacı Bektaş) are NOT protected.
  Password: PBKDF2, auto-lock, no recovery. Blocked words never leave the device.
- Ads mode is a bridge, never the default. Never claim "no requests to
  Google": ads don't load and no profile is built; search/stream requests
  still go to Google. Offline downloaded files make zero requests.

## Measurements (this machine: i5-4200M, ~7.8 GB)
AppImage 189 MB · deb 160 MB · portable exe 159 MB · APK 51 MB ·
idle PSS ~361 MB (9 procs) · server up ~2.3 s · search 0.87 s ·
fallback search ~3.2 s (one `yt-dlp` process, one page) · video resolve ~7.9 s ·
`yt-dlp --version` ~1.1 s.
