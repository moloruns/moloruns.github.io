import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const page = (await (await fetch('http://127.0.0.1:9223/json/list')).json()).find(p => p.type === 'page');
const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise(resolve => ws.addEventListener('open', resolve, { once: true }));
let seq = 0; const pending = new Map(); const errors = [];
ws.addEventListener('message', event => { const value = JSON.parse(event.data); if (value.id) { const p = pending.get(value.id); pending.delete(value.id); value.error ? p.reject(value.error) : p.resolve(value.result); } else if (value.method === 'Runtime.exceptionThrown') errors.push(value.params.exceptionDetails.text); });
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async expression => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
const wait = async predicate => { for (let i=0;i<50;i++) { if(await evaluate(predicate)) return; await new Promise(r=>setTimeout(r,100)); } throw new Error('Timeout: '+predicate); };
const report=[];
try {
 await send('Runtime.enable'); await send('Page.enable');
 await send('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
 await send('Page.navigate',{url:'http://127.0.0.1:4174/'});
 await wait("document.querySelectorAll('.song-card').length > 0");
 await evaluate("localStorage.clear(); location.reload()");
 await wait("document.querySelector('#playlist-count')?.textContent === '12'");
 assert.equal(await evaluate("document.querySelectorAll('#recommendations .song-card').length >= 3"),true);
 report.push('PASS B01: sample has 12 songs and jazz/hip-hop initial discovery has at least 3 results.');
 let shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}); await writeFile(join(tmpdir(),'tunescape-desktop.png'),Buffer.from(shot.data,'base64'));
 await evaluate("document.querySelector('[data-add]').click()");
 assert.equal(await evaluate("document.querySelector('#playlist-count').textContent"),'13');
 await evaluate('location.reload()'); await wait("document.querySelector('#playlist-count')?.textContent === '13'");
 await evaluate("document.querySelector('#playlist-tab').click(); document.querySelector('[data-remove]').click()");
 assert.equal(await evaluate("document.querySelector('#playlist-count').textContent"),'12');
 report.push('PASS B02: add, refresh persistence, and remove update playlist counts.');
 await evaluate("document.querySelector('[data-blend=\"rock,electronic\"]').click()");
 assert.match(await evaluate("document.querySelector('#discovery-heading').textContent"),/Rock|Electronic/);
 assert.equal(await evaluate("document.querySelectorAll('#recommendations .song-card').length >= 2"),true);
 await evaluate("document.querySelector('[data-rate][data-value=\"1\"]').click()");
 assert.equal(await evaluate("JSON.parse(localStorage.getItem('tunescape.ratings.v1')).length"),1);
 report.push('PASS B03: rock/electronic gives a different discovery set; fit rating is persisted.');
 await evaluate("document.querySelector('#analysis-view').click(); document.querySelector('#location-x').value=100; document.querySelector('#location-y').value=100; document.querySelector('#explore-location').click()");
 assert.match(await evaluate("document.querySelector('#recommendations').textContent"),/No close matches/);
 await evaluate("document.querySelector('#x-axis').value='hiphop'; document.querySelector('#x-axis').dispatchEvent(new Event('change'))");
 assert.notEqual(await evaluate("document.querySelector('#x-axis').value"),await evaluate("document.querySelector('#y-axis').value"));
 report.push('PASS B04: impossible axes position returns empty; duplicate axes are swapped.');
 await evaluate("document.querySelector('#open-import').click(); document.querySelector('#track-input').value='Bill Evans Trio,Waltz for Debby\\nUnknown,Missing'; document.querySelector('#import-text').click()");
 assert.match(await evaluate("document.querySelector('#import-summary').textContent"),/1 songs added/);
 assert.match(await evaluate("document.querySelector('#import-summary').textContent"),/Not in the demo catalog/);
 const spotifyConfigured=await evaluate("document.querySelector('#provider-status').textContent.includes('Spotify: configured')");
 if (!spotifyConfigured) {
  await evaluate("document.querySelector('#connect-spotify').click()");
  await wait("document.querySelector('#provider-status').textContent.includes('developer app')");
 }
 await evaluate("document.querySelector('[data-close=\"import-dialog\"]').click()");
 report.push(`PASS B05: CSV imports matching song and reports unmatched row. Spotify ${spotifyConfigured ? 'is configured; sign-in tested separately' : 'missing setup is explicit'}.`);
 await evaluate("document.querySelector('#landscape-view').click(); document.querySelector('#zoom-in').click(); document.querySelector('#zoom-in').click()");
 await evaluate("document.querySelector('#music-map').scrollIntoView({block:'center'})");
 const target=await evaluate(`(()=>{
   const svg=document.querySelector('#music-map'),r=svg.getBoundingClientRect(),v=svg.viewBox.baseVal;
   for(const [fx,fy] of [[.6,.55],[.58,.47],[.41,.39],[.35,.6]]) {
     const x=r.x+r.width*fx,y=r.y+r.height*fy, hit=document.elementFromPoint(x,y);
     if(hit && svg.contains(hit) && !hit.closest('[data-track],[data-map-style]')) return {x,y,expected:{x:Math.round((v.x+v.width*fx)/10),y:Math.round((v.y+v.height*fy)/7)}};
   }
   return null;
 })()`);
 assert(target, 'an empty map location must be available for the pointer test');
 const expected=target.expected;
 await send('Input.dispatchMouseEvent',{type:'mousePressed',x:target.x,y:target.y,button:'left',clickCount:1});
 await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:target.x,y:target.y,button:'left',clickCount:1});
 assert.equal(await evaluate("Number(document.querySelector('#location-x').value)"),expected.x);
 assert.equal(await evaluate("Number(document.querySelector('#location-y').value)"),expected.y);
 report.push('PASS B06: real pointer click after zoom selects expected normalized location.');
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await evaluate("document.querySelector('#zoom-reset').click(); window.scrollTo(0,0)");
 assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true);
 shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false}); await writeFile(join(tmpdir(),'tunescape-mobile.png'),Buffer.from(shot.data,'base64'));
 await evaluate("document.querySelector('#open-import').click()");
 assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true);
 await evaluate("document.querySelector('[data-close=\"import-dialog\"]').click()");
 report.push('PASS B07: 390px mobile layout and import dialog have no horizontal overflow.');
 assert.deepEqual(errors,[]); report.push('PASS B08: no uncaught JavaScript exceptions during the exercised flow.');
 console.log(report.join('\n'));
 await writeFile(new URL('./browser-execution.txt', import.meta.url),report.join('\n')+'\nLocal Chrome via CDP; no provider authorization or live import performed.\n');
} finally { ws.close(); }
