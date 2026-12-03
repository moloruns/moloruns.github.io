import { normalizeGenres } from '../logic/music.js';
import { fillSpotifyGenres } from './spotify-genres.js';

export async function requestJSON(url, options = {}, fetcher = fetch) {
  const response = await fetcher(url, { ...options, signal: options.signal ?? AbortSignal.timeout(15000) });
  if (!response.ok) {
    const messages = { 401: 'Authorization expired. Connect again.', 403: 'This account or playlist is not eligible for access.', 429: 'The service is busy. Wait a moment and try again.' };
    throw new Error(messages[response.status] ?? `The music service could not complete this request (${response.status}).`);
  }
  return response.json();
}

export async function collectPages(start, read, { origin, prefix, itemsKey = 'items', maxPages = 100 } = {}) {
  const items = [], seen = new Set();
  let next = start;
  while (next) {
    const url = new URL(next, origin);
    if (url.origin !== origin || !url.pathname.startsWith(prefix) || url.username || url.password) return { items, warning: 'An invalid pagination link was rejected; import is incomplete.' };
    if (seen.has(url.href) || seen.size >= maxPages) return { items, warning: 'The playlist is larger than this import limit or repeated a page; import is incomplete.' };
    seen.add(url.href);
    try {
      const page = await read(url.href);
      if (!Array.isArray(page[itemsKey])) throw new Error('The service returned an unexpected playlist format.');
      items.push(...page[itemsKey]);
      next = page.next;
    } catch (error) {
      if (!items.length) throw error;
      return { items, warning: `Only part of the playlist was received. ${error.message}` };
    }
  }
  return { items, warning: '' };
}

export function normalizeSpotifyItems(items) {
  const tracks = [], issues = [];
  items.forEach((entry, i) => {
    const t = entry?.item ?? entry?.track;
    if (!t?.id || !t.name || t.type !== 'track' || entry.is_local || t.is_local || t.is_playable === false || !t.artists?.length) {
      issues.push({ row: i + 1, reason: 'Unavailable track, local file, or non-song item skipped' }); return;
    }
    tracks.push({ id: `spotify:${t.id}`, title: t.name, artist: t.artists.map(a => a.name).join(', '), spotifyArtists: t.artists.map(a => ({ id: a.id, name: a.name })), providerIds: { spotify: t.id }, isrc: t.external_ids?.isrc ?? null, durationMs: t.duration_ms ?? null, genres: {}, links: { spotify: `https://open.spotify.com/track/${encodeURIComponent(t.id)}` }, provenance: { kind: 'unknown', note: 'Spotify playlist metadata; genre data unavailable' } });
  });
  return { tracks, issues };
}

export function normalizeAppleItems(items) {
  const tracks = [], issues = [];
  items.forEach((entry, i) => {
    const a = entry?.attributes;
    if (!a?.name || !a.artistName || !['library-songs', 'songs'].includes(entry.type)) { issues.push({ row: i + 1, reason: 'Unavailable or non-song item skipped' }); return; }
    const genres = normalizeGenres(Object.fromEntries((a.genreNames ?? []).map(g => [g, 1]))) ?? {};
    tracks.push({ id: `apple:${entry.id}`, title: a.name, artist: a.artistName, providerIds: { apple: a.playParams?.catalogId ?? entry.id }, isrc: a.isrc ?? null, durationMs: a.durationInMillis ?? null, genres, appleGenreTags: (a.genreNames ?? []).filter(g => typeof g === 'string'), links: a.url?.startsWith('https://music.apple.com/') ? { apple: a.url } : {}, provenance: { kind: Object.keys(genres).length ? 'provider' : 'unknown', note: 'Apple Music genre labels, equally weighted when recognized; not measured audio features' } });
  });
  return { tracks, issues };
}

const base64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
let spotifyToken = null;
let spotifyExpiry = 0;

export async function connectSpotify(clientId) {
  if (!clientId) throw new Error('Spotify import needs a developer app. Setup instructions are in SETUP.md.');
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
  const state = base64url(crypto.getRandomValues(new Uint8Array(24)));
  const redirect = `${location.origin}${location.pathname}`;
  const challenge = base64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  sessionStorage.setItem('tunescape.spotify.pkce', JSON.stringify({ verifier, state, redirect, created: Date.now() }));
  const params = new URLSearchParams({ client_id: clientId, response_type: 'code', redirect_uri: redirect, code_challenge_method: 'S256', code_challenge: challenge, state, scope: 'playlist-read-private playlist-read-collaborative' });
  location.assign(`https://accounts.spotify.com/authorize?${params}`);
}

