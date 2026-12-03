import test from 'node:test';
import assert from 'node:assert/strict';
import { GENRES, normalizeGenres, affinitiesAt, positionOf, recommend, sameRecording, clientToMap } from '../src/logic/music.js';
import { resolveRows, parseCSV, enrichImportedTracks, exportCSV } from '../src/logic/import.js';
import { loadPlaylist, savePlaylist } from '../src/storage.js';
import { catalog, samplePlaylist } from '../data/catalog.js';

const track = (id, genres, extra = {}) => ({ id, title: id, artist: 'Test artist', genres, ...extra });
const midpoint = (a, b) => { const x = GENRES.find(g => g.id === a), y = GENRES.find(g => g.id === b); return { x: (x.x + y.x) / 2, y: (x.y + y.y) / 2 }; };

test('C01 ordinary anchor favors the relevant genre and excludes the playlist recording', () => {
  const songs = [track('jazz', { jazz: 1 }), track('rap', { hiphop: 1 }), track('blend', { jazz: .5, hiphop: .5 })];
  const target = affinitiesAt(GENRES[0]);
  assert.equal(recommend(songs, [], target)[0].track.id, 'jazz');
  assert.deepEqual(recommend(songs, [songs[0]], target), []);
});

test('C02 jazz/hip-hop mixture requires both signals, without title-specific rules', () => {
  const target = affinitiesAt(midpoint('jazz', 'hiphop'));
  const songs = [track('single-jazz', { jazz: 1 }), track('single-rap', { hiphop: 1 }), track('both', { jazz: .5, hiphop: .5 })];
  assert.deepEqual(recommend(songs, [], target).map(r => r.track.id), ['both']);
  const real = recommend(catalog, samplePlaylist, target);
  assert(real.length >= 3);
  assert(real.every(r => r.track.genres.jazz >= .12 && r.track.genres.hiphop >= .12));
});

test('C03 different genre combination and changed proportions follow the same rule', () => {
  const songs = [track('rock', { rock: 1 }), track('electronic', { electronic: 1 }), track('blend', { rock: .5, electronic: .5 }), track('mostly-electronic', { rock: .2, electronic: .8 })];
  assert.equal(recommend(songs, [], affinitiesAt(midpoint('rock', 'electronic')))[0].track.id, 'blend');
  assert.equal(recommend(songs, [], { rock: .2, electronic: .8 })[0].track.id, 'mostly-electronic');
  const real = recommend(catalog, samplePlaylist, affinitiesAt(midpoint('rock', 'electronic')));
  assert(real.length >= 2); assert(real.every(r => r.track.genres.rock >= .12 && r.track.genres.electronic >= .12));
});

test('C04 no-good-match, unknown metadata and broadly ambiguous targets stay empty', () => {
  const songs = [track('jazz-only', { jazz: 1 }), track('unknown', {}), track('bad', { jazz: NaN, rock: -4 })];
  assert.deepEqual(recommend(songs, [], { jazz: .5, hiphop: .5 }), []);
  assert.deepEqual(recommend(catalog, [], Object.fromEntries(GENRES.map(g => [g.id, 1]))), []);
  assert.deepEqual(recommend(catalog, [], {}), []);
  assert.equal(positionOf(songs[1]), null);
  assert.equal(affinitiesAt({ x: NaN, y: 0 }), null);
  assert.deepEqual(normalizeGenres({ 'jazz rap': 10, irrelevant: 999 }), normalizeGenres({ jazz: 1, hiphop: 1 }));
});

test('C05 eligibility preserves alternate recordings, deduplicates and leaves input immutable', () => {
  const songs = [track('b', { jazz: 1 }, { isrc: 'ABC', title: 'Song' }), track('a', { jazz: 1 }, { isrc: 'ABC', title: 'Song' }), track('live', { jazz: 1 }, { title: 'Song (Live)', isrc: 'XYZ' })];
  const before = structuredClone(songs);
  assert.deepEqual(recommend(songs, [], { jazz: 1 }).map(r => r.track.id), ['a', 'live']);
  assert.deepEqual(recommend(songs, [songs[0]], { jazz: 1 }).map(r => r.track.id), ['live']);
  assert.equal(sameRecording(songs[0], { ...songs[0], id: 'different', isrc: 'DEF' }), false);
  assert.deepEqual(songs, before);
});

