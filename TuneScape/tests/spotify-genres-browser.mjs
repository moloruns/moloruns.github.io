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
const base = process.env.TUNESCAPE_TEST_URL || 'http://127.0.0.1:4173/';
try {
  await send('Runtime.enable'); await send('Page.enable');
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    const realFetch = window.fetch.bind(window);
    window.fixtureCalls = [];
    window.fetch = async (url, options) => {
      const address = String(url);
      if (address.includes('/api/genre-search?')) return new Response(JSON.stringify({results: []}), {headers: {'Content-Type':'application/json'}});
      if (!address.startsWith('https://api.spotify.com/') && !address.startsWith('https://accounts.spotify.com/')) return realFetch(url, options);
      window.fixtureCalls.push(address);
      const json = body => new Response(JSON.stringify(body), {headers: {'Content-Type': 'application/json'}});
      if (address.includes('/api/token')) return json({access_token: 'fixture-only', expires_in: 3600});
      if (address.includes('/me/playlists')) return json({items: [{id: 'list', name: 'Fixture playlist'}]});
      if (address.includes('/playlists/list/items')) { await new Promise(resolve => { window.releasePlaylist = resolve; }); return json({items: ['new', 'unsupported', 'empty', 'slow'].map(id => ({item: {id, name: id, type: 'track', artists: [{id, name: id}]}}))}); }
      if (address.includes('/tracks/old')) { await new Promise(resolve => { window.releaseOld = resolve; }); return json({id: 'old', artists: [{id:'blend',name:'Blend artist'}]}); }
      const id = address.split('/').pop();
      if (id === 'slow') { await new Promise(resolve => { window.releaseSlow = resolve; }); return json({id, name:id, genres:['jazz']}); }
      const tags = {blend:['jazz rap'], new:['electronic rock'], unsupported:['country'], empty:[]};
      if (!(id in tags)) throw new Error('Unexpected fixture request ' + address);
      return json({id, name: id, genres: tags[id]});
    };
  ` });
  await send('Page.navigate', { url: base });
  await wait("document.querySelector('#find-tags') !== null");
  await evaluate(`localStorage.clear(); localStorage.setItem('tunescape.playlist.v1', JSON.stringify({version:1,tracks:[{id:'spotify:old',title:'Old saved song',artist:'Blend artist',providerIds:{spotify:'old'},genres:{}}]})); location.reload()`);
  await wait("document.querySelector('#playlist-count')?.textContent === '1'");
  await evaluate("document.querySelector('#playlist-tab').click(); document.querySelector('#find-tags').click()");
  await wait("document.querySelector('#genre-status').textContent.includes('Genre lookup finished')");
  assert.match(await evaluate("document.querySelector('#genre-status').textContent"), /1 no matching entries/);
  report.push('PASS G01: an old saved song can use catalog fallback without Spotify reconnect or reimport.');
  await evaluate(`sessionStorage.setItem('tunescape.spotify.pkce', JSON.stringify({verifier:'fixture',state:'fixture',redirect:location.origin+'/',created:Date.now()})); location.assign('/?code=fixture&state=fixture')`);
  await wait("window.releaseOld !== undefined");
  assert.equal(await evaluate("document.querySelector('#provider-playlists button').disabled"), true);
  await evaluate("document.querySelector('#provider-playlists button').click()");
  assert.equal(await evaluate("window.fixtureCalls.some(url=>url.includes('/playlists/list/items'))"), false);
  await evaluate('window.releaseOld()');
  await wait("document.querySelector('#import-genre-status')?.textContent.includes('Genre lookup finished')");
  assert.equal(await evaluate("document.querySelector('#provider-playlists button').disabled"), false);
  report.push('PASS G06: reconnect lookup disables playlist import until it finishes, preventing a new import from missing the active lookup snapshot.');
  assert.equal(await evaluate("document.querySelector('#playlist-count').textContent"), '1');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks[0].genres.jazz"), .5);
  assert.equal(await evaluate("document.querySelectorAll('[data-track=\"spotify:old\"]').length"), 1);
  assert.match(await evaluate("document.querySelector('#playlist-list').textContent"), /Spotify artist estimate/);
  report.push('PASS G02: reconnect automatically tags an existing song, saves it, and adds its map marker without duplication.');
  await evaluate("document.querySelector('#provider-playlists button').click()");
  await wait("window.releasePlaylist !== undefined");
  assert.equal(await evaluate("document.querySelector('#find-tags').disabled"), true);
  await evaluate('window.releasePlaylist()');
  await wait("window.releaseSlow !== undefined");
  assert.equal(await evaluate("document.querySelector('#playlist-count').textContent"), '5');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks.find(t=>t.id==='spotify:new').genres.rock"), .5);
  assert.equal(await evaluate("document.querySelectorAll('[data-track=\"spotify:unsupported\"], [data-track=\"spotify:empty\"]').length"), 0);
  assert.match(await evaluate("document.querySelector('#import-summary').textContent"), /artist genre lookup runs separately/);
  report.push('PASS G03: a new playlist tags another genre pair automatically; unsupported and absent tags remain unmapped.');
  await evaluate("document.querySelector('#import-stop-tags').click(); window.releaseSlow()");
  await wait("document.querySelector('#import-genre-status').textContent.includes('stopped')");
  assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks.find(t=>t.id==='spotify:slow').genres"), {});
  await evaluate("document.querySelector('[data-close=\"import-dialog\"]').click(); document.querySelector('#playlist-tab').click(); window.releaseSlow=undefined; document.querySelector('#find-tags').click()");
  await wait("window.releaseSlow !== undefined");
  await evaluate("document.querySelector('[data-remove=\"spotify:slow\"]').click(); window.releaseSlow()");
  await wait("document.querySelector('#genre-status').textContent.includes('finished')");
  assert.equal(await evaluate("document.querySelector('#playlist-count').textContent"), '4');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks.some(t=>t.id==='spotify:slow')"), false);
  report.push('PASS G04: stop discards late results; removing a song during retry does not restore it.');
  await evaluate('location.reload()');
  await wait("document.querySelector('#playlist-count')?.textContent === '4'");
  assert.equal(await evaluate("document.querySelectorAll('[data-track=\"spotify:old\"], [data-track=\"spotify:new\"]').length"), 2);
  assert.deepEqual(errors, []);
  report.push('PASS G05: tagged tracks and markers survive reload; no uncaught exceptions during the exercised flow.');
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  const evidence = report.join('\n') + '\nLocal Chrome, fixture Spotify responses only; live genre availability and musical accuracy are unverified.\n';
  console.log(evidence);
  await writeFile(new URL('./spotify-genres-browser-execution.txt', import.meta.url), evidence);
} finally { ws.close(); }
