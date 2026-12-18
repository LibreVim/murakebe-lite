/**
 * murakebe telemetry Worker.
 *
 * Deliberately small and dependency-free. The only thing this service knows
 * how to do is count a daily active install and bucket it by country. It never
 * stores or logs an IP address: the country is read from Cloudflare's edge
 * (`request.cf.country`) and the request body never leaves the request scope.
 *
 * Routes
 *   POST /v1/ping    one ping per install per UTC day
 *   GET  /v1/health  liveness
 *   GET  /v1/stats   aggregates as JSON   (Authorization: Bearer <STATS_TOKEN>)
 *   GET  /stats      the same aggregates as a small HTML page
 */

const RETENTION_DAYS = 90;
const MAX_BODY_BYTES = 512;
const PLATFORMS = new Set(['android', 'linux', 'windows', 'windows-lite', 'macos', 'ios', 'web']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEMVER = /^\d{1,3}\.\d{1,3}\.\d{1,3}(?:[-+][0-9a-z.-]{1,20})?$/i;
const LOCALE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/i;

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, GET, OPTIONS',
  'access-control-allow-headers': 'content-type, authorization',
  'access-control-max-age': '86400',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS,
    },
  });
}

function utcDay(now = Date.now()) {
  return new Date(now).toISOString().slice(0, 10);
}

async function digest(secret, value) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function authorized(request, env, url) {
  const header = request.headers.get('authorization') ?? '';
  const bearer = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const supplied = bearer || url.searchParams.get('token') || '';
  if (!env.STATS_TOKEN || supplied.length !== env.STATS_TOKEN.length) return false;
  let diff = 0;
  for (let index = 0; index < supplied.length; index += 1) {
    diff |= supplied.charCodeAt(index) ^ env.STATS_TOKEN.charCodeAt(index);
  }
  return diff === 0;
}

