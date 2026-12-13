# mihrab

> A niche for your attention.

A quiet, local-first video search app. Search, watch, leave. No feed, no recommendations,
no comments, no autoplay.

## Status

Desktop v1 is complete: video and channel search, channel pages, watch, adaptive DASH
playback with manual quality selection, MP4 downloads, light/dark themes, and a
keyboard-friendly interface. The Android app shares the same React UI inside Capacitor and
runs its own extraction server on device with NewPipeExtractor, so it works without a PC.

The web client is bilingual (English and Turkish) and ships a settings page for language,
theme and the default playback quality. Watch history and the clean/ad playback choice
are next.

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

- Node.js 22+
- pnpm 12+
- `yt-dlp` on the PATH (desktop stream resolution and downloads)
- `ffmpeg` (desktop downloads; skipped when unavailable)
- JDK 21 + Android SDK 37 (Android builds only)

## Development

```sh
pnpm install
pnpm dev
```

- Web: http://127.0.0.1:5173
- API: http://127.0.0.1:8787

## Android

```sh
pnpm --filter @mihrab/web build
cd apps/android
pnpm exec cap sync android
cd android
./gradlew assembleDebug
```

The debug APK is written to `apps/android/android/app/build/outputs/apk/debug/app-debug.apk`.

For a release build, point Gradle at a keystore through environment variables:

```sh
export MIHRAB_KEYSTORE=/absolute/path/to/mihrab.jks
export MIHRAB_KEYSTORE_PASSWORD=...
export MIHRAB_KEY_ALIAS=...
export MIHRAB_KEY_PASSWORD=...
cd apps/android/android && ./gradlew assembleRelease
```

Without these variables the release APK is signed with the debug key so it stays installable.
Tagging a commit with `v*` runs `.github/workflows/android.yml` and attaches the signed APK to
the GitHub release. Add the four values as repository secrets (`MIHRAB_KEYSTORE_BASE64`,
`MIHRAB_KEYSTORE_PASSWORD`, `MIHRAB_KEY_ALIAS`, `MIHRAB_KEY_PASSWORD`) to sign CI builds.

## License

GPL-3.0. See [LICENSE](./LICENSE).
