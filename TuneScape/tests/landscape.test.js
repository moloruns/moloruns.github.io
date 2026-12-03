import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLandscape, densityGrid, contourPath, landscapeContours, STYLE_RADIUS } from '../src/logic/landscape.js';
import { positionOf } from '../src/logic/music.js';
import { setSongStyles } from '../src/logic/styles.js';

const song = (id, tags, genres = { hiphop: 1 }) => ({ id, title: id, artist: 'Fixture', genres, songStyles: { tags } });
const distance = (a, b) => Math.hypot((a.x - b.x) * 1000, (a.y - b.y) * 700);
const near = (a, b) => assert(Math.abs(a - b) < 1e-8, `${a} != ${b}`);

test('C47 shared fine profiles coincide, partial overlap is nearby, and atypical tags move farther from the genre center', () => {
  const tracks = [song('a', ['jazz rap']), song('b', ['jazz rap']), song('c', ['jazz rap', 'experimental hip hop']), song('d', ['trap'])];
  const original = structuredClone(tracks), { placements } = buildLandscape(tracks);
  const [a, b, c, d] = tracks.map(t => placements.get(t.id));
  assert.deepEqual(a.position, b.position);
  assert(a.distance < c.distance); assert(c.distance < d.distance);
  assert(distance(a.position, c.position) < distance(a.position, d.position));
  for (const p of [a, b, c, d]) near(distance(p.position, p.base), STYLE_RADIUS * p.distance);
  assert.deepEqual(tracks, original);
  // Neither recording names nor duplicate spellings are input features.
  const renamed = tracks.map(t => ({ ...t, title: 'Unrelated name', artist: 'Different artist' }));
  assert.deepEqual(buildLandscape(renamed).placements, placements);
});

test('C48 electronic and folk profiles use the same rule; genre blends retain their broad base and positions are order reproducible', () => {
  const tracks = [song('a', ['jungle'], { electronic: 1 }), song('b', ['jungle'], { electronic: 1 }), song('c', ['breakcore'], { electronic: 1 }), song('f', ['chamber folk'], { folk: 1 }), song('g', ['chamber folk'], { folk: 1 }), song('h', ['traditional folk'], { folk: 1 }), song('mix', ['chamber folk', 'jungle'], { electronic: .4, folk: .6 })];
  const layout = buildLandscape(tracks), reversed = buildLandscape([...tracks].reverse());
  assert.deepEqual(layout.placements, reversed.placements);
  assert(layout.placements.get('a').distance < layout.placements.get('c').distance);
  assert(layout.placements.get('f').distance < layout.placements.get('h').distance);
  assert.deepEqual(layout.placements.get('mix').base, positionOf(tracks.at(-1)));
  assert.equal(layout.placements.get('mix').profiles.length, 2);
  assert(distance(layout.placements.get('mix').position, layout.placements.get('mix').base) <= STYLE_RADIUS);
  for (const p of layout.placements.values()) assert([p.position.x, p.position.y].every(v => Number.isFinite(v) && v >= 0 && v <= 1));
});

test('C49 missing/unsupported styles, sparse peers, empty overrides, artist exclusion and disabled placement stay explicit', () => {
  const artist = { id: 'artist', title: 'artist', artist: 'Fixture', genres: { hiphop: 1 }, statsfmEvidence: { artists: [{ name: 'Artist', status: 'matched', genres: ['jazz rap'] }] } };
  const tracks = [artist, song('manual', ['jazz rap']), song('empty', []), song('unmapped', ['highlife'], {}), song('only-rock', ['art rock'], { rock: 1 })];
  const enabled = buildLandscape(tracks), excluded = buildLandscape(tracks, { includeArtists: false });
  assert.equal(enabled.placements.get('artist').reason, 'styles');
  near(enabled.placements.get('artist').distance, 0);
  assert.equal(excluded.placements.get('artist').reason, 'no-styles');
  assert.equal(excluded.placements.get('manual').reason, 'insufficient-peers');
  assert.equal(enabled.placements.get('empty').distance, null);
  assert.deepEqual(enabled.placements.get('empty').position, positionOf(tracks[2]));
  assert.equal(enabled.placements.get('unmapped').position, null);
  assert.equal(enabled.placements.get('only-rock').reason, 'insufficient-peers');
  const override = buildLandscape([setSongStyles(artist, ''), tracks[1]]);
  assert.equal(override.placements.get('artist').reason, 'no-styles');
  const disabled = buildLandscape(tracks, { enabled: false });
  assert.deepEqual(disabled.placements.get('artist').position, positionOf(artist));
  assert.equal(disabled.placements.get('artist').reason, 'disabled');
  assert.equal(buildLandscape([]).placements.size, 0);
});

test('C50 contours track semantic positions and edits, not decorative anchors; filters do not refit placement', () => {
  const tracks = [song('a', ['jazz rap']), song('b', ['jazz rap']), song('c', ['trap'])];
  const before = buildLandscape(tracks), paths = landscapeContours(tracks, before.placements);
  assert.equal(paths.length, 4); assert(paths.every(p => p.genre === 'hiphop' && p.path && !/NaN|Infinity/.test(p.path)));
  assert.equal(landscapeContours([], before.placements).length, 0);
  const grid = densityGrid(tracks, before.placements, 'hiphop');
  assert.equal(contourPath(grid, grid.max * 2), '');
  // A shifted synthetic position shifts the maximum; geometry reads the layout.
  const moved = new Map([['c', { position: { x: .75, y: .5 } }]]);
  const shiftedGrid = densityGrid([tracks[2]], moved, 'hiphop');
  const maxIndex = shiftedGrid.values.indexOf(shiftedGrid.max);
  assert(Math.abs(maxIndex % shiftedGrid.columns / (shiftedGrid.columns - 1) - .75) < .02);
  assert(Math.abs(Math.floor(maxIndex / shiftedGrid.columns) / (shiftedGrid.rows - 1) - .5) < .02);
  const subsetPaths = landscapeContours([tracks[2]], before.placements);
  assert.notDeepEqual(subsetPaths, paths);
  assert.deepEqual(before.placements, buildLandscape(tracks).placements);
  const editedTracks = [tracks[0], tracks[1], setSongStyles(tracks[2], 'jazz rap')], after = buildLandscape(editedTracks);
  near(after.placements.get('c').distance, 0);
  assert.notDeepEqual(after.placements.get('c').position, before.placements.get('c').position);
  assert.notDeepEqual(landscapeContours(editedTracks, after.placements), paths);
});
