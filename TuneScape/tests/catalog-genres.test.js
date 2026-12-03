import test from 'node:test';
import assert from 'node:assert/strict';
import { matchCatalogGenre, applyCatalogGenre } from '../src/logic/catalog-genres.js';
import { fillCatalogGenres } from '../src/services/catalog-genres.js';
import { createCatalogSearch } from '../server/catalog.js';
import { createApp } from '../server/index.js';
import { artistGenreEstimate } from '../src/services/spotify-genres.js';

const track = { id: 'spotify:test', title: 'Last Time', artist: 'Shungu, Liv.e', spotifyArtists: [{ name: 'Shungu' }, { name: 'Liv.e' }], durationMs: 146158, genres: {} };
const entry = { id: 1843673941, kind: 'song', title: 'Last Time', artist: 'Shungu & Liv.e', durationMs: 146158, genre: 'Alternative Rap', url: 'https://music.apple.com/us/album/last-time/1843673558?i=1843673941' };

test('C27 actual reported song matches complete credits and maps Alternative Rap with source evidence', () => {
  const result = matchCatalogGenre(track, [entry]);
  assert.equal(result.status, 'matched'); assert.equal(result.genres.hiphop, 1);
  const updated = applyCatalogGenre(track, result);
  assert.equal(updated.provenance.kind, 'catalog-estimate');
  assert.equal(updated.catalogEvidence.tags[0], 'Alternative Rap');
  assert.equal(updated.id, track.id); assert.equal(updated.providerIds, undefined);
});

test('C28 same rule handles electronic genre and rejects remixes, covers, wrong credits and duration conflicts', () => {
  const other = { title: 'Teardrop', artist: 'Massive Attack', durationMs: 330773, genres: {} };
  const candidate = { ...entry, title: other.title, artist: other.artist, durationMs: other.durationMs, genre: 'Electronic' };
  assert.equal(matchCatalogGenre(other, [candidate]).genres.electronic, 1);
  for (const changed of [{ title: 'Teardrop (Live)' }, { artist: 'A different artist' }, { durationMs: 293760 }, { kind: 'music-video' }]) {
    assert.equal(matchCatalogGenre(other, [{ ...candidate, ...changed }]).status, 'no-match');
  }
  assert.equal(matchCatalogGenre(track, [{ ...entry, artist: 'Shungu' }]).status, 'no-match');
});

test('C29 empty, unsupported and conflicting candidates are distinct and never receive fabricated positions', () => {
  assert.equal(matchCatalogGenre(track, []).status, 'no-match');
  const unknown = matchCatalogGenre(track, [{ ...entry, genre: 'Alternative' }]);
  assert.equal(unknown.status, 'unsupported'); assert.deepEqual(unknown.genres, {});
  assert.deepEqual(applyCatalogGenre(track, unknown).catalogEvidence.tags, ['Alternative']);
  assert.equal(matchCatalogGenre(track, [entry, { ...entry, id: 2, genre: 'Pop' }]).status, 'ambiguous');
  assert.equal(matchCatalogGenre(track, [entry, { ...entry, id: 2, genre: undefined }]).status, 'ambiguous');
  assert.equal(matchCatalogGenre(track, [entry, { ...entry, id: 2 }]).status, 'matched');
  const known = { ...track, genres: { soul: 1 } }; assert.equal(applyCatalogGenre(known, unknown), known);
});

test('C30 catalog service serializes and spaces requests, caches responses, validates input and retries errors', async () => {
  let clock = 0; const starts = [], delays = [];
  const search = createCatalogSearch({ now: () => clock, intervalMs: 3100, sleep: async ms => { delays.push(ms); clock += ms; }, fetcher: async () => { starts.push(clock); return { ok: true, json: async () => ({ results: [] }) }; } });
  await Promise.all([search('A', 'One'), search('B', 'Two'), search('A', 'One')]);
  assert.deepEqual(starts, [0, 3100]); assert.deepEqual(delays, [0, 3100]);
  await assert.rejects(search('', 'Song'), /required/);
  let calls = 0;
  const retry = createCatalogSearch({ intervalMs: 0, fetcher: async () => { if (!calls++) throw new Error('outage'); return { ok: true, json: async () => ({ results: [] }) }; } });
  await assert.rejects(retry('A', 'Song'), /outage/); await retry('A', 'Song'); assert.equal(calls, 2);
});

