import { normalizeGenres } from '../logic/music.js';
import { matchCatalogGenre, applyCatalogGenre } from '../logic/catalog-genres.js';

export async function fillCatalogGenres(tracks, backend, { signal, onTrack = () => {}, onProgress = () => {}, fetcher = fetch } = {}) {
  const pending = tracks.filter(t => !normalizeGenres(t.genres));
  const counts = { processed: 0, tagged: 0, unsupported: 0, ambiguous: 0, missing: 0, total: pending.length };
  for (const track of pending) {
    signal?.throwIfAborted();
    const artist = track.spotifyArtists?.[0]?.name || track.artist;
    const query = new URLSearchParams({ artist, title: track.title });
    const response = await fetcher(`${backend}/api/genre-search?${query}`, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000) });
    if (response.status === 404) throw new Error('The genre service is not running yet. Restart the local TuneScape server, then retry.');
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || `Catalog lookup failed (${response.status}).`);
    }
    const { results } = await response.json();
    if (!Array.isArray(results)) throw new Error('Genre service returned an unexpected response.');
    signal?.throwIfAborted();
    const result = matchCatalogGenre(track, results);
    await onTrack(applyCatalogGenre(track, result));
    counts.processed++;
    if (result.status === 'matched') counts.tagged++;
    else if (result.status === 'unsupported') counts.unsupported++;
    else if (result.status === 'ambiguous') counts.ambiguous++;
    else counts.missing++;
    onProgress({ ...counts });
  }
  return counts;
}
