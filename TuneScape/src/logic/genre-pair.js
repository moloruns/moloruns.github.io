import { GENRES } from './music.js';

// A two-genre request uses tag coordinates, never a landscape midpoint.
export function genrePair(first, second, firstPercent = 50) {
  if (first === second || ![first, second].every(id => GENRES.some(g => g.id === id))
      || !Number.isFinite(firstPercent) || firstPercent < 0 || firstPercent > 100) return null;
  return { mode: 'analysis', axes: [first, second], point: { x: firstPercent / 100, y: 1 - firstPercent / 100 } };
}