export async function finishSpotify(clientId) {
  const params = new URLSearchParams(location.search);
  if (!params.has('code') && !params.has('error')) return false;
  const raw = sessionStorage.getItem('tunescape.spotify.pkce');
  sessionStorage.removeItem('tunescape.spotify.pkce');
  history.replaceState(null, '', location.pathname + location.hash);
  const saved = raw ? JSON.parse(raw) : null;
  if (!saved || saved.state !== params.get('state') || Date.now() - saved.created > 600000) throw new Error('The sign-in request expired or could not be verified. Connect again.');
  if (params.has('error')) throw new Error('Spotify authorization was declined. Your local playlist is unchanged.');
  const data = await requestJSON('https://accounts.spotify.com/api/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', code: params.get('code'), redirect_uri: saved.redirect, client_id: clientId, code_verifier: saved.verifier }) });
  spotifyToken = data.access_token;
  spotifyExpiry = Date.now() + data.expires_in * 1000;
  return true;
}

async function spotifyRead(url, { signal } = {}) {
  if (!spotifyToken || Date.now() >= spotifyExpiry) throw new Error('Connect Spotify again to read your playlists.');
  return requestJSON(url, { headers: { Authorization: `Bearer ${spotifyToken}` }, signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : undefined });
}
export const spotifyConnected = () => Boolean(spotifyToken && Date.now() < spotifyExpiry);
export const spotifyGenres = (tracks, options) => fillSpotifyGenres(tracks, spotifyRead, options);
export const spotifyPlaylists = () => collectPages('/v1/me/playlists?limit=50', spotifyRead, { origin: 'https://api.spotify.com', prefix: '/v1/me/playlists' });
export async function spotifyTracks(id) {
  const page = await collectPages(`/v1/playlists/${encodeURIComponent(id)}/items?limit=50`, spotifyRead, { origin: 'https://api.spotify.com', prefix: `/v1/playlists/${encodeURIComponent(id)}/items` });
  return { ...normalizeSpotifyItems(page.items), warning: page.warning };
}

let appleToken, appleUserToken;
let musicKitLoading;
export async function connectApple(backend) {
  if (!backend) throw new Error('Apple Music import needs the Render backend and a MusicKit key. See SETUP.md.');
  const { token } = await requestJSON(`${backend}/api/apple-token`);
  if (!window.MusicKit) {
    musicKitLoading ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://js-cdn.music.apple.com/musickit/v3/musickit.js';
      const timeout = setTimeout(() => reject(new Error('Apple Music did not load. Please try again.')), 15000);
      script.onload = () => { clearTimeout(timeout); resolve(); };
      script.onerror = () => { clearTimeout(timeout); reject(new Error('Apple Music could not load. Please try again.')); };
      document.head.append(script);
    }).catch(error => { musicKitLoading = null; throw error; });
    await musicKitLoading;
  }
  await window.MusicKit.configure({ developerToken: token, app: { name: 'TuneScape', build: '0.1.0' } });
  appleUserToken = await window.MusicKit.getInstance().authorize();
  appleToken = token;
}
async function appleRead(url) {
  if (!appleToken || !appleUserToken) throw new Error('Connect Apple Music again to read your library.');
  return requestJSON(url, { headers: { Authorization: `Bearer ${appleToken}`, 'Music-User-Token': appleUserToken } });
}
export const applePlaylists = () => collectPages('/v1/me/library/playlists?limit=100', appleRead, { origin: 'https://api.music.apple.com', prefix: '/v1/me/library/playlists', itemsKey: 'data' });
export async function appleTracks(id) {
  const page = await collectPages(`/v1/me/library/playlists/${encodeURIComponent(id)}/tracks?limit=100`, appleRead, { origin: 'https://api.music.apple.com', prefix: `/v1/me/library/playlists/${encodeURIComponent(id)}/tracks`, itemsKey: 'data' });
  return { ...normalizeAppleItems(page.items), warning: page.warning };
}
