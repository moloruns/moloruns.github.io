import { refreshGenreEvidence } from './services/genre-refresh.js';
import { refreshDemoAnnotation } from './services/demo-refresh.js';

const KEY = 'tunescape.playlist.v1';
export function loadPlaylist(fallback, storage) {
  try {
    const raw = (storage ?? globalThis.localStorage).getItem(KEY);
    if (raw === null) return { tracks: [...fallback], warning: '' };
    const saved = JSON.parse(raw);
    if (saved.version !== 1 || !Array.isArray(saved.tracks) || !saved.tracks.every(t => typeof t.id === 'string' && typeof t.title === 'string' && typeof t.artist === 'string')) throw new Error();
    return { tracks: saved.tracks.map(t => refreshGenreEvidence(refreshDemoAnnotation(t))), warning: '' };
  } catch { return { tracks: [...fallback], warning: 'Saved playlist could not be read. The sample is loaded; your existing storage has not been overwritten.' }; }
}
export function savePlaylist(tracks, storage) {
  try { (storage ?? globalThis.localStorage).setItem(KEY, JSON.stringify({ version: 1, tracks })); return ''; }
  catch { return 'Your changes are available in this tab, but could not be saved. Export your playlist CSV and song tags to keep copies.'; }
}
