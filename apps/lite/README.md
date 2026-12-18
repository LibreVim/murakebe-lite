# Murakebe Lite

A quiet YouTube client for Windows: search, watch, leave. No feed, no
recommendations, no comments, no autoplay, no account, no ads loaded.

Lite is a small C# / .NET Framework 4.8 WinForms app with an embedded LibVLC
player. It is separate from the Electron desktop app and exists for the
systems the main app cannot reach: Windows 7 SP1 and Windows 8.1, 32-bit or
64-bit.

> **Beta.** Verified on Windows 11 (x64 playback, download, UI). There is no
> legal Windows 7 / 8.1 test machine here: those versions are targeted by
> the framework and by the absence of Windows 10-only API calls, not yet by
> a run. Treat 7 / 8.1 as untested until someone reports otherwise.

## Download

| Build              | File                                                                                                                              | Notes                                                |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 64-bit (recommended) | [`MurakebeLite-win64.zip`](https://github.com/LibreVim/murakebe-lite/releases/latest/download/MurakebeLite-win64.zip)           | ~50 MB, portable, Windows 7 SP1 / 8.1 / 10 / 11      |
| 32-bit             | [`MurakebeLite-win32.zip`](https://github.com/LibreVim/murakebe-lite/releases/latest/download/MurakebeLite-win32.zip)             | ~49 MB, portable, for 32-bit Windows 7 / 8.x         |
| Checksums          | [`SHA256SUMS.txt`](https://github.com/LibreVim/murakebe-lite/releases/latest/download/SHA256SUMS.txt)                             | SHA-256 for both zips                                |

Unzip the archive and run `MurakebeLite.exe`; keep the folder together (the
libvlc folder next to the exe is the player). No installer, no admin rights.

Requirements:

- Windows 7 SP1, Windows 8.1, Windows 10 or Windows 11 — 32-bit or 64-bit
- .NET Framework 4.8 (on Windows 7 SP1 install the SHA-2 update KB4474419
  first, otherwise the 4.8 installer refuses to run)
- An internet connection for search and streaming

The asset names are permanent (`MurakebeLite-win64.zip`, `MurakebeLite-win32.zip`,
`SHA256SUMS.txt`), so the `releases/latest/download/...` links above always
point at the newest Lite release. That alias skips GitHub pre-releases: if a
release is marked "pre-release", use
`releases/download/<tag>/<name>` instead.

## What works

- Search (video results with thumbnails) and pasted YouTube URLs / IDs.
- Clean playback through LibVLC 3.0.24. Streams are resolved through
  YouTube's InnerTube API (VisionOS client for adaptive video + audio,
  Android client for the muxed 360p MP4); no ads are requested, no player
  UI from YouTube is shown and no account is used. Search and stream
  requests still go to Google, as with any YouTube client.
- One round play/pause control, a seek bar, volume, and resume from saved
  history.
- Download when YouTube serves a single-file (muxed) MP4 — usually 360p.
  The button is enabled only then; adaptive-only videos show a localized
  note explaining they cannot be saved as one file (Lite ships without
  ffmpeg on purpose).
- Local watch history and settings (language, volume, download folder),
  English and Turkish.
- Anonymous install ping: platform (`windows-lite`), version, locale,
  day-derived country. Searches, video IDs, watch history and blocked words
  are never sent.

## What does not work yet

- Keyword filtering (parent panel) is not implemented in Lite yet.
- Adapt or download video and audio separately / mux with a muxer — the
  adaptive path is playback-only.
- Windows 7 / 8.1 runtime is untested (see above).

## Build and test

Needs a .NET SDK 6 or newer; the project targets `net48` through
`Microsoft.NETFramework.ReferenceAssemblies`, so no Windows SDK is required.

```powershell
dotnet build apps/lite/Murakebe.Lite.csproj -c Release -p:Platform=x64
dotnet build apps/lite/Murakebe.Lite.csproj -c Release -p:Platform=x86

# self-test: search, resolve, playback, optional download (prints a report)
apps\lite\bin\x64\Release\net48\MurakebeLite.exe --selftest report.txt "query" download

# both builds + zips + SHA256SUMS.txt into dist/lite
powershell -File scripts/lite-package.ps1
```

Layout: `Core/` (YouTube API, settings/history, telemetry, strings),
`UI/` (WinForms views and the owner-drawn theme), `SelfTest.cs` (the
`--selftest` diagnostics).

## License

Murakebe Lite is GPL-3.0. Bundled LibVLC is licensed under LGPL-2.1+ /
GPL-2.0+; see [THIRD-PARTY.txt](./THIRD-PARTY.txt) and
[PACKAGE-README.txt](./PACKAGE-README.txt) for the copy shipped in the zip.
