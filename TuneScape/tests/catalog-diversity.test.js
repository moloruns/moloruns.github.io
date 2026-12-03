import test from 'node:test';
import assert from 'node:assert/strict';
import { catalog, samplePlaylist } from '../data/catalog.js';
import { legacyCatalog } from '../data/catalog-legacy.js';
import { genreReferences } from '../data/catalog-evidence.js';
import { demoAnnotation } from '../src/logic/demo-genres.js';
import { refreshDemoAnnotation } from '../src/services/demo-refresh.js';
import { loadPlaylist, savePlaylist } from '../src/storage.js';
import { enrichImportedTracks } from '../src/logic/import.js';
import { spotifyTrackId } from '../src/logic/navigation.js';
import { GENRES, normalizedText, positionOf, recommend } from '../src/logic/music.js';
import { genrePair } from '../src/logic/genre-pair.js';
import { demoRecordings } from '../data/playback.js';
import { sameRecording } from '../src/logic/music.js';

test('C66 demo diversity retains >100 songs, all main regions and stable identities', () => {
  const artists = new Map();
  for (const t of catalog) artists.set(normalizedText(t.artist), (artists.get(normalizedText(t.artist)) ?? 0) + 1);
  assert(catalog.filter(t => t.kind === 'track').length > 100);
  assert([...artists.values()].every(n => n <= 2));
  assert([...artists.values()].filter(n => n > 1).length <= 5);
  assert(artists.size >= 107);
  assert(GENRES.every(g => catalog.some(t => t.primaryGenre === g.id)));
  assert.equal(new Set(catalog.map(t => t.id)).size, catalog.length);
  for (const t of catalog) {
    const old = legacyCatalog.find(o => o.id === t.id);
    if (old) { assert.equal(t.title, old.title); assert.equal(t.artist, old.artist); }
  }
  assert.equal(samplePlaylist.length, 12); assert(samplePlaylist.every(Boolean));
});

test('C67 primary genres replace unsupported splits; blends require explicit song support', () => {
  const badu = catalog.find(t => t.id === 'demo-016');
  assert.deepEqual(badu.genres, { soul: 1 });
  assert.deepEqual(positionOf(badu), { x: .77, y: .25 });
  assert.deepEqual(catalog.find(t => t.id === 'demo-028').genres, { rock: 1 });
  for (const t of catalog) {
    assert.equal(Object.values(t.genres).reduce((a,b) => a+b), 1);
    assert(t.genres[t.primaryGenre] >= .6);
    if (Object.keys(t.genres).length > 1) {
      assert(genreReferences[t.id]?.note && genreReferences[t.id]?.reference.startsWith('https://'));
      assert.deepEqual(t.secondaryGenres.slice().sort(), genreReferences[t.id].secondary.slice().sort());
      assert.match(t.provenance.note, /not measured/);
    }
  }
  assert.deepEqual(demoAnnotation('folk', { secondary:['rock'] }, 'id').genres, { folk:1 });
  assert.deepEqual(demoAnnotation('funk', { secondary:['jazz'], note:'Review', reference:'http://invalid.test' }, 'id').genres, { funk:1 });
});

test('C68 saved demo updates preserve annotations, retired songs and imported recording identities', () => {
  const old = structuredClone(legacyCatalog.find(t => t.id === 'demo-016'));
  const styles = { tags:['neo soul'], source:'user' };
  const imported = { ...old, id:'spotify-saved', providerIds:{spotify:'0123456789ABCDEFGHIJKL'}, songStyles:styles };
  const retired = { ...legacyCatalog.find(t => t.id === 'demo-091'), songStyles:styles };
  const source = [old,imported,retired], before = JSON.stringify(source);
  const loaded = loadPlaylist([], { getItem:() => JSON.stringify({ version:1, tracks:source }) }).tracks;
  for (const t of loaded.slice(0,2)) assert.deepEqual(t.genres, { soul:1 });
  assert.equal(loaded[1].id, imported.id); assert.deepEqual(loaded[1].songStyles, styles);
  assert.deepEqual(loaded[1].providerIds, imported.providerIds);
  assert.equal(spotifyTrackId(loaded[1]), imported.providerIds.spotify);
  assert.deepEqual(loaded[2], retired); assert(spotifyTrackId(loaded[2]));
  assert.equal(JSON.stringify(source), before);
  assert.deepEqual(loaded.map(refreshDemoAnnotation), loaded);
  let saved; savePlaylist(loaded, {setItem:(_,value) => { saved=value; }});
  assert.deepEqual(loadPlaylist([], {getItem:() => saved}).tracks, loaded);
  const fresh = enrichImportedTracks([{id:'new',title:old.title,artist:old.artist,genres:{}}],catalog).added[0];
  assert.equal(fresh.primaryGenre,'soul'); assert.deepEqual(fresh.genres,{soul:1});
});

