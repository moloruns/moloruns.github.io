import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalStyle, styleEvidence, effectiveStyles, matchesStyles, styleFacets, setSongStyles, resetSongStyles } from '../src/logic/styles.js';
import { positionOf } from '../src/logic/music.js';
import { normalizeAppleItems } from '../src/services/providers.js';
import { savePlaylist, loadPlaylist } from '../src/storage.js';

const song = (id, tags, genres = { hiphop: 1 }) => ({ id, title: id, artist: 'Example', genres, statsfmEvidence: { status: 'matched', artists: [{ name: 'Example', status: 'matched', genres: tags }] } });

test('C43 finer source styles survive independently of broad weights, with spelling equivalence and provenance', () => {
  const track = song('one', ['Hip-Hop/Rap', 'Experimental Hip-Hop', 'Jazz Rap', 'experimental hip hop']);
  assert.deepEqual(effectiveStyles(track).map(e => e.tag), ['experimental hip hop', 'jazz rap']);
  assert.equal(matchesStyles(track, ['experimental hip hop', 'jazz-hop']), true);
  assert.equal(effectiveStyles(track)[0].scope, 'artist');
  assert.equal(effectiveStyles(track)[0].source, 'stats.fm');
  assert.equal(canonicalStyle(' Alternative RnB '), 'alternative r&b');
  assert.equal(canonicalStyle('neo‑soul'), 'neo soul');
  assert.equal(canonicalStyle('constructor'), 'constructor');
  const spotify = { ...track, statsfmEvidence: null, genreEvidence: [{ name: 'Example', tags: ['Jazz Rap'] }] };
  assert.equal(effectiveStyles(spotify)[0].source, 'Spotify');
});

test('C44 different styles require all selected labels; broad mixtures, ambiguous identities and missing metadata provide no fine evidence', () => {
  const electronic = song('two', ['Jungle', 'Breakcore'], { electronic: 1 });
  const folk = song('three', ['Chamber Folk', 'Baroque Pop'], { folk: 1 });
  assert.equal(matchesStyles(electronic, ['jungle', 'breakcore']), true);
  assert.equal(matchesStyles(electronic, ['jungle', 'baroque pop']), false);
  assert.equal(matchesStyles(folk, ['chamber folk', 'baroque pop']), true);
  const mixtureOnly = { id: 'blend', genres: { jazz: .5, hiphop: .5 } };
  assert.equal(matchesStyles(mixtureOnly, ['jazz rap']), false);
  const uncertain = { statsfmEvidence: { artists: [{ status: 'ambiguous', genres: ['jazz rap'] }] }, catalogEvidence: { status: 'ambiguous', tags: ['jazz rap'] } };
  assert.deepEqual(effectiveStyles(uncertain), []);
  assert.equal(matchesStyles(song('x', ['jazz rap']), ['jazz rap'], { includeArtists: false }), false);
  assert.equal(matchesStyles({}, []), true);
  const outside = song('outside', ['Highlife'], {});
  assert.equal(matchesStyles(outside, ['highlife']), true);
  assert.equal(positionOf(outside), null);
  electronic.statsfmEvidence.artists.push({ name: 'Collaborator', status: 'matched', genres: ['jungle'] });
  assert.equal(styleFacets([electronic, outside]).find(t => t.tag === 'jungle').count, 1);
});

test('C45 song corrections override all suggestions, preserve evidence/weights, support intentional empty lists and reset, and persist', () => {
  const original = song('one', ['alternative r&b', 'neo soul'], { soul: 1 });
  const before = structuredClone(original);
  const corrected = setSongStyles(original, 'Jazz rap, jazz-rap; Experimental Hip Hop', '2026-12-02T00:00:00Z');
  assert.deepEqual(effectiveStyles(corrected, { includeArtists: false }).map(e => e.tag), ['jazz rap', 'experimental hip hop']);
  assert.equal(matchesStyles(corrected, ['neo soul']), false);
  assert.equal(effectiveStyles(corrected)[0].scope, 'song');
  assert.deepEqual(styleEvidence(corrected), styleEvidence(original));
  assert.deepEqual(positionOf(corrected), positionOf(original));
  assert.deepEqual(effectiveStyles(setSongStyles(original, ' , ;\n')), []);
  assert.deepEqual(resetSongStyles(corrected), original);
  assert.deepEqual(original, before);
  assert.throws(() => setSongStyles(original, 'x'.repeat(81)), /80 characters/);
  assert.throws(() => setSongStyles(original, Array.from({ length: 21 }, (_, i) => `tag${i}`).join(',')), /20 tags/);
  let value; const storage = { getItem: () => value, setItem: (_, v) => { value = v; } };
  assert.equal(savePlaylist([corrected], storage), '');
  assert.deepEqual(loadPlaylist([], storage).tracks[0], corrected);
});

test('C46 new Apple imports preserve raw genre names and unsupported catalog labels without implying artist or measured-song evidence', () => {
  const { tracks } = normalizeAppleItems([{ id: 'a', type: 'songs', attributes: { name: 'Track', artistName: 'Example', genreNames: ['Alternative R&B', 'R&B/Soul'] } }]);
  assert.deepEqual(tracks[0].appleGenreTags, ['Alternative R&B', 'R&B/Soul']);
  assert.equal(effectiveStyles(tracks[0], { includeArtists: false })[0].tag, 'alternative r&b');
  assert.equal(effectiveStyles(tracks[0])[0].scope, 'catalog');
  const legacyCatalog = { genres: {}, catalogEvidence: { status: 'unsupported', tags: ['Highlife'] } };
  assert.equal(matchesStyles(legacyCatalog, ['highlife'], { includeArtists: false }), true);
  assert.equal(positionOf(legacyCatalog), null);
});