test('C06 axes score displayed attributes including zero weights, with an honest empty region', () => {
  const songs = [track('half', { jazz: .5, hiphop: .5 }), track('other', { rock: 1 }), track('pure', { jazz: 1 })];
  assert.deepEqual(recommend(songs, [], null, { mode: 'analysis', axes: ['jazz', 'hiphop'], point: { x: .5, y: .5 } }).map(r => r.track.id), ['half']);
  assert.deepEqual(recommend(songs, [], null, { mode: 'analysis', axes: ['jazz', 'hiphop'], point: { x: 0, y: 0 } }).map(r => r.track.id), ['other']);
  assert.deepEqual(recommend(songs, [], null, { mode: 'analysis', point: { x: 1, y: 1 } }), []);
});

test('C07 CSV retains quoted commas/newlines and reports ambiguous, duplicate, unmatched and invalid rows', () => {
  const songs = [track('one', { jazz: 1 }, { artist: 'Artist, A', title: 'Song "One"' }), track('two', { rock: 1 }, { artist: 'B', title: 'Same' }), track('three', { rock: 1 }, { artist: 'B', title: 'Same' })];
  const text = 'title,artist\r\n"Song ""One""","Artist, A"\r\n"Song ""One""","Artist, A"\nSame,B\nMissing,Z\n,NoTitle\n';
  const result = resolveRows(text, songs);
  assert.equal(result.added.length, 1); assert.equal(result.issues.length, 4);
  assert.match(result.issues[0].reason, /Already/); assert.match(result.issues[1].reason, /Ambiguous/); assert.match(result.issues[2].reason, /Not in/); assert.match(result.issues[3].reason, /Missing/);
  assert.deepEqual(parseCSV('"line\nbreak",name'), [['line\nbreak', 'name']]);
  assert.throws(() => parseCSV('"unclosed'), /closing/);
  assert.equal(resolveRows('Nujabes — Feather', catalog).added.length, 1);
  assert.equal(resolveRows(exportCSV(samplePlaylist), catalog).added.length, samplePlaylist.length);
  assert.match(exportCSV([track('=1+1', {}, { artist: '@formula' })]), /'@formula/);
});

test('C08 provider tracks without genre data are saved without invented map coordinates', () => {
  const unknown = track('provider-id', {}, { title: 'Obscure recording' });
  const result = enrichImportedTracks([unknown], catalog);
  assert.equal(result.added.length, 1); assert.equal(result.issues.length, 1); assert.equal(positionOf(result.added[0]), null);
  const conflict = track('id', {}, { title: 'Song', isrc: 'AAA' });
  assert.deepEqual(enrichImportedTracks([conflict], [{ ...conflict, id: 'other', isrc: 'BBB', genres: { jazz: 1 } }]).added[0].genres, {});
});

test('C09 map coordinate transforms remain correct with letterboxing and zoom', () => {
  assert.deepEqual(clientToMap({ x: 510, y: 420 }, { left: 10, top: 20, width: 1000, height: 800 }, { x: 250, y: 175, width: 500, height: 350 }), { x: 500, y: 350 });
  const p = clientToMap({ x: 260, y: 245 }, { left: 10, top: 20, width: 1000, height: 800 }, { x: 250, y: 175, width: 500, height: 350 });
  assert.deepEqual(p, { x: 375, y: 262.5 });
});

test('C10 persistence preserves deliberately empty playlists and reports inaccessible storage', () => {
  const values = new Map(); const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(loadPlaylist(samplePlaylist, storage).tracks.length, 12);
  assert.equal(savePlaylist([], storage), ''); assert.deepEqual(loadPlaylist(samplePlaylist, storage).tracks, []);
  const broken = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); } };
  assert.match(loadPlaylist(samplePlaylist, broken).warning, /could not/); assert.match(savePlaylist([], broken), /could not/);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Storage access denied'); } });
  try { assert.match(loadPlaylist(samplePlaylist).warning, /could not/); assert.match(savePlaylist([]), /could not/); }
  finally { if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor); else delete globalThis.localStorage; }
});

test('C17 nonadjacent genres have an ambiguous landscape projection but precise selected axes', () => {
  const blend = track('nonadjacent-blend', { jazz: .4, electronic: .6 });
  const projected = positionOf(blend);
  const clickTarget = affinitiesAt(projected);
  // The map cannot invert all genre dimensions from two. Do not invent a promise
  // that clicking beside this marker reconstructs its genre mixture.
  assert(clickTarget.folk > clickTarget.jazz);
  assert.deepEqual(recommend([blend], [], clickTarget), []);
  const axesResult = recommend([blend, track('folk', { folk: 1 })], [], null, { mode: 'analysis', axes: ['jazz', 'electronic'], point: { x: .4, y: .6 } });
  assert.equal(axesResult[0].track.id, blend.id);
});
