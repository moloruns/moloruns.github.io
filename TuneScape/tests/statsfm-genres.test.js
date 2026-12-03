import test from 'node:test';
import assert from 'node:assert/strict';
import { fillStatsfmGenres } from '../src/services/statsfm-genres.js';
import { createStatsfmArtists } from '../server/statsfm.js';
import { createApp } from '../server/index.js';
import { fillSpotifyGenres } from '../src/services/spotify-genres.js';

const a = 'a'.repeat(22), b = 'b'.repeat(22), c = 'c'.repeat(22);
const song = (id, ids = [a]) => ({ id, title: id, artist: 'Fixture artists', genres: {}, providerIds: { spotify: id }, spotifyArtists: ids.map(id => ({ id, name: id })) });
const item = (id, genres, statsfmId = 1) => ({ id: statsfmId, name: `Artist ${statsfmId}`, genres, externalIds: { spotify: [id] } });
const response = items => ({ ok: true, json: async () => ({ items }) });
const frontend = lookup => async (url, options) => new Response(JSON.stringify({ artists: await lookup(new URL(url).searchParams.get('ids').split(','), options.signal) }));

test('C36 stats.fm matches Spotify artist IDs, shares lookups, labels estimates, and preserves existing evidence', async () => {
  const calls = [], updated = [];
  const lookup = createStatsfmArtists({ intervalMs: 0, fetcher: async (url, options) => {
    calls.push(url.href); assert.equal(url.origin, 'https://api.stats.fm');
    assert.equal(options.headers.Authorization, undefined);
    return response([item(a, ['jazz rap'])]);
  } });
  const original = { ...song('first'), genreEvidence: [{ name: 'Spotify artist', tags: [] }], catalogEvidence: { status: 'no-match' } };
  const result = await fillStatsfmGenres([original, song('second')], 'http://localhost', { fetcher: frontend(lookup), onTrack: t => updated.push(t) });
  assert.equal(calls.length, 1); assert.equal(result.tagged, 2);
  assert.equal(updated[0].genres.jazz, .5); assert.equal(updated[0].genres.hiphop, .5);
  assert.equal(updated[0].provenance.kind, 'statsfm-artist-estimate');
  assert.match(updated[0].provenance.note, /stats.fm artist-based/);
  assert.equal(updated[0].provenance.reference, 'https://stats.fm/artist/1');
  assert.equal(updated[0].genreEvidence, original.genreEvidence); assert.equal(updated[0].catalogEvidence, original.catalogEvidence);
  assert.deepEqual(original.genres, {}); assert.equal(updated[0].providerIds, original.providerIds);
});

test('C37 different combinations weight each classified artist equally and retain unsupported source tags', async () => {
  const lookup = createStatsfmArtists({ intervalMs: 0, fetcher: async () => response([
    item(a, ['rock', 'art rock', 'prog rock']), item(b, ['deep house'], 2), item(c, ['unmapped style'], 3)
  ]) });
  let result;
  await fillStatsfmGenres([song('blend', [a, b, c])], 'http://localhost', { fetcher: frontend(lookup), onTrack: t => { result = t; } });
  assert.equal(result.genres.rock, .5); assert.equal(result.genres.electronic, .5);
  assert.match(result.provenance.note, /2 of 3/);
  assert.deepEqual(result.statsfmEvidence.artists[2].genres, ['unmapped style']);
});

test('C38 absent, unsupported, ambiguous and missing-ID cases stay distinct; existing tags survive', async () => {
  for (const [items, status, counter] of [[[], 'absent', 'absent'], [[item(a, ['unmapped style'])], 'unsupported', 'unsupported'], [[item(a, ['jazz']), item(a, ['rock'], 2)], 'ambiguous', 'ambiguous'], [[item(b, ['jazz'])], 'absent', 'absent']]) {
    let updated;
    const lookup = createStatsfmArtists({ intervalMs: 0, fetcher: async () => response(items) });
    const counts = await fillStatsfmGenres([song('unknown')], 'http://localhost', { fetcher: frontend(lookup), onTrack: t => { updated = t; } });
    assert.deepEqual(updated.genres, {}); assert.equal(updated.statsfmEvidence.status, status); assert.equal(counts[counter], 1);
  }
  const missing = await fillStatsfmGenres([song('old', []), song('partial', [a, 'invalid'])], '', { fetcher: () => assert.fail('name lookup must not happen') });
  assert.equal(missing.missingIds, 2);
  const known = { ...song('known'), genres: { soul: 1 } };
  assert.equal((await fillStatsfmGenres([known], '', { fetcher: () => assert.fail('known genres must survive') })).processed, 0);
  await assert.rejects(fillStatsfmGenres([song('wrong')], 'http://localhost', { fetcher: async () => new Response(JSON.stringify({ artists: [{ id: b, status: 'matched', candidates: [{ statsfmId: 2, tags: ['jazz'] }] }] })) }), /identities/);
});

