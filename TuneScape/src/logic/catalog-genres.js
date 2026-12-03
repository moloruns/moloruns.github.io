import { normalizeGenres, normalizedText } from './music.js';

const text = value => normalizedText(value).replace(/[’‘]/g, "'");
const credits = value => text(value).split(/\s*(?:,|&|\band\b)\s*/).filter(Boolean);

export function catalogTitle(value) {
  const featured = [];
  // Only move explicitly labeled guest credits. Keep live/remix/instrumental,
  // part numbers and other version words in the title used for comparison.
  const title = text(value).replace(/[([]\s*(?:feat\.?|ft\.?|featuring)\s+([^\])]+)[\])]/gi, (_, names) => {
    featured.push(...credits(names)); return '';
  }).replace(/\s+/g, ' ').trim();
  return { title, featured };
}

function identity(title, artist) {
  const parsed = catalogTitle(title), names = credits(artist);
  return { title: parsed.title, lead: names[0], credits: [...new Set([...names, ...parsed.featured])].sort().join('|') };
}

export function matchCatalogGenre(track, results) {
  const artist = track.spotifyArtists?.length ? track.spotifyArtists.map(a => a.name).join(', ') : track.artist;
  const expected = identity(track.title, artist);
  const diagnostics = { returned: results.length, titleMatches: 0, creditMatches: 0, durationRejected: 0 };
  const candidates = results.filter(item => {
    const found = identity(item.title, item.artist);
    if (item.kind !== 'song' || found.title !== expected.title) return false;
    diagnostics.titleMatches++;
    if (found.lead !== expected.lead || found.credits !== expected.credits) return false;
    diagnostics.creditMatches++;
    if (Number.isFinite(track.durationMs) && track.durationMs > 0
      && (!Number.isFinite(item.durationMs) || Math.abs(item.durationMs - track.durationMs) > 2000)) {
      diagnostics.durationRejected++; return false;
    }
    return true;
  });
  if (!candidates.length) return { status: 'no-match', tags: [], matches: [], diagnostics };
  const tags = [...new Set(candidates.map(item => item.genre).filter(tag => typeof tag === 'string' && tag.trim()))];
  // Do not pick the first release or the one whose genre happens to fit the map.
  if (tags.length !== 1 || candidates.some(item => !item.genre?.trim())) return { status: 'ambiguous', tags, matches: candidates, diagnostics };
  const genres = normalizeGenres({ [tags[0]]: 1 });
  return { status: genres ? 'matched' : 'unsupported', tags, matches: candidates, genres: genres ?? {}, diagnostics };
}

export function applyCatalogGenre(track, result) {
  if (normalizeGenres(track.genres)) return track;
  const notes = {
    matched: 'Apple catalog genre estimate from matching title and artist credits, with duration checked when available. This broad label is not an audio measurement or verified cross-service recording ID.',
    unsupported: 'Apple catalog returned a genre outside the supported map regions. The source tag is shown, but no map position is assigned.',
    ambiguous: 'Matching Apple catalog entries have missing or conflicting genre labels. No genre estimate assigned.',
    'no-match': 'No Apple catalog entry matched the title, artist credits and available duration. No genre estimate assigned.'
  };
  return {
    ...track, genres: result.genres ?? {},
    catalogEvidence: { source: 'Apple iTunes catalog (US)', status: result.status, tags: result.tags, matches: result.matches, diagnostics: result.diagnostics },
    provenance: {
      kind: result.status === 'matched' ? 'catalog-estimate' : 'unknown', note: notes[result.status],
      reference: result.matches[0]?.url, referenceLabel: 'Apple catalog candidate'
    }
  };
}
