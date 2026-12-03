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
const song = (id, tags, genres = { hiphop: 1 }) => ({ id, title: id, artist: 'Fixture', genres, songStyles: { tags } });
const fixtures = [song('a', ['jazz rap', 'experimental hip hop']), song('b', ['jazz rap']), song('c', ['jungle'], { electronic: 1 }), song('d', ['jungle', 'breakcore'], { electronic: 1 }), { id: 'estimate', title: 'Estimate', artist: 'Fixture', genres: { hiphop: 1 }, statsfmEvidence: { status: 'matched', artists: [{ name: 'Fixture', status: 'matched', genres: ['alternative hip hop'] }] } }];
async function seed(tracks) {
  await evaluate(`localStorage.setItem('tunescape.playlist.v1', JSON.stringify({ version: 1, tracks: ${JSON.stringify(tracks)} })); window.beforeReload=true; location.reload()`);
  await wait(`!window.beforeReload && document.querySelector('#playlist-count')?.textContent === '${tracks.length}' && Boolean(document.querySelector('#zoom-in')?.onclick)`);
  await evaluate("document.querySelector('#playlist-tab').click()");
}
const labelTags = () => evaluate("[...document.querySelectorAll('.subgenre-label')].map(g=>g.dataset.mapStyle)");
const zoomAt = id => evaluate(`document.querySelector('#zoom-reset').click(); document.querySelector('#playlist-tab').click(); document.querySelector('#playlist-list [data-select="${id}"]').click(); document.querySelector('#zoom-in').click(); document.querySelector('#zoom-in').click()`);
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:4174/' });
  await wait("Boolean(document.querySelector('#zoom-in')?.onclick)");
  await seed(fixtures);
  assert.deepEqual(await labelTags(), []);
  const before = await evaluate("document.querySelector('[data-track=a]').getAttribute('transform').split(' scale')[0]");
  await zoomAt('a');
  assert((await labelTags()).includes('jazz rap'));
  assert((await labelTags()).includes('experimental hip hop'));
  assert((await labelTags()).includes('alternative hip hop'));
  assert.equal(await evaluate("document.querySelector('[data-track=a]').getAttribute('transform').split(' scale')[0]"), before);
  assert.equal(await evaluate("document.querySelectorAll('.subgenre-contour[data-style=\"jazz rap\"]').length"), 2);
  assert.equal(await evaluate("document.querySelectorAll('.subgenre-contour[data-style=\"experimental hip hop\"]').length"), 0);
  assert.match(await evaluate("document.querySelector('[data-map-style=\"alternative hip hop\"]').textContent"), /≈/);
  await evaluate("document.querySelector('[data-map-style=\"jazz rap\"]').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))");
  assert.equal(await evaluate("document.querySelectorAll('#playlist-list [data-select]').length"), 2);
  assert.equal(await evaluate("document.querySelector('#playlist-panel').hidden"), false);
  assert(!((await labelTags()).includes('alternative hip hop')));
  report.push('PASS Z01: zoom reveals source-backed labels and counts, artist estimates stay marked, multi-song groups get finer outlines, singletons do not, keyboard activation filters without changing song positions.');

  await evaluate("document.querySelector('#clear-styles').click(); document.querySelector('#include-artist-styles').click()");
  assert(!((await labelTags()).includes('alternative hip hop')));
  await zoomAt('c');
  assert((await labelTags()).includes('jungle'));
  assert((await labelTags()).includes('breakcore'));
  const visible = await evaluate("(()=>{const m=document.querySelector('#music-map').getBoundingClientRect(),p=document.querySelector('[data-track=c]').getBoundingClientRect();return p.x>=m.x&&p.y>=m.y&&p.right<=m.right&&p.bottom<=m.bottom})()");
  assert.equal(visible, true);
  await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
  let shot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile('/private/tmp/tunescape-zoom-labels-desktop.png', Buffer.from(shot.data, 'base64'));
  await evaluate("document.querySelector('#zoom-reset').click()");
  assert.deepEqual(await labelTags(), []);
  assert.equal(await evaluate("document.querySelector('#music-map').getAttribute('viewBox')"), '0 0 1000 700');
  await evaluate("document.querySelector('#analysis-view').click(); document.querySelector('#zoom-in').click(); document.querySelector('#zoom-in').click()");
  assert.deepEqual(await labelTags(), []);
  assert.equal(await evaluate("document.querySelectorAll('.subgenre-contour').length"), 0);
  report.push('PASS Z02: electronic labels appear in their own region, zoom follows the selected edge cluster, artist exclusion removes its labels, reset hides detail, and Axes remains free of style terrain.');

  await seed(fixtures);
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await zoomAt('a');
  await wait("document.querySelectorAll('.subgenre-label').length > 0");
  await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
  const boxes = await evaluate("[...document.querySelectorAll('.subgenre-label rect')].map(r=>{const b=r.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom}})");
  const rect = await evaluate("(()=>{const r=document.querySelector('#music-map').getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom}})()");
  for (const box of boxes) assert(box.x >= rect.x && box.y >= rect.y && box.right <= rect.right && box.bottom <= rect.bottom);
  for (let i=0;i<boxes.length;i++) for(let j=i+1;j<boxes.length;j++) assert(boxes[i].right <= boxes[j].x || boxes[j].right <= boxes[i].x || boxes[i].bottom <= boxes[j].y || boxes[j].bottom <= boxes[i].y);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  shot = await send('Page.captureScreenshot', { format: 'png' });
  await writeFile('/private/tmp/tunescape-zoom-labels-mobile.png', Buffer.from(shot.data, 'base64'));
  await seed([song('no-tags', [])]); await zoomAt('no-tags');
  assert.deepEqual(await labelTags(), []);
  assert.deepEqual(errors, []);
  report.push('PASS Z03: mobile labels stay within the map without overlapping; absent style evidence invents no names, and the exercised flow has no uncaught errors.');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await seed([song('pure-a', ['experimental hip hop']), song('pure-b', ['experimental hip hop']), song('blend', ['experimental hip hop'], { hiphop: .51, electronic: .49 })]);
  await zoomAt('blend');
  assert((await labelTags()).includes('experimental hip hop'));
  assert.match(await evaluate("document.querySelector('[data-map-style]').getAttribute('aria-label')"), /1 song.*current view/);
  assert.equal(await evaluate("document.querySelectorAll('.subgenre-contour').length"), 0);
  assert.deepEqual(errors, []);
  report.push('PASS Z04: a visible blend retains its style label when the larger same-style concentration is offscreen; count and singleton outline rule use visible members.');
  const evidence = report.join('\n') + '\nIsolated collections and metadata fixtures; no user account or browser data accessed.\n';
  await writeFile(new URL('./map-labels-browser-execution.txt', import.meta.url), evidence); console.log(evidence);
} finally { ws.close(); }
