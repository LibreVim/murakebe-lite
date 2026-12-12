# mihrab

> A niche for your attention.

A quiet, local-first video search app. Search, watch, leave. No feed, no recommendations,
no comments, no autoplay.

## Status

Desktop v1 is complete: video and channel search, channel pages, watch, adaptive DASH
playback with manual quality selection, MP4 downloads, light/dark themes, and a
keyboard-friendly interface. The Android app shares the same React UI inside Capacitor and
runs its own extraction server on device with NewPipeExtractor, so it works without a PC.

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
