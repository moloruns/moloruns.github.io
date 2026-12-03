// Run only against the disposable Chrome profile and test server on 4174.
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
const wait = async expression => { for (let i = 0; i < 300; i++) { if (await evaluate(expression)) return; await new Promise(r => setTimeout(r, 100)); } throw new Error(`Timeout: ${expression}`); };
const readTracks = () => evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks");
const report = [];
const track = { id: 'spotify:statsfm-preview', providerIds: { spotify: 'statsfm-preview' }, title: 'Last Time', artist: 'Shungu, Liv.e', genres: {}, spotifyArtists: [{ id: '1XIyDif58YyorFor2gNfUF', name: 'Shungu' }, { id: '0YCL71Clky5els6NireSBP', name: 'Liv.e' }] };
async function seed(tracks) {
  await evaluate(`localStorage.setItem('tunescape.playlist.v1', JSON.stringify({ version: 1, tracks: ${JSON.stringify(tracks)} })); window.beforeReload=true; location.reload()`);
  await wait(`!window.beforeReload && document.querySelector('#playlist-count')?.textContent === '${tracks.length}' && Boolean(document.querySelector('#find-tags')?.onclick)`);
}
const start = () => evaluate("document.querySelector('#playlist-tab').click(); document.querySelector('#find-tags').click()");
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Page.navigate', { url: 'http://127.0.0.1:4174/' });
  await wait("!window.beforeReload && Boolean(document.querySelector('#find-tags')?.onclick)");
  const known = { ...track, id: 'existing', genres: { rock: 1 }, provenance: { kind: 'curated', note: 'Preserve existing' } };
  await seed([track, known]); await start();
  await wait("document.querySelector('#genre-status').textContent.includes('Genre lookup finished')");
  const saved = await readTracks();
  assert.equal(saved[0].provenance.kind, 'statsfm-artist-estimate');
  assert.equal(saved[0].genres.hiphop, .5); assert.equal(saved[0].genres.soul, .5);
  assert.deepEqual(saved[1].genres, { rock: 1 });
  assert.match(await evaluate("document.querySelector('#playlist-list').textContent"), /stats.fm artist estimate/);
  assert.equal(await evaluate("document.querySelector('[data-track=\"spotify:statsfm-preview\"]') !== null"), true);
  await evaluate("document.querySelector('[data-select=\"spotify:statsfm-preview\"]').click()");
  assert.match(await evaluate("document.querySelector('#selected-track').textContent"), /stats.fm artist tags.*Shungu.*Liv.e/s);
  report.push('PASS SF01: real public stats.fm ID lookup through local backend produces a labeled Hip-hop/Soul artist estimate for a seeded Last Time entry; map, details, and existing tags verified.');
  await seed(saved);
  assert.equal((await readTracks())[0].statsfmEvidence.status, 'matched');
  assert.equal(await evaluate("document.querySelector('[data-track=\"spotify:statsfm-preview\"]') !== null"), true);
  report.push('PASS SF02: source evidence and map placement persist after reload.');

  await seed([track]);
  await evaluate(`const originalFetch=fetch; window.fetch=(url,options)=>String(url).includes('/api/statsfm-artists?')?Promise.resolve(new Response('',{status:503})):String(url).includes('/api/genre-search?')?Promise.resolve(new Response(JSON.stringify({results:[{kind:'song',title:'Last Time',artist:'Shungu & Liv.e',genre:'Alternative Rap'}]}))):originalFetch(url,options)`);
  await start(); await wait("document.querySelector('#genre-status').textContent.includes('Genre lookup finished')");
  assert.equal((await readTracks())[0].provenance.kind, 'catalog-estimate');
  assert.match(await evaluate("document.querySelector('#genre-status').textContent"), /stats.fm lookup stopped/);
  report.push('PASS SF03: simulated stats.fm outage falls through to Apple fixture; failure remains visible and saved result is correctly attributed.');

  await seed([track]);
  await evaluate(`const originalFetch=fetch; window.fetch=(url,options)=>String(url).includes('/api/statsfm-artists?')?new Promise(resolve=>{window.releaseStatsfm=()=>resolve(new Response(JSON.stringify({artists:[{id:'1XIyDif58YyorFor2gNfUF',status:'matched',candidates:[{statsfmId:165642,name:'Shungu',tags:['jazz']}]},{id:'0YCL71Clky5els6NireSBP',status:'missing',candidates:[]}]})))}):originalFetch(url,options)`);
  await start(); await wait('Boolean(window.releaseStatsfm)');
  assert.equal(await evaluate("document.querySelector('#find-tags').disabled"), true);
  await evaluate("document.querySelector('#stop-tags').click(); window.releaseStatsfm()");
  await wait("document.querySelector('#genre-status').textContent.includes('Genre lookup stopped')");
  assert.deepEqual((await readTracks())[0].genres, {});
  assert.equal(await evaluate("document.querySelector('#find-tags').disabled"), false);
  report.push('PASS SF04: Stop discards a late simulated stats.fm result and restores lookup controls.');
  assert.deepEqual(errors, []);
  const evidence = report.join('\n') + '\nSF01 uses live public artist metadata with known public Spotify IDs. The collection and recording ID are isolated fixtures; no Spotify credentials or actual user browser data were accessed. SF03–SF04 use intercepted fixture responses. Full real imported-playlist coverage remains unverified.\n';
  await writeFile(new URL('./statsfm-browser-execution.txt', import.meta.url), evidence); console.log(evidence);
} finally { ws.close(); }
