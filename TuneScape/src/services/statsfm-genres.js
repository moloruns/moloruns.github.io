import { normalizeGenres } from '../logic/music.js';
import { artistGenreEstimate, needsSpotifyGenres } from './spotify-genres.js';

export async function fillStatsfmGenres(tracks, backend, { signal, onTrack = () => {}, onProgress = () => {}, fetcher = fetch } = {}) {
  const pending = tracks.filter(needsSpotifyGenres), cache = new Map();
  const counts = { total: pending.length, processed: 0, tagged: 0, unsupported: 0, absent: 0, ambiguous: 0, missingIds: 0 };
  for (const track of pending) {
    signal?.throwIfAborted();
    const supplied = track.spotifyArtists ?? [];
    const credits = supplied.every(a => typeof a.id === 'string' && /^[A-Za-z0-9]{22}$/.test(a.id))
      ? [...new Map(supplied.map(a => [a.id, a])).values()] : [];
    const missing = credits.map(a => a.id).filter(id => !cache.has(id));
    if (missing.length) {
      const query = new URLSearchParams({ ids: missing.join(',') });
      const response = await fetcher(`${backend}/api/statsfm-artists?${query}`, {
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000)
      });
      if (response.status === 404) throw new Error('Restart the local TuneScape server to enable stats.fm genre lookup.');
      if (!response.ok) throw new Error(`stats.fm genre service failed (${response.status}). Try again later.`);
      const body = await response.json();
      signal?.throwIfAborted();
      if (!Array.isArray(body.artists) || body.artists.length !== missing.length
        || new Set(body.artists.map(a => a.id)).size !== missing.length
        || body.artists.some(a => !missing.includes(a.id) || !['matched', 'missing', 'ambiguous'].includes(a.status) || !Array.isArray(a.candidates)
          || (a.status === 'matched' && (a.candidates.length !== 1 || !Number.isSafeInteger(a.candidates[0].statsfmId) || !Array.isArray(a.candidates[0].tags))))) {
        throw new Error('Genre service returned unexpected artist identities.');
      }
      body.artists.forEach(a => cache.set(a.id, a));
    }
    const artists = credits.map(credit => {
      const record = cache.get(credit.id), found = record.status === 'matched' ? record.candidates[0] : null;
      return { id: credit.id, name: found?.name || credit.name || credit.id, genres: found?.tags ?? [], status: record.status, candidates: record.candidates };
    });
    const estimated = artistGenreEstimate(track, artists, { source: 'stats.fm' });
    const tags = artists.some(a => a.genres.length), genres = normalizeGenres(estimated.genres);
    const status = genres ? 'matched' : !credits.length ? 'missing-ids' : artists.some(a => a.status === 'ambiguous') ? 'ambiguous' : tags ? 'unsupported' : 'absent';
    const referenceArtist = artists.find(a => a.status === 'matched' && normalizeGenres(Object.fromEntries(a.genres.map(g => [g, 1]))));
    const updated = {
      ...estimated, genreEvidence: track.genreEvidence,
      statsfmEvidence: { source: 'stats.fm public artist catalog', status, artists },
      provenance: {
        ...estimated.provenance, kind: genres ? 'statsfm-artist-estimate' : 'unknown',
        note: !credits.length ? 'Saved Spotify artist IDs are missing. Reconnect Spotify and retry to recover them.'
          : status === 'ambiguous' ? 'stats.fm returned ambiguous artist identities. No usable genre estimate was assigned.' : estimated.provenance.note,
        reference: referenceArtist ? `https://stats.fm/artist/${referenceArtist.candidates[0].statsfmId}` : undefined,
        referenceLabel: 'stats.fm artist metadata'
      }
    };
    signal?.throwIfAborted();
    await onTrack(updated);
    counts.processed++;
    counts[({ matched: 'tagged', 'missing-ids': 'missingIds' })[status] ?? status]++;
    onProgress({ ...counts });
  }
  return counts;
}
