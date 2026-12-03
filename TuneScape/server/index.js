import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPrivateKey, sign } from 'node:crypto';
import { createCatalogSearch } from './catalog.js';
import { createStatsfmArtists } from './statsfm.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export function appleDeveloperToken(env, now = Math.floor(Date.now() / 1000)) {
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({ alg: 'ES256', kid: env.APPLE_KEY_ID });
  const payload = encode({ iss: env.APPLE_TEAM_ID, iat: now, exp: now + 3600, origin: [env.FRONTEND_ORIGIN] });
  const input = `${header}.${payload}`;
  const key = createPrivateKey(env.APPLE_PRIVATE_KEY.replaceAll('\\n', '\n'));
  const signature = sign('sha256', Buffer.from(input), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  return `${input}.${signature}`;
}

export function createApp(env = process.env, { catalogSearch = createCatalogSearch(), statsfmArtists = createStatsfmArtists() } = {}) {
  const allowedOrigin = env.FRONTEND_ORIGIN;
  const appleConfigured = Boolean(env.APPLE_KEY_ID && env.APPLE_TEAM_ID && env.APPLE_PRIVATE_KEY && allowedOrigin);
  let cachedToken, expires = 0;
  return createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    const url = new URL(req.url, 'http://localhost');
    const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
    if (url.pathname.startsWith('/api/')) {
      if (req.headers.origin && allowedOrigin && req.headers.origin !== allowedOrigin) return json(403, { error: 'Origin not allowed' });
      if (allowedOrigin) { res.setHeader('Access-Control-Allow-Origin', allowedOrigin); res.setHeader('Vary', 'Origin'); }
      if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, OPTIONS' }); res.end(); return; }
      if (req.method !== 'GET') return json(405, { error: 'GET required' });
      if (url.pathname === '/api/health') return json(200, { ok: true });
      if (url.pathname === '/api/statsfm-artists') {
        const controller = new AbortController();
        res.on('close', () => controller.abort());
        try {
          const artists = await statsfmArtists(url.searchParams.get('ids')?.split(','), controller.signal);
          if (!res.destroyed) return json(200, { artists });
        } catch (error) { if (!res.destroyed) return json(error.status ?? 502, { error: error.message }); }
        return;
      }
      if (url.pathname === '/api/genre-search') {
        const controller = new AbortController();
        res.on('close', () => controller.abort());
        try {
          const results = await catalogSearch(url.searchParams.get('artist'), url.searchParams.get('title'), controller.signal);
          if (!res.destroyed) return json(200, { results });
        } catch (error) { if (!res.destroyed) return json(error.status ?? 502, { error: error.message }); }
        return;
      }
      if (url.pathname === '/api/config') return json(200, { spotifyClientId: env.SPOTIFY_CLIENT_ID ?? '', appleConfigured });
      if (url.pathname === '/api/apple-token') {
        if (!appleConfigured) return json(503, { error: 'MusicKit developer setup is not configured' });
        try {
          if (Date.now() >= expires) { cachedToken = appleDeveloperToken(env); expires = Date.now() + 3000000; }
          return json(200, { token: cachedToken });
        } catch { return json(503, { error: 'MusicKit signing configuration could not be used' }); }
      }
      return json(404, { error: 'Unknown endpoint' });
    }
    if (!['GET', 'HEAD'].includes(req.method)) return json(405, { error: 'GET required' });
    // Only public application assets are served. Never expose source logs or .env.
    let path;
    try { path = decodeURIComponent(url.pathname).replace(/^\/TuneScape(?=\/)/, ''); } catch { return json(400, { error: 'Invalid path' }); }
    if (path === '/') path = '/index.html';
    if (!(/^\/(index\.html|config\.js|LISTENING_REVIEW\.csv)$/.test(path) || /^\/(src|data)\/[a-zA-Z0-9/_.-]+\.(js|css)$/.test(path)) || path.includes('..')) return json(404, { error: 'Not found' });
    try {
      const contents = await readFile(resolve(root, `.${path}`));
      const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.csv': 'text/csv' };
      res.writeHead(200, { 'Content-Type': `${types[extname(path)]}; charset=utf-8`, 'Cache-Control': 'no-cache' });
      res.end(req.method === 'HEAD' ? undefined : contents);
    } catch { json(404, { error: 'Not found' }); }
  });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 4173);
  createApp().listen(port, process.env.HOST || '0.0.0.0', () => console.log(`TuneScape running at http://127.0.0.1:${port}`));
}
