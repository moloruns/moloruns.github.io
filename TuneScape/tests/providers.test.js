import test from 'node:test';
import assert from 'node:assert/strict';
import { collectPages, normalizeSpotifyItems, normalizeAppleItems, requestJSON } from '../src/services/providers.js';

test('C11 Spotify current item field normalizes recordings and reports removed/local/non-song entries', () => {
  const result = normalizeSpotifyItems([{ item: { id: 'one', type: 'track', name: 'First', artists: [{ name: 'Artist' }], external_ids: { isrc: 'AB123' } } }, { item: null }, { item: { id: 'two', type: 'episode' } }, { is_local: true, item: { id: 'local', type: 'track' } }]);
  assert.equal(result.tracks.length, 1); assert.equal(result.issues.length, 3); assert.equal(result.tracks[0].isrc, 'AB123'); assert.deepEqual(result.tracks[0].genres, {});
});

test('C12 Apple library songs preserve explicit metadata and do not invent missing genres', () => {
  const result = normalizeAppleItems([{ id: 'one', type: 'library-songs', attributes: { name: 'Song', artistName: 'Artist', genreNames: ['Jazz'], playParams: { catalogId: 'cat1' } } }, { id: 'two', type: 'library-songs', attributes: { name: 'Unknown', artistName: 'Artist' } }, { type: 'music-videos' }]);
  assert.equal(result.tracks.length, 2); assert.equal(result.issues.length, 1); assert.equal(result.tracks[0].genres.jazz, 1); assert.deepEqual(result.tracks[1].genres, {}); assert.equal(result.tracks[0].providerIds.apple, 'cat1');
  const commonLabel = normalizeAppleItems([{ id: 'rap', type: 'songs', attributes: { name: 'Rap', artistName: 'Artist', genreNames: ['Hip-Hop/Rap'] } }]);
  assert.equal(commonLabel.tracks[0].genres.hiphop, 1);
});

test('C13 pagination covers all pages and preserves partial results on outage', async () => {
  const calls = [];
  const read = async url => { calls.push(url); return calls.length === 1 ? { items: [1, 2], next: '/v1/list?offset=2' } : { items: [3], next: null }; };
  const result = await collectPages('/v1/list', read, { origin: 'https://api.example.com', prefix: '/v1/list' });
  assert.deepEqual(result, { items: [1, 2, 3], warning: '' }); assert.equal(calls.length, 2);
  let count = 0;
  const partial = await collectPages('/v1/list', async () => { if (count++) throw new Error('rate limit'); return { items: [1], next: '/v1/list?next=1' }; }, { origin: 'https://api.example.com', prefix: '/v1/list' });
  assert.deepEqual(partial.items, [1]); assert.match(partial.warning, /part.*rate limit/);
});

test('C14 pagination rejects token-leaking origins and cycles; HTTP failures remain explicit', async () => {
  let calls = 0;
  const rejected = await collectPages('/v1/list', async () => { calls++; return { items: [1], next: 'https://evil.example/v1/list' }; }, { origin: 'https://api.example.com', prefix: '/v1/list' });
  assert.equal(calls, 1); assert.match(rejected.warning, /invalid/);
  const cyclic = await collectPages('/v1/list', async () => ({ items: [1], next: '/v1/list' }), { origin: 'https://api.example.com', prefix: '/v1/list' });
  assert.match(cyclic.warning, /repeated/);
  await assert.rejects(requestJSON('https://example.com', {}, async () => ({ ok: false, status: 401 })), /Authorization expired/);
  await assert.rejects(requestJSON('https://example.com', {}, async () => ({ ok: false, status: 429 })), /Wait a moment/);
});
