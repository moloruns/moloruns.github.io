import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createApp, appleDeveloperToken } from '../server/index.js';

test('C15 MusicKit developer tokens are ES256, short lived and use the configured origin', () => {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const token = appleDeveloperToken({ APPLE_KEY_ID: 'key', APPLE_TEAM_ID: 'team', FRONTEND_ORIGIN: 'https://example.com', APPLE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, 1000);
  const [header, payload, signature] = token.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(header, 'base64url')), { alg: 'ES256', kid: 'key' });
  assert.deepEqual(JSON.parse(Buffer.from(payload, 'base64url')), { iss: 'team', iat: 1000, exp: 4600, origin: ['https://example.com'] });
  assert(verify('sha256', Buffer.from(`${header}.${payload}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(signature, 'base64url')));
});

test('C16 backend serves public assets, reports missing setup, enforces origin, and protects private files', async t => {
  const app = createApp({ FRONTEND_ORIGIN: 'https://example.com', SPOTIFY_CLIENT_ID: 'public-id' });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  const base = `http://127.0.0.1:${app.address().port}`;
  assert.equal((await fetch(base)).status, 200);
  assert.equal((await fetch(`${base}/src/main.js`)).status, 200);
  for (const path of ['/.env', '/server/index.js', '/prompt_log.txt', '/data/../.env', '/private-review.csv', '/tests/catalog-audit.json']) assert.equal((await fetch(base + path)).status, 404);
  const worksheet = await fetch(`${base}/LISTENING_REVIEW.csv`);
  assert.equal(worksheet.status, 200);
  assert.match(worksheet.headers.get('Content-Type'), /^text\/csv/);
  assert.match(await worksheet.text(), /Q05/);
  assert.equal((await fetch(`${base}/TuneScape/LISTENING_REVIEW.csv`, { method: 'HEAD' })).status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/config`)).json(), { spotifyClientId: 'public-id', appleConfigured: false });
  assert.equal((await fetch(`${base}/api/apple-token`)).status, 503);
  assert.equal((await fetch(`${base}/api/config`, { headers: { Origin: 'https://evil.example' } })).status, 403);
  assert.equal((await fetch(`${base}/api/health`)).status, 200);
});
