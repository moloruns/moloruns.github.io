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
const report=[];
const view=()=>evaluate("(()=>{const v=document.querySelector('#music-map').viewBox.baseVal;return {x:v.x,y:v.y,width:v.width,height:v.height}})()");
async function seed(tracks) {
 await evaluate(`localStorage.setItem('tunescape.playlist.v1',JSON.stringify({version:1,tracks:${JSON.stringify(tracks)}}));window.beforeReload=true;location.reload()`);
 await wait("!window.beforeReload && Boolean(document.querySelector('#toggle-sidebar')?.onclick)");
}
const source = (id,tags,extra={}) => ({id,title:id,artist:'Fixture artist',genres:{},provenance:{kind:'unknown'},statsfmEvidence:{status:'unsupported',artists:[{id:'a',name:'Fixture artist',status:'matched',genres:tags,candidates:[{statsfmId:123,tags}]}]},...extra});
const fixtures=[source('traditional',['afro-beat']),source('modern',['afrobeats']),source('funk',['funk']),source('indie',['indie pop'],{genres:{pop:1},provenance:{kind:'statsfm-artist-estimate'}}),source('unsupported',['country'])];
const choose=tag=>evaluate(`document.querySelector('#style-filter').value=${JSON.stringify(tag)};document.querySelector('#style-filter').dispatchEvent(new Event('change'))`);
try {
 await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
 await send('Network.setBlockedURLs',{urls:['*open.spotify.com/embed/*']});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4174/'});await wait("Boolean(document.querySelector('#toggle-sidebar')?.onclick)");
 await seed(fixtures);
 assert.equal(await evaluate("document.querySelectorAll('.genre-label').length"),10);
 assert.equal(await evaluate("[...document.querySelectorAll('.genre-label')].filter(n=>n.textContent==='Afrobeat / Afrobeats').length"),1);
 assert.equal(await evaluate("document.querySelectorAll('#x-axis option').length"),10);
 assert.equal(await evaluate("document.querySelector('#catalog-count').textContent"),'112');
 for(const id of ['traditional','modern','funk']) assert(await evaluate(`Boolean(document.querySelector('[data-track=${id}]'))`));
 assert.equal(await evaluate("document.querySelector('[data-track=unsupported]')"),null);
 for(const g of ['funk','afro']) assert(await evaluate(`Boolean(document.querySelector('.density-contour[data-genre=${g}]'))`));
 assert(await evaluate("document.querySelector('[data-track=traditional]').transform.baseVal.getItem(0).matrix.e < document.querySelector('[data-track=modern]').transform.baseVal.getItem(0).matrix.e"));
 report.push('PASS G01: saved raw artist evidence maps immediately into Funk and one shared Afrobeat / Afrobeats region; traditional and contemporary blends occupy different positions, unknowns stay unmapped, and both new regions generate collection contours.');
 await choose('afrobeat');
 assert.deepEqual(await evaluate("[...document.querySelectorAll('.track-marker')].map(n=>n.dataset.track)"),['traditional']);
 await evaluate("document.querySelector('#clear-styles').click()");await choose('afrobeats');
 assert.deepEqual(await evaluate("[...document.querySelectorAll('.track-marker')].map(n=>n.dataset.track)"),['modern']);
 await evaluate("document.querySelector('#clear-styles').click()");await choose('indie pop');
 assert.deepEqual(await evaluate("[...document.querySelectorAll('.track-marker')].map(n=>n.dataset.track)"),['indie']);
 await evaluate("document.querySelector('#clear-styles').click();document.querySelector('[data-track=traditional]').dispatchEvent(new MouseEvent('click',{bubbles:true}));document.querySelector('#zoom-in').click();document.querySelector('#zoom-in').click()");
 assert(await evaluate("[...document.querySelectorAll('.subgenre-label')].some(n=>n.dataset.mapStyle==='afrobeat')"));
 report.push('PASS G02: Afrobeat, Afrobeats and indie pop remain distinct working style filters, and zoom reveals the saved Afrobeat style label.');
 await seed([]);
 for(const blend of ['jazz,funk','afro,pop']) {
  await evaluate(`document.querySelector('[data-blend="${blend}"]').click()`);
  assert(await evaluate("document.querySelectorAll('#recommendations [data-add]').length>0"));
 }
 await evaluate("document.querySelector('[data-track=demo-109]').dispatchEvent(new MouseEvent('click',{bubbles:true}));document.querySelector('#selected-track [data-play]').click()");
 assert.equal(await evaluate("document.querySelector('#spotify-player iframe').src"),'https://open.spotify.com/embed/track/6HSEFOj3zqiQH65OlRpxwF');
 await evaluate("document.querySelector('#selected-track [data-add]').click();document.querySelector('#analysis-view').click();document.querySelector('#x-axis').value='afro';document.querySelector('#x-axis').dispatchEvent(new Event('change'));document.querySelector('#y-axis').value='funk';document.querySelector('#y-axis').dispatchEvent(new Event('change'))");
 assert.match(await evaluate("document.querySelector('#music-map').textContent"),/Afrobeat \/ Afrobeats · relative tag weight/);
 assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks[0].genres"),{afro:.6,funk:.2,jazz:.2});
 report.push('PASS G03: new blend shortcuts return discoveries; a new demo supports Listen, Add and new genre axes. Spotify iframe network blocked; no audio test.');
 await seed([...fixtures, {id:'personal',title:'Personal',artist:'Fixture',genres:{funk:1},songStyles:{tags:['my correction']}}]);
 await evaluate("document.querySelector('[data-track=demo-111]').dispatchEvent(new MouseEvent('click',{bubbles:true}));document.querySelector('#selected-track [data-add]').click()");
 const saved=await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks");
 assert.deepEqual(saved.find(t=>t.id==='personal').songStyles,{tags:['my correction']});
 assert(saved.find(t=>t.id==='traditional').genres.afro>0);
 await seed(saved);
 await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
 let shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/tunescape-genres-desktop.png',Buffer.from(shot.data,'base64'));
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await seed(saved);
 await evaluate("document.querySelector('#toggle-sidebar').click();document.querySelector('#analysis-view').click();document.querySelector('#x-axis').value='afro';document.querySelector('#x-axis').dispatchEvent(new Event('change'))");
 assert(await evaluate('document.documentElement.scrollWidth<=innerWidth'));
 assert(await evaluate("document.querySelector('#map-sidebar').scrollWidth<=document.querySelector('#map-sidebar').clientWidth"));
 await evaluate("document.querySelector('#landscape-view').click();document.querySelector('#close-sidebar').click();document.querySelector('#music-map').scrollIntoView({block:'center'})");
 assert(await evaluate("(()=>{const labels=[...document.querySelectorAll('.genre-label')],a=labels.find(n=>n.textContent==='Afrobeat / Afrobeats'),f=labels.find(n=>n.textContent==='Funk'),ar=a.getBoundingClientRect(),fr=f.getBoundingClientRect();return a.children.length===2&&(ar.left>=fr.right||ar.top>=fr.bottom||ar.bottom<=fr.top)})()"));
 shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/tunescape-genres-mobile.png',Buffer.from(shot.data,'base64'));
 assert.deepEqual(errors,[]);
 report.push('PASS G04: refreshed metadata and personal corrections survive saving/reload; 390px drawer and long genre axis label fit without horizontal overflow; no uncaught errors.');
 const output=report.join('\n')+'\nIsolated browser fixtures; no user accounts or audio playback tested.\n';await writeFile(new URL('./genre-expansion-browser-execution.txt',import.meta.url),output);console.log(output);
} finally { ws.close(); }
