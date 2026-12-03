import { normalizeGenres } from '../logic/music.js';
import { applyCatalogGenre } from '../logic/catalog-genres.js';
import { artistGenreEstimate } from './spotify-genres.js';

const newRegionTags = tags => {
  const vector = normalizeGenres(Object.fromEntries((tags ?? []).filter(t => typeof t === 'string').map(t => [t, 1])));
  return Boolean(vector?.funk || vector?.afro);
};

// Reinterpret retained source evidence locally when the map vocabulary expands.
// Preserve personal annotations and curated weights; never guess from artist names.
export function refreshGenreEvidence(track) {
  const kind = track.provenance?.kind;
  const fallback = kind === 'unknown' || kind === 'catalog-estimate' || (!kind && !normalizeGenres(track.genres));
  const spotify = (track.genreEvidence ?? []).map(a => ({ ...a, genres: a.tags }));
  if ((kind === 'artist-estimate' || fallback) && spotify.some(a => newRegionTags(a.genres))) {
    return artistGenreEstimate(track, spotify);
  }
  const stats = track.statsfmEvidence?.artists ?? [];
  const matched = stats.filter(a => a.status === 'matched');
  if ((kind === 'statsfm-artist-estimate' || fallback) && matched.some(a => newRegionTags(a.genres))) {
    // Unresolved credited artists still count in the source-coverage explanation,
    // but their candidate tags must not enter the estimate.
    const artists = stats.map(a => ({ ...a, genres: a.status === 'matched' ? a.genres : [] }));
    const estimate = artistGenreEstimate(track, artists, { source: 'stats.fm' });
    const referenceArtist = matched.find(a => normalizeGenres(Object.fromEntries((a.genres ?? []).map(g => [g, 1]))));
    return {
      ...estimate, genreEvidence: track.genreEvidence,
      statsfmEvidence: { ...track.statsfmEvidence, status: 'matched' },
      provenance: { ...estimate.provenance, kind: 'statsfm-artist-estimate',
        reference: referenceArtist?.candidates?.[0]?.statsfmId ? `https://stats.fm/artist/${referenceArtist.candidates[0].statsfmId}` : track.provenance?.reference,
        referenceLabel: 'stats.fm artist metadata' }
    };
  }
  const evidence = track.catalogEvidence;
  if (fallback && ['matched', 'unsupported'].includes(evidence?.status) && evidence.tags?.length === 1 && newRegionTags(evidence.tags)) {
    return applyCatalogGenre({ ...track, genres: {} }, { ...evidence, status: 'matched', genres: normalizeGenres({ [evidence.tags[0]]: 1 }) });
  }
  if (kind === 'provider' && newRegionTags(track.appleGenreTags)) {
    return { ...track, genres: normalizeGenres(Object.fromEntries(track.appleGenreTags.map(g => [g, 1]))) };
  }
  return track;
}
