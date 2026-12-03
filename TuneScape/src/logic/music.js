import { demoRecordings } from '../../data/playback.js';

// These are design anchors, not an objective geography of music.
export const GENRES = [
  { id: 'jazz', label: 'Jazz', x: .22, y: .25, color: '#e9b76a' },
  { id: 'hiphop', label: 'Hip-hop', x: .49, y: .14, color: '#ea8e8e' },
  { id: 'soul', label: 'Soul / R&B', x: .77, y: .25, color: '#d9a3ed' },
  { id: 'pop', label: 'Pop', x: .88, y: .52, color: '#a4a4fb' },
  { id: 'rock', label: 'Rock', x: .75, y: .78, color: '#85baf2' },
  { id: 'electronic', label: 'Electronic', x: .47, y: .86, color: '#72d7d2' },
  { id: 'folk', label: 'Folk', x: .21, y: .76, color: '#b8d788' },
  { id: 'classical', label: 'Classical', x: .10, y: .50, color: '#ddd6b6' },
  { id: 'funk', label: 'Funk', x: .27, y: .46, color: '#f2a466' },
  { id: 'afro', label: 'Afrobeat / Afrobeats', x: .46, y: .48, color: '#e1cb68' }
];
const aliases = {
  rap: { hiphop: 1 }, 'hip-hop': { hiphop: 1 }, 'hip hop': { hiphop: 1 },
  'jazz rap': { jazz: .5, hiphop: .5 }, 'jazz-hop': { jazz: .5, hiphop: .5 },
  'r&b': { soul: 1 }, 'r&b/soul': { soul: 1 }, 'hip-hop/rap': { hiphop: 1 }, 'neo-soul': { soul: 1 }, 'rhythm and blues': { soul: 1 },
  'indie rock': { rock: 1 }, 'alternative rock': { rock: 1 },
  'folk rock': { folk: .5, rock: .5 }, 'electronic rock': { electronic: .5, rock: .5 },
  'synth-pop': { electronic: .5, pop: .5 }, 'trip-hop': { electronic: .6, hiphop: .4 },
  'singer-songwriter': { folk: 1 }, ambient: { electronic: 1 }, house: { electronic: 1 },
  // Explicit broad-family mappings. Unsupported styles remain unknown; avoid
  // substring matching (e.g. "jazz" inside an unrelated or negated tag).
  'alternative hip hop': { hiphop: 1 }, 'alternative rap': { hiphop: 1 }, 'underground hip hop': { hiphop: 1 },
  'boom bap': { hiphop: 1 }, 'conscious hip hop': { hiphop: 1 }, 'lo-fi hip hop': { hiphop: 1 },
  bebop: { jazz: 1 }, 'cool jazz': { jazz: 1 }, 'jazz fusion': { jazz: 1 },
  'contemporary r&b': { soul: 1 }, 'alternative r&b': { soul: 1 },
  'art rock': { rock: 1 }, 'progressive rock': { rock: 1 }, 'prog rock': { rock: 1 }, grunge: { rock: 1 },
  'indie pop': { pop: 1 }, 'dance pop': { pop: 1 },
  techno: { electronic: 1 }, electronica: { electronic: 1 }, downtempo: { electronic: 1 },
  'deep house': { electronic: 1 }, 'drum and bass': { electronic: 1 },
  'indie folk': { folk: 1 }, 'contemporary classical': { classical: 1 },
  'jazz funk': { jazz: .5, funk: .5 }, 'jazz-funk': { jazz: .5, funk: .5 },
  'funk rock': { funk: .5, rock: .5 }, 'funk-rock': { funk: .5, rock: .5 },
  'funk soul': { funk: .5, soul: .5 }, 'p-funk': { funk: 1 },
  'g-funk': { funk: .35, hiphop: .65 }, 'g funk': { funk: .35, hiphop: .65 },
  // One user-requested map region, with distinct source styles retained.
  // These blend priors are provisional design choices, not measured song traits.
  'afrobeat / afrobeats': { afro: 1 }, 'afrobeat/afrobeats': { afro: 1 },
  afrobeat: { afro: .6, funk: .25, jazz: .15 },
  afrobeats: { afro: .6, pop: .25, hiphop: .15 },
  afrofunk: { afro: .5, funk: .5 }, 'afro-funk': { afro: .5, funk: .5 },
  afropop: { afro: .6, pop: .4 }, 'afro-pop': { afro: .6, pop: .4 }, 'afro pop': { afro: .6, pop: .4 }
};

export const normalizedText = value => String(value ?? '').normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g, ' ').trim();

