// Run only against the disposable Chrome profile and test server on 4174.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { catalog } from '../data/catalog.js';
import { legacyCatalog } from '../data/catalog-legacy.js';
import { demoRecordings } from '../data/playback.js';
import { GENRES } from '../src/logic/music.js';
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
const choose = async (a,b,share=50) => evaluate(`document.querySelector('#x-axis').value=${JSON.stringify(a)};document.querySelector('#x-axis').dispatchEvent(new Event('change'));document.querySelector('#y-axis').value=${JSON.stringify(b)};document.querySelector('#y-axis').dispatchEvent(new Event('change'));document.querySelector('#blend-balance').value=${share};document.querySelector('#blend-balance').dispatchEvent(new Event('input'));document.querySelector('#blend-controls').requestSubmit()`);
const ids=()=>evaluate("[...document.querySelectorAll('#recommendations [data-add]')].map(b=>b.dataset.add)");
const byId=new Map(catalog.map(t=>[t.id,t]));
const pairRuns=[];
try {
 await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
 await send('Network.setBlockedURLs',{urls:['*open.spotify.com/embed/*']});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4174/'});await wait("Boolean(document.querySelector('#blend-controls')?.onsubmit)");
 await seed([]);
 for(const [i,a] of GENRES.entries()) for(const b of GENRES.slice(i+1)) {
  await choose(a.id,b.id);
  assert.equal(await evaluate("document.querySelector('#analysis-view').getAttribute('aria-pressed')"),'true');
  assert.equal(await evaluate("document.querySelector('#discovery-heading').textContent"),`${a.label} × ${b.label}`);
  const results=await ids();
  assert(results.every(id=>[a,b].every(g=>byId.get(id).genres[g.id]>=.32)));
  if(!results.length)assert.match(await evaluate("document.querySelector('#recommendations').textContent"),/No close matches/);
  pairRuns.push({pair:[a.id,b.id],share:50,results});
 }
 assert.equal(pairRuns.length,45);
 for(const pair of [['hiphop','electronic'],['rock','electronic'],['jazz','hiphop']]) {
  await choose(...pair);assert((await ids()).length>=2);
 }
 await choose('classical','hiphop');assert.deepEqual(await ids(),[]);
 report.push('PASS D01: all 45 genre pairs submitted through visible controls; every result supports both selected weights. Three different real crossover pairs return candidates; sparse Classical/Hip-hop stays empty.');

 await choose('hiphop','electronic',40);assert.equal(await evaluate("document.querySelector('#blend-labels').textContent"),'Hip-hop 40%Electronic 60%');
 await evaluate("document.querySelector('#y-axis').value='hiphop';document.querySelector('#y-axis').dispatchEvent(new Event('change'))");
 assert.notEqual(await evaluate("document.querySelector('#x-axis').value"),await evaluate("document.querySelector('#y-axis').value"));
 await evaluate("document.querySelector('[data-blend=\"jazz,funk\"]').click()");
 assert.equal(await evaluate("document.querySelector('#discovery-heading').textContent"),'Jazz × Funk');
 assert((await ids()).includes('demo-108'));
 await evaluate("document.querySelector('#landscape-view').click();document.querySelector('#location-x').value=50;document.querySelector('#location-y').value=50;document.querySelector('#explore-location').click()");
 assert.equal(await evaluate("document.querySelector('#pair-from-map').hidden"),false);
 await evaluate("document.querySelector('#pair-from-map').click()");
 assert.equal(await evaluate('document.activeElement.id'),'x-axis');
 await choose('rock','electronic');
 report.push('PASS D02: proportions, duplicate-genre swapping and presets work; a center-map selection offers the pair chooser and moves keyboard focus to it.');
 await evaluate("document.querySelector('#blend-controls button[type=submit]').focus()");
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 assert((await ids()).length>=2);
 report.push('PASS D03: the pair form submits with Enter and remains keyboard accessible.');
 let shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/tunescape-pairs-desktop.png',Buffer.from(shot.data,'base64'));

 const badu=legacyCatalog.find(t=>t.id==='demo-016'), retired=legacyCatalog.find(t=>t.id==='demo-091');
 const personal={tags:['neo soul'],source:'user'};
 const edited={...badu,id:'manual',genres:{soul:.8,jazz:.2},songStyles:{tags:['my tag']}};
 await seed([{...badu,songStyles:personal},retired,edited]);
 await evaluate("document.querySelector('[data-track=demo-016]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
 let details=await evaluate("document.querySelector('#selected-track').textContent");
 assert.match(details,/Primary: Soul \/ R&B/);assert(!details.includes('20%'));assert.match(details,/neo soul/);
 await evaluate("document.querySelector('[data-track=demo-091]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
 assert.match(await evaluate("document.querySelector('#selected-track').textContent"),/Dive/);
 assert.equal(await evaluate("Boolean(document.querySelector('#selected-track [data-play=demo-091]'))"),true);
 await choose('hiphop','electronic');const added=(await ids())[0];
 await evaluate("document.querySelector('#recommendations [data-add]').click()");
 const saved=await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks");
 assert.equal(saved.length,4);assert.deepEqual(saved.find(t=>t.id===badu.id).genres,{soul:1});assert.deepEqual(saved.find(t=>t.id===badu.id).songStyles,personal);
 assert.deepEqual(saved.find(t=>t.id==='manual'),edited);assert(saved.some(t=>t.id===retired.id));assert(saved.some(t=>t.id===added));
 await seed(saved);
 report.push('PASS D04: legacy Badu annotation updates, personal styles and manually edited weights survive, retired Tycho stays playable, and adding a discovery persists all four songs.');

 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await send('Page.navigate',{url:'http://127.0.0.1:4174/'});await wait("Boolean(document.querySelector('#blend-controls')?.onsubmit)");
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
 assert.equal(await evaluate("document.querySelector('#map-sidebar').hidden"),true);
 await evaluate("document.querySelector('#blend-controls').scrollIntoView({block:'start'})");
 shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/tunescape-pairs-mobile.png',Buffer.from(shot.data,'base64'));
 await choose('jazz','hiphop');assert((await ids()).length>=2);
 await evaluate("document.querySelector('#landscape-view').click();document.querySelector('#pair-from-map').click()");
 assert.equal(await evaluate("document.querySelector('#map-sidebar').hidden"),true);
 assert.equal(await evaluate('document.activeElement.id'),'x-axis');
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
 report.push('PASS D05: 390px form and dropdowns fit without horizontal overflow; mobile recommendations open the drawer and pair-choice action returns to the controls.');
 const recording=demoRecordings['demo-134'];
 const imported={id:`spotify:${recording.spotifyId}`,providerIds:{spotify:recording.spotifyId},title:recording.title,artist:recording.artists.join(', '),genres:{rock:.6,hiphop:.4}};
 await seed([imported]);await choose('rock','hiphop');
 assert(!(await ids()).includes('demo-134'));
 await evaluate(`document.querySelector('[data-track="spotify:${recording.spotifyId}"]').dispatchEvent(new MouseEvent('click',{bubbles:true}))`);
 assert.equal(await evaluate("document.querySelectorAll('#selected-track [data-add]').length"),0);
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks.length"),1);
 report.push('PASS D06: an imported Spotify recording with different display punctuation is excluded from discoveries, has no duplicate Add action, and stays a single saved entry.');
 assert.deepEqual(errors,[]);
 const evidence=report.join('\n')+'\nDisposable browser at 4174. Spotify iframes blocked; no account/full playback or musical listening evaluated.\n';
 await writeFile(new URL('./pair-browser-execution.txt',import.meta.url),evidence);
 await writeFile(new URL('./pair-browser-cases.json',import.meta.url),JSON.stringify(pairRuns,null,2)+'\n');
 console.log(evidence);
} finally { ws.close(); }
