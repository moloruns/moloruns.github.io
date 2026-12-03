import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLandscape } from '../src/logic/landscape.js';
import { styleRegions, styleRegionContours, placeStyleLabels, zoomView } from '../src/logic/map-labels.js';

const song = (id, tags, genres = { hiphop: 1 }) => ({ id, title: id, artist: id, genres, songStyles: { tags } });

test('C51 zoom region names use saved evidence across genres and keep artist scope, unknowns and singletons explicit', () => {
  const tracks = [song('a', ['jazz rap']), song('b', ['jazz rap']), song('c', ['jungle'], { electronic: 1 }), song('d', ['highlife'], {}), { id: 'e', genres: { hiphop: 1 }, statsfmEvidence: { artists: [{ status: 'matched', genres: ['experimental hip hop'], name: 'Artist' }] } }];
  const model = buildLandscape(tracks), regions = styleRegions(tracks, model.placements);
  assert.equal(regions.find(r => r.tag === 'jazz rap').count, 2);
  assert.equal(regions.find(r => r.tag === 'jungle').genre, 'electronic');
  assert.equal(regions.find(r => r.tag === 'experimental hip hop').artistCount, 1);
  assert(!regions.some(r => r.tag === 'highlife'));
  assert.equal(styleRegions(tracks, model.placements, { includeArtists: false }).length, 2);
  assert.equal(styleRegionContours(regions.find(r => r.tag === 'jungle'), model.placements).length, 0);
  assert.equal(styleRegionContours(regions.find(r => r.tag === 'jazz rap'), model.placements).length, 2);
  assert.deepEqual(styleRegions([song('unknown', [])], model.placements), []);
});

test('C52 zoom labels reveal at 1.5x, stay within the viewport, avoid overlap and anchor at actual member positions', () => {
  const tracks = [song('a', ['jazz rap', 'experimental hip hop']), song('b', ['jazz rap'])];
  const model = buildLandscape(tracks), regions = styleRegions(tracks, model.placements);
  for (const region of regions) assert(region.tracks.some(t => model.placements.get(t.id).position === region.point));
  const view = zoomView(1.5, { x: 490, y: 98 });
  assert.deepEqual(placeStyleLabels(regions, { view, zoom: 1, width: 390, height: 273 }), []);
  const labels = placeStyleLabels(regions, { view, zoom: 1.5, width: 390, height: 273 });
  assert.equal(labels.length, 2);
  for (const { box } of labels) assert(box.x >= 0 && box.y >= 0 && box.x + box.width <= 390 && box.y + box.height <= 273);
  const [a, b] = labels.map(l => l.box);
  assert(a.y + a.height < b.y || b.y + b.height < a.y || a.x + a.width < b.x || b.x + b.width < a.x);
  assert.deepEqual(placeStyleLabels(regions, { view: zoomView(2.5, { x: 900, y: 650 }), zoom: 2.5, width: 390, height: 273 }), []);
});

test('C53 zoom keeps edge genres visible and reset restores the full map', () => {
  for (const center of [{ x: 490, y: 98 }, { x: 470, y: 602 }, { x: 100, y: 350 }]) {
    const v = zoomView(2.5, center);
    assert(v.x >= 0 && v.y >= 0 && v.x + v.width <= 1000 && v.y + v.height <= 700);
    assert(center.x >= v.x && center.x <= v.x + v.width && center.y >= v.y && center.y <= v.y + v.height);
    assert.deepEqual(zoomView(1, center), { x: 0, y: 0, width: 1000, height: 700 });
  }
});

test('C54 visible style members retain labels when the global concentration is offscreen', () => {
  const tracks = [song('pure-a', ['experimental hip hop']), song('pure-b', ['experimental hip hop']), song('blend', ['experimental hip hop'], { hiphop: .51, electronic: .49 })];
  const model = buildLandscape(tracks), regions = styleRegions(tracks, model.placements);
  const point = model.placements.get('blend').position;
  for (const zoom of [1.5, 2.5]) {
    const view = zoomView(zoom, { x: point.x * 1000, y: point.y * 700 });
    assert(regions[0].point.y * 700 < view.y);
    const labels = placeStyleLabels(regions, { view, zoom, width: 900, height: 630 });
    assert.equal(labels.length, 1);
    assert.equal(labels[0].tag, 'experimental hip hop');
    assert.equal(labels[0].count, 1);
    assert.deepEqual(labels[0].point, point);
    assert.deepEqual(styleRegionContours(labels[0], model.placements), []);
  }
});
