import test from 'node:test';
import assert from 'node:assert/strict';
import { fillSpotifyGenres, artistGenreEstimate } from '../src/services/spotify-genres.js';
import { normalizeSpotifyItems } from '../src/services/providers.js';
import { enrichImportedTracks } from '../src/logic/import.js';
import { positionOf } from '../src/logic/music.js';

const song = (id, artists = ['a']) => ({ id: `spotify:${id}`, title: id, artist: 'Unfamiliar name', genres: {}, providerIds: { spotify: id }, spotifyArtists: artists.map(id => ({ id, name: id })) });

test('C21 Spotify import retains artist IDs; shared artist lookups tag arbitrary songs once', async () => {
  const normalized = normalizeSpotifyItems([{ item: { id: 'one', name: 'A song', type: 'track', artists: [{ id: 'a', name: 'Someone' }] } }]).tracks[0];
  assert.deepEqual(normalized.spotifyArtists, [{ id: 'a', name: 'Someone' }]);
  const calls = [], updated = [];
  const result = await fillSpotifyGenres([normalized, song('two')], async url => { calls.push(url); return { id: 'a', name: 'Someone', genres: ['jazz rap'] }; }, { onTrack: t => updated.push(t) });
  assert.equal(calls.length, 1); assert.equal(result.tagged, 2);
  assert(updated.every(t => t.genres.jazz === .5 && t.genres.hiphop === .5));
  assert(updated.every(t => t.provenance.kind === 'artist-estimate' && positionOf(t)));
  assert.deepEqual(normalized.genres, {});
});

test('C22 distinct genre combination weights classified artists equally and retains raw evidence', () => {
  const result = artistGenreEstimate(song('different', ['a', 'b', 'c']), [
    { id: 'a', name: 'First', genres: ['alternative rock', 'art rock', 'prog rock'] },
    { id: 'b', name: 'Second', genres: ['deep house'] },
    { id: 'c', name: 'Third', genres: ['unrecognized style'] }
  ]);
  assert.equal(result.genres.rock, .5); assert.equal(result.genres.electronic, .5);
  assert.equal(result.genreEvidence[2].tags[0], 'unrecognized style');
  assert.match(result.provenance.note, /2 of 3/);
});

test('C23 absent or unsupported artist genres stay unknown instead of receiving a fabricated position', () => {
  for (const genres of [[], undefined, ['country', 'not jazz', 'a personal playlist tag']]) {
    const result = artistGenreEstimate(song('unknown'), [{ id: 'a', name: 'Unknown', genres }]);
    assert.deepEqual(result.genres, {}); assert.equal(positionOf(result), null); assert.equal(result.provenance.kind, 'unknown');
  }
});

test('C24 previously saved songs recover artists by recording ID, without a duplicate import or name search', async () => {
  const old = song('old'); delete old.spotifyArtists;
  const calls = [], updated = [];
  await fillSpotifyGenres([old], async url => {
    calls.push(url);
    return url.includes('/tracks/') ? { id: 'old', artists: [{ id: 'a', name: 'Artist' }] } : { id: 'a', genres: ['folk'] };
  }, { onTrack: t => updated.push(t) });
  assert.deepEqual(calls, ['https://api.spotify.com/v1/tracks/old', 'https://api.spotify.com/v1/artists/a']);
  assert.equal(updated[0].id, old.id); assert.equal(updated[0].genres.folk, 1); assert.equal(updated[0].spotifyArtists[0].id, 'a');
  await assert.rejects(fillSpotifyGenres([old], async () => ({ id: 'wrong', artists: [] })), /different recording/);
  await assert.rejects(fillSpotifyGenres([song('x')], async () => ({ id: 'wrong', genres: ['jazz'] })), /different artist/);
});

test('C25 existing track-level genres survive artist fallback and demo catalog enrichment', async () => {
  const track = { ...song('known'), genres: { soul: 1 }, provenance: { kind: 'provider', note: 'Existing tags' } };
  await fillSpotifyGenres([track], () => { throw new Error('must not fetch'); });
  const result = enrichImportedTracks([track], [{ ...track, genres: { rock: 1 }, provenance: { kind: 'curated' } }]);
  assert.deepEqual(result.added[0], track);
});

test('C26 outage keeps completed updates and retry can fetch fresh metadata; cancellation prevents late writes', async () => {
  const tracks = [song('first'), song('second', ['b'])], updated = [];
  await assert.rejects(fillSpotifyGenres(tracks, async url => {
    if (url.endsWith('/b')) throw new Error('Rate limit; wait and retry');
    return { id: 'a', genres: ['jazz'] };
  }, { onTrack: t => updated.push(t) }), /Rate limit/);
  assert.equal(updated.length, 1); assert.equal(updated[0].genres.jazz, 1);
  const result = await fillSpotifyGenres([updated[0], tracks[1]], async () => ({ id: 'b', genres: ['classical'] }));
  assert.equal(result.processed, 1); assert.equal(result.tagged, 1);
  const controller = new AbortController();
  await assert.rejects(fillSpotifyGenres([song('cancel')], async () => {
    controller.abort(); return { id: 'a', genres: ['jazz'] };
  }, { signal: controller.signal, onTrack: () => assert.fail('cancelled update applied') }), { name: 'AbortError' });
});
