import { setTimeout as delay } from 'node:timers/promises';

// Apple documents approximately 20 calls/minute. One process-wide service per
// server serializes requests, spaces them, and caches only public search data.
export function createCatalogSearch({ fetcher = fetch, intervalMs = 3100, now = Date.now, sleep = delay } = {}) {
  const cache = new Map();
  let tail = Promise.resolve(), nextRequest = 0, queued = 0;
  return async function search(artist, title, signal) {
    if (typeof artist !== 'string' || typeof title !== 'string' || !artist.trim() || !title.trim() || artist.length > 200 || title.length > 300) {
      throw Object.assign(new Error('A title and artist are required (up to 300/200 characters).'), { status: 400 });
    }
    const key = JSON.stringify([artist.trim(), title.trim()]);
    const cached = () => { const hit = cache.get(key); return hit && hit.expires > now() ? hit.results : null; };
    if (cached()) return cached();
    if (queued >= 8) throw Object.assign(new Error('Genre lookup is busy. Please retry shortly.'), { status: 429 });
    queued++;
    const job = tail.then(async () => {
      signal?.throwIfAborted();
      if (cached()) return cached();
      await sleep(Math.max(0, nextRequest - now()), undefined, { signal });
      signal?.throwIfAborted();
      nextRequest = now() + intervalMs;
      const url = new URL('https://itunes.apple.com/search');
      url.search = new URLSearchParams({ term: `${artist} ${title}`, entity: 'song', media: 'music', country: 'US', limit: '50' });
      const response = await fetcher(url, { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(12000)]) : AbortSignal.timeout(12000) });
      if (!response.ok) {
        if (response.status === 429) {
          const seconds = Number(response.headers?.get('retry-after'));
          nextRequest = now() + Math.max(60000, Number.isFinite(seconds) ? seconds * 1000 : 0);
        }
        throw new Error(`Apple catalog lookup failed (${response.status}). Try again later.`);
      }
      const body = await response.json();
      if (!Array.isArray(body.results)) throw new Error('Apple catalog returned an unexpected response.');
      const results = body.results.map(t => ({ id: t.trackId, kind: t.kind, title: t.trackName, artist: t.artistName, durationMs: t.trackTimeMillis, genre: t.primaryGenreName, url: t.trackViewUrl }));
      if (cache.size >= 500) cache.delete(cache.keys().next().value);
      cache.set(key, { results, expires: now() + 86400000 });
      return results;
    });
    tail = job.catch(() => {});
    try { return await job; } finally { queued--; }
  };
}
