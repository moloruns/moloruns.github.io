// Fine style labels stay separate from the broad map weights. In particular,
// a jazz/hip-hop weight mixture is not evidence of the label "jazz rap".
export function canonicalStyle(value) {
  if (typeof value !== 'string') return '';
  const text = value.normalize('NFKC').toLocaleLowerCase('en')
    .replace(/[‐‑‒–—−-]/g, ' ').replace(/\bhip\s*hop\b/g, 'hip hop')
    .replace(/\br\s*(?:&|and)\s*b\b|\brnb\b/g, 'r&b').replace(/\s+/g, ' ').trim();
  const spellings = { 'jazz hop': 'jazz rap', 'drum & bass': 'drum and bass', dnb: 'drum and bass', 'afro beat': 'afrobeat', 'afro beats': 'afrobeats' };
  return Object.hasOwn(spellings, text) ? spellings[text] : text;
}

// Afrobeat and Afrobeats remain distinct styles within their shared region.
const broadLabels = new Set(['jazz', 'hip hop', 'hip hop/rap', 'rap', 'soul', 'r&b', 'r&b/soul', 'soul / r&b', 'pop', 'rock', 'electronic', 'folk', 'classical', 'funk', 'afro', 'afrobeat / afrobeats', 'afrobeat/afrobeats', 'alternative', 'music', 'worldwide']);
const clean = tags => [...new Set((Array.isArray(tags) ? tags : []).map(canonicalStyle).filter(Boolean))];
export const hasSongStyles = track => Array.isArray(track.songStyles?.tags);

export function styleEvidence(track) {
  const result = [];
  const append = (tags, scope, source, artist = '') => {
    for (const tag of clean(tags)) {
      if (!broadLabels.has(tag)) result.push({ tag, scope, source, artist });
    }
  };
  for (const artist of track.statsfmEvidence?.artists ?? []) {
    if (artist.status === 'matched') append(artist.genres, 'artist', 'stats.fm', artist.name);
  }
  for (const artist of track.genreEvidence ?? []) append(artist.tags, 'artist', 'Spotify', artist.name);
  if (['matched', 'unsupported'].includes(track.catalogEvidence?.status)) append(track.catalogEvidence.tags, 'catalog', 'Apple catalog');
  // Apple Music imports retain the provider's track genre names here.
  append(track.appleGenreTags, 'catalog', 'Apple Music');
  return result;
}

export function effectiveStyles(track, { includeArtists = true } = {}) {
  if (hasSongStyles(track)) return clean(track.songStyles.tags).map(tag => ({ tag, scope: 'song', source: 'Your song tags', artist: '' }));
  return styleEvidence(track).filter(e => includeArtists || e.scope !== 'artist');
}

export function matchesStyles(track, selected = [], options = {}) {
  const available = new Set(effectiveStyles(track, options).map(e => e.tag));
  return clean(selected).every(tag => available.has(tag));
}

export function styleFacets(tracks, options = {}) {
  const counts = new Map();
  for (const track of tracks) {
    for (const tag of new Set(effectiveStyles(track, options).map(e => e.tag))) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => a.tag.localeCompare(b.tag, 'en'));
}

export function setSongStyles(track, text, updatedAt = new Date().toISOString()) {
  const tags = clean(String(text).split(/[,;\n]/));
  if (tags.length > 20 || tags.some(tag => tag.length > 80)) throw new Error('Use up to 20 tags, with at most 80 characters each.');
  // Empty is intentional: suppress source suggestions until the user resets.
  return { ...track, songStyles: { tags, source: 'user', updatedAt } };
}

export function resetSongStyles(track) {
  const { songStyles, ...rest } = track;
  return rest;
}
