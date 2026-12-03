import test from 'node:test';
import assert from 'node:assert/strict';
import { GENRES, normalizeGenres, positionOf, affinitiesAt, recommend } from '../src/logic/music.js';
import { effectiveStyles, matchesStyles } from '../src/logic/styles.js';
import { buildLandscape, landscapeContours } from '../src/logic/landscape.js';
import { artistGenreEstimate } from '../src/services/spotify-genres.js';
import { refreshGenreEvidence } from '../src/services/genre-refresh.js';
import { loadPlaylist, savePlaylist } from '../src/storage.js';
import { catalog } from '../data/catalog.js';
import { spotifyTrackId } from '../src/logic/navigation.js';

const song = (id, genres = {}, extra = {}) => ({ id, title: id, artist: 'Unfamiliar artist', genres, ...extra });
const anchor = id => GENRES.find(g => g.id === id);
const distance = (p, id) => Math.hypot(p.x - anchor(id).x, p.y - anchor(id).y);
const evidence = (tags, status = 'matched') => ({ status, artists: [{ id: 'a', name: 'Unfamiliar artist', status, genres: tags, candidates: [{ statsfmId: 123, tags }] }] });

test('C60 one shared Afro region retains distinct styles and Indie remains within existing families', () => {
  assert.equal(GENRES.length, 10);
  assert.equal(GENRES.filter(g => /Afro/.test(g.label)).length, 1);
  assert.equal(normalizeGenres({ 'Afrobeat / Afrobeats': 1 }).afro, 1);
  for (const [tag, main] of [['indie rock','rock'],['indie pop','pop'],['indie folk','folk']]) {
    assert.equal(normalizeGenres({ [tag]: 1 })[main], 1);
    assert.deepEqual(effectiveStyles(song(tag, {}, { genreEvidence: [{ tags: [tag] }] })).map(s => s.tag), [tag]);
  }
  const tagged = song('distinct', {}, { statsfmEvidence: evidence(['funk', 'afrobeat', 'afrobeats', 'indie pop']) });
  assert.deepEqual(effectiveStyles(tagged).map(s => s.tag), ['afrobeat','afrobeats','indie pop']);
  assert(matchesStyles(tagged, ['afrobeat', 'afrobeats']));
  for(const [spelling,canonical] of [['Afro-Beat','afrobeat'],['afro beat','afrobeat'],['Afro-Beats','afrobeats'],['afro beats','afrobeats']]) {
    assert.deepEqual(normalizeGenres({[spelling]:1}),normalizeGenres({[canonical]:1}));
    assert.deepEqual(effectiveStyles(song('variant',{}, {genreEvidence:[{tags:[spelling,canonical]}]})).map(s=>s.tag),[canonical]);
  }
  for (const label of ['indie','country','not afrobeat','funk carioca','african music']) assert.equal(normalizeGenres({ [label]: 1 }), null);
});

test('C61 source blends move arbitrary songs toward corresponding neighbors without artist-name rules', () => {
  const traditional = artistGenreEstimate(song('first'), [{ name: 'Unfamiliar A', genres: ['afrobeat'] }]);
  const contemporary = artistGenreEstimate(song('second'), [{ name: 'Unfamiliar B', genres: ['afrobeats'] }]);
  const a = positionOf(traditional), b = positionOf(contemporary);
  assert(traditional.genres.afro > .5 && contemporary.genres.afro > .5);
  for (const g of ['jazz','funk']) assert(distance(a,g) < distance(b,g));
  for (const g of ['pop','hiphop']) assert(distance(b,g) < distance(a,g));
  assert.equal(traditional.provenance.kind, 'artist-estimate');
  const jazzFunk = song('third', { 'jazz-funk': 1 });
  assert.deepEqual(positionOf(jazzFunk), { x: (anchor('jazz').x+anchor('funk').x)/2, y: (anchor('jazz').y+anchor('funk').y)/2 });
  const moreJazz = positionOf(song('fourth', { afrobeat: 1, jazz: 1 }));
  assert(distance(moreJazz,'jazz') < distance(a,'jazz'));
});

test('C62 new regions use the same blend ranking and uncertainty gates as every other genre', () => {
  const pure = song('pure-funk', { funk: 1 });
  assert.equal(recommend([pure, song('rock',{rock:1})], [], affinitiesAt(anchor('funk')))[0].track.id, pure.id);
  const candidates = [song('traditional',{afrobeat:1}),song('contemporary',{afrobeats:1}),song('jazz-funk',{'jazz-funk':1}),pure];
  for (const [tag, id] of [['afrobeat','traditional'],['afrobeats','contemporary'],['jazz-funk','jazz-funk']]) {
    assert.equal(recommend(candidates, [], { [tag]: 1 })[0].track.id, id);
  }
  assert.deepEqual(recommend(candidates, [], { afro: .5, classical: .5 }), []);
  assert.deepEqual(recommend([song('unknown')], [], { afro: 1 }), []);
  assert.deepEqual(recommend([pure], [pure], { funk: 1 }), []);
  assert.equal(recommend(candidates, [], null, { mode: 'analysis', axes: ['jazz','funk'], point: {x:.5,y:.5} })[0].track.id,'jazz-funk');
});

