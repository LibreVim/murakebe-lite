# Decisions — one line each, append only

- Name **Murakebe**; package/appId `io.github.subhanmammadli.murakebe`;
  slogan EN "Between looking and seeing." / TR "Bakmak ile görmek arasında."
- Deep Focus is a product invariant: no feed, recommendations, comments,
  autoplay — in every app, including Lite.
- Ads mode (official IFrame player) is the agreed fallback when extraction
  breaks; user-chosen per video, never silent-default.
- Desktop = Electron 45 shell + local Fastify server; Android = Capacitor +
  NanoHTTPD native server. Both keep one `/api` contract.
- Android ships GMS-free by construction: Google services plugin only
  applies when `google-services.json` exists (it does not). One permission.
- H.264 first (`avc1` + m4a, height ≤ 1080, `apps/server/src/stream.ts`):
  old GPUs decode it in hardware; avoids VP9/AV1 software decode.
- Release assets use permanent names (`murakebe.apk`, `Murakebe.AppImage`,
  `Murakebe.deb`, `Murakebe.exe`) so `releases/latest/download/...` stays stable.
- Telemetry: anonymous ping, IP never stored, country derived at edge,
  off-switch in settings. Blocked keywords never leave the device.
- Platform reach drives the stack: Electron 45 → Win10+ x64;
  yt-dlp (Python 3.9+) → Win8.1+; NewPipeExtractor 0.27.1 jar is Java 17
  bytecode and Zulu 17 drops Win7 → Win8.1+.
- Lite base is therefore C# / .NET Framework 4.8 WinForms + YoutubeExplode
  (netstandard2.0, works on Win7 SP1) + LibVLCSharp embedded player.
  WinForms over WPF: XAML compiler is Windows-bound, WinForms cross-builds.
  itag 18 (360p combined MP4) first; no DASH/ffmpeg in Lite.
- XP is out of scope (.NET 4.0 ceiling, no netstandard2.0, weak TLS/CA,
  no `<video>` in IE8). Vista stays "experimental / untested".
- Lite ships as a separate release (`lite-v0.1.0`, beta) and separate
  assets; it must not destabilize the main app.
- Keyword filter: single embedded protected list (Islamic/Sunni core terms,
  no person names), everything else free text, no preset packs, no
  built-in terrorism list. List is open in the repo; nothing in marketing.
- Parent protection is a speed bump, not a boundary: PBKDF2, auto-lock,
  no recovery; real enforcement belongs to the OS (Family Link etc.).
- Honest-claims rule: "no ads load, no account, no watch profile" — never
  "zero requests to Google". Offline downloads are the zero-request path.
- Search has a second path: when InnerTube search fails, `/api/search` runs
  `yt-dlp ytsearch` (flat, one page, no dates). Slower (~3 s), but discovery
  failing is total breakage while playback has ads mode to fall back on.
- Session memory lives in the repo (`AGENTS.md`, `docs/handoff.md`,
  `docs/roadmap.md`, `docs/decisions.md`), not in a chat session.
  One task per session; update the handoff before ending.
