# mihrab

> A niche for your attention.

A quiet, local-first video search app. Search, watch, leave. No feed, no recommendations,
no comments, no autoplay.

## Status

Early development. The web app and desktop API are being built first; the Android app
will share the same interface with an on-device extractor.

## Requirements

- Node.js 22+
- pnpm 12+
- `yt-dlp` on the PATH (desktop stream resolution)
- `ffmpeg` (optional, for future muxing work)

## Development

```sh
pnpm install
pnpm dev
```

- Web: http://127.0.0.1:5173
- API: http://127.0.0.1:8787

## License

GPL-3.0. See [LICENSE](./LICENSE).