export function normalizeGenres(weights = {}) {
  const vector = Object.fromEntries(GENRES.map(g => [g.id, 0]));
  for (const [rawTag, rawWeight] of Object.entries(weights ?? {})) {
    const weight = Number(rawWeight);
    if (!Number.isFinite(weight) || weight <= 0) continue;
    // Provider spelling variants resolve to the same style.
    const tag = normalizedText(rawTag).replace(/^afro[- ]beat(s?)$/, 'afrobeat$1');
    const mapping = Object.hasOwn(vector, tag) ? { [tag]: 1 } : aliases[tag];
    for (const [genre, share] of Object.entries(mapping ?? {})) vector[genre] += weight * share;
  }
  const sum = Object.values(vector).reduce((a, b) => a + b, 0);
  return sum ? Object.fromEntries(Object.entries(vector).map(([g, w]) => [g, w / sum])) : null;
}

export function affinitiesAt({ x, y }) {
  if (![x, y].every(Number.isFinite)) return null;
  return normalizeGenres(Object.fromEntries(GENRES.map(g => [g.id, 1 / ((x - g.x) ** 2 + (y - g.y) ** 2 + .0016) ** 2])));
}

export function positionOf(track) {
  const vector = normalizeGenres(track.genres);
  if (!vector) return null;
  return GENRES.reduce((p, g) => ({ x: p.x + g.x * vector[g.id], y: p.y + g.y * vector[g.id] }), { x: 0, y: 0 });
}

export function cosine(a, b) {
  const dot = GENRES.reduce((sum, g) => sum + (a[g.id] ?? 0) * (b[g.id] ?? 0), 0);
  const length = v => Math.hypot(...GENRES.map(g => v[g.id] ?? 0));
  return dot / (length(a) * length(b) || 1);
}

// Stable demo identity also resolves older saves without changing personal data.
export function demoRecording(track) {
  const recording = demoRecordings[track?.id];
  return recording && normalizedText(track.title) === normalizedText(recording.catalogTitle)
    && normalizedText(track.artist) === normalizedText(recording.catalogArtist) ? recording : null;
}

const recordingIds = track => ({
  ...(demoRecording(track) ? { spotify: demoRecording(track).spotifyId } : {}),
  ...track.providerIds
});

export function sameRecording(a, b) {
  if (a.id && a.id === b.id) return true;
  if (a.isrc && b.isrc) return a.isrc.toUpperCase() === b.isrc.toUpperCase();
  const aIds = recordingIds(a), bIds = recordingIds(b);
  const shared = Object.keys(aIds).filter(p => aIds[p] && bIds[p]);
  if (shared.length) return shared.some(p => aIds[p] === bIds[p]);
  // Keep live/remix/version words. A shared title alone is insufficient.
  return normalizedText(a.title) === normalizedText(b.title) && normalizedText(a.artist) === normalizedText(b.artist);
}

export function topGenres(vector, limit = 3) {
  return GENRES.map(g => ({ ...g, weight: vector?.[g.id] ?? 0 })).filter(g => g.weight > .025).sort((a, b) => b.weight - a.weight).slice(0, limit);
}

export function recommend(catalog, playlist, target, options = {}) {
  const { limit = 6, mode = 'landscape', axes = ['jazz', 'hiphop'], point } = options;
  const desired = normalizeGenres(target);
  if (mode === 'landscape' && !desired) return [];
  if (mode === 'analysis' && (!point || ![point.x, point.y].every(Number.isFinite) || axes[0] === axes[1])) return [];
  const material = desired ? GENRES.filter(g => desired[g.id] >= .22) : [];
  const results = [];
  for (const track of catalog) {
    const vector = normalizeGenres(track.genres);
    if (!vector || playlist.some(p => sameRecording(p, track))) continue;
    let score;
    let reason;
    if (mode === 'analysis') {
      const distance = Math.hypot(vector[axes[0]] - point.x, vector[axes[1]] - point.y);
      if (distance > .18) continue;
      score = 1 - distance / Math.SQRT2;
      reason = axes.map(g => `${GENRES.find(a => a.id === g).label} weight ${Math.round(vector[g] * 100)}%`).join(' · ');
    } else {
      score = cosine(desired, vector);
      // All substantial parts of a requested blend need evidence, whatever the genres.
      if (score < .82 || material.some(g => vector[g.id] < .12)) continue;
      reason = topGenres(vector).filter(g => desired[g.id] >= .08).map(g => g.label).join(' + ');
    }
    results.push({ track, score, reason, quality: score >= .94 ? 'Close tag match' : 'Nearby tag match' });
  }
  results.sort((a, b) => b.score - a.score || a.track.id.localeCompare(b.track.id, 'en'));
  return results.filter((r, i, all) => !all.slice(0, i).some(prev => sameRecording(prev.track, r.track))).slice(0, limit);
}

// Display-only displacement; ranking never reads it.
export function displayOffset(id) {
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  const angle = (hash % 360) * Math.PI / 180;
  const radius = 5 + hash % 18;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

export function clientToMap(client, rect, view) {
  const scale = Math.min(rect.width / view.width, rect.height / view.height);
  const left = rect.left + (rect.width - view.width * scale) / 2;
  const top = rect.top + (rect.height - view.height * scale) / 2;
  return { x: view.x + (client.x - left) / scale, y: view.y + (client.y - top) / scale };
}