test('C39 backend serializes, spaces and caches public ID lookups; expiry and failures allow retry', async () => {
  let clock = 0, fail = false; const starts = [];
  const lookup = createStatsfmArtists({ now: () => clock, sleep: async ms => { clock += ms; }, fetcher: async url => {
    starts.push(clock); if (fail) throw new Error('outage');
    return response(url.searchParams.get('ids').split(',').map((id, i) => item(id, ['jazz'], i + 1)));
  } });
  await Promise.all([lookup([a]), lookup([a, b]), lookup([b])]);
  assert.deepEqual(starts, [0, 1100]);
  clock += 3600001; await lookup([a]); assert.equal(starts.length, 3);
  fail = true; await assert.rejects(lookup([c]), /outage/);
  fail = false; assert.equal((await lookup([c]))[0].status, 'matched');
  await assert.rejects(lookup(['../bad']), /valid Spotify/); await assert.rejects(lookup([]), /valid Spotify/);
  await assert.rejects(lookup(Array(51).fill(a)), /valid Spotify/);
});

test('C40 interrupted stats.fm batches retain completed work and never apply late cancelled results', async () => {
  let calls = 0; const saved = [];
  const lookup = createStatsfmArtists({ intervalMs: 0, fetcher: async () => { if (calls++) throw new Error('outage'); return response([item(a, ['folk'])]); } });
  await assert.rejects(fillStatsfmGenres([song('first'), song('second', [b])], 'http://localhost', { fetcher: frontend(lookup), onTrack: t => saved.push(t) }), /outage/);
  assert.equal(saved.length, 1); assert.equal(saved[0].genres.folk, 1);
  const controller = new AbortController();
  await assert.rejects(fillStatsfmGenres([song('late')], '', { signal: controller.signal, fetcher: async () => { controller.abort(); return new Response(JSON.stringify({ artists: [] })); }, onTrack: () => assert.fail('late write') }), { name: 'AbortError' });
  await assert.rejects(fillStatsfmGenres([song('old-server')], '', { fetcher: async () => new Response('', { status: 404 }) }), /Restart the local/);
});

test('C41 backend exposes only slim public evidence, validates inputs and enforces existing origin restrictions', async t => {
  const lookup = createStatsfmArtists({ intervalMs: 0, fetcher: async () => response([{ ...item(a, ['pop']), privateField: 'discard', image: 'discard' }]) });
  const app = createApp({ FRONTEND_ORIGIN: 'https://example.com' }, { statsfmArtists: lookup });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => app.close(resolve)));
  const base = `http://127.0.0.1:${app.address().port}/api/statsfm-artists`;
  assert.equal((await fetch(base)).status, 400);
  const body = await (await fetch(`${base}?ids=${a}`)).json();
  assert.deepEqual(body.artists[0].candidates[0], { statsfmId: 1, name: 'Artist 1', tags: ['pop'] });
  assert.equal((await fetch(`${base}?ids=${a}`, { headers: { Origin: 'https://evil.example' } })).status, 403);
});

test('C42 recovered legacy artist IDs remain available to stats.fm after Spotify genre lookup fails', async () => {
  let saved = song('legacy', []), tagged = 0;
  await assert.rejects(fillSpotifyGenres([saved], async url => {
    if (url.includes('/tracks/')) return { id: 'legacy', artists: [{ id: a, name: 'Recovered artist' }] };
    throw new Error('Spotify artist endpoint unavailable');
  }, { onIdentity: t => { saved = t; }, onTrack: () => tagged++ }), /endpoint unavailable/);
  assert.equal(saved.spotifyArtists[0].id, a); assert.equal(tagged, 0); assert.deepEqual(saved.genres, {});
  const lookup = createStatsfmArtists({ intervalMs: 0, fetcher: async () => response([item(a, ['jazz'])]) });
  const result = await fillStatsfmGenres([saved], 'http://localhost', { fetcher: frontend(lookup), onTrack: t => { saved = t; } });
  assert.equal(result.tagged, 1); assert.equal(saved.genres.jazz, 1); assert.equal(saved.id, 'legacy');
  const controller = new AbortController();
  await assert.rejects(fillSpotifyGenres([song('cancel-recovery', [])], async () => {
    controller.abort(); return { id: 'cancel-recovery', artists: [{ id: a }] };
  }, { signal: controller.signal, onIdentity: () => assert.fail('late identity write') }), { name: 'AbortError' });
});
