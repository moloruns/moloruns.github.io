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
async function emptyPoint() {
 await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
 return evaluate(`(()=>{const svg=document.querySelector('#music-map'),r=svg.getBoundingClientRect();for(const [fx,fy] of [[.5,.5],[.4,.4],[.65,.4],[.3,.6]]) {const x=r.x+r.width*fx,y=r.y+r.height*fy,h=document.elementFromPoint(x,y);if(h&&svg.contains(h)&&!h.closest('[data-track],[data-map-style]'))return{x,y}}throw Error('No visible empty point')})()`);
}
try {
 await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
 await send('Network.setBlockedURLs',{urls:['*open.spotify.com/embed/*']});
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4174/'});await wait("Boolean(document.querySelector('#toggle-sidebar')?.onclick)");
 await seed([]);
 const p=await emptyPoint(), before=await view(), scroll=await evaluate('scrollY');
 await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:p.x,y:p.y,deltaX:0,deltaY:-180});
 await wait("document.querySelector('#music-map').viewBox.baseVal.width < 900");
 const zoomed=await view();assert(zoomed.width<before.width);assert.equal(await evaluate('scrollY'),scroll);
 await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:p.x,y:p.y,deltaX:0,deltaY:-90,modifiers:2});
 await wait(`document.querySelector('#music-map').viewBox.baseVal.width < ${zoomed.width-1}`);
 const z=await view(),location=await evaluate("document.querySelector('#location-x').value");
 const drag=await emptyPoint();
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:drag.x,y:drag.y,button:'left',clickCount:1});
 await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:drag.x+90,y:drag.y+35,button:'left',buttons:1});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:drag.x+90,y:drag.y+35,button:'left',clickCount:1});
 assert((await view()).x<z.x);assert.equal(await evaluate("document.querySelector('#location-x').value"),location);
 assert.equal(await evaluate("window.getSelection().toString()"),'');
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.genre-label')).userSelect"),'none');
 await evaluate("document.querySelector('#zoom-reset').click()");assert.deepEqual(await view(),{x:0,y:0,width:1000,height:700});
 await evaluate(`(()=>{const svg=document.querySelector('#music-map'),r=svg.getBoundingClientRect();for(const type of ['gesturestart','gesturechange','gestureend']){const e=new Event(type,{bubbles:true,cancelable:true});Object.assign(e,{clientX:r.x+r.width/2,clientY:r.y+r.height/2,scale:1.5});svg.dispatchEvent(e)}})()`);
 assert(Math.abs((await view()).width-1000/1.5)<.01);
 await evaluate("document.querySelector('#zoom-reset').click()");
 report.push('PASS N01: real wheel/Ctrl-wheel plus synthetic Safari pinch scale stay on the map, left-drag pans without selecting a discovery or text, map labels disable selection, Reset restores bounds.');

 await evaluate("document.querySelector('#close-sidebar').click()");assert(await evaluate("document.querySelector('#map-sidebar').hidden"));
 await evaluate("document.querySelector('[data-track=demo-049]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
 assert.equal(await evaluate("document.querySelector('#map-sidebar').hidden"),false);
 assert.match(await evaluate("document.querySelector('#selected-track').textContent"),/Feather/);
 assert(await evaluate("Boolean(document.querySelector('#selected-track [data-add]'))"));
 await evaluate("document.querySelector('#selected-track [data-add]').click()");
 assert.equal(await evaluate("document.querySelector('#playlist-count').textContent"),'1');
 assert.equal(await evaluate("document.querySelector('#selected-track [data-add]')"),null);
 assert.match(await evaluate("document.querySelector('#selected-track').textContent"),/In your playlist/);
 await evaluate("document.querySelector('#toggle-sidebar').click()");
 const click=await emptyPoint();
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:click.x,y:click.y,button:'left',clickCount:1});
 // A resize/enrichment redraw must not remove the empty-space click target.
 await evaluate("document.querySelector('#zoom-reset').click()");
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:click.x,y:click.y,button:'left',clickCount:1});
 assert.equal(await evaluate("document.querySelector('#map-sidebar').hidden"),false);
 await evaluate("document.querySelector('#analysis-view').click()");assert(await evaluate("document.querySelector('#blend-controls').contains(document.querySelector('#axes-controls')) && !document.querySelector('#axes-controls').hidden"));
 await evaluate("document.querySelector('#landscape-view').click()");
 report.push('PASS N02: HUD toggles the left sidebar; song and empty-map clicks reopen it, including a redraw during the empty-space press; Two genres keeps its controls above the map; unsaved map songs can be added once from details.');

 const fixtures=[{id:'a',title:'A',artist:'Fixture',genres:{hiphop:1},songStyles:{tags:['jazz rap']}},{id:'b',title:'B',artist:'Fixture',genres:{hiphop:1},songStyles:{tags:['jazz rap']}}];
 await seed(fixtures);await evaluate("document.querySelector('[data-track=a]').dispatchEvent(new MouseEvent('click',{bubbles:true}));document.querySelector('#zoom-in').click();document.querySelector('#zoom-in').click()");
 await wait("document.querySelectorAll('.subgenre-label').length>0");
 assert.equal(await evaluate("document.querySelector('.subgenre-label text').getAttribute('font-size')"),'10');
 assert.equal(await evaluate("document.querySelector('.subgenre-label rect').getAttribute('fill')"),'transparent');
 assert.equal(await evaluate("getComputedStyle(document.querySelector('.subgenre-label text')).userSelect"),'none');
 assert.equal(await evaluate("document.querySelectorAll('.subgenre-contour').length"),2);
 await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
 let shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/tunescape-navigation-desktop.png',Buffer.from(shot.data,'base64'));
 report.push('PASS N03: subgenres use compact 10px halo text without boxed callouts; supported groups retain contour paths. C58 verifies label centers lie on contour vertices.');

 const playable={...fixtures[0],providerIds:{spotify:'0123456789ABCDEFGHIJKL'}};
 await seed([playable]);await evaluate("document.querySelector('[data-track=a]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
 assert.equal(await evaluate("document.querySelector('#spotify-player iframe')"),null);
 await evaluate("document.querySelector('[data-play=a]').click();window.testFrame=document.querySelector('#spotify-player iframe')");
 assert.equal(await evaluate("window.testFrame.src"),'https://open.spotify.com/embed/track/0123456789ABCDEFGHIJKL');
 await evaluate("document.querySelector('#zoom-in').click()");assert(await evaluate("window.testFrame===document.querySelector('#spotify-player iframe')"));
 await evaluate("document.querySelector('#close-player').click()");assert.equal(await evaluate("document.querySelector('#spotify-player iframe')"),null);
 for (const id of ['demo-049','demo-036','demo-043']) {
   await evaluate(`document.querySelector('[data-track=${id}]').dispatchEvent(new MouseEvent('click',{bubbles:true}));document.querySelector('#selected-track [data-play]').click()`);
   assert.match(await evaluate("document.querySelector('#spotify-player iframe').src"),/^https:\/\/open.spotify.com\/embed\/track\/[a-zA-Z0-9]{22}$/);
   assert.match(await evaluate("document.querySelector('.recording-credit').textContent"),/Demo recording:/);
 }
 assert.match(await evaluate("document.querySelector('#player-title').textContent"),/Alexis Weissenberg/);
 await seed([{id:'unknown',title:'Unknown recording',artist:'Fixture',genres:{hiphop:1}}]);
 await evaluate("document.querySelector('[data-track=unknown]').dispatchEvent(new MouseEvent('click',{bubbles:true}))");
 assert.equal(await evaluate("document.querySelector('#selected-track [data-play]')"),null);
 assert.match(await evaluate("document.querySelector('#selected-track').textContent"),/No Spotify recording link/);
 report.push('PASS N04: explicit Listen supports imported IDs and Hip-hop, Electronic and classical demo recordings, displays performer credits, survives map renders, and stops on request. Unknown non-demo recordings retain search. Spotify iframe network blocked; no audio playback claim.');

 const legacy={id:'demo-001',title:'So What',artist:'Miles Davis',genres:{jazz:1},songStyles:{tags:['personal jazz']}};
 await seed([legacy]);
 assert(await evaluate("Boolean(document.querySelector('#playlist-list [data-play=demo-001]'))"));
 assert(await evaluate("[...document.querySelectorAll('#recommendations .song-card')].every(c=>c.querySelector('[data-play]'))"));
 await evaluate("document.querySelector('#playlist-list [data-play=demo-001]').click()");
 assert.match(await evaluate("document.querySelector('#spotify-player iframe').src"),/\/track\/[a-zA-Z0-9]{22}$/);
 assert.deepEqual(await evaluate("JSON.parse(localStorage.getItem('tunescape.playlist.v1')).tracks[0].songStyles"),legacy.songStyles);
 const footprint=()=>evaluate("document.querySelector('.map-cursor').getBoundingClientRect().width");
 const overview=await footprint();
 await evaluate("document.querySelector('#zoom-in').click();document.querySelector('#zoom-in').click()");
 assert((await footprint())<overview*.85);
 const locationClick=await emptyPoint();
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:locationClick.x,y:locationClick.y,button:'left',clickCount:1});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:locationClick.x,y:locationClick.y,button:'left',clickCount:1});
 const cursor=await evaluate("(()=>{const r=document.querySelector('.map-cursor').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2,width:r.width}})()");
 assert(Math.abs(cursor.x-locationClick.x)<1 && Math.abs(cursor.y-locationClick.y)<1);
 assert(cursor.width<overview*.85);
 await evaluate("document.querySelector('#zoom-reset').click()");assert(Math.abs((await footprint())-overview)<1);
 report.push('PASS N06: legacy saved demos and discovery cards expose Listen without losing annotations; cursor footprint shrinks on zoom, stays centered on a native map click and grows back on Reset.');

 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await seed(fixtures);
 assert(await evaluate("document.querySelector('#map-sidebar').hidden"));
 await evaluate("document.querySelector('#toggle-sidebar').click()");
 assert.equal(await evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
 await evaluate("document.querySelector('#close-sidebar').click()");assert.equal(await evaluate('document.activeElement.id'),'toggle-sidebar');
 await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
 shot=await send('Page.captureScreenshot',{format:'png'});await writeFile('/private/tmp/tunescape-navigation-mobile.png',Buffer.from(shot.data,'base64'));
 assert.deepEqual(errors,[]);
 report.push('PASS N05: mobile drawer starts closed, opens/closes without horizontal overflow and returns focus to HUD; no uncaught app errors.');
 const evidence=report.join('\n')+'\nDisposable browser, isolated fixtures; no user account or real playback accessed.\n';await writeFile(new URL('./navigation-browser-execution.txt',import.meta.url),evidence);console.log(evidence);
}finally{ws.close();}
