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
const song = (id, tags, genres = { hiphop: 1 }, artistEstimate = false) => ({ id, title: `Song ${id}`, artist: 'Fixture artist', genres, ...(artistEstimate ? { statsfmEvidence: { artists: [{ name: 'Fixture artist', status: 'matched', genres: tags }] } } : { songStyles: { tags } }) });
const fixtures = [song('a', ['jazz rap']), song('b', ['jazz rap']), song('c', ['jazz rap', 'experimental hip hop']), song('d', ['trap'], { hiphop: 1 }, true), song('e', ['jungle'], { electronic: 1 }), song('f', ['jungle'], { electronic: 1 }), song('g', ['breakcore'], { electronic: 1 }), song('broad', [], { soul: 1 }), song('unmapped', ['highlife'], {})];
async function seed(tracks) {
  await evaluate(`localStorage.setItem('tunescape.playlist.v1', JSON.stringify({ version: 1, tracks: ${JSON.stringify(tracks)} })); window.beforeReload=true; location.reload()`);
  await wait(`!window.beforeReload && document.querySelector('#playlist-count')?.textContent === '${tracks.length}' && Boolean(document.querySelector('#subgenre-placement')?.onchange)`);
  await evaluate("document.querySelector('#playlist-tab').click()");
}
const position = id => evaluate(`document.querySelector('[data-track="${id}"]')?.getAttribute('transform')`);
const terrain = () => evaluate("[...document.querySelectorAll('.density-contour')].map(p=>({genre:p.dataset.genre,d:p.getAttribute('d')}))");
const openEditor = id => evaluate(`document.querySelector('#playlist-list [data-edit-styles="${id}"]').click()`);
const saveTags = text => evaluate(`document.querySelector('#song-style-input').value=${JSON.stringify(text)}; document.querySelector('#song-style-form').requestSubmit()`);
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1100, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: 'http://127.0.0.1:4174/' });
  await wait("Boolean(document.querySelector('#subgenre-placement')?.onchange)");
  await seed(fixtures);
  const styledD = await position('d'), initialA = await position('a'), styledTerrain = await terrain();
  assert(styledTerrain.length >= 8);
  assert.equal(await evaluate("document.querySelector('[data-track=d]').dataset.placement"), 'styles');
  assert.equal(await evaluate("document.querySelector('[data-track=broad]').dataset.placement"), 'broad');
  assert.equal(await position('unmapped'), undefined);
  await evaluate("document.querySelector('#subgenre-placement').click()");
  assert.notEqual(await position('d'), styledD);
  assert.notDeepEqual(await terrain(), styledTerrain);
  await evaluate("document.querySelector('#subgenre-placement').click(); document.querySelector('#playlist-list [data-select=d]').click()");
  assert.equal(await position('d'), styledD);
  assert.match(await evaluate("document.querySelector('.placement-explanation').textContent"), /Hip-hop.*4 tagged songs/);
  report.push('PASS LM01: subgenre layout changes marker positions and real density paths; the comparison toggle restores each layout, details explain the profile, and missing styles/broad genres remain explicit.');

  await evaluate("document.querySelector('#style-filter').value='jazz rap'; document.querySelector('#style-filter').dispatchEvent(new Event('change'))");
  assert.equal(await position('a'), initialA);
  assert.equal(await position('d'), undefined);
  assert.notDeepEqual(await terrain(), styledTerrain);
  await evaluate("document.querySelector('#clear-styles').click(); document.querySelector('#include-artist-styles').click()");
  assert.equal(await evaluate("document.querySelector('[data-track=d]').dataset.placement"), 'broad');
  assert.notEqual(await position('d'), styledD);
  await evaluate("document.querySelector('#include-artist-styles').click()");
  assert.equal(await position('d'), styledD);
  report.push('PASS LM02: filtering changes visible terrain without refitting retained song positions; excluding artist evidence removes its fine placement, and restoring it restores the model.');

  await openEditor('d'); await saveTags('jazz rap');
  const editedD = await position('d'), editedTerrain = await terrain();
  assert.notEqual(editedD, styledD); assert.notDeepEqual(editedTerrain, styledTerrain);
  assert.deepEqual((await readTracks()).find(t => t.id === 'd').genres, { hiphop: 1 });
  await seed(await readTracks());
  assert.equal(await position('d'), editedD); assert.deepEqual(await terrain(), editedTerrain);
  await openEditor('d'); await evaluate("document.querySelector('#reset-song-styles').click()");
  assert.equal(await position('d'), styledD); assert.deepEqual(await terrain(), styledTerrain);
  report.push('PASS LM03: editing one song updates positions and contours, persists reproducibly after reload, keeps broad weights, and reset restores source-based geometry.');

  await evaluate("document.querySelector('#analysis-view').click(); document.querySelector('#playlist-tab').click()");
  const axesD = await position('d');
  assert.equal(axesD, 'translate(110,70)');
  assert.equal(await evaluate("document.querySelector('#subgenre-placement').disabled"), true);
  assert.deepEqual(await terrain(), []);
  await openEditor('d'); await saveTags('chamber folk');
  assert.equal(await position('d'), axesD);
  await evaluate("document.querySelector('#landscape-view').click()");
  assert.equal(await evaluate("document.querySelector('#subgenre-placement').disabled"), false);
  report.push('PASS LM04: broad analytical axes retain their original coordinates and disable terrain controls; song-style edits affect Landscape only.');

  await seed([]);
  assert.deepEqual(await terrain(), []);
  await evaluate("document.querySelector('#load-sample').click(); document.querySelector('#discover-tab').click()");
  assert.equal(await evaluate("document.querySelectorAll('#recommendations [data-add]').length > 0"), true);
  await seed(fixtures);
  await evaluate("document.querySelector('[data-select=d]').click(); window.scrollTo(0,0)");
  let shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile('/private/tmp/tunescape-terrain-desktop.png', Buffer.from(shot.data, 'base64'));
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  assert.equal(await evaluate('document.documentElement.scrollWidth <= innerWidth'), true);
  await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
  shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  await writeFile('/private/tmp/tunescape-terrain-mobile.png', Buffer.from(shot.data, 'base64'));
  assert.deepEqual(errors, []);
  report.push('PASS LM05: empty collections have no invented density contours, broad demo discovery still works, and the 390px terrain layout has no horizontal overflow or uncaught exceptions.');
  const evidence = report.join('\n') + '\nAll collections are isolated fixtures. Layout distances describe available metadata within the collection; tests do not validate musical similarity or source accuracy.\n';
  await writeFile(new URL('./landscape-browser-execution.txt', import.meta.url), evidence); console.log(evidence);
} finally { ws.close(); }
