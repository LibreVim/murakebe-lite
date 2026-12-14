-- One row per install per UTC day. The install id itself is never stored:
-- the Worker writes an HMAC of it, so a database leak reveals nothing.
CREATE TABLE IF NOT EXISTS pings (
  install_hash TEXT NOT NULL,
  day          TEXT NOT NULL,  -- YYYY-MM-DD (UTC)
  country      TEXT NOT NULL,  -- ISO 3166-1 alpha-2, from Cloudflare's edge
  platform     TEXT NOT NULL,  -- android | linux | windows | macos | web
  version      TEXT NOT NULL,
  locale       TEXT NOT NULL,
  PRIMARY KEY (install_hash, day)
);

CREATE INDEX IF NOT EXISTS idx_pings_day ON pings (day);
CREATE INDEX IF NOT EXISTS idx_pings_country ON pings (day, country);