test('C63 old saved artist and catalog evidence gains supported regions without network or annotation loss', () => {
  const personal = { tags: ['my style'], source: 'user', updatedAt: '2026-12-01' };
  const saved = [
    song('stats', { pop: 1 }, { provenance: { kind: 'statsfm-artist-estimate' }, statsfmEvidence: evidence(['afrobeats','pop']), songStyles: personal }),
    song('spotify', { jazz: 1 }, { provenance: { kind: 'artist-estimate' }, genreEvidence: [{ name: 'A', tags: ['jazz','funk'] }] }),
    song('old-unknown', {}, { provenance: { kind: 'unknown' }, statsfmEvidence: evidence(['afrobeat']) }),
    song('catalog', {}, { provenance: { kind: 'unknown' }, catalogEvidence: { status: 'unsupported', tags: ['Afro-Beat'], matches: [] } }),
    song('fallback', { pop: 1 }, { provenance: { kind: 'catalog-estimate' }, statsfmEvidence: evidence(['afrobeat']), catalogEvidence: { status:'matched',tags:['Pop'],matches:[] } })
  ];
  const original = JSON.stringify(saved), storage = { getItem: () => JSON.stringify({version:1,tracks:saved}) };
  const loaded = loadPlaylist([], storage).tracks;
  assert(loaded[0].genres.afro > 0 && loaded[0].genres.pop > loaded[0].genres.afro);
  assert.deepEqual(loaded[0].songStyles, personal);
  assert.equal(loaded[1].genres.funk, .5);
  assert.equal(loaded[2].statsfmEvidence.status, 'matched');
  assert.equal(loaded[3].catalogEvidence.status, 'matched');
  assert(loaded[3].genres.funk > 0 && loaded[3].genres.jazz > 0);
  assert.deepEqual(loaded[3].catalogEvidence.tags, ['Afro-Beat']);
  assert.equal(loaded[4].provenance.kind, 'statsfm-artist-estimate');
  assert.equal(JSON.stringify(saved), original);
  assert.deepEqual(loaded.map(refreshGenreEvidence), loaded);
  let persisted;
  assert.equal(savePlaylist(loaded, {setItem:(_,v)=>{persisted=v}}), '');
  assert.deepEqual(loadPlaylist([], {getItem:()=>persisted}).tracks, loaded);
});

test('C64 ambiguous, unsupported, personal and curated evidence is never silently reclassified', () => {
  const rows = [
    song('ambiguous', {}, { provenance:{kind:'unknown'}, statsfmEvidence:evidence(['afrobeat'],'ambiguous'), catalogEvidence:{status:'ambiguous',tags:['Afrobeats'],matches:[]} }),
    song('unsupported', {}, { provenance:{kind:'unknown'}, statsfmEvidence:evidence(['unknown style']) }),
    song('personal-only', {}, { songStyles:{tags:['afrobeat']} }),
    song('curated', {rock:1}, {provenance:{kind:'curated'},statsfmEvidence:evidence(['afrobeats'])}),
    song('manual-weights', {jazz:1}, {statsfmEvidence:evidence(['afrobeats'])})
  ];
  for(const row of rows) assert.equal(refreshGenreEvidence(row), row);
});

test('C65 new-region catalog coverage, playback and collection contours work through shared mechanisms', () => {
  const added = catalog.filter(t => +t.id.slice(5) >= 105 && +t.id.slice(5) <= 112);
  assert.equal(added.length, 8);
  assert(added.every(t => spotifyTrackId(t) && t.provenance.kind === 'curated'));
  for (const genre of ['funk','afro']) {
    const candidates = added.filter(t => t.genres[genre] >= .5);
    assert(candidates.length >= 4);
    assert(recommend(catalog, [], affinitiesAt(anchor(genre))).length >= 2);
    const tracks = candidates.map(t => ({ ...t, songStyles: {tags: [t.genres.jazz ? 'jazz influenced' : 'other style']} }));
    const model = buildLandscape(tracks);
    assert(tracks.every(t => model.placements.get(t.id)?.position));
    assert(landscapeContours(tracks, model.placements).some(c => c.genre === genre));
  }
});
