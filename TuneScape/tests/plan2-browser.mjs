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
const report = [];
const readTracks = () => evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks");
async function seed(tracks) {
  await evaluate(`localStorage.setItem('tunescape.playlist.v1',JSON.stringify({version:1,tracks:${JSON.stringify(tracks)}})); window.beforeReload=true; location.reload()`);
  await wait("!window.beforeReload && Boolean(document.querySelector('#start-sample')?.onclick)");
}
const personal = {id:'personal', title:'Personal fixture', artist:'Fixture', genres:{hiphop:1}, songStyles:{tags:['jazz rap']}};
try {
  await send('Runtime.enable'); await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await send('Page.navigate',{url:'http://127.0.0.1:4174/'});
  await wait("Boolean(document.querySelector('#start-sample')?.onclick)");
  assert.equal(await evaluate("document.querySelector('#connect-apple')"), null);
  await evaluate("document.querySelector('[data-open-import]').click()");
  assert.equal(await evaluate("document.querySelector('#import-dialog').open"), true);
  await wait("!document.querySelector('#provider-status').textContent.includes('Checking')");
  assert(!/Apple Music/.test(await evaluate("document.querySelector('#provider-status').textContent")));
  assert.match(await evaluate("document.querySelector('#import-dialog').textContent"), /does not change Spotify/);
  await evaluate("document.querySelector('[data-close=import-dialog]').click()");
  await seed([]); await evaluate("document.querySelector('#start-sample').click()");
  assert.match(await evaluate("document.querySelector('#map-help').textContent"), /No eligible subgenre tags/);
  assert.match(await evaluate("document.querySelector('.getting-started').textContent"), /Demo songs have broad tags only/);
  report.push('PASS P01: Spotify-only connection and local-copy guidance; first-use import action opens the dialog; no Apple Music readiness prompt.');

  await seed([personal]);
  await evaluate("document.querySelector('#style-filter').value='jazz rap';document.querySelector('#style-filter').dispatchEvent(new Event('change'));document.querySelector('#playlist-search').value='no match';document.querySelector('#playlist-search').dispatchEvent(new Event('input'))");
  assert.match(await evaluate("document.querySelector('#playlist-list').textContent"), /Clear search and styles/);
  await evaluate("document.querySelector('#clear-collection-filters').click()");
  assert.equal(await evaluate("document.querySelectorAll('#playlist-list [data-select]').length"), 1);
  assert.equal(await evaluate("document.activeElement.id"), 'playlist-search');
  await evaluate("document.querySelector('#start-sample').click();document.querySelector('#start-sample').click()");
  assert.equal((await readTracks()).length,13);
  assert.deepEqual((await readTracks()).find(t=>t.id==='personal').songStyles,personal.songStyles);
  assert.match(await evaluate("document.querySelector('#playlist-list').textContent"), /Composition.*demo recording available/s);
  assert.match(await evaluate("document.querySelector('#discovery-context').textContent"), /provisional, AI-curated/);
  assert.equal(await evaluate("[...document.querySelectorAll('.song-actions a')].every(a=>a.href.startsWith('https://open.spotify.com/'))"),true);
  await evaluate("document.querySelector('[data-add]').click();window.beforeReload=true;location.reload()");
  await wait("!window.beforeReload && document.querySelector('#playlist-count')?.textContent==='14'");
  assert.deepEqual((await readTracks()).find(t=>t.id==='personal').songStyles,personal.songStyles);
  report.push('PASS P02: clear-search recovery restores focus; trying demo songs is additive and deduplicated, preserves personal styles, exposes provisional/composition labels, and new discoveries survive reload.');

  await evaluate("document.querySelector('#analysis-view').click();document.querySelector('#location-x').value=100;document.querySelector('#location-y').value=100;document.querySelector('#explore-location').click()");
  assert.match(await evaluate("document.querySelector('#recommendations').textContent"),/No close matches/);
  await evaluate("document.querySelector('#recommendations [data-blend]').click()");
  assert(await evaluate("document.querySelectorAll('#recommendations [data-add]').length > 0"));
  const missing={id:'missing',title:'Unknown recording',artist:'Fixture',genres:{},providerIds:{spotify:'fixture'},spotifyArtists:[{id:'0000000000000000000001',name:'Fixture'}],songStyles:{tags:['personal style']}};
  await seed([missing,personal]);
  assert.match(await evaluate("document.querySelector('#collection-status').textContent"), /1 have no map position/);
  await evaluate(`const originalFetch=fetch;window.fetch=(url,options)=>String(url).includes('/api/statsfm-artists?') || String(url).includes('/api/genre-search?') ? Promise.resolve(new Response('',{status:503})):originalFetch(url,options);document.querySelector('#find-tags').click()`);
  await wait("document.querySelector('#stop-tags').hidden && !document.querySelector('#find-tags').disabled");
  assert.match(await evaluate("document.querySelector('#genre-status').textContent"), /stopped|unavailable|failed/i);
  assert.deepEqual((await readTracks())[0].songStyles,missing.songStyles);
  assert.deepEqual((await readTracks())[1],personal);
  report.push('PASS P03: no-match blend action restores discovery; missing map positions are explained; simulated metadata outages preserve songs and personal annotations and restore retry controls.');

  await seed([missing,personal]);
  await evaluate(`const originalFetch=fetch;window.fetch=(url,options)=>String(url).includes('/api/statsfm-artists?')?new Promise(resolve=>{window.releaseLookup=()=>resolve(new Response(JSON.stringify({artists:[]})))}):String(url).includes('/api/genre-search?')?Promise.resolve(new Response('',{status:503})):originalFetch(url,options);document.querySelector('#find-tags').click()`);
  await wait('Boolean(window.releaseLookup)');
  await evaluate("document.querySelector('#stop-tags').click();window.releaseLookup()");
  await wait("document.querySelector('#genre-status').textContent.includes('Genre lookup stopped')");
  assert.deepEqual((await readTracks())[0].songStyles,missing.songStyles);
  assert.equal(await evaluate("document.querySelector('#find-tags').disabled"),false);
  await evaluate("window.exports=[];URL.createObjectURL=blob=>{window.exports.push(blob);return 'blob:fixture'};HTMLAnchorElement.prototype.click=function(){};document.querySelector('#export-playlist').click();document.querySelector('#export-styles').click()");
  const exports=await evaluate("Promise.all(window.exports.map(b=>b.text()))");
  assert.match(exports[0],/Unknown recording/);assert.match(exports[1],/personal style/);
  report.push('PASS P04: stopping a delayed lookup discards late results without losing annotations; CSV and song-tag exports include the saved fixture.');

  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await evaluate("document.querySelector('#start-sample').click();window.scrollTo(0,0)");
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
  await evaluate("document.querySelector('[data-open-import]').focus()");
  assert.equal(await evaluate('document.activeElement.dataset.openImport'),'true');
  let shot=await send('Page.captureScreenshot',{format:'png'});
  await writeFile('/private/tmp/tunescape-plan2-mobile.png',Buffer.from(shot.data,'base64'));
  await evaluate("document.querySelector('[data-open-import]').click()");
  assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
  const worksheet=await evaluate("fetch('./LISTENING_REVIEW.csv').then(r=>r.text())");
  assert.match(worksheet,/Q05/);assert.match(worksheet,/fresh browser profile with the default 12 sample entries/);assert.match(worksheet,/PENDING/);
  assert.deepEqual(errors,[]);
  report.push('PASS P05: mobile first-use controls and import dialog fit without horizontal overflow; worksheet is served; no uncaught exceptions.');
  const evidence=report.join('\n')+'\nIsolated browser and fixture responses. No real Spotify authorization/import or human listening performed.\n';
  await writeFile(new URL('./plan2-browser-execution.txt',import.meta.url),evidence);console.log(evidence);
} finally {ws.close();}
