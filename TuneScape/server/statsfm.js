import { setTimeout as delay } from 'node:timers/promises';

export const validSpotifyArtistId = id => typeof id === 'string' && /^[A-Za-z0-9]{22}$/.test(id);

// Only public catalog IDs go to stats.fm. No Spotify token or account is used.
export function createStatsfmArtists({ fetcher = fetch, intervalMs = 1100, now = Date.now, sleep = delay } = {}) {
  const cache = new Map();
  let tail = Promise.resolve(), nextRequest = 0, queued = 0;
  return async function lookup(ids, signal) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 50 || !ids.every(validSpotifyArtistId)) {
      throw Object.assign(new Error('Provide 1–50 valid Spotify artist IDs.'), { status: 400 });
    }
    ids = [...new Set(ids)];
    if (queued >= 8) throw Object.assign(new Error('Artist lookup is busy. Please retry shortly.'), { status: 429 });
    queued++;
    const job = tail.then(async () => {
      signal?.throwIfAborted();
      const resolved = new Map(ids.filter(id => cache.has(id) && cache.get(id).expires > now()).map(id => [id, cache.get(id).value]));
      const missing = ids.filter(id => !resolved.has(id));
      if (missing.length) {
        await sleep(Math.max(0, nextRequest - now()), undefined, { signal });
        signal?.throwIfAborted();
        nextRequest = now() + intervalMs;
        const url = new URL('https://api.stats.fm/api/v1/artists/list/SPOTIFY');
        url.search = new URLSearchParams({ ids: missing.join(',') });
        const response = await fetcher(url, {
          headers: { 'User-Agent': 'TuneScape/0.1 (public artist metadata)' },
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000)
        });
        if (!response.ok) {
          if (response.status === 429) nextRequest = now() + 60000;
          throw new Error(`stats.fm artist lookup failed (${response.status}). Try again later.`);
        }
        const body = await response.json();
        signal?.throwIfAborted();
        if (!Array.isArray(body.items)) throw new Error('stats.fm returned an unexpected artist response.');
        for (const id of missing) {
          const matches = body.items.filter(a => Array.isArray(a.externalIds?.spotify) && a.externalIds.spotify.includes(id));
          const candidates = matches.map(a => ({
            statsfmId: a.id, name: a.name,
            tags: Array.isArray(a.genres) ? a.genres.filter(g => typeof g === 'string' && g.trim()) : []
          }));
          const artist = candidates.length === 1 && Number.isSafeInteger(candidates[0].statsfmId) && candidates[0].statsfmId > 0 ? candidates[0] : null;
          const value = { id, status: artist ? 'matched' : candidates.length ? 'ambiguous' : 'missing', candidates };
          resolved.set(id, value);
          if (cache.size >= 500) cache.delete(cache.keys().next().value);
          cache.set(id, { value, expires: now() + 3600000 });
        }
      }
      return ids.map(id => resolved.get(id));
    });
    tail = job.catch(() => {});
    try { return await job; } finally { queued--; }
  };
}
