import { zoomView } from './map-labels.js';
import { demoRecording } from './music.js';
export { demoRecording } from './music.js';

export function zoomAt(view, nextZoom, anchor) {
  const zoom = Math.max(1, Math.min(5, nextZoom));
  const width = 1000 / zoom, height = 700 / zoom;
  const center = {
    x: anchor.x - (anchor.x - view.x) / view.width * width + width / 2,
    y: anchor.y - (anchor.y - view.y) / view.height * height + height / 2
  };
  const bounded = zoomView(zoom, center);
  return { zoom, center: { x: bounded.x + width / 2, y: bounded.y + height / 2 } };
}

export function panView(view, dx, dy, scale) {
  const zoom = 1000 / view.width;
  const bounded = zoomView(zoom, { x: view.x + view.width / 2 - dx / scale, y: view.y + view.height / 2 - dy / scale });
  return { x: bounded.x + view.width / 2, y: bounded.y + view.height / 2 };
}

export function spotifyTrackId(track) {
  const id = track?.providerIds?.spotify;
  if (/^[a-zA-Z0-9]{22}$/.test(id ?? '')) return id;
  try {
    const url = new URL(track?.links?.spotify);
    if (url.protocol === 'https:' && url.hostname === 'open.spotify.com') {
      const match = url.pathname.match(/^\/(?:intl-[a-z]+\/)?track\/([a-zA-Z0-9]{22})\/?$/);
      if (match) return match[1];
    }
  } catch { /* A checked demo recording can still supply the playback link. */ }
  return demoRecording(track)?.spotifyId ?? null;
}
