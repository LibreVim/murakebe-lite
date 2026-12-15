# murakebe desktop

The desktop app is a thin Electron shell around the same Fastify server and React
interface used by the web and Android builds. It runs the server on a private loopback
port, waits for `/api/health`, and shows the app in a real window. Closing the window stops
the server; a second launch focuses the existing window instead of starting a new one.

`yt-dlp` and `ffmpeg` are bundled, so a published build needs nothing installed on the
user's machine. Linux and Windows binaries are kept apart under `vendor/` and
`vendor/win32/`.

## Run it from the repository

```sh
pnpm install
pnpm --filter @murakebe/web build          # the interface the shell will serve
pnpm --filter murakebe-desktop tools      # fetch Linux yt-dlp and ffmpeg into vendor/
pnpm --filter murakebe-desktop runtime    # bundle the server, copy the web build
pnpm --filter murakebe-desktop start
```

## Build the single file

```sh
pnpm --filter murakebe-desktop dist:linux   # AppImage + .deb
pnpm --filter murakebe-desktop dist:win     # portable .exe
```

The result is one file per platform:

```sh
chmod +x Murakebe-0.1.2-x86_64.AppImage
./Murakebe-0.1.2-x86_64.AppImage
```

`dist:linux` also asks electron-builder for a `.deb`, which needs `fpm` and `libcrypt.so.1`.
On distributions that do not ship it, build only the AppImage with
`pnpm --filter murakebe-desktop exec electron-builder --linux AppImage`.

`dist:win` needs the Windows tools (`pnpm --filter murakebe-desktop tools:win`) and, when
building on Linux, Wine. The portable target needs no installer and no admin rights.

Windows artifacts are not code-signed. macOS (`dmg`) is configured but not published: it
needs an Apple developer account to sign and notarize.

## How it is put together

| Path                        | What it is                                                               |
| --------------------------- | ------------------------------------------------------------------------ |
| `src/main.cjs`              | Electron main process: server spawn, health polling, menu, links         |
| `scripts/build-runtime.mjs` | esbuild bundles `apps/server` and copies `apps/web/dist` into `runtime/` |
| `scripts/fetch-tools.sh`    | Downloads `yt-dlp` and a static `ffmpeg` into `vendor/`                  |
| `buildResources/icon.png`   | The application icon                                                     |

The bundle deliberately keeps the repository layout, because the server resolves its
static files relative to itself:

```
resources/
  runtime/apps/server/src/server.mjs   ← bundled server
  runtime/apps/web/dist/               ← interface
  vendor/yt-dlp                        ← Linux
  vendor/ffmpeg
  vendor/win32/yt-dlp.exe              ← Windows
  vendor/win32/ffmpeg.exe
```

`yt-dlp` updates itself, so the copy inside the package (a read-only AppImage mount) is
only a seed. On first launch it is copied to the writable user-data directory and the
server is pointed at that copy with `YTDLP_PATH`. Set `MURAKABE_AUTO_UPDATE=off` to skip
the background update.

## Privacy

The desktop build sends the same anonymous daily ping as every other platform. It is on by
default and can be switched off in Settings → Privacy. See [PRIVACY.md](../../PRIVACY.md).
