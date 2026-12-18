Murakebe Lite 0.1.0 (beta)
==========================

A quiet YouTube client: search, watch, leave. No feed, no recommendations,
no comments, no autoplay, no account.

Requirements
------------
- Windows 7 SP1, Windows 8.1, Windows 10 or Windows 11 (32-bit or 64-bit)
- .NET Framework 4.8
  Windows 7 SP1 additionally needs the SHA-2 code-signing update
  (KB4474419) before .NET 4.8 will install.
- An internet connection. Playback streams from YouTube; nothing is cached
  for offline use except files you download yourself.

Start
-----
Double-click MurakebeLite.exe. Keep the folder together: the exe needs the
DLLs next to it and the libvlc folder in the same place.

What works
----------
- Search (video results only) and direct YouTube URLs.
- Playback through LibVLC 3.0.24.
- Download when YouTube serves a single-file (muxed) MP4. Most videos are
  adaptive-only; the download button stays disabled and the app says why.
- Local watch history, settings, EN/TR interface.
- Anonymous install ping (platform, version, locale, day-derived country).
  Searches, video IDs, watch history and blocked words are never sent.

What does not work yet
----------------------
- Keyword filtering is not implemented.
- Adaptive-only videos cannot be saved as one file: merging video and audio
  would need a muxer, and Lite deliberately ships without ffmpeg.
- Win7/8 runtime is untested by the maintainer: no legal test machine.
  The build targets .NET Framework 4.8 and uses no Win10-only API, but treat
  this release as beta.

Privacy
-------
See docs/privacy.html in the project repository. The app stores settings and
history on this PC only. Ads are never loaded; Google still sees the search
and playback requests, as with any YouTube client.

License
-------
Murakebe Lite is GPL-3.0. Bundled LibVLC is licensed under LGPL-2.1+ /
GPL-2.0+; see THIRD-PARTY.txt. Source: https://github.com/subhan-mammadli/murakebe
