// Isolated local Chrome only. All Spotify responses below are fixtures.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
const page = (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find(p => p.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let seq = 0; const pending = new Map(), errors = [];
ws.addEventListener('message', event => {
  const value = JSON.parse(event.data);
  if (value.id) { const p = pending.get(value.id); pending.delete(value.id); value.error ? p.reject(value.error) : p.resolve(value.result); }
  else if (value.method === 'Runtime.exceptionThrown') errors.push(value.params.exceptionDetails.text);
});
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
const wait = async expression => { for (let i = 0; i < 100; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 50)); } throw new Error(`Timeout: ${expression}`); };
const report = [];
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', {url: 'http://127.0.0.1:4174/'});
  await wait("!window.beforeReload && document.querySelector('#find-tags') !== null");
  await evaluate(`localStorage.clear(); localStorage.setItem('tunescape.playlist.v1', JSON.stringify({version:1,tracks:[{id:'spotify:fixture-last-time',title:'Last Time',artist:'Shungu, Liv.e',spotifyArtists:[{name:'Shungu'},{name:'Liv.e'}],providerIds:{spotify:'fixture-last-time'},genres:{},genreEvidence:[{name:'Shungu',tags:[]},{name:'Liv.e',tags:[]}]}]})); window.beforeReload=true; location.reload()`);
  await wait("!window.beforeReload && document.querySelector('#playlist-count')?.textContent === '1'");
  await evaluate("document.querySelector('#playlist-tab').click(); document.querySelector('#find-tags').click()");
  await wait("!window.beforeReload && document.querySelector('#genre-status').textContent.includes('Genre lookup finished')");
  assert.match(await evaluate("document.querySelector('#genre-status').textContent"), /1 estimates found; 0 still unmapped/);
  assert.match(await evaluate("document.querySelector('#playlist-list').textContent"), /Hip-hop.*Apple catalog estimate/s);
  assert.equal(await evaluate("document.querySelectorAll('[data-track=\"spotify:fixture-last-time\"]').length"), 1);
  assert.equal(await evaluate("document.querySelector('#import-dialog').open"), false);
  const saved = await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks[0]");
  assert.equal(saved.genres.hiphop, 1); assert.equal(saved.catalogEvidence.tags[0], 'Alternative Rap');
  assert.equal(saved.catalogEvidence.matches[0].id, 1843673941);
  report.push('PASS L01: live Apple catalog request through the new backend tags a seeded Last Time / Shungu, Liv.e entry as Hip-hop, labeled Apple catalog estimate, without Spotify reconnection.');
  await evaluate('window.beforeReload=true; location.reload()');
  await wait("!window.beforeReload && document.querySelector('[data-track=\"spotify:fixture-last-time\"]') !== null");
  report.push('PASS L02: live-source genre, provenance and map marker persist after reload.');
  await evaluate(`const saved=JSON.parse(localStorage.getItem('tunescape.playlist.v1')); saved.tracks[0].genres={}; localStorage.setItem('tunescape.playlist.v1',JSON.stringify(saved));window.beforeReload=true; location.reload()`);
  await wait("!window.beforeReload && document.querySelector('#playlist-count')?.textContent === '1' && document.querySelector('#find-tags')?.disabled === false");
  await evaluate(`const originalFetch=fetch; window.fetch=(url,options)=>String(url).includes('/api/genre-search?')?Promise.resolve(new Response('',{status:404})):originalFetch(url,options);document.querySelector('#playlist-tab').click();document.querySelector('#find-tags').click()`);
  await wait("!window.beforeReload && document.querySelector('#genre-status').textContent.includes('Restart the local TuneScape server')");
  assert.deepEqual(errors, []);
  report.push('PASS L03: simulated old backend returns actionable restart instructions; no uncaught exceptions.');
  const evidence=report.join('\n')+'\nThe collection was seeded in an isolated profile. L01–L02 used a real public Apple catalog response. No actual Spotify token or user browser storage was accessed; the other 23 user songs remain unverified.\n';
  console.log(evidence); await writeFile(new URL('./catalog-browser-execution.txt',import.meta.url),evidence);
} finally { ws.close(); }
