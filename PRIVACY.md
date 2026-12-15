# murakebe and your data

murakebe has no account, no feed, no recommendations, and no server that knows
who you are. Search terms, watched videos, channels, downloads and watch history
never leave your device: they are stored locally and nowhere else.

There is one exception, and this document describes it completely.

## The anonymous usage counter

The app sends **one request per day** so the project can answer two questions:
how many people use it, and which countries they are in.

That request contains exactly this, and nothing else:

```json
{
  "install": "4f0f0b0e-6c3a-4f4a-9a63-2b1f0f5f9b3e",
  "platform": "android",
  "version": "0.1.2",
  "locale": "tr"
}
```

- **install** — a random identifier generated on first launch. It is not tied to
  you, your device, or any account.
- **platform** — `android`, `linux`, `windows`, `macos` or `web`.
- **version** — the app version, so old versions can be noticed.
- **locale** — the interface language.

The server adds one field of its own: the **country** (a two-letter code such as
`TR`). It is read from Cloudflare's edge, which resolves the connection to a
country before the request reaches the application. The IP address is never
read by our code, never stored, never logged, and never written to a database.
The install identifier is hashed with a secret key before storage, so even a
full database leak cannot be used to identify a device.

## What is never collected

Search queries, video titles or IDs, channels, playlists, watch history, watch
positions, downloads, file names, device model, advertising identifiers, e-mail,
precise or coarse location, and the IP address.

## Turning it off

Settings → Privacy → **Anonymous usage counter** → _Off_. The choice is stored
on the device, survives updates, and no request is sent again. You can also
reset the identifier at any time, which makes future requests look like a brand
new install.

## Retention

Raw daily rows are deleted automatically after 90 days. Only the daily count,
the country code, the platform, the version and the language are kept for that
long; nothing older survives.

## Infrastructure

The counter runs on a Cloudflare Worker with a D1 database, in the free tier.
Cloudflare is the data processor for that request. The worker source is in
[`apps/telemetry`](./apps/telemetry) and can be self-hosted; the app's endpoint
is configurable with `VITE_TELEMETRY_ENDPOINT` at build time.

## Legal note

An IP address is personal data under the GDPR and under KVKK. We avoid handling
it at all: the country resolution happens at the CDN edge, and the application
never sees or stores the address. If you believe a request reached us in a way
this document does not describe, open an issue and it will be treated as a bug.
