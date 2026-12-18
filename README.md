# murakebe

**English** · [Türkçe](./README.tr.md)

[![Latest release](https://img.shields.io/github/v/release/subhan-mammadli/murakebe?sort=semver&label=release)](https://github.com/subhan-mammadli/murakebe/releases/latest)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue)](./LICENSE)
[![Android 8+](https://img.shields.io/badge/Android-8.0%2B-3DDC84?logo=android&logoColor=white)](#android)

> Between looking and seeing.

A quiet, local-first video search app. Search, watch, leave. No feed, no recommendations,
no comments, no autoplay.

**Site and downloads: [subhan-mammadli.github.io/murakebe](https://subhan-mammadli.github.io/murakebe/)**

## Download

| Platform       | File                                                                                                          | Notes                                          |
| -------------- | ------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| Android 8+     | [`murakebe.apk`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/murakebe.apk)           | ~51 MB, arm64 and x86_64, no Play Store needed |
| Linux x86_64   | [`Murakebe.AppImage`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/Murakebe.AppImage) | ~189 MB, one file, no installation             |
| Linux (Debian) | [`Murakebe.deb`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/Murakebe.deb)           | ~160 MB, installs to `/opt/Murakebe`           |
| Windows x86_64 | [`Murakebe.exe`](https://github.com/subhan-mammadli/murakebe/releases/latest/download/Murakebe.exe)           | ~159 MB, portable, no admin rights             |
| Windows 7 SP1–11 | [`MurakebeLite-win64.zip`](https://github.com/LibreVim/murakebe-lite/releases/latest/download/MurakebeLite-win64.zip) · [32-bit](https://github.com/LibreVim/murakebe-lite/releases/latest/download/MurakebeLite-win32.zip) | Lite beta, ~50 / 49 MB, needs .NET Framework 4.8 |

All links always point at the newest release. The AppImage is executable after
`chmod +x`; it carries `yt-dlp` and `ffmpeg` inside, so nothing has to be installed first.
The same tools are bundled for Windows. macOS is not published yet; see
[apps/desktop](./apps/desktop).

**Windows 7 / 8.1:** Electron 45 and the bundled tools need Windows 10+, so the main
app does not run there. [Murakebe Lite](./apps/lite/README.md) is the small C#/WinForms
client for those systems: search, clean playback, single-file MP4 download when YouTube
offers one, EN/TR. It is beta and the Windows 7/8 runtime is untested by the maintainer.

## Screenshots

| Search                                           | Watch                                                            |
| ------------------------------------------------ | ---------------------------------------------------------------- |
| ![Search results](./docs/screenshots/search.png) | ![The clean / ad-supported choice](./docs/screenshots/watch.png) |
| **Channel: videos, Shorts and posts**            | **Settings**                                                     |
| ![Channel page](./docs/screenshots/channel.png)  | ![Settings](./docs/screenshots/settings.png)                     |

## Status

Desktop v1 is complete: video and channel search, channel pages with videos and
playlists, playlist pages, watch, adaptive DASH playback with manual quality selection,
subtitle tracks with language selection, MP4 and MP3 downloads with quality choice and
live progress, light/dark themes, and a keyboard-friendly interface. Long lists grow
through an explicit **Load more** button instead of infinite scroll: search results,
channel search and a channel's video tab. The Android app shares the same React UI inside
Capacitor and runs its own extraction server on device with NewPipeExtractor, so it works
without a PC.

The web client is bilingual (English and Turkish) and ships a settings page for language,
theme, the default playback quality and the extraction tools. Local watch history with
auto-resume, sharing, and opening pasted YouTube/Shorts, TikTok and Instagram links are in
place. Channel pages add **Shorts** and community **Posts** tabs next to videos, while
search stays video-only. Every video open starts with the clean / ad-supported choice; see
below.

## Opening links

The Android app claims `youtube.com`, `youtu.be`, `tiktok.com` (including `vm.` and `vt.`
short links) and `instagram.com` links, so a tapped link can open straight in murakebe
instead of a browser. Android may still prefer the installed YouTube app or the default
browser for those domains; the **Link settings** button on the settings page opens the
system "Open by default" screen where murakebe can be allowed to handle them. Sharing a link
from any app with **Share → murakebe** also works and needs no configuration.

On desktop the web app accepts the same links through a query string, which is handy for
shortcuts and launchers: `http://127.0.0.1:5173/?url=https://youtu.be/…`. A pasted link in
the search box always works on both platforms.

## Playback choice

Each video asks **Sade izle / Reklamlı izle** before it plays, and the answer is never
remembered. Clean playback uses murakebe's own player and no ads. Ad-supported playback
embeds YouTube's own player and hides murakebe's quality, subtitle and download controls;
if the embed cannot play, the app falls back to clean playback and says so.

The clean option states that it may put the creator's rights at risk. The "Why?" page
(`/why-clean`) explains the technical, legal and conscientious trade-off in plain
language. It publishes no fatwa and no religious ruling; any scholar-provided text must
be added with permission and attribution.

## If a video does not start

YouTube sometimes answers extraction with **"Sign in to confirm you're not a bot"**. This
is not a broken link: YouTube treats many VPN, proxy and datacenter addresses as
suspicious. Metadata still loads from the public watch page, and the player shows a
specific message asking you to turn the VPN or proxy off and try again. Residential
connections play normally. `yt-dlp` cookies are not bundled, so murakebe never needs a
YouTube account.

## Downloads and tools

Downloads are rendered on the desktop by `yt-dlp`: MP4 at a chosen height (up to 1080p)
and MP3 at 128, 192, 256 or 320 kbps. The browser streams the file with live progress and
can cancel. MP3 needs `ffmpeg`; without it the MP4 path still works with a single
progressive stream. Settings shows the current `yt-dlp` and `ffmpeg` status and offers a
manual update.

`yt-dlp` also updates itself 20 seconds after launch and then daily, because YouTube
changes break extraction. Set `MURAKABE_AUTO_UPDATE=off` to disable that.

## TikTok and Instagram

A pasted single-post TikTok or Instagram link opens in the same quiet player instead of a
feed. On desktop, `yt-dlp` resolves the post and murakebe proxies the media with Range
support; the page can share the original link and download MP4 or MP3 like any video. On
Android the app reads the public post page (TikTok's server-rendered data and Instagram's
captioned embed) and serves the direct MP4 through the same Range proxy, keeping the
platform's feed and chrome out of the player. Short share links are expanded first.

Only single posts are accepted; profiles, feeds and stories stay a search. Public posts
work best. Private or login-gated posts fail with a clear message, and Instagram is
inconsistent about public reels. If on-device extraction fails, Android falls back to the
platform's official single-post embed so the link still opens.

## Languages

Strings live in `apps/web/src/i18n/locales`. English is the source of truth; every other
locale is typed against it, so a missing key fails `pnpm typecheck`. Adding a language is
two steps:

1. Copy `locales/en.ts`, translate the values, and `satisfies Translation`.
2. Register it in `apps/web/src/i18n/registry.ts` (label, `dir`, font) and in
   `LANGUAGE_CODES` in `packages/shared/src/index.ts` so the server can fetch YouTube
   metadata in that language.

The registry carries `dir` and a font token, so a right-to-left language can be added
without touching layout code.

## Requirements

Only for building from source. The published desktop builds already contain `yt-dlp` and
`ffmpeg`, and the APK contains the on-device extractor and FFmpeg libraries.

- Node.js 22+
- pnpm 12+
- `yt-dlp` on the PATH (desktop stream resolution and downloads)
- `ffmpeg` (desktop merges and MP3 conversion; MP4 falls back to a single stream without it)
- JDK 21 + Android SDK 37 (Android builds only)

## Desktop app

`apps/desktop` is a thin Electron shell around the same Fastify server and React
interface. It listens on a private loopback port, waits for `/api/health`, and shows the
app in a real window rather than a browser tab. Closing the window stops the server.

```sh
pnpm --filter murakebe-desktop tools     # fetch Linux yt-dlp and ffmpeg into vendor/
pnpm --filter murakebe-desktop tools:win # fetch the Windows binaries into vendor/win32/
pnpm --filter murakebe-desktop runtime   # bundle the server and copy the web build
pnpm --filter murakebe-desktop start     # run it unpackaged
pnpm --filter murakebe-desktop dist:linux # AppImage + .deb in apps/desktop/release/
pnpm --filter murakebe-desktop dist:win   # portable .exe
```

`yt-dlp` updates itself, so the packaged copy is seeded into the writable user-data
directory on first launch instead of being run from the read-only AppImage.

## Development

```sh
pnpm install
pnpm dev
```

- Web: http://127.0.0.1:5173
- API: http://127.0.0.1:8787

## Android

```sh
pnpm --filter @murakebe/web build
cd apps/android
pnpm exec cap sync android
cd android
./gradlew assembleDebug
```

The debug APK is written to `apps/android/android/app/build/outputs/apk/debug/app-debug.apk`.

Downloads run on device too: NewPipeExtractor yields the streams, OkHttp fetches them,
and FFmpegKit (the `audio` package with libmp3lame) merges video with audio or converts to
MP3. Finished files land in `Downloads/Murakebe` on Android 10+; older releases use the
app's external Downloads folder. The APK is larger (about 51 MB) because the FFmpeg
libraries are bundled.

For a release build, point Gradle at a keystore through environment variables:

```sh
export MURAKABE_KEYSTORE=/absolute/path/to/murakebe.jks
export MURAKABE_KEYSTORE_PASSWORD=...
export MURAKABE_KEY_ALIAS=...
export MURAKABE_KEY_PASSWORD=...
cd apps/android/android && ./gradlew assembleRelease
```

Without these variables the release APK is signed with the debug key so it stays installable.
A GitHub Actions workflow is ready at [`docs/ci/android.yml`](./docs/ci/android.yml); copy it
to `.github/workflows/android.yml` to build and attach the APK whenever a `v*` tag is pushed.
Creating that file needs a token with the `workflow` scope (`gh auth refresh -s workflow`).
Add the four values as repository secrets (`MURAKABE_KEYSTORE_BASE64`,
`MURAKABE_KEYSTORE_PASSWORD`, `MURAKABE_KEY_ALIAS`, `MURAKABE_KEY_PASSWORD`) to sign CI builds.

## Privacy

murakebe has no account, no feed, and no server that knows who you are. Searches, videos,
channels, downloads and watch history are stored locally and nowhere else.

The one exception is an anonymous usage counter: **one request per day** carrying a random
install id, the platform, the version and the language. The country is resolved at
Cloudflare's edge and stored as a two-letter code; the IP address is never read, stored or
logged, and the install id is hashed before it reaches the database. It is on by default
and has an off switch in Settings → Privacy, next to a live preview of the exact payload.
Raw rows are deleted after 90 days.

The full text, including the exact request body, is in [PRIVACY.md](./PRIVACY.md), the
worker source is in [`apps/telemetry`](./apps/telemetry), and the endpoint can be replaced
at build time with `VITE_TELEMETRY_ENDPOINT`.

## License

GPL-3.0. See [LICENSE](./LICENSE).