async function ping(request, env) {
  if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  const raw = await request.text();
  if (raw.length === 0 || raw.length > MAX_BODY_BYTES) return json({ error: 'bad_body' }, 400);

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  if (body === null || typeof body !== 'object') return json({ error: 'bad_body' }, 400);

  const install = String(body.install ?? '');
  const platform = String(body.platform ?? '');
  const version = String(body.version ?? '');
  const locale = String(body.locale ?? '');

  if (!UUID.test(install)) return json({ error: 'bad_install' }, 400);
  if (!PLATFORMS.has(platform)) return json({ error: 'bad_platform' }, 400);
  if (!SEMVER.test(version)) return json({ error: 'bad_version' }, 400);
  if (!LOCALE.test(locale)) return json({ error: 'bad_locale' }, 400);

  // Country comes from the edge. The IP address is never read, stored or logged.
  const incoming = request.cf?.country;
  const country = typeof incoming === 'string' && /^[A-Z]{2}$/.test(incoming) ? incoming : 'XX';
  const installHash = await digest(env.PING_SECRET, install);
  const day = utcDay();

  await env.DB.prepare(
    'INSERT OR IGNORE INTO pings (install_hash, day, country, platform, version, locale) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(installHash, day, country, platform, version, locale)
    .run();

  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store', ...CORS } });
}

async function aggregate(env) {
  const statements = [
    env.DB.prepare('SELECT COUNT(DISTINCT install_hash) AS n FROM pings'),
    env.DB.prepare('SELECT COUNT(DISTINCT install_hash) AS n FROM pings WHERE day = ?').bind(
      utcDay(),
    ),
    env.DB.prepare(
      "SELECT COUNT(DISTINCT install_hash) AS n FROM pings WHERE day >= date('now','-6 days')",
    ),
    env.DB.prepare(
      "SELECT COUNT(DISTINCT install_hash) AS n FROM pings WHERE day >= date('now','-29 days')",
    ),
    env.DB.prepare('SELECT COUNT(*) AS n FROM pings'),
    env.DB.prepare(
      "SELECT country, COUNT(DISTINCT install_hash) AS n FROM pings WHERE day >= date('now','-29 days') GROUP BY country ORDER BY n DESC LIMIT 40",
    ),
    env.DB.prepare(
      "SELECT platform, COUNT(DISTINCT install_hash) AS n FROM pings WHERE day >= date('now','-29 days') GROUP BY platform ORDER BY n DESC",
    ),
    env.DB.prepare(
      "SELECT version, COUNT(DISTINCT install_hash) AS n FROM pings WHERE day >= date('now','-29 days') GROUP BY version ORDER BY n DESC LIMIT 20",
    ),
    env.DB.prepare(
      "SELECT locale, COUNT(DISTINCT install_hash) AS n FROM pings WHERE day >= date('now','-29 days') GROUP BY locale ORDER BY n DESC LIMIT 20",
    ),
    env.DB.prepare(
      "SELECT day, COUNT(DISTINCT install_hash) AS n FROM pings WHERE day >= date('now','-29 days') GROUP BY day ORDER BY day",
    ),
  ];

  const results = await env.DB.batch(statements);
  const value = (index) => results[index]?.results?.[0]?.n ?? 0;

  return {
    generatedAt: new Date().toISOString(),
    retentionDays: RETENTION_DAYS,
    totals: {
      installs: value(0),
      today: value(1),
      week: value(2),
      month: value(3),
      pings: value(4),
    },
    daily: results[9]?.results ?? [],
    countries: results[5]?.results ?? [],
    platforms: results[6]?.results ?? [],
    versions: results[7]?.results ?? [],
    locales: results[8]?.results ?? [],
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

function table(title, rows, key) {
  if (rows.length === 0)
    return `<section><h2>${title}</h2><p class="empty">no data yet</p></section>`;
  const body = rows
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row[key] ?? '—')}</td><td class="n">${Number(row.n).toLocaleString('en-US')}</td></tr>`,
    )
    .join('');
  return `<section><h2>${title}</h2><table><tbody>${body}</tbody></table></section>`;
}

function dashboard(stats) {
  const cards = [
    ['installs (all time)', stats.totals.installs],
    ['today', stats.totals.today],
    ['last 7 days', stats.totals.week],
    ['last 30 days', stats.totals.month],
    ['stored rows', stats.totals.pings],
  ]
    .map(
      ([label, value]) =>
        `<div class="card"><span>${label}</span><strong>${Number(value).toLocaleString('en-US')}</strong></div>`,
    )
    .join('');

  const bars = (() => {
    const days = stats.daily;
    if (days.length === 0) return '<p class="empty">no data yet</p>';
    const max = Math.max(...days.map((day) => Number(day.n))) || 1;
    return days
      .map(
        (day) =>
          `<div class="bar"><span class="d">${escapeHtml(day.day.slice(5))}</span><span class="track"><i style="width:${Math.round((Number(day.n) / max) * 100)}%"></i></span><b>${Number(day.n)}</b></div>`,
      )
      .join('');
  })();

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>murakebe · counter</title>
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;padding:32px 20px 64px;background:#0b0f14;color:#e8e3d8;font:14px/1.6 ui-sans-serif,system-ui,sans-serif}
  main{max-width:820px;margin:0 auto}
  h1{font:500 30px/1.2 Georgia,serif;margin:0 0 4px;letter-spacing:-.02em}
  .sub{color:#9aa0a6;margin:0 0 28px}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}
  .card{border:1px solid #232b36;border-radius:12px;padding:12px 14px;background:#10161e}
  .card span{display:block;color:#9aa0a6;font-size:11.5px;text-transform:uppercase;letter-spacing:.08em}
  .card strong{display:block;margin-top:6px;font-size:24px;font-weight:600;color:#d9b877;font-variant-numeric:tabular-nums}
  section{margin-top:28px}
  h2{font:500 13px/1.4 ui-sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#9aa0a6;margin:0 0 10px}
  table{width:100%;border-collapse:collapse}
  td{padding:6px 0;border-bottom:1px solid #1b232d}
  td.n{text-align:right;font-variant-numeric:tabular-nums;color:#d9b877}
  .empty{color:#6b7280;margin:0}
  .bar{display:grid;grid-template-columns:44px 1fr 40px;gap:10px;align-items:center;margin:4px 0}
  .bar .d{color:#6b7280;font-size:11.5px;font-variant-numeric:tabular-nums}
  .bar .track{height:6px;border-radius:3px;background:#1b232d;overflow:hidden}
  .bar .track i{display:block;height:100%;background:linear-gradient(90deg,#2f8f86,#d9b877)}
  .bar b{text-align:right;font-weight:500;color:#e8e3d8;font-variant-numeric:tabular-nums}
  footer{margin-top:36px;color:#6b7280;font-size:12px}
</style></head>
<body><main>
  <h1>murakebe · counter</h1>
  <p class="sub">Daily active installs, self-reported by the app. No IP addresses, no search terms, no watch history. Country comes from Cloudflare's edge and is stored as a two-letter code.</p>
  <div class="cards">${cards}</div>
  <section><h2>Daily active installs · 30 days</h2>${bars}</section>
  ${table('Countries · 30 days', stats.countries, 'country')}
  ${table('Platforms · 30 days', stats.platforms, 'platform')}
  ${table('Versions · 30 days', stats.versions, 'version')}
  ${table('Languages · 30 days', stats.locales, 'locale')}
  <footer>Generated ${escapeHtml(stats.generatedAt)} · raw rows kept ${stats.retentionDays} days</footer>
</main></body></html>`;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname === '/v1/health') return json({ ok: true });
    if (url.pathname === '/v1/ping') return ping(request, env);

    if (url.pathname === '/v1/stats' || url.pathname === '/stats') {
      if (!authorized(request, env, url)) return json({ error: 'unauthorized' }, 401);
      const stats = await aggregate(env);
      if (url.pathname === '/v1/stats') return json(stats);
      return new Response(dashboard(stats), {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      });
    }

    return json({ error: 'not_found' }, 404);
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(
      env.DB.prepare(`DELETE FROM pings WHERE day < date('now','-${RETENTION_DAYS} days')`).run(),
    );
  },
};
