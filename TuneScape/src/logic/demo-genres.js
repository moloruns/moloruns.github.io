import { GENRES } from './music.js';

const valid = new Set(GENRES.map(g => g.id));
export const DEMO_REVISION = 'primary-supported-v1';

// A coarse map convention, not a measured musical percentage. The same rule
// applies to every demo: primary only, or 60% primary / 40% supported influences.
export function demoAnnotation(primaryGenre, evidence, spotifyId) {
  if (!valid.has(primaryGenre)) throw new Error('Unknown primary demo genre');
  const supported = evidence?.note && /^https:\/\//.test(evidence.reference ?? '');
  const secondaryGenres = supported
    ? [...new Set(evidence.secondary ?? [])].filter(g => valid.has(g) && g !== primaryGenre) : [];
  const genres = secondaryGenres.length
    ? { [primaryGenre]: .6, ...Object.fromEntries(secondaryGenres.map(g => [g, .4 / secondaryGenres.length])) }
    : { [primaryGenre]: 1 };
  return {
    primaryGenre, secondaryGenres, genres,
    provenance: {
      kind: 'curated', revision: DEMO_REVISION, date: '2026-12-02',
      note: secondaryGenres.length
        ? 'Curated genre blend. Map convention: 60% primary, 40% shared influences; these are not measured song percentages. Listening review pending.'
        : 'Curated primary genre; no secondary blend assigned. This is a map category, not a claim of musical purity. Listening review pending.',
      reference: supported ? evidence.reference : `https://open.spotify.com/track/${spotifyId}`,
      referenceLabel: supported ? 'Song genre reference (map weights are a convention)' : 'Spotify recording (identity only; genre is curated)',
      ...(supported ? { genreRationale: evidence.note } : {})
    }
  };
}
