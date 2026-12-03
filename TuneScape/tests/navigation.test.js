import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomAt, panView, spotifyTrackId, demoRecording } from '../src/logic/navigation.js';
import { zoomView, styleRegions, placeStyleLabels } from '../src/logic/map-labels.js';
import { buildLandscape } from '../src/logic/landscape.js';
import { catalog } from '../data/catalog.js';
import { positionOf, sameRecording } from '../src/logic/music.js';

test('C55 pointer zoom preserves an interior anchor, clamps bounds, and pan scales with zoom', () => {
  const view = zoomView(2, { x: 500, y: 350 }), anchor = { x: 420, y: 290 };
  const next = zoomAt(view, 3, anchor), after = zoomView(next.zoom, next.center);
  assert(Math.abs((anchor.x-view.x)/view.width-(anchor.x-after.x)/after.width)<1e-9);
  assert(Math.abs((anchor.y-view.y)/view.height-(anchor.y-after.y)/after.height)<1e-9);
  assert.deepEqual(panView(view, 100, -50, 2), { x:450, y:375 });
  for (const z of [.1, 100]) {
    const state = zoomAt(view,z,{x:0,y:0}), v=zoomView(state.zoom,state.center);
    assert(state.zoom>=1 && state.zoom<=5 && v.x>=0 && v.y>=0 && v.x+v.width<=1000 && v.y+v.height<=700);
  }
});

test('C56 playback accepts only exact Spotify tracks or checked demo selections', () => {
  const id='0123456789ABCDEFGHIJKL';
  assert.equal(spotifyTrackId({providerIds:{spotify:id}}),id);
  assert.equal(spotifyTrackId({links:{spotify:`https://open.spotify.com/track/${id}?si=test`}}),id);
  for (const value of [`https://evil.example/track/${id}`,`https://open.spotify.com/album/${id}`,`https://open.spotify.com/search/Feather`,'javascript:alert(1)']) assert.equal(spotifyTrackId({links:{spotify:value}}),null);
  assert.equal(spotifyTrackId({id:'unknown',title:'So What',artist:'Miles Davis'}),null);
  assert.equal(spotifyTrackId({...catalog[0],providerIds:undefined,title:'Different song'}),null);
  assert.equal(spotifyTrackId({...catalog[0],providerIds:{spotify:id}}),id);
});

test('C57 expanded catalog has over 100 tracks, stable legacy IDs and no duplicate candidates', () => {
  assert(catalog.filter(t=>t.kind==='track').length>100);
  assert.equal(catalog[0].id,'demo-001'); assert.equal(catalog.find(t=>t.id==='demo-049').title,'Feather');
  for(let i=0;i<catalog.length;i++) assert(!catalog.slice(i+1).some(t=>sameRecording(catalog[i],t)));

});

test('C58 smaller group labels lie on generated contour vertices, with singleton fallback and source scope retained', () => {
  const tracks=['a','b'].map(id=>({id,genres:{hiphop:1},songStyles:{tags:['jazz rap']}}));
  const model=buildLandscape(tracks),view=zoomView(2,{x:490,y:150});
  const labels=placeStyleLabels(styleRegions(tracks,model.placements),{view,width:800,height:560,zoom:2,placements:model.placements});
  assert.equal(labels.length,1); const l=labels[0];assert.equal(l.box.height,20);
  const x=view.x+(l.box.x+l.box.width/2)/l.scale,y=view.y+(l.box.y+l.box.height/2)/l.scale;
  assert(l.paths.some(path=>[...path.matchAll(/M([\d.]+),([\d.]+)L/g)].some(m=>Math.abs(+m[1]-x)<.01&&Math.abs(+m[2]-y)<.01)));
});

test('C59 all demo entries have checked playback selections, including legacy saves without metadata', () => {
  const ids = new Set();
  for (const track of catalog) {
    const saved = {id:track.id,title:track.title,artist:track.artist,songStyles:{tags:['my annotation']}};
    const before = JSON.stringify(saved), recording = demoRecording(saved);
    assert.match(spotifyTrackId(saved),/^[a-zA-Z0-9]{22}$/);
    assert(recording.title && recording.artists.length);
    assert.equal(spotifyTrackId(saved),spotifyTrackId(track));
    assert.equal(JSON.stringify(saved),before, 'Playback lookup must preserve annotations');
    assert(!ids.has(recording.spotifyId), 'Different demo songs must not share a playback ID');
    ids.add(recording.spotifyId);
  }
  for (const track of catalog.filter(t=>t.kind==='composition')) assert(demoRecording(track).artists.length>1, 'Name the selected performer');
  assert.equal(demoRecording({...catalog[0],artist:'Unrelated performer'}),null);
});