test('C69 demo migration never replaces manual, provider, mismatched or ambiguous annotations', () => {
  const old = legacyCatalog.find(t => t.id === 'demo-016');
  const cases = [
    {...old,genres:{soul:.8,jazz:.2}},
    {...old,provenance:{...old.provenance,kind:'user'}},
    {...old,provenance:{...old.provenance,note:'My own interpretation'}},
    {...old,provenance:{...old.provenance,kind:'statsfm-artist-estimate'}},
    {...old,title:'On & On (Live)'}, {...old,artist:'Another performer'},
    {...old,id:'demo-999'}, {...old,provenance:undefined},
    {...old,genres:{...old.genres,unsupported:.2}}
  ];
  for(const t of cases) assert.equal(refreshDemoAnnotation(t),t);
});

test('C70 all 45 genre pairs use chosen weights, independent of landscape anchors', () => {
  let count = 0;
  for (const [i,a] of GENRES.entries()) for (const b of GENRES.slice(i+1)) {
    count++;
    for (const share of [30,50,70]) {
      const request=genrePair(a.id,b.id,share);
      const match={id:'both',genres:{[a.id]:share/100,[b.id]:1-share/100}};
      const decoys=GENRES.map(g=>({id:g.id,genres:{[g.id]:1}}));
      const result=recommend([...decoys,match,{id:'unknown',genres:{}}],[],null,request);
      assert.deepEqual(result.map(r=>r.track.id), ['both'], `${a.id}/${b.id}/${share}`);
      assert.deepEqual(recommend([match],[match],null,request),[]);
      assert.deepEqual(recommend(decoys,[],null,request),[]);
      assert.equal(recommend([match],[],null,genrePair(b.id,a.id,100-share))[0].track.id,'both');
    }
  }
  assert.equal(count,45);
  for(const args of [['jazz','jazz',50],['unknown','rock',50],['folk','rock',NaN],['folk','rock',110]]) assert.equal(genrePair(...args),null);
});

test('C71 actual catalog supports different crossover pairs and honest missing combinations', () => {
  for(const pair of [['hiphop','electronic'],['jazz','hiphop'],['rock','electronic']]) {
    const result=recommend(catalog,[],null,genrePair(...pair));
    assert(result.length>=2, pair.join('/'));
    assert(result.every(({track:t})=>pair.every(g=>t.genres[g]>=.32)));
    assert(result.every(({track:t})=>t.provenance.genreRationale));
  }
  assert.deepEqual(recommend(catalog,[],null,genrePair('classical','hiphop')),[]);
  assert.deepEqual(recommend(catalog,[],null,genrePair('afro','classical')),[]);
});

test('C72 checked recording identities exclude saved imports despite title and credit differences', () => {
  for (const demo of catalog) {
    const recording = demoRecordings[demo.id];
    const imported = { id:`spotify:${recording.spotifyId}`, providerIds:{spotify:recording.spotifyId},
      title:recording.title, artist:recording.artists.join(', '), genres:{} };
    assert(sameRecording(demo,imported),demo.id);
    assert.deepEqual(recommend([demo],[imported],demo.genres),[]);
    assert.equal(enrichImportedTracks([imported],catalog,[demo]).added.length,0);
    const enriched = enrichImportedTracks([imported],catalog).added[0];
    assert.deepEqual(enriched.genres,demo.genres);
    assert.deepEqual(enriched.providerIds,imported.providerIds);
  }
  for (const old of legacyCatalog) {
    const recording=demoRecordings[old.id];
    assert(sameRecording(old,{id:'import',providerIds:{spotify:recording.spotifyId},title:recording.title,artist:recording.artists.join(', ')}));
  }
  const demo=catalog.find(t=>t.id==='demo-134');
  const alternate={id:'alternate',title:demo.title,artist:demo.artist,providerIds:{spotify:'distinct-recording'},genres:{}};
  assert.equal(sameRecording(demo,alternate),false);
  assert.equal(recommend([demo],[alternate],demo.genres).length,1);
  assert.deepEqual(enrichImportedTracks([alternate],catalog,[demo]).added[0].genres,{});
  const old=legacyCatalog.find(t=>t.id==='demo-001');
  assert.equal(sameRecording({...old,providerIds:{spotify:'explicit-import'}},{id:'other',providerIds:{spotify:demoRecordings[old.id].spotifyId},title:'different',artist:'different'}),false);
});
