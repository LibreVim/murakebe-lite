# Roadmap — one item per session, in order

## 1. Resilience fallbacks (done 2026-12-15)
- Clean-mode error screen in `apps/web/src/pages/WatchPage.tsx`: add a
  "watch with ads" button next to retry (`streamQuery.isError` branch).
  Ads mode already falls back clean→ads; make it bidirectional *on error
  only*, never automatic.
- `/api/search` in `apps/server/src/index.ts`: when InnerTube fails, fall
  back to `yt-dlp ytsearch`. Search breaking = total breakage; playback
  breaking is recoverable via ads mode, discovery breaking is not.
- Optional: make the bundled `yt-dlp` updatable independently of app releases.
- Acceptance: with extraction broken, user can still search and watch
  (with ads). `bash scripts/smoke.sh` still green.

## 2. Keyword filter (main app) (next)
Spec locked:
- Server-side filtering at search, video, stream (before resolve),
  playlist, channel, download, history.
- Matching: title + channel + description + tags; Turkish normalization
  (`İ/i`, `I/ı`, folded accents); quoted phrases; `-word` exceptions;
  min 3 chars. Match if keyword equals / is part of / contains a protected
  term after normalization → reject the *keyword*, never silently allow.
- Protected list (~24 terms + variants, person names excluded):
  `Kur'an/Kuran/Quran, hadis, sünnet, siyer, tefsir, fıkıh, akaid, namaz,
  oruç, hac, zekât, abdest, dua, secde, helal, haram, islam/islâm,
  müslüman, ehl-i sünnet/ehlisünnet/sünni, cami, mescit, ezan, Ramazan,
  bayram, mevlid, hatim, tasavvuf, sufi, zikir, Osmanlı/Ottoman`.
  Stored openly in `apps/shared/blocking/protected.json`; one README line;
  nothing on the marketing site, nothing in onboarding.
- Channel blocking follows the same protection rule (a channel whose name
  contains a protected term cannot be blocked).
- Parent panel: PBKDF2 + salt, in-memory lock, auto-lock after N minutes,
  no recovery (delete settings = reset all blocks). Preview before save
  ("hides 18/20 results"). Child-facing message is neutral:
  "This content is filtered." Blocked words never go to telemetry.
- Honest limit, stated in README: metadata-only filtering; a video whose
  title says nothing about the topic passes.
- Acceptance: blocked keyword never resolves a stream (no wasted yt-dlp
  run); protected keyword cannot be saved; same list used by Lite later,
  guarded by an equality test.
- Android parity is part of the item: `MurakebeServer.kt` serves the same
  `/api` contract, so the filter must land there too before release.

## 3. Keyword filter (Lite)
Same spec in C#. The protected JSON is embedded into both builds.

## 4. Murakebe Lite — spike, go/no-go (2 days)
`apps/lite`: C# net48 WinForms. YoutubeExplode search + itag 18 resolve +
LibVLCSharp playback. Run under Wine with .NET 4.8.
- Go criteria: 3 different videos, search → first frame < 10 s.
- No-go → stop, document why in `docs/decisions.md`, do not proceed.

## 5. Lite — product (then packaging, test, release)
- Embed player, minimal controls, download with progress + folder choice,
  TR/EN, compact 1024×600 layout, error states (age/region/members-only).
- `MurakebeLite-win32.zip` / `MurakebeLite-win64.zip`, portable, no admin.
  No .NET 4.8 → clear instructions page. Permanent names (no version in
  them) + `SHA256SUMS.txt`.
- Acceptance: idle ≤ 200 MB, search ≤ 5 s, 360p first frame ≤ 10 s on a
  2 GB / 2-core-limited run; package ≤ 30 MB (32-bit).
- Release as `lite-v0.1.0` **beta**; `docs/lite.html` with the
  works/doesn't-work table; telemetry platform `windows-lite`
  (add to `PLATFORMS` in `apps/telemetry/src/index.js`).

## 6. Distribution (when a build is worth announcing)
- F-Droid / IzzyOnDroid submission; winget manifest; AUR + Flathub.
- 15-second video: old laptop boots → search → plays, no ads, no feed.
- Announce to one community at a time; answer every comment within 48 h.

## 7. Android search fallback (needs a decision)
- Android's search goes through NewPipeExtractor in `MurakebeServer.kt`.
  If that breaks, discovery dies there while desktop keeps working through
  `yt-dlp ytsearch` (yt-dlp does not exist on Android).
- Options: a second NewPipe client / extractor path, parsing YouTube's
  `ytInitialData` directly, or accepting the gap until an app update.
- Do not ship a WebView-based search without checking the contract and the
  no-profile rule. Write the choice one line in `docs/decisions.md`.

## Explicitly out of scope
- Windows XP (no netstandard2.0, no usable TLS/CA stack, no `<video>`).
- Feed, subscriptions-as-feed, recommendations, comments, autoplay.
- "Google receives zero requests" claims (see `docs/handoff.md`).
