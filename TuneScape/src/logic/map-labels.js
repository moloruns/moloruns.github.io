import { GENRES, normalizeGenres } from './music.js';
import { effectiveStyles } from './styles.js';
import { densityGrid, contourPath } from './landscape.js';

export const STYLE_LABEL_ZOOM = 1.5;

// Region names come from observed labels, never inferred from broad weights.
// Keep a label in each occupied broad region rather than averaging across the map.
export function styleRegions(tracks, placements, options = {}) {
  const groups = new Map();
  for (const track of tracks) {
    const point = placements.get(track.id)?.position, vector = normalizeGenres(track.genres);
    if (!point || !vector) continue;
    const genre = GENRES.reduce((best, g) => vector[g.id] > vector[best.id] ? g : best, GENRES[0]).id;
    const evidence = effectiveStyles(track, options);
    for (const tag of new Set(evidence.map(e => e.tag))) {
      const key = JSON.stringify([genre, tag]);
      if (!groups.has(key)) groups.set(key, { tag, genre, members: new Map() });
      const sources = evidence.filter(e => e.tag === tag);
      groups.get(key).members.set(track.id, { track, point, artistEstimate: sources.every(e => e.scope === 'artist') });
    }
  }
  return [...groups.values()].map(group => {
    const members = [...group.members.values()].sort((a, b) => a.track.id.localeCompare(b.track.id, 'en'));
    return describeRegion(group, members);
  }).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'en') || a.genre.localeCompare(b.genre, 'en'));
}

function describeRegion(group, members) {
  // Choose among visible observations so an offscreen concentration cannot
  // hide the label of a visible member of the same style.
  const ranked = members.map(member => ({ member, density: members.reduce((sum, other) => sum + Math.exp(-(((member.point.x - other.point.x) * 1000) ** 2 + ((member.point.y - other.point.y) * 700) ** 2) / (2 * 36 ** 2)), 0) }));
  ranked.sort((a, b) => b.density - a.density || a.member.track.id.localeCompare(b.member.track.id, 'en'));
  return { tag: group.tag, genre: group.genre, members, count: members.length,
    artistCount: members.filter(m => m.artistEstimate).length,
    point: ranked[0].member.point, tracks: members.map(m => m.track) };
}

export function styleRegionContours(region, placements) {
  if (region.count < 2) return []; // A single tag observation is a label, not a cluster.
  const grid = densityGrid(region.tracks, placements, region.genre, { bandwidth: 26 });
  return [.4, .7].map(level => contourPath(grid, grid.max * level)).filter(Boolean);
}

const overlaps = (a, b) => a.x < b.x + b.width + 5 && a.x + a.width + 5 > b.x && a.y < b.y + b.height + 5 && a.y + a.height + 5 > b.y;

// Use screen-sized boxes so zoom reveals detail without making names enormous.
export function placeStyleLabels(regions, { view, width, height, zoom, obstacles = [], selected = [], placements }) {
  if (zoom < STYLE_LABEL_ZOOM || width <= 0 || height <= 0) return [];
  const scale = Math.min(width / view.width, height / view.height), placed = [], occupied = [...obstacles];
  const candidates = regions.flatMap(region => {
    const members = region.members.filter(({ point }) => point.x * 1000 >= view.x && point.x * 1000 <= view.x + view.width && point.y * 700 >= view.y && point.y * 700 <= view.y + view.height);
    return members.length ? [describeRegion(region, members)] : [];
  }).sort((a, b) => Number(selected.includes(b.tag)) - Number(selected.includes(a.tag)) || b.count - a.count || a.tag.localeCompare(b.tag, 'en') || a.genre.localeCompare(b.genre, 'en'));
  for (const region of candidates) {
    const anchor = { x: (region.point.x * 1000 - view.x) * scale, y: (region.point.y * 700 - view.y) * scale };
    if (anchor.x < 0 || anchor.y < 0 || anchor.x > width || anchor.y > height) continue;
    const name = region.tag.length > 26 ? `${region.tag.slice(0, 25)}…` : region.tag;
    const label = `${region.artistCount ? '≈ ' : ''}${name} · ${region.count}`;
    const boxWidth = Math.min(width - 24, label.length * 5.3 + 8), boxHeight = 20;
    const paths = placements ? styleRegionContours(region, placements) : [];
    // Labels sit on actual density-line vertices. Single observations have no
    // contour, so their label sits just beside the observation instead.
    const vertices = paths.flatMap(path => [...path.matchAll(/M([\d.]+),([\d.]+)L/g)].map(m => ({ x: (Number(m[1]) - view.x) * scale, y: (Number(m[2]) - view.y) * scale })));
    vertices.sort((a,b) => Math.hypot(a.x-anchor.x,a.y-anchor.y)-Math.hypot(b.x-anchor.x,b.y-anchor.y));
    const centers = vertices.length ? vertices : [[0,-24],[0,24],[0,-48],[0,48],[45,-30],[-45,30],[0,-72],[0,72],[55,55],[-55,55],[0,-96],[0,96]].map(([dx,dy])=>({x:anchor.x+dx,y:anchor.y+dy}));
    for (const center of centers) {
      const box = { x: center.x - boxWidth / 2, y: center.y - boxHeight / 2, width: boxWidth, height: boxHeight };
      if (box.x < 8 || box.x + boxWidth > width - 8 || box.y < 8 || box.y + boxHeight > height - 40 || occupied.some(other => overlaps(box, other))) continue;
      placed.push({ ...region, label, box, anchor, scale, ...(placements ? { paths } : {}) }); occupied.push(box); break;
    }
    if (placed.length >= (width < 500 ? 5 : 10)) break;
  }
  return placed;
}

export function zoomView(zoom, center) {
  const width = 1000 / zoom, height = 700 / zoom;
  return { x: Math.max(0, Math.min(1000 - width, center.x - width / 2)), y: Math.max(0, Math.min(700 - height, center.y - height / 2)), width, height };
}