test('C31 catalog batch preserves completed work, cancellation discards late response, and old server gives restart instructions', async () => {
  const updated = []; let calls = 0;
  const fetcher = async () => { if (calls++) throw new Error('outage'); return new Response(JSON.stringify({ results: [entry] })); };
  await assert.rejects(fillCatalogGenres([track, { ...track, id: 'second' }], 'http://localhost', { fetcher, onTrack: t => updated.push(t) }), /outage/);
  assert.equal(updated.length, 1); assert.equal(updated[0].genres.hiphop, 1);
  const controller = new AbortController();
  await assert.rejects(fillCatalogGenres([track], '', { signal: controller.signal, fetcher: async () => { controller.abort(); return new Response(JSON.stringify({ results: [entry] })); }, onTrack: () => assert.fail('late write') }), { name: 'AbortError' });
  await assert.rejects(fillCatalogGenres([track], '', { fetcher: async () => new Response('', { status: 404 }) }), /Restart the local/);
});

test('C32 backend genre route uses validated catalog adapter and existing origin restrictions', async t => {
  const search = createCatalogSearch({ intervalMs: 0, fetcher: async () => ({ ok: true, json: async () => ({ results: [{ trackId: 7, kind: 'song', trackName: 'Song', artistName: 'Artist', primaryGenreName: 'Jazz', artworkUrl100: 'not exposed' }] }) }) });
  const app = createApp({ FRONTEND_ORIGIN: 'https://example.com' }, { catalogSearch: search });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  const base = `http://127.0.0.1:${app.address().port}/api/genre-search`;
  assert.equal((await fetch(base)).status, 400);
  const body = await (await fetch(`${base}?artist=Artist&title=Song`)).json();
  assert.equal(body.results[0].genre, 'Jazz'); assert.equal(body.results[0].artworkUrl100, undefined);
  assert.equal((await fetch(`${base}?artist=Artist&title=Song`, { headers: { Origin: 'https://evil.example' } })).status, 403);
});

test('C33 Spotify empty tags and unsupported tags remain diagnostically distinguishable', () => {
  const missing = artistGenreEstimate({ ...track, providerIds: { spotify: 'test' } }, [{ name: 'Shungu', genres: [] }]);
  const unsupported = artistGenreEstimate({ ...track, providerIds: { spotify: 'test' } }, [{ name: 'Shungu', genres: ['country'] }]);
  assert.match(missing.provenance.note, /no artist genres/);
  assert.match(unsupported.provenance.note, /none map/);
});

test('C34 featured credits can move between title and artist fields without dropping collaborators', () => {
  const song = { title: 'You Deh Home', artist: 'Melo-Zed, Lex Amor', durationMs: 298000 };
  const candidate = { ...entry, title: 'You Deh Home (feat. Lex Amor)', artist: 'Melo-Zed', genre: 'Electronic', durationMs: 298000 };
  assert.equal(matchCatalogGenre(song, [candidate]).genres.electronic, 1);
  const rap = { title: 'A Different Song (feat. Guest One & Guest Two)', artist: 'Lead, Producer, Guest One, Guest Two' };
  const alternate = { ...entry, title: 'A Different Song [featuring Guest Two, Guest One]', artist: 'Lead & Producer', genre: 'Hip-Hop/Rap' };
  assert.equal(matchCatalogGenre(rap, [alternate]).genres.hiphop, 1);
  for (const changed of [{ title: 'You Deh Home (feat. Someone Else)' }, { title: 'You Deh Home' }, { title: 'You Deh Home (feat. Lex Amor) (Live)' }, { artist: 'Lex Amor', title: 'You Deh Home (feat. Melo-Zed)' }, { durationMs: 280000 }]) {
    assert.equal(matchCatalogGenre(song, [{ ...candidate, ...changed }]).status, 'no-match');
  }
  assert.equal(matchCatalogGenre({ title: 'Jazz Cats Pt. 1', artist: 'Quasimoto' }, [{ ...entry, title: 'Jazz Cats', artist: 'Quasimoto' }]).status, 'no-match');
});

test('C35 diagnostics distinguish empty searches, title/credit rejection and duration rejection', () => {
  assert.deepEqual(matchCatalogGenre(track, []).diagnostics, { returned: 0, titleMatches: 0, creditMatches: 0, durationRejected: 0 });
  const result = matchCatalogGenre(track, [{ ...entry, title: 'Other' }, { ...entry, artist: 'Other' }, { ...entry, durationMs: 300000 }]);
  assert.equal(result.status, 'no-match');
  assert.deepEqual(result.diagnostics, { returned: 3, titleMatches: 2, creditMatches: 1, durationRejected: 1 });
  assert.deepEqual(applyCatalogGenre(track, result).catalogEvidence.diagnostics, result.diagnostics);
});
