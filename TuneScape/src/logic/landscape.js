import { GENRES, normalizeGenres, positionOf } from './music.js';
import { effectiveStyles } from './styles.js';

export const STYLE_RADIUS = 80; // Pixels in the 1000 × 700 landscape.
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const sparseDot = (values, vector) => values.reduce((sum, [i, value]) => sum + value * vector[i], 0);
const length = vector => Math.sqrt(dot(vector, vector));
const hash = text => { let n = 2166136261; for (const c of text) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0; return n; };

// Matrix-free weighted PCA. It supplies a local direction only; radial distance
// below retains the full tag vector rather than a two-dimensional approximation.
function profile(samples, vocabulary) {
  const total = samples.reduce((sum, s) => sum + s.weight, 0);
  const mean = vocabulary.map(() => 0);
  for (const s of samples) for (const [i, value] of s.values) mean[i] += value * s.weight / total;
  const covariance = vector => {
    const centerProjection = dot(mean, vector);
    const result = mean.map(value => -value * centerProjection);
    for (const s of samples) {
      const factor = s.weight * sparseDot(s.values, vector) / total;
      for (const [i, value] of s.values) result[i] += value * factor;
    }
    return result;
  };
  function direction(seed, previous) {
    let vector = vocabulary.map(tag => Math.sin(hash(tag) * .00001 + seed));
    for (let iteration = 0; iteration < 40; iteration++) {
      let next = covariance(vector);
      if (previous) { const overlap = dot(next, previous); next = next.map((value, i) => value - overlap * previous[i]); }
      const norm = length(next);
      if (norm < 1e-12) return mean.map(() => 0);
      vector = next.map(value => value / norm);
    }
    // Resolve the sign ambiguity reproducibly, with sorted vocabulary as a tie break.
    const pivot = vector.reduce((best, value, i) => Math.abs(value) > Math.abs(vector[best]) ? i : best, 0);
    return vector[pivot] < 0 ? vector.map(value => -value) : vector;
  }
  const horizontal = direction(1), vertical = direction(2, horizontal);
  return { count: samples.length, mean, norm: length(mean), horizontal, vertical };
}

export function buildLandscape(tracks, { includeArtists = true, enabled = true } = {}) {
  // Stable summation and feature order make reload/input order reproducible.
  const rows = [...new Map(tracks.map(t => [t.id, t])).values()].sort((a, b) => a.id.localeCompare(b.id, 'en')).map(track => ({
    track, genres: normalizeGenres(track.genres), base: positionOf(track),
    tags: [...new Set(effectiveStyles(track, { includeArtists }).map(e => e.tag))].sort()
  }));
  const eligible = rows.filter(row => row.base && row.tags.length);
  const vocabulary = [...new Set(eligible.flatMap(row => row.tags))].sort();
  const indices = new Map(vocabulary.map((tag, i) => [tag, i]));
  for (const row of eligible) row.values = row.tags.map(tag => [indices.get(tag), 1 / Math.sqrt(row.tags.length)]);
  const profiles = new Map(GENRES.map(g => {
    const samples = eligible.filter(row => row.genres[g.id] > 0).map(row => ({ values: row.values, weight: row.genres[g.id] }));
    return [g.id, samples.length ? profile(samples, vocabulary) : null];
  }));
  const placements = new Map();
  for (const row of rows) {
    const result = { base: row.base, position: row.base, tags: row.tags, distance: null, profiles: [], offset: { x: 0, y: 0 }, reason: !row.base ? 'unmapped' : !row.tags.length ? 'no-styles' : !enabled ? 'disabled' : 'insufficient-peers' };
    if (enabled && row.base && row.tags.length) {
      let dx = 0, dy = 0, score = 0, covered = 0;
      for (const g of GENRES) {
        const weight = row.genres[g.id], model = profiles.get(g.id);
        if (!weight || !model || model.count < 2) continue;
        const distance = Math.max(0, Math.min(1, 1 - sparseDot(row.values, model.mean) / model.norm));
        const x = sparseDot(row.values, model.horizontal) - dot(model.mean, model.horizontal);
        const y = sparseDot(row.values, model.vertical) - dot(model.mean, model.vertical);
        const norm = Math.hypot(x, y);
        // A residual outside the two retained directions still gets its correct
        // radius. Its bearing is a reproducible display choice, not geography.
        const angle = hash(row.tags.join('\u0000')) / 0xffffffff * 2 * Math.PI;
        dx += weight * distance * (norm > 1e-10 ? x / norm : Math.cos(angle));
        dy += weight * distance * (norm > 1e-10 ? y / norm : Math.sin(angle));
        score += weight * distance; covered += weight;
        result.profiles.push({ genre: g.id, count: model.count, distance, weight });
      }
      if (covered) {
        // Broad blends retain their between-region base. Supported profile
        // distances are weighted by the original broad mixture (no reparenting).
        const norm = Math.hypot(dx, dy), angle = hash(row.tags.join('\u0000')) / 0xffffffff * 2 * Math.PI;
        result.distance = score;
        result.offset = { x: STYLE_RADIUS * score * (norm > 1e-10 ? dx / norm : Math.cos(angle)), y: STYLE_RADIUS * score * (norm > 1e-10 ? dy / norm : Math.sin(angle)) };
        result.position = { x: row.base.x + result.offset.x / 1000, y: row.base.y + result.offset.y / 700 };
        result.reason = 'styles';
      }
    }
    placements.set(row.track.id, result);
  }
  return { placements, profiles, taggedCount: eligible.length, positionedCount: [...placements.values()].filter(p => p.reason === 'styles').length };
}

