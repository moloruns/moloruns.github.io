// Run against localhost:4173 with an isolated Chrome profile debugging on :9223.
// Intercepts Spotify authorization before network access; does not sign in.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { config } from '../config.js';

const base = 'http://127.0.0.1:4173/';
assert(config.spotifyClientId.trim(), 'This check requires a frontend client ID.');
const backend = await (await fetch(`${base}api/config`)).json();
assert.equal(backend.spotifyClientId, '', 'This regression check expects an unconfigured backend.');
const page = (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find(p => p.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let sequence = 0;
const pending = new Map();
const exceptions = [];
let authorization;
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  pending.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params }));
});
ws.addEventListener('message', event => {
  const message = JSON.parse(event.data);
  if (message.id) {
    const request = pending.get(message.id);
    pending.delete(message.id);
    message.error ? request.reject(message.error) : request.resolve(message.result);
  } else if (message.method === 'Runtime.exceptionThrown') {
    exceptions.push(message.params.exceptionDetails.text);
  } else if (message.method === 'Fetch.requestPaused') {
    authorization = new URL(message.params.request.url);
    // Fulfill locally so no authorization request reaches Spotify.
    send('Fetch.fulfillRequest', {
      requestId: message.params.requestId, responseCode: 200,
      responseHeaders: [{ name: 'Content-Type', value: 'text/html' }],
      body: Buffer.from('<title>Intercepted sign-in request</title>').toString('base64')
    }).catch(error => exceptions.push(String(error)));
  }
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
};
const waitFor = async condition => {
  for (let i = 0; i < 50; i++) {
    if (await condition()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Timed out waiting for Spotify configuration flow.');
};
try {
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://accounts.spotify.com/authorize*', requestStage: 'Request' }] });
  await send('Page.navigate', { url: base });
  await waitFor(() => evaluate("document.querySelector('#provider-status')?.textContent.includes('Spotify: configured')"));
  await evaluate("document.querySelector('#open-import').click(); document.querySelector('#connect-spotify').click()");
  await waitFor(() => Boolean(authorization));
  assert.equal(authorization.origin, 'https://accounts.spotify.com');
  assert.equal(authorization.searchParams.get('client_id'), config.spotifyClientId.trim());
  assert.equal(authorization.searchParams.get('redirect_uri'), base);
  assert.equal(authorization.searchParams.get('code_challenge_method'), 'S256');
  assert(authorization.searchParams.get('code_challenge'));
  assert(authorization.searchParams.get('state'));
  assert.deepEqual(exceptions, []);
  const report = 'PASS: Real local backend has an empty client ID; frontend still reports Spotify configured.\nPASS: Import > Connect Spotify starts authorization with the frontend client ID, expected redirect, state and S256 PKCE.\nAuthorization intercepted locally before contacting Spotify. No login, consent, token exchange or playlist import was performed.\n';
  await writeFile(new URL('./spotify-config-browser-execution.txt', import.meta.url), report);
  console.log(report);
} finally { ws.close(); }
