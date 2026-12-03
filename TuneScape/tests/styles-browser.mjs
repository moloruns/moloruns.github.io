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
const artistId = 'a'.repeat(22);
const fixture = (id, tags, genres) => ({ id, title: `Song ${id}`, artist: `Artist ${id}`, genres, statsfmEvidence: { status: 'matched', artists: [{ name: `Artist ${id}`, status: 'matched', genres: tags }] } });
const fixtures = [fixture('rap', ['Hip-Hop/Rap', 'Jazz Rap', 'Experimental Hip Hop'], { hiphop: 1 }), fixture('electronic', ['Jungle', 'Breakcore'], { electronic: 1 }), fixture('outside', ['Highlife'], {}), { id: 'unknown', title: 'Unknown', artist: 'Example', genres: {} }];
async function seed(tracks) {
  await evaluate(`localStorage.setItem('tunescape.playlist.v1', JSON.stringify({ version: 1, tracks: ${JSON.stringify(tracks)} })); window.beforeReload=true; location.reload()`);
  await wait(`!window.beforeReload && document.querySelector('#playlist-count')?.textContent === '${tracks.length}' && Boolean(document.querySelector('#style-filter')?.onchange)`);
  await evaluate("document.querySelector('#playlist-tab').click()");
}
const choose = tag => evaluate(`document.querySelector('#style-filter').value=${JSON.stringify(tag)}; document.querySelector('#style-filter').dispatchEvent(new Event('change'))`);
const listIds = () => evaluate("[...document.querySelectorAll('#playlist-list [data-select]')].map(b=>b.dataset.select)");
const openEditor = id => evaluate(`document.querySelector('#playlist-list [data-edit-styles="${id}"]').click()`);
const saveTags = text => evaluate(`document.querySelector('#song-style-input').value=${JSON.stringify(text)}; document.querySelector('#song-style-form').requestSubmit()`);
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1050, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:4174/' });
  await wait("Boolean(document.querySelector('#style-filter')?.onchange)");
  await seed(fixtures);
  const originalPosition = await evaluate("document.querySelector('[data-track=rap]').getAttribute('transform')");
  await choose('jazz rap'); await choose('experimental hip hop');
  assert.deepEqual(await listIds(), ['rap']);
  assert.equal(await evaluate("document.querySelectorAll('.track-marker').length"), 1);
  assert.equal(await evaluate("document.querySelector('[data-track=rap]').getAttribute('transform')"), originalPosition);
  await evaluate("document.querySelector('#discover-tab').click()");
  assert.match(await evaluate("document.querySelector('#recommendations').textContent"), /no subgenre evidence/i);
  await evaluate("document.querySelector('#include-artist-styles').click()");
  assert.deepEqual(await listIds(), []);
  assert.match(await evaluate("document.querySelector('#style-filter-status').textContent"), /^0 collection/);
  await evaluate("document.querySelector('#include-artist-styles').click(); document.querySelector('#clear-styles').click()");
  assert.equal(await evaluate("document.querySelectorAll('#recommendations [data-add]').length > 0"), true);
  await choose('jungle'); await choose('breakcore');
  assert.deepEqual(await listIds(), ['electronic']);
  await evaluate("document.querySelector('#clear-styles').click()"); await choose('highlife');
  assert.deepEqual(await listIds(), ['outside']);
  assert.equal(await evaluate("document.querySelectorAll('.track-marker').length"), 0);
  assert.match(await evaluate("document.querySelector('#style-filter-status').textContent"), /1 have no broad map position/);
  report.push('PASS ST01: conjunctive fine-style filters work across hip-hop and electronic fixtures, exclude artist estimates on request, preserve marker coordinates, and keep unsupported Highlife visible without inventing a position. Demo discovery lacks fine evidence and says so.');

  await evaluate("document.querySelector('#clear-styles').click()");
  await openEditor('rap'); await saveTags('Alternative RnB, neo-soul');
  assert.deepEqual((await readTracks())[0].songStyles.tags, ['alternative r&b', 'neo soul']);
  assert.deepEqual((await readTracks())[0].statsfmEvidence, fixtures[0].statsfmEvidence);
  assert.deepEqual((await readTracks())[0].genres, fixtures[0].genres);
  await evaluate("document.querySelector('#include-artist-styles').click()");
  await choose('neo soul'); assert.deepEqual(await listIds(), ['rap']);
  await seed(await readTracks());
  assert.deepEqual((await readTracks())[0].songStyles.tags, ['alternative r&b', 'neo soul']);
  assert.match(await evaluate("document.querySelector('#playlist-list').textContent"), /Your song tags/);
  await openEditor('rap'); await saveTags('');
  assert.deepEqual((await readTracks())[0].songStyles.tags, []);
  assert.equal(await evaluate("[...document.querySelectorAll('#style-filter option')].some(o=>o.value==='jazz rap')"), false);
  await openEditor('rap'); await evaluate("document.querySelector('#reset-song-styles').click()");
  assert.equal((await readTracks())[0].songStyles, undefined);
  await choose('jazz rap'); assert.deepEqual(await listIds(), ['rap']);
  report.push('PASS ST02: corrections override source suggestions even with artist estimates disabled, retain original evidence and broad weights, persist on reload, allow an intentional empty override, and reset to source suggestions.');

  const pendingTrack = { id: 'pending', title: 'Pending', artist: 'Example', providerIds: { spotify: 'fixture-recording' }, spotifyArtists: [{ id: artistId, name: 'Example' }], genres: {} };
  await seed([pendingTrack]);
  await evaluate(`const originalFetch=fetch; window.fetch=(url,options)=>String(url).includes('/api/statsfm-artists?')?new Promise(resolve=>{window.releaseStyles=()=>resolve(new Response(JSON.stringify({artists:[{id:'${artistId}',status:'matched',candidates:[{statsfmId:123,name:'Example',tags:['jazz rap']}]}]})))}):originalFetch(url,options)`);
  await evaluate("document.querySelector('#find-tags').click()"); await wait('Boolean(window.releaseStyles)');
  await openEditor('pending'); await saveTags('Chamber folk');
  await evaluate('window.releaseStyles()');
  await wait("document.querySelector('#genre-status').textContent.includes('Genre lookup finished')");
  assert.deepEqual((await readTracks())[0].songStyles.tags, ['chamber folk']);
  assert.equal((await readTracks())[0].statsfmEvidence.status, 'matched');
  await choose('chamber folk'); assert.deepEqual(await listIds(), ['pending']);
  report.push('PASS ST03: a late genre lookup can update broad metadata without overwriting a song correction made while it was pending.');

  await openEditor('pending'); await saveTags('x'.repeat(81));
  assert.equal(await evaluate("document.querySelector('#style-dialog').open"), true);
  assert.match(await evaluate("document.querySelector('#style-editor-error').textContent"), /80 characters/);
  await saveTags('<img src=x onerror=alert(1)>');
  await evaluate("document.querySelector('#clear-styles').click()");
  assert.equal(await evaluate("document.querySelectorAll('#playlist-list img').length"), 0);
  await evaluate("URL.createObjectURL=(blob)=>{window.exportedBlob=blob;return 'blob:fixture'}; HTMLAnchorElement.prototype.click=function(){}; document.querySelector('#export-styles').click()");
  const exported = JSON.parse(await evaluate('window.exportedBlob.text()'));
  assert.deepEqual(exported.songs[0].songStyles, (await readTracks())[0].songStyles);
  await seed(fixtures);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await openEditor('rap');
  assert.equal(await evaluate("document.querySelector('#style-dialog').scrollWidth <= document.querySelector('#style-dialog').clientWidth"), true);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  assert.equal(await evaluate("document.querySelector('#style-dialog').open"), false);
  const screenshot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile('/private/tmp/tunescape-styles-mobile.png', Buffer.from(screenshot.data, 'base64'));
  assert.deepEqual(errors, []);
  report.push('PASS ST04: validation keeps invalid edits open, HTML-like labels remain text, JSON export retains corrections, and the filter/editor fit a 390px viewport with Escape dismissal.');
  const evidence = report.join('\n') + '\nAll collections and metadata responses are isolated fixtures. No listening accuracy or new live playlist coverage is claimed. No actual user browser storage was accessed.\n';
  await writeFile(new URL('./styles-browser-execution.txt', import.meta.url), evidence); console.log(evidence);
} finally { ws.close(); }