// Gaussian concentration of visible collection songs. Each song contributes its
// broad-genre share at the SAME semantic position used by its marker. Demo
// discoveries and the tiny overlap offsets do not contribute to the terrain.
export function densityGrid(tracks, placements, genre, { columns = 64, rows = 46, bandwidth = 40 } = {}) {
  const points = tracks.map(track => ({ p: placements.get(track.id)?.position, weight: normalizeGenres(track.genres)?.[genre] ?? 0 })).filter(row => row.p && row.weight > 0);
  const values = new Float64Array(columns * rows);
  if (!points.length) return { values, columns, rows, max: 0 };
  const denominator = 2 * bandwidth ** 2;
  const reach = Math.sqrt(denominator * 12), stepX = 1000 / (columns - 1), stepY = 700 / (rows - 1);
  for (const { p, weight } of points) {
    const cx = p.x * 1000, cy = p.y * 700;
    for (let y = Math.max(0, Math.ceil((cy - reach) / stepY)); y <= Math.min(rows - 1, Math.floor((cy + reach) / stepY)); y++) {
      for (let x = Math.max(0, Math.ceil((cx - reach) / stepX)); x <= Math.min(columns - 1, Math.floor((cx + reach) / stepX)); x++) {
        const distance = (x * stepX - cx) ** 2 + (y * stepY - cy) ** 2;
        if (distance < denominator * 12) values[y * columns + x] += weight * Math.exp(-distance / denominator);
      }
    }
  }
  return { values, columns, rows, max: values.reduce((max, value) => Math.max(max, value), 0) };
}

// Marching triangles avoids ambiguous saddle cases. Contours are true equal-
// density lines, not decorative rings. Shared diagonal/edge interpolation closes
// neighboring segments; SVG can render them as one path per level.
export function contourPath(grid, threshold) {
  if (!(threshold > 0) || !grid.max) return '';
  const { columns, rows, values } = grid, segments = [];
  const vertex = (x, y) => ({ x: x * 1000 / (columns - 1), y: y * 700 / (rows - 1), value: values[y * columns + x] });
  const triangle = corners => {
    const crossing = [];
    for (let i = 0; i < 3; i++) {
      const a = corners[i], b = corners[(i + 1) % 3];
      if ((a.value >= threshold) === (b.value >= threshold)) continue;
      const fraction = (threshold - a.value) / (b.value - a.value);
      crossing.push({ x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction });
    }
    if (crossing.length === 2) segments.push(`M${crossing[0].x.toFixed(2)},${crossing[0].y.toFixed(2)}L${crossing[1].x.toFixed(2)},${crossing[1].y.toFixed(2)}`);
  };
  for (let y = 0; y < rows - 1; y++) for (let x = 0; x < columns - 1; x++) {
    const a = vertex(x, y), b = vertex(x + 1, y), c = vertex(x + 1, y + 1), d = vertex(x, y + 1);
    triangle([a, b, c]); triangle([a, c, d]);
  }
  return segments.join('');
}

export function landscapeContours(tracks, placements) {
  return GENRES.flatMap(genre => {
    const grid = densityGrid(tracks, placements, genre.id);
    return [.18, .36, .58, .8].map(level => ({ genre: genre.id, level, path: contourPath(grid, level * grid.max) })).filter(contour => contour.path);
  });
}
