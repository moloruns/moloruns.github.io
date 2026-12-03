import { normalizeGenres } from '../logic/music.js';

export const needsSpotifyGenres = track => Boolean(track.providerIds?.spotify) && !normalizeGenres(track.genres);

// Artist profiles are a fallback, not evidence about the sound of a recording.
// Normalize each classified artist first so a longer tag list gets no extra vote.
export function artistGenreEstimate(track, artists, { source = 'Spotify' } = {}) {
  const weights = {}, evidence = artists.map(a => ({ id: a.id, name: a.name, tags: Array.isArray(a.genres) ? a.genres.filter(g => typeof g === 'string') : [] }));
  let classified = 0;
  for (const artist of evidence) {
    const vector = normalizeGenres(Object.fromEntries(artist.tags.map(g => [g, 1])));
    if (!vector) continue;
    classified++;
    for (const [genre, weight] of Object.entries(vector)) weights[genre] = (weights[genre] ?? 0) + weight;
  }
  const genres = normalizeGenres(weights);
  const hasTags = evidence.some(a => a.tags.length);
  return {
    ...track, genres: genres ?? {},
    genreEvidence: evidence,
    provenance: {
      kind: genres ? 'artist-estimate' : 'unknown',
      note: genres
        ? `${source} artist-based estimate from ${classified} of ${artists.length} credited artists. Recognized tags are weighted equally within each artist, then classified artists equally. This is not a track-level or audio measurement.`
        : hasTags ? `${source} returned artist tags, but none map to the supported genres.` : `${source} returned no artist genres. This song remains unmapped.`,
      reference: track.providerIds?.spotify ? `https://open.spotify.com/track/${encodeURIComponent(track.providerIds.spotify)}` : undefined,
      referenceLabel: 'Spotify recording'
    }
  };
}

// A batch has its own cache: shared artists cost one request, retries can fetch
// fresh metadata, and private tokens are never saved with the playlist.
export async function fillSpotifyGenres(tracks, read, { signal, onTrack = () => {}, onIdentity = () => {}, onProgress = () => {} } = {}) {
  const pending = tracks.filter(needsSpotifyGenres), cache = new Map();
  let processed = 0, tagged = 0, absent = 0, unsupported = 0;
  const check = () => signal?.throwIfAborted();
  for (const original of pending) {
    check();
    let track = original;
    let ids = [...new Set((track.spotifyArtists ?? []).map(a => a.id).filter(Boolean))];
    if (!ids.length) {
      // Earlier imports did not retain artist IDs. Resolve by the saved Spotify
      // recording ID; never guess from a title or artist's display name.
      const recording = await read(`https://api.spotify.com/v1/tracks/${encodeURIComponent(track.providerIds.spotify)}`, { signal });
      check();
      if (recording.id !== track.providerIds.spotify) throw new Error('Spotify returned a different recording. Genre lookup stopped.');
      const spotifyArtists = (recording.artists ?? []).map(a => ({ id: a.id, name: a.name }));
      track = { ...track, spotifyArtists };
      ids = [...new Set(spotifyArtists.map(a => a.id).filter(Boolean))];
      // Keep independently recovered identity even if the next genre endpoint
      // fails, so other sources can continue without another Spotify lookup.
      await onIdentity(track);
      check();
    }
    const artists = [];
    for (const id of ids) {
      check();
      if (!cache.has(id)) {
        const artist = await read(`https://api.spotify.com/v1/artists/${encodeURIComponent(id)}`, { signal });
        check();
        if (artist.id !== id) throw new Error('Spotify returned a different artist. Genre lookup stopped.');
        cache.set(id, artist);
      }
      artists.push(cache.get(id));
    }
    check();
    const updated = artistGenreEstimate(track, artists);
    if (normalizeGenres(updated.genres)) tagged++;
    else if (updated.genreEvidence.some(a => a.tags.length)) unsupported++;
    else absent++;
    processed++;
    await onTrack(updated);
    onProgress({ processed, tagged, absent, unsupported, total: pending.length });
  }
  return { processed, tagged, absent, unsupported, total: pending.length };
}
