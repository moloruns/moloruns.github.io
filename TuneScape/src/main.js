import { zoomAt, panView, spotifyTrackId, demoRecording } from './logic/navigation.js';
import { genrePair } from './logic/genre-pair.js';
import { catalog, samplePlaylist } from '../data/catalog.js';
import { GENRES, affinitiesAt, normalizeGenres, positionOf, topGenres, recommend, displayOffset, sameRecording, clientToMap } from './logic/music.js';
import { resolveRows, enrichImportedTracks, exportCSV } from './logic/import.js';
import { loadPlaylist, savePlaylist } from './storage.js';
import { config } from '../config.js';
import { resolvePublicConfig } from './services/config.js';
import * as providers from './services/providers.js';
import { needsSpotifyGenres } from './services/spotify-genres.js';
import { fillCatalogGenres } from './services/catalog-genres.js';
import { fillStatsfmGenres } from './services/statsfm-genres.js';
import { canonicalStyle, hasSongStyles, styleEvidence, effectiveStyles, matchesStyles, styleFacets, setSongStyles, resetSongStyles } from './logic/styles.js';
import { buildLandscape, landscapeContours } from './logic/landscape.js';
import { STYLE_LABEL_ZOOM, styleRegions, styleRegionContours, placeStyleLabels, zoomView } from './logic/map-labels.js';

const $ = selector => document.querySelector(selector);
const svg = $('#music-map');
const initial = loadPlaylist(samplePlaylist);
let playlist = initial.tracks;
let mode = 'landscape';
let point = { x: .355, y: .195 };
let landscapePoint = { ...point };
let analysisPoint = { x: .5, y: .5 };
let axes = ['jazz', 'hiphop'];
let selectedId = null;
let zoom = 1;
let zoomCenter = { x: 500, y: 350 };
let results = [];
let selectedStyles = [];
let includeArtistStyles = true;
let editingStyleId = null;
let useSubgenreLayout = true;
let landscapeCache = null;
let contourCache = null;
let backend = config.backendUrl.replace(/\/$/, '') || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.hostname.endsWith('.onrender.com') ? location.origin : '');
let publicConfig = resolvePublicConfig(config);
let providerRequest = 0;
let providerImporting = 0;
let genreJob = null;
let ratings = [];
try { const value = JSON.parse(localStorage.getItem('tunescape.ratings.v1') || '[]'); if (Array.isArray(value)) ratings = value; } catch { /* Ratings are optional; playlist recovery is separate. */ }

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeURL = value => { try { const u = new URL(value); return u.protocol === 'https:' ? u.href : ''; } catch { return ''; } };
const genreLabel = id => GENRES.find(g => g.id === id).label;
const lookup = id => playlist.find(t => t.id === id) ?? catalog.find(t => t.id === id);
const announce = message => { $('#notice').textContent = message; $('#notice').hidden = !message; };
const styleOptions = () => ({ includeArtists: includeArtistStyles });
const matchesStyleFilter = track => matchesStyles(track, selectedStyles, styleOptions());

function renderStyleFilters() {
  const options = styleFacets(playlist, styleOptions()).filter(({ tag }) => !selectedStyles.includes(tag));
  $('#style-filter').innerHTML = '<option value="">Add a style filter…</option>' + options.map(({ tag, count }) => `<option value="${escapeHTML(tag)}">${escapeHTML(tag)} (${count})</option>`).join('');
  $('#active-styles').innerHTML = selectedStyles.map(tag => `<button data-remove-style="${escapeHTML(tag)}" aria-label="Remove ${escapeHTML(tag)} filter">${escapeHTML(tag)} ×</button>`).join('');
  $('#clear-styles').hidden = !selectedStyles.length;
  const matched = playlist.filter(matchesStyleFilter), unmapped = matched.filter(t => !normalizeGenres(t.genres));
  $('#style-filter-status').textContent = selectedStyles.length
    ? `${matched.length} collection songs match all selected styles${unmapped.length ? `; ${unmapped.length} have no broad map position` : ''}.`
    : `${styleFacets(playlist, styleOptions()).length} styles available from your collection. Select multiple to require all of them.`;
}

function styleChips(track) {
  const evidence = effectiveStyles(track, styleOptions()), grouped = new Map();
  for (const item of evidence) {
    if (!grouped.has(item.tag)) grouped.set(item.tag, []);
    grouped.get(item.tag).push(`${item.source}${item.scope === 'artist' ? ` artist estimate: ${item.artist}` : ''}`);
  }
  const label = hasSongStyles(track) ? 'Your song tags' : evidence.some(e => e.scope === 'artist') ? 'Styles · includes artist estimates' : 'Catalog styles';
  if (!grouped.size) return hasSongStyles(track) ? '<p class="subtle">Your song tags: none. Source suggestions are overridden.</p>' : '';
  return `<div class="song-styles"><span class="subtle">${label}</span><div class="style-chips">${[...grouped].map(([tag, sources]) => `<button data-focus-style="${escapeHTML(tag)}" title="${escapeHTML([...new Set(sources)].join(' · '))}">${escapeHTML(tag)}</button>`).join('')}</div></div>`;
}

function applyStyleFilter() {
  render();
  if (selectedStyles.length) showTab('playlist');
}
function persist() { landscapeCache = null; contourCache = null; const warning = savePlaylist(playlist); if (warning) announce(warning); }
function landscape() {
  const key = `${includeArtistStyles}:${useSubgenreLayout}`;
  if (landscapeCache?.key !== key) {
    landscapeCache = { key, ...buildLandscape(playlist, { ...styleOptions(), enabled: useSubgenreLayout }) };
    contourCache = null;
  }
  return landscapeCache;
}
function contours() {
  const model = landscape(), key = JSON.stringify(selectedStyles);
  if (contourCache?.key !== key) {
    const visible = playlist.filter(matchesStyleFilter);
    contourCache = { key, paths: landscapeContours(visible, model.placements), regions: styleRegions(visible, model.placements, styleOptions()) };
  }
  return contourCache.paths;
}
function viewBox() { return zoomView(zoom, zoomCenter); }
function worldPoint(p) { return mode === 'landscape' ? { x: p.x * 1000, y: p.y * 700 } : { x: 110 + p.x * 800, y: 630 - p.y * 560 }; }
function trackPoint(track) {
  const v = normalizeGenres(track.genres);
  if (!v) return null;
  if (mode === 'analysis') return worldPoint({ x: v[axes[0]], y: v[axes[1]] });
  const p = worldPoint(landscape().placements.get(track.id)?.position ?? positionOf(track));
  const offset = displayOffset(track.id);
  // At most 3.3 px for overlap visibility; it is excluded from profile distance
  // and contours. The old 5–22 px scatter overwhelmed small style differences.
  return { x: p.x + offset.x * .15, y: p.y + offset.y * .15 };
}

function genreLabelLines(genre) {
  const parts = genre.label.split(' / ');
  return svg.clientWidth < 600 && genre.label.length > 16 && parts.length === 2 ? [`${parts[0]} / `, parts[1]] : [genre.label];
}

function zoomDetails(view) {
  if (mode !== 'landscape' || zoom < STYLE_LABEL_ZOOM) return { paths: '', labels: '', count: 0 };
  contours();
  const { width, height } = svg.getBoundingClientRect(), scale = Math.min(width / view.width, height / view.height);
  const obstacles = GENRES.map(g => {
    const lines = genreLabelLines(g), length = Math.max(...lines.map(l => l.length));
    return { x: (g.x * 1000 - view.x) * scale - length * 5 - 8, y: (g.y * 700 - 47 - view.y) * scale - 20 - (lines.length - 1) * 16, width: length * 10 + 16, height: 26 + (lines.length - 1) * 16 };
  });
  for (const track of playlist.filter(matchesStyleFilter)) {
    const p = trackPoint(track);
    if (p) obstacles.push({ x: (p.x - view.x) * scale - 10, y: (p.y - view.y) * scale - 10, width: 20, height: 20 });
  }
  const labels = placeStyleLabels(contourCache.regions, { view, width, height, zoom, obstacles, selected: selectedStyles, placements: landscape().placements });
  let paths = '', names = '';
  for (const label of labels) {
    const color = GENRES.find(g => g.id === label.genre).color;
    const pathsForLabel = label.paths ?? styleRegionContours(label, landscape().placements);
    paths += pathsForLabel.map(path => `<path class="subgenre-contour" data-style="${escapeHTML(label.tag)}" d="${path}" fill="none" stroke="${color}" stroke-opacity=".65" stroke-dasharray="3 4" vector-effect="non-scaling-stroke" pointer-events="none"/>`).join('');
    const x = view.x + label.box.x / scale, y = view.y + label.box.y / scale;
    const description = `${label.tag}: ${label.count} ${label.count === 1 ? 'song' : 'songs'} in this region within the current view${label.artistCount ? `; ${label.artistCount} from artist estimates` : '; song annotations or catalog labels'}. Filter collection by this style.`;
    names += `<g class="subgenre-label" role="button" tabindex="0" data-map-style="${escapeHTML(label.tag)}" aria-label="${escapeHTML(description)}" transform="translate(${x},${y}) scale(${1 / scale})"><title>${escapeHTML(description)}</title><rect width="${label.box.width}" height="20" fill="transparent"/><text x="${label.box.width / 2}" y="14" text-anchor="middle" fill="${color}" font-size="10" stroke="#131e21" stroke-width="3" paint-order="stroke" textLength="${Math.min(label.box.width - 8, label.label.length * 5.3)}" lengthAdjust="spacingAndGlyphs">${escapeHTML(label.label)}</text></g>`;
  }
  return { paths, labels: names, count: labels.length };
}

function renderMap() {
  const view = viewBox();
  svg.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
  const detail = zoomDetails(view);
  const screenScale = Math.min(svg.clientWidth / view.width, svg.clientHeight / view.height) || 1;
  const layers = ['<title id="map-title">Interactive music map</title><desc id="map-desc">Explore by clicking a location, selecting a song, or using the sidebar location controls. Scroll or pinch to zoom; drag empty space to pan.</desc>'];
  layers.push('<defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M 40 0 L 0 0 0 40" fill="none" stroke="#839799" stroke-opacity=".07" stroke-width="1"/></pattern>');
  GENRES.forEach(g => layers.push(`<radialGradient id="glow-${g.id}"><stop stop-color="${g.color}" stop-opacity=".11"/><stop offset="1" stop-color="${g.color}" stop-opacity="0"/></radialGradient>`));
  layers.push('</defs><rect width="1000" height="700" fill="#131e21"/><rect width="1000" height="700" fill="url(#grid)"/>');
  if (mode === 'landscape') {
    for (const contour of contours()) {
      const genre = GENRES.find(g => g.id === contour.genre);
      layers.push(`<path class="density-contour" data-genre="${genre.id}" data-level="${contour.level}" d="${contour.path}" fill="none" stroke="${genre.color}" stroke-opacity="${.14 + contour.level * .3}" stroke-width="${.8 + contour.level}" pointer-events="none"/>`);
    }
    GENRES.forEach(g => {
      const x = g.x * 1000, y = g.y * 700;
      layers.push(`<ellipse cx="${x}" cy="${y}" rx="240" ry="175" fill="url(#glow-${g.id})"/>`);
      layers.push(`<circle cx="${x}" cy="${y}" r="3" fill="${g.color}" fill-opacity=".6" pointer-events="none"/>`);
      const lines = genreLabelLines(g);
      layers.push(`<text x="${x}" y="${y - 47}" text-anchor="middle" fill="${g.color}" class="genre-label" style="font-size:${14 / screenScale}px;opacity:.75">${lines.map((line, i) => `<tspan x="${x}" y="${y - 47 - (lines.length - 1 - i) * 16 / screenScale}">${escapeHTML(line)}</tspan>`).join('')}</text>`);
    });
    layers.push(detail.paths);
  } else {
    for (let value = 0; value <= 100; value += 20) {
      const x = 110 + value * 8, y = 630 - value * 5.6;
      layers.push(`<path d="M${x} 70V630 M110 ${y}H910" fill="none" stroke="#536969" stroke-opacity=".4"/><text class="axis-tick" x="${x}" y="665" text-anchor="middle" fill="#a9b7b8" font-size="16">${value}%</text><text class="axis-tick" x="98" y="${y + 5}" text-anchor="end" fill="#a9b7b8" font-size="16">${value}%</text>`);
    }
    layers.push(`<text class="axis-title" x="500" y="695" text-anchor="middle" fill="#c5f598" font-size="19">${escapeHTML(genreLabel(axes[0]))} · relative tag weight</text><text class="axis-title" x="110" y="40" fill="#c5f598" font-size="19">${escapeHTML(genreLabel(axes[1]))} · relative tag weight</text>`);
  }
  const all = [...catalog.filter(t => !playlist.some(p => sameRecording(p, t))), ...playlist];
  all.forEach(track => {
    if (!matchesStyleFilter(track)) return;
    const p = trackPoint(track);
    if (!p) return;
    const saved = playlist.some(t => t.id === track.id);
    const color = topGenres(normalizeGenres(track.genres), 1)[0].color;
    const selected = track.id === selectedId;
    const placement = saved ? landscape().placements.get(track.id) : null;
    const finePosition = useSubgenreLayout && placement?.reason === 'styles';
    const label = `${track.title} — ${track.artist}${saved ? ', in your playlist' : ''}${mode === 'landscape' ? finePosition ? ', subgenre placement' : ', broad genres only' : ''}`;
    layers.push(`<g class="track-marker" data-placement="${mode === 'analysis' ? 'axes' : finePosition ? 'styles' : 'broad'}" role="button" tabindex="0" aria-label="${escapeHTML(label)}" data-track="${escapeHTML(track.id)}" transform="translate(${p.x},${p.y}) scale(${1 / screenScale})"><title>${escapeHTML(label)}</title><circle class="marker-hit" r="14"/>${selected ? '<circle r="14" fill="none" stroke="#fff" stroke-width="1.5"/>' : ''}<circle class="marker-core" r="${saved ? 6 : 3.5}" fill="${saved ? color : '#172326'}" stroke="${color}" stroke-width="${saved ? 2 : 1}" stroke-dasharray="${mode === 'landscape' && saved && !finePosition ? '2 2' : 'none'}" opacity="${saved ? 1 : .6}"/><g class="song-tooltip"><rect x="-100" y="-49" width="200" height="29" rx="5" fill="#0b1214" stroke="#52645d"/><text x="0" y="-29" text-anchor="middle" fill="#f1f1e9" font-size="11">${escapeHTML(track.title.length > 23 ? `${track.title.slice(0, 21)}…` : track.title)}</text></g></g>`);
  });
  const cursor = worldPoint(point);
  // Keep its position in map coordinates, but shrink its screen footprint on zoom.
  const cursorScale = 1 / (screenScale * Math.sqrt(zoom));
  layers.push(`<g class="map-cursor" pointer-events="none" transform="translate(${cursor.x},${cursor.y}) scale(${cursorScale})"><circle r="22" fill="#c5f598" fill-opacity=".08" stroke="#c5f598" stroke-dasharray="3 5"/><circle r="4" fill="#c5f598"/><path d="M-31 0h12M19 0h12M0-31v12M0 19v12" stroke="#c5f598"/></g>`);
  layers.push(detail.labels);
  svg.innerHTML = layers.join('');
  const unmapped = playlist.filter(t => !normalizeGenres(t.genres)).length;
  $('#map-count').textContent = selectedStyles.length
    ? `${playlist.filter(t => matchesStyleFilter(t) && normalizeGenres(t.genres)).length} matching playlist songs mapped`
    : `${playlist.length - unmapped} playlist songs mapped${unmapped ? ` · ${unmapped} without genre data` : ''}`;
  $('#subgenre-placement').disabled = mode !== 'landscape';
  $('#terrain-status').textContent = mode === 'analysis'
    ? 'Axes show broad genre weights. Subgenre placement and terrain apply in Landscape.'
    : useSubgenreLayout
      ? `${landscape().positionedCount} songs have a relative subgenre position. Contours show visible collection concentrations; filters keep positions fixed.`
      : 'Broad genre placement. Contours show visible collection concentrations.';
  $('#map-help').textContent = mode === 'analysis'
    ? 'Coordinates are relative genre weights. Recommendations use only the displayed axes.'
    : zoom >= STYLE_LABEL_ZOOM
      ? `${detail.count} subgenre labels shown. Select a label to filter; ≈ includes artist estimates. Dashed outlines follow tagged groups. Select a song or location to explore another region.`
      : playlist.some(t => normalizeGenres(t.genres) && effectiveStyles(t, styleOptions()).length)
      ? 'Scroll or pinch to zoom; drag empty space to pan. Zoom in to reveal subgenre names and outlines. Use Reset to see the whole map. Map clicks still request broad-genre discoveries.'
      : 'No eligible subgenre tags in this collection yet. Import tagged songs or use Edit song styles in your collection. The map still supports broad-genre discovery.';
}

function listeningLinks(track, adjacentControl = '') {
  const query = encodeURIComponent(`${track.artist} ${track.title}`);
  const id = spotifyTrackId(track);
  const spotify = id ? `https://open.spotify.com/track/${id}` : safeURL(track.links?.spotify);
  return `${id ? `<button data-play="${escapeHTML(track.id)}" aria-label="Listen to ${escapeHTML(track.title)}">▶ Listen</button>` : ''}${adjacentControl}<a href="${escapeHTML(spotify || `https://open.spotify.com/search/${query}`)}" target="_blank" rel="noopener noreferrer">Spotify${spotify ? '' : ' search'}</a>`;
}
function songHeader(track, index) {
  return `<div class="song-header"><div class="album-tile" aria-hidden="true"><span>${String(index + 1).padStart(2, '0')}</span></div><div><button class="song-title" data-select="${escapeHTML(track.id)}">${escapeHTML(track.title)}</button><p class="song-artist">${escapeHTML(track.artist)}</p>${track.kind === 'composition' ? `<p class="subtle">Composition${demoRecording(track) ? ' · demo recording available' : ' · choose a recording in Spotify'}</p>` : ''}</div></div>`;
}
function ratingKey(trackId) { return JSON.stringify({ trackId, mode, point, axes: mode === 'analysis' ? axes : null }); }
function renderRecommendations() {
  $('#pair-from-map').hidden = mode !== 'landscape';
  if (selectedStyles.length) {
    results = [];
    $('#discovery-heading').textContent = selectedStyles.join(' + ');
    $('#blend-labels').innerHTML = '';
    $('#discovery-context').textContent = 'Style filters explore your collection. The demo discovery catalog currently has broad genre weights only.';
    $('#recommendations').innerHTML = '<div class="empty"><p>There is no subgenre evidence for new discoveries yet.</p><button data-show-collection="true">View collection matches</button><button data-clear-styles="true">Clear styles to discover by broad genre</button></div>';
    return;
  }
  const target = affinitiesAt(point);
  results = recommend(catalog, playlist, target, { mode, point, axes });
  const strongest = topGenres(target, 2);
  $('#discovery-heading').textContent = mode === 'landscape' ? strongest.map(g => g.label).join(' meets ') : `${genreLabel(axes[0])} × ${genreLabel(axes[1])}`;
  $('#blend-labels').innerHTML = mode === 'landscape' ? topGenres(target, 3).map(g => `<span class="chip" style="color:${g.color}">${escapeHTML(g.label)} ${Math.round(g.weight * 100)}%</span>`).join('') : axes.map((g, i) => `<span class="chip">${escapeHTML(genreLabel(g))} ${Math.round((i ? point.y : point.x) * 100)}%</span>`).join('');
  $('#discovery-context').textContent = `${results.length} ${results.length === 1 ? 'discovery' : 'discoveries'} outside your playlist. Demo genre weights are provisional, AI-curated tags. ${mode === 'landscape' ? 'Relative genre affinities, not probabilities.' : 'Matches use these two axes; other genres can differ.'}`;
  $('#recommendations').innerHTML = results.length ? results.map(({ track, reason, quality }, i) => {
    const rating = ratings.find(r => r.key === ratingKey(track.id));
    return `<article class="song-card">${songHeader(track, i)}<p class="song-reason">${escapeHTML(reason)}<br><span class="subtle">${quality} · provisional demo tags</span></p><div class="song-actions">${listeningLinks(track)}<button class="add-song" data-add="${track.id}" aria-label="Add ${escapeHTML(track.title)} to your TuneScape playlist">+ Add</button></div><div class="rating"><span>Fits here?</span><button data-rate="${track.id}" data-value="1" aria-pressed="${rating?.value === 1}">Yes</button><button data-rate="${track.id}" data-value="0" aria-pressed="${rating?.value === 0}">No</button></div></article>`;
  }).join('') : '<div class="empty"><strong>No close matches here yet.</strong><p>This catalog does not have enough evidence for this mixture. Try another location or a genre blend below. Your saved songs are excluded from discoveries.</p><button data-blend="jazz,hiphop">Try Jazz + hip-hop</button><button data-blend="rock,electronic">Try Rock + electronic</button></div>';
}
function renderPlaylist() {
  $('#playlist-count').textContent = playlist.length;
  $('#clear-playlist').disabled = !playlist.length;
  const query = $('#playlist-search').value.toLowerCase();
  const filtered = playlist.filter(t => matchesStyleFilter(t) && `${t.title} ${t.artist}`.toLowerCase().includes(query));
  $('#playlist-list').innerHTML = filtered.length ? filtered.map((track, i) => `<article class="song-card">${songHeader(track, i)}<p class="song-reason">${escapeHTML(topGenres(normalizeGenres(track.genres)).map(g => g.label).join(' · ') || (track.catalogEvidence?.status === 'unsupported' ? `${track.catalogEvidence.tags.join(' · ')} · outside map` : 'Genre data unavailable'))}${track.provenance?.kind === 'artist-estimate' ? '<br><span class="subtle">Spotify artist estimate</span>' : track.provenance?.kind === 'statsfm-artist-estimate' ? '<br><span class="subtle">stats.fm artist estimate</span>' : track.provenance?.kind === 'catalog-estimate' ? '<br><span class="subtle">Apple catalog estimate</span>' : ''}</p>${styleChips(track)}<button class="edit-styles" data-edit-styles="${escapeHTML(track.id)}">Edit song styles</button><div class="song-actions">${listeningLinks(track)}<button class="remove-song" data-remove="${escapeHTML(track.id)}" aria-label="Remove ${escapeHTML(track.title)}">Remove</button></div></article>`).join('') : `<p class="empty">${playlist.length ? 'No songs match this search and style combination. Clear search and styles above to see your collection.' : 'Your collection starts here. Explore the map and add a discovery.'}</p>`;
  $('#clear-collection-filters').hidden = !query && !selectedStyles.length;
  const unmapped = playlist.filter(t => !normalizeGenres(t.genres)).length;
  $('#collection-status').textContent = `${filtered.length} of ${playlist.length} saved entries shown.${unmapped ? ` ${unmapped} have no map position yet. Try Find missing tags; song-style edits alone do not supply broad genre weights.` : ''}`;
  $('#find-tags').disabled = Boolean(genreJob || providerImporting) || !playlist.some(needsSpotifyGenres);
}
function renderSelection() {
  const track = lookup(selectedId);
  $('#selected-track').hidden = !track;
  if (!track) return;
  const vector = normalizeGenres(track.genres);
  const reference = safeURL(track.provenance?.reference);
  const saved = playlist.some(t => sameRecording(t, track));
  const genreDescription = track.primaryGenre && track.provenance?.revision === 'primary-supported-v1'
    ? `Primary: ${genreLabel(track.primaryGenre)}${track.secondaryGenres?.length ? ` · Influences: ${track.secondaryGenres.map(genreLabel).join(', ')}` : ''}`
    : topGenres(vector, 8).map(g => `${g.label} ${Math.round(g.weight * 100)}%`).join(' · ') || 'No genre data; no map position assigned.';
  $('#selected-track').innerHTML = `<div><p class="eyebrow">Selected ${track.kind === 'composition' ? 'composition' : 'song'}</p><h2>${escapeHTML(track.title)}</h2><p>${escapeHTML(track.artist)}</p></div><div><p class="subtle">${escapeHTML(genreDescription)}</p><p class="subtle">${escapeHTML(track.provenance?.note ?? 'Source unknown')}</p>${track.provenance?.genreRationale ? `<p class="subtle">${escapeHTML(track.provenance.genreRationale)}</p>` : ''}${reference ? `<a class="subtle" href="${escapeHTML(reference)}" target="_blank" rel="noopener noreferrer">${escapeHTML(track.provenance.referenceLabel || 'Metadata reference')}</a>` : ''}</div>`;
  const actions = document.createElement('div'); actions.className = 'selection-actions';
  const collectionControl = saved ? '<span class="subtle">In your playlist</span>' : `<button class="primary selection-add" data-add="${escapeHTML(track.id)}" aria-label="Add ${escapeHTML(track.title)} to your TuneScape playlist" title="Add to playlist">+</button>`;
  actions.innerHTML = `${spotifyTrackId(track) ? '' : '<p class="subtle">No Spotify recording link is available for this song yet. Try Spotify search.</p>'}${listeningLinks(track, collectionControl)}`;
  $('#selected-track').append(actions);
  const recording = demoRecording(track);
  if (recording && spotifyTrackId(track) === recording.spotifyId) {
    const credit = document.createElement('p'); credit.className = 'subtle recording-credit';
    credit.textContent = `Demo recording: ${recording.title} — ${recording.artists.join(', ')}`;
    $('#selected-track').append(credit);
  }
  if (track.genreEvidence?.length) {
    const evidence = document.createElement('p'); evidence.className = 'subtle';
    evidence.textContent = `Source tags: ${track.genreEvidence.map(a => `${a.name}: ${a.tags.join(', ') || 'none'}`).join(' · ')}`;
    $('#selected-track').append(evidence);
  }
  if (track.catalogEvidence) {
    const evidence = document.createElement('p'); evidence.className = 'subtle';
    evidence.textContent = `Apple catalog: ${track.catalogEvidence.tags.join(', ') || 'no matching genre'} (${track.catalogEvidence.status}).`;
    const d = track.catalogEvidence.diagnostics;
    if (d && track.catalogEvidence.status === 'no-match') evidence.textContent += ` Search returned ${d.returned} entries; ${d.titleMatches} matched the title, ${d.creditMatches} also matched all artist credits, and ${d.durationRejected} were rejected on duration.`;
    $('#selected-track').append(evidence);
  }
  if (track.statsfmEvidence) {
    const evidence = document.createElement('p'); evidence.className = 'subtle';
    evidence.textContent = `stats.fm artist tags (${track.statsfmEvidence.status}): ${track.statsfmEvidence.artists.map(a => `${a.name}: ${a.genres.join(', ') || a.status}`).join(' · ') || 'Spotify artist IDs missing; reconnect Spotify and retry.'}`;
    $('#selected-track').append(evidence);
  }
  const styles = document.createElement('div');
  styles.className = 'selected-styles';
  styles.innerHTML = styleChips(track) + (playlist.some(t => t.id === track.id)
    ? `<button data-edit-styles="${escapeHTML(track.id)}">Edit song styles</button>`
    : '<p class="subtle">Add this song to your collection to tag it yourself.</p>');
  $('#selected-track').append(styles);
  const placement = landscape().placements.get(track.id);
  if (placement) {
    const explanation = document.createElement('p'); explanation.className = 'subtle placement-explanation';
    explanation.textContent = mode === 'analysis' ? 'Axes position uses broad genre weights only.'
      : placement.reason === 'styles' ? `Subgenre position uses ${placement.tags.join(', ')}. Difference from collection profiles (0 = same tags, 1 = no overlap): ${placement.profiles.map(p => `${genreLabel(p.genre)} ${p.distance.toFixed(2)} · ${p.count} tagged songs`).join('; ')}. Broad blends keep their between-region position as the starting point.`
      : placement.reason === 'unmapped' ? 'No broad genre position is available; style labels alone do not assign a main genre.'
      : placement.reason === 'disabled' ? 'Subgenre placement is off. This position uses broad genres only.'
      : placement.reason === 'insufficient-peers' ? 'There are too few tagged peers in this genre to estimate a relative subgenre position. Showing broad genres only.'
      : 'No eligible style tags: showing broad genres only, not an estimate of subgenre similarity.';
    $('#selected-track').append(explanation);
  }
  const dismiss = document.createElement('div'); dismiss.className = 'selection-dismiss';
  dismiss.innerHTML = '<button data-clear-selection="true">Close details</button>';
  $('#selected-track').append(dismiss);
}
function render() { renderStyleFilters(); renderMap(); renderRecommendations(); renderPlaylist(); renderSelection(); }
function setSidebar(open) {
  $('#map-sidebar').hidden = !open; $('.workspace').classList.toggle('sidebar-closed', !open);
  $('#toggle-sidebar').setAttribute('aria-expanded', String(open));
  if (!open) $('#toggle-sidebar').focus({ preventScroll: true });
}
function select(id) { selectedId = id; setSidebar(true); renderMap(); renderSelection(); $('#map-sidebar').scrollTop = 0; }
function playTrack(id) {
  const track = lookup(id), spotifyId = spotifyTrackId(track);
  if (!spotifyId) return;
  const recording = demoRecording(track);
  const credit = recording?.spotifyId === spotifyId ? `${recording.title} — ${recording.artists.join(', ')}` : `${track.title} — ${track.artist}`;
  setSidebar(true); $('#player-panel').hidden = false; $('#player-title').textContent = credit;
  const frame = document.createElement('iframe'); frame.src = `https://open.spotify.com/embed/track/${spotifyId}`;
  frame.title = `Spotify player: ${track.title}`; frame.width = '100%'; frame.height = '152';
  frame.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
  frame.setAttribute('allowfullscreen', ''); frame.style.border = '0';
  $('#spotify-player').replaceChildren(frame); $('#player-panel').scrollIntoView({ block: 'nearest' });
}
$('#toggle-sidebar').onclick = () => setSidebar($('#map-sidebar').hidden);
$('#close-sidebar').onclick = () => setSidebar(false);
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setSidebar(false); });
$('#close-player').onclick = () => { $('#spotify-player').replaceChildren(); $('#player-panel').hidden = true; };

function chooseLocation(p) {
  point = { x: Math.min(1, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) };
  selectedId = null;
  setSidebar(true);
  if (mode === 'landscape') landscapePoint = { ...point }; else analysisPoint = { ...point };
  $('#location-x').value = Math.round(point.x * 100); $('#location-y').value = Math.round(point.y * 100);
  renderMap(); renderRecommendations(); renderSelection(); showTab('discover');
}
function showTab(tab) {
  setSidebar(true);
  $('#discover-panel').hidden = tab !== 'discover'; $('#playlist-panel').hidden = tab !== 'playlist';
  $('#discover-tab').setAttribute('aria-pressed', tab === 'discover'); $('#playlist-tab').setAttribute('aria-pressed', tab === 'playlist');
}
function setMode(value) {
  mode = value; zoom = 1; point = { ...(mode === 'landscape' ? landscapePoint : analysisPoint) };
  $('#landscape-view').setAttribute('aria-pressed', mode === 'landscape'); $('#analysis-view').setAttribute('aria-pressed', mode === 'analysis');
  $('#horizontal-label').textContent = mode === 'analysis' ? `${genreLabel(axes[0])} weight` : 'Horizontal position';
  $('#vertical-label').textContent = mode === 'analysis' ? `${genreLabel(axes[1])} weight` : 'Vertical position';
  $('#map-help').textContent = mode === 'analysis' ? 'Coordinates are relative genre weights. Recommendations use only the displayed axes.' : 'Different genre mixtures can overlap here. Choose two genres above the map to explore a specific blend.';
  chooseLocation(point); renderSelection();
}
function updateBlendBalance() {
  const first = Number($('#blend-balance').value);
  $('#blend-balance-label').textContent = `${genreLabel(axes[0])} ${first}% · ${genreLabel(axes[1])} ${100 - first}%`;
}
function exploreBlend(pair = axes, firstPercent = Number($('#blend-balance').value)) {
  const request = genrePair(...pair, firstPercent);
  if (!request) return;
  axes = request.axes;
  $('#x-axis').value = axes[0]; $('#y-axis').value = axes[1];
  $('#blend-balance').value = firstPercent; updateBlendBalance();
  analysisPoint = request.point;
  selectedStyles = []; // Pair discovery uses broad demo tags; styles filter the collection.
  setMode('analysis'); render();
}
function download(text, type, name) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function importSummary(result, warning = '') {
  playlist.push(...result.added); persist(); render();
  const issues = result.issues ?? [];
  $('#import-summary').innerHTML = `<strong>${result.added.length} songs added.</strong> ${result.total} rows processed.${warning ? `<p>${escapeHTML(warning)}</p>` : ''}${issues.length ? `<ul>${issues.map(i => `<li>${escapeHTML(i.title || `Row ${i.row}`)}: ${escapeHTML(i.reason)}</li>`).join('')}</ul>` : ''}`;
}

function updateImportButtons() {
  $('#provider-playlists').querySelectorAll('button').forEach(button => { button.disabled = Boolean(genreJob || providerImporting); });
}
async function findMissingTags() {
  if (genreJob || providerImporting || !playlist.some(needsSpotifyGenres)) return;
  const status = message => { $('#genre-status').textContent = message; $('#import-genre-status').textContent = message; };
  if (!providers.spotifyConnected() && !backend) {
    $('#import-dialog').showModal();
    $('#provider-status').textContent = 'Connect Spotify to find tags for your saved songs. You do not need to import them again.';
    status('Connect Spotify to find missing tags.');
    return;
  }
  genreJob = new AbortController();
  updateImportButtons();
  $('#stop-tags').hidden = false; $('#import-stop-tags').hidden = false;
  renderPlaylist();
  let processed = 0, tagged = 0;
  const ids = new Set(playlist.filter(needsSpotifyGenres).map(t => t.id));
  const pendingTracks = () => playlist.filter(t => ids.has(t.id) && needsSpotifyGenres(t));
  const onTrack = updated => {
    const index = playlist.findIndex(t => t.id === updated.id);
    // A song removed during lookup must stay removed. Preserve any newer tags.
    if (index >= 0 && needsSpotifyGenres(playlist[index])) {
      playlist[index] = { ...playlist[index], genres: updated.genres, spotifyArtists: updated.spotifyArtists, genreEvidence: updated.genreEvidence, statsfmEvidence: updated.statsfmEvidence, catalogEvidence: updated.catalogEvidence, provenance: updated.provenance };
      persist(); render();
    }
  };
  let spotifySummary = '', statsfmSummary = '', artistTagged = 0;
  try {
    if (providers.spotifyConnected()) {
      status('Finding Spotify artist genres… Songs are already saved.');
      try {
        const result = await providers.spotifyGenres(pendingTracks(), { signal: genreJob.signal, onTrack, onIdentity: onTrack,
          onProgress: progress => {
            ({ processed, tagged } = progress); artistTagged = tagged;
            status(`Spotify: checked ${processed} of ${progress.total} · ${tagged} estimates · ${progress.absent} without artist tags · ${progress.unsupported} with unsupported tags.`);
          }
        });
        spotifySummary = `Spotify: ${result.absent} without artist tags; ${result.unsupported} with unsupported tags.`;
      } catch (error) {
        genreJob.signal.throwIfAborted();
        if (!backend) throw error;
        spotifySummary = `Spotify lookup stopped: ${error.message}`;
      }
    }
    if (backend && pendingTracks().length) {
      let statsfmTagged = 0;
      status('Finding stats.fm artist tags by Spotify ID… Songs are already saved.');
      try {
        const result = await fillStatsfmGenres(pendingTracks(), backend, { signal: genreJob.signal, onTrack,
          onProgress: progress => {
            statsfmTagged = progress.tagged; tagged = artistTagged + statsfmTagged;
            status(`stats.fm: checked ${progress.processed} of ${progress.total} · ${statsfmTagged} artist estimates.`);
          }
        });
        statsfmSummary = `stats.fm: ${result.tagged} estimates; ${result.unsupported} unsupported, ${result.absent} without tags, ${result.ambiguous} ambiguous, ${result.missingIds} missing artist IDs.`;
      } catch (error) {
        genreJob.signal.throwIfAborted();
        statsfmSummary = `stats.fm lookup stopped: ${error.message}`;
      }
      artistTagged += statsfmTagged; tagged = artistTagged;
    }
    if (backend && pendingTracks().length) {
      status(`${spotifySummary} Checking Apple catalog matches… About three seconds per uncached song.`);
      const result = await fillCatalogGenres(pendingTracks(), backend, { signal: genreJob.signal, onTrack,
        onProgress: progress => {
          processed = progress.processed; tagged = artistTagged + progress.tagged;
          status(`Apple catalog: checked ${processed} of ${progress.total} · ${progress.tagged} genre estimates. ${spotifySummary}`);
        }
      });
      status(`Genre lookup finished: ${tagged} estimates found; ${pendingTracks().length} still unmapped. Apple catalog: ${result.unsupported} unsupported genres, ${result.ambiguous} conflicting matches, ${result.missing} no matching entries. ${statsfmSummary} ${spotifySummary}`);
    } else {
      status(`Genre lookup finished: ${tagged} artist estimates found; ${pendingTracks().length} still without supported genres. ${statsfmSummary} ${spotifySummary}${!backend ? ' Configure the backend for additional genre sources.' : ''}`);
    }
  } catch (error) {
    status(`${genreJob.signal.aborted ? 'Genre lookup stopped.' : error.message} ${tagged} estimates found; completed updates saved. Use Find missing tags to retry.`);
  } finally {
    genreJob = null;
    updateImportButtons();
    $('#stop-tags').hidden = true; $('#import-stop-tags').hidden = true;
    renderPlaylist();
  }
}
$('#find-tags').onclick = findMissingTags;
$('#stop-tags').onclick = $('#import-stop-tags').onclick = () => genreJob?.abort();

let gesture = null, suppressClick = false, webkitPinch = null;
// Safari exposes pinch scale through GestureEvent rather than Ctrl-wheel.
svg.addEventListener('gesturestart', event => {
  event.preventDefault();
  if (gesture && svg.hasPointerCapture(gesture.id)) svg.releasePointerCapture(gesture.id);
  gesture = null; suppressClick = true; svg.classList.remove('dragging');
  const rect = svg.getBoundingClientRect(), view = viewBox();
  const client = { x: Number.isFinite(event.clientX) ? event.clientX : rect.left + rect.width / 2, y: Number.isFinite(event.clientY) ? event.clientY : rect.top + rect.height / 2 };
  webkitPinch = { view, zoom, anchor: clientToMap(client, rect, view) };
}, { passive: false });
svg.addEventListener('gesturechange', event => {
  if (!webkitPinch) return;
  event.preventDefault();
  if (!Number.isFinite(event.scale) || event.scale <= 0) return;
  const next = zoomAt(webkitPinch.view, webkitPinch.zoom * event.scale, webkitPinch.anchor);
  zoom = next.zoom; zoomCenter = next.center; renderMap();
}, { passive: false });
svg.addEventListener('gestureend', event => { event.preventDefault(); webkitPinch = null; }, { passive: false });
svg.addEventListener('wheel', event => {
  event.preventDefault();
  if (webkitPinch) return;
  const view = viewBox(), rect = svg.getBoundingClientRect();
  const anchor = clientToMap({ x: event.clientX, y: event.clientY }, rect, view);
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
  const next = zoomAt(view, zoom * Math.exp(-Math.max(-200, Math.min(200, delta)) * .003), anchor);
  zoom = next.zoom; zoomCenter = next.center; renderMap();
}, { passive: false });
svg.addEventListener('pointerdown', event => {
  suppressClick = false;
  if (webkitPinch || event.button !== 0 || event.target.closest('[data-track],[data-map-style]')) return;
  event.preventDefault();
  svg.focus({ preventScroll: true });
  const view = viewBox(), rect = svg.getBoundingClientRect();
  gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, view, scale: Math.min(rect.width / view.width, rect.height / view.height), moved: false };
  svg.setPointerCapture(event.pointerId);
});
svg.addEventListener('pointermove', event => {
  if (!gesture || gesture.id !== event.pointerId) return;
  const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
  if (!gesture.moved && Math.hypot(dx, dy) < 5) return;
  gesture.moved = true; suppressClick = true; svg.classList.add('dragging');
  zoomCenter = panView(gesture.view, dx, dy, gesture.scale); renderMap();
});
function endGesture(event) {
  if (!gesture || gesture.id !== event.pointerId) return;
  if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
  gesture = null; svg.classList.remove('dragging');
}
svg.addEventListener('pointerup', endGesture);
svg.addEventListener('pointercancel', event => { suppressClick = true; endGesture(event); });
svg.addEventListener('lostpointercapture', endGesture);
svg.addEventListener('click', event => {
  if (suppressClick && event.detail > 0) { suppressClick = false; return; }
  suppressClick = false;
  const style = event.target.closest('[data-map-style]');
  if (style) return focusMapStyle(style.dataset.mapStyle);
  const marker = event.target.closest('[data-track]');
  if (marker) return select(marker.dataset.track);
  const p = clientToMap({ x: event.clientX, y: event.clientY }, svg.getBoundingClientRect(), viewBox());
  chooseLocation(mode === 'landscape' ? { x: p.x / 1000, y: p.y / 700 } : { x: (p.x - 110) / 800, y: (630 - p.y) / 560 });
});
svg.addEventListener('keydown', event => {
  const style = event.target.closest('[data-map-style]');
  if (style && ['Enter', ' '].includes(event.key)) { event.preventDefault(); focusMapStyle(style.dataset.mapStyle); return; }
  const marker = event.target.closest('[data-track]');
  if (marker && ['Enter', ' '].includes(event.key)) { event.preventDefault(); select(marker.dataset.track); svg.querySelector(`[data-track="${CSS.escape(marker.dataset.track)}"]`)?.focus(); }
});
function focusMapStyle(tag) {
  if (!selectedStyles.includes(tag)) selectedStyles.push(tag);
  applyStyleFilter(); $('#style-filter').focus();
}
document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.openImport) $('#import-dialog').showModal();
  if (button.dataset.close) $(`#${button.dataset.close}`).close();
  if (button.dataset.focusStyle) {
    const tag = canonicalStyle(button.dataset.focusStyle);
    if (!selectedStyles.includes(tag)) selectedStyles.push(tag);
    applyStyleFilter(); $('#style-filter').focus();
  }
  if (button.dataset.removeStyle) { selectedStyles = selectedStyles.filter(t => t !== button.dataset.removeStyle); applyStyleFilter(); $('#style-filter').focus(); }
  if (button.dataset.clearStyles) { selectedStyles = []; applyStyleFilter(); }
  if (button.dataset.showCollection) showTab('playlist');
  if (button.dataset.editStyles) openStyleEditor(button.dataset.editStyles);
  if (button.dataset.play) playTrack(button.dataset.play);
  if (button.dataset.select) select(button.dataset.select);
  if (button.dataset.clearSelection) { selectedId = null; renderSelection(); renderMap(); }
  if (button.dataset.add) {
    const track = lookup(button.dataset.add);
    if (!playlist.some(p => sameRecording(p, track))) { playlist.push(track); persist(); render(); announce(`Added ${track.title} to your TuneScape playlist.`); $('#discover-tab').focus(); }
  }
  if (button.dataset.remove) { playlist = playlist.filter(t => t.id !== button.dataset.remove); persist(); render(); announce('Song removed from your TuneScape playlist.'); $('#playlist-search').focus(); }
  if (button.dataset.blend) {
    exploreBlend(button.dataset.blend.split(','), 50);
  }
  if (button.dataset.rate) {
    const key = ratingKey(button.dataset.rate);
    ratings = ratings.filter(r => r.key !== key);
    ratings.push({ key, value: Number(button.dataset.value), trackId: button.dataset.rate, mode, axes: [...axes], point: { ...point }, target: mode === 'landscape' ? affinitiesAt(point) : null, genres: lookup(button.dataset.rate).genres, modelVersion: 'baseline-1', timestamp: new Date().toISOString(), source: 'curated-demo' });
    try { localStorage.setItem('tunescape.ratings.v1', JSON.stringify(ratings)); } catch { announce('Rating kept for this session. Export your ratings to save them.'); }
    renderRecommendations();
    $(`[data-rate="${CSS.escape(button.dataset.rate)}"][data-value="${button.dataset.value}"]`)?.focus();
  }
});
$('#open-import').onclick = () => $('#import-dialog').showModal();
$('#open-about').onclick = () => $('#about-dialog').showModal();
$('#discover-tab').onclick = () => showTab('discover');
$('#playlist-tab').onclick = () => showTab('playlist');
$('#playlist-search').oninput = renderPlaylist;
$('#clear-collection-filters').onclick = () => { $('#playlist-search').value = ''; selectedStyles = []; render(); $('#playlist-search').focus(); };
$('#style-filter').onchange = event => {
  if (event.target.value && !selectedStyles.includes(event.target.value)) selectedStyles.push(event.target.value);
  applyStyleFilter();
};
$('#include-artist-styles').onchange = event => { includeArtistStyles = event.target.checked; applyStyleFilter(); };
$('#subgenre-placement').onchange = event => { useSubgenreLayout = event.target.checked; renderMap(); renderSelection(); };
$('#clear-styles').onclick = () => { selectedStyles = []; applyStyleFilter(); };

function openStyleEditor(id) {
  const track = playlist.find(t => t.id === id);
  if (!track) return;
  editingStyleId = id;
  $('#style-song-name').textContent = `${track.title} — ${track.artist}`;
  $('#song-style-input').value = [...new Set(effectiveStyles(track).map(e => e.tag))].join(', ');
  $('#style-editor-error').textContent = '';
  $('#reset-song-styles').disabled = !hasSongStyles(track);
  const evidence = styleEvidence(track);
  $('#style-source-evidence').textContent = evidence.length
    ? evidence.map(e => `${e.tag} — ${e.source}${e.scope === 'artist' ? ` artist estimate (${e.artist})` : ' catalog label'}`).join('\n')
    : 'No source style labels available. Broad map weights do not imply a specific subgenre.';
  $('#style-dialog').showModal();
  $('#song-style-input').focus();
}
function saveStyleEdit(reset = false) {
  const index = playlist.findIndex(t => t.id === editingStyleId);
  if (index < 0) { $('#style-editor-error').textContent = 'This song is no longer in your collection.'; return; }
  try {
    playlist[index] = reset ? resetSongStyles(playlist[index]) : setSongStyles(playlist[index], $('#song-style-input').value);
  } catch (error) { $('#style-editor-error').textContent = error.message; return; }
  $('#style-dialog').close();
  announce(reset ? 'Source style suggestions restored; subgenre positions updated.' : 'Song styles saved; subgenre positions updated. Broad genre weights are unchanged.');
  persist(); render();
  const editButton = $(`#playlist-list [data-edit-styles="${CSS.escape(editingStyleId)}"]`);
  (editButton && !$('#playlist-panel').hidden ? editButton : $('#style-filter')).focus();
}
$('#song-style-form').onsubmit = event => { event.preventDefault(); saveStyleEdit(); };
$('#reset-song-styles').onclick = () => saveStyleEdit(true);
$('#export-styles').onclick = () => download(JSON.stringify({ version: 1, songs: playlist.filter(hasSongStyles).map(t => ({ id: t.id, artist: t.artist, title: t.title, providerIds: t.providerIds, songStyles: t.songStyles, sourceEvidence: styleEvidence(t) })) }, null, 2), 'application/json', 'tunescape-song-styles.json');
$('#landscape-view').onclick = () => setMode('landscape'); $('#analysis-view').onclick = () => setMode('analysis');
$('#zoom-in').onclick = () => {
  if (zoom === 1) zoomCenter = (selectedId && lookup(selectedId) ? trackPoint(lookup(selectedId)) : null) ?? worldPoint(point);
  zoom = Math.min(5, zoom + .25); renderMap();
};
$('#zoom-out').onclick = () => { zoom = Math.max(1, zoom - .25); renderMap(); };
$('#zoom-reset').onclick = () => { zoom = 1; renderMap(); };
new ResizeObserver(() => renderMap()).observe(svg);
$('#explore-location').onclick = () => chooseLocation({ x: Number($('#location-x').value) / 100, y: Number($('#location-y').value) / 100 });
$('#random-place').onclick = () => { const candidates = catalog.filter(t => !playlist.some(p => sameRecording(p, t))); const track = candidates[Math.floor(Math.random() * candidates.length)]; if (track) { setMode('landscape'); chooseLocation(positionOf(track)); } else announce('All demo songs are already in your playlist.'); };
$('#export-playlist').onclick = () => download(exportCSV(playlist), 'text/csv;charset=utf-8', 'tunescape-playlist.csv');
$('#clear-playlist').onclick = () => {
  if (!playlist.length || !window.confirm(`Clear all ${playlist.length} songs and their saved tags from your TuneScape playlist in this browser? This cannot be undone. Your Spotify playlists will not change.`)) return;
  // Discard pending import responses and stop enrichment before clearing.
  ++providerRequest; providerImporting = 0; genreJob?.abort();
  playlist = []; selectedId = null; selectedStyles = []; editingStyleId = null;
  $('#playlist-search').value = '';
  announce('Your TuneScape playlist is cleared.');
  persist(); render(); updateImportButtons();
  $('#playlist-search').focus();
};
$('#export-ratings').onclick = () => download(JSON.stringify({ version: 1, ratings }, null, 2), 'application/json', 'tunescape-fit-ratings.json');
$('#load-sample').onclick = () => { for (const track of samplePlaylist) if (!playlist.some(t => sameRecording(t, track))) playlist.push(track); persist(); render(); announce('Sample songs added to your collection.'); };
$('#start-sample').onclick = () => {
  $('#load-sample').click(); selectedStyles = []; $('#playlist-search').value = '';
  setMode('landscape'); chooseLocation({ x: .355, y: .195 }); render();
  $('#music-map').scrollIntoView({ block: 'center' }); $('#discover-tab').focus({ preventScroll: true });
};
$('#import-text').onclick = () => { try { importSummary(resolveRows($('#track-input').value, catalog, playlist)); } catch (error) { $('#import-summary').textContent = error.message; } };
$('#track-file').onchange = async event => {
  const file = event.target.files[0]; if (!file) return;
  if (file.size > 200000) { $('#import-summary').textContent = 'Please choose a file smaller than 200 KB.'; return; }
  try { $('#track-input').value = await file.text(); } catch { $('#import-summary').textContent = 'The file could not be read. You can paste its contents instead.'; }
};
for (const [i, selector] of ['#x-axis', '#y-axis'].entries()) {
  $(selector).innerHTML = GENRES.map(g => `<option value="${g.id}">${escapeHTML(g.label)}</option>`).join(''); $(selector).value = axes[i];
  $(selector).onchange = () => { const old = axes[i]; axes[i] = $(selector).value; if (axes[0] === axes[1]) axes[1 - i] = old; $('#x-axis').value = axes[0]; $('#y-axis').value = axes[1]; updateBlendBalance(); setMode('analysis'); };
}
$('#blend-balance').oninput = updateBlendBalance;
$('#pair-from-map').onclick = () => {
  setSidebar(false); $('#blend-controls').scrollIntoView({ block: 'center' }); $('#x-axis').focus({ preventScroll: true });
};
$('#blend-controls').onsubmit = event => { event.preventDefault(); exploreBlend(); };
updateBlendBalance();

async function listProvider() {
  const request = ++providerRequest;
  $('#provider-status').textContent = 'Loading your playlists…';
  $('#provider-playlists').replaceChildren();
  const result = await providers.spotifyPlaylists();
  if (request !== providerRequest) return;
  $('#provider-status').textContent = result.warning || (result.items.length ? 'Choose a playlist to import. Spotify development access is limited to playlists you own or collaborate on.' : 'No accessible playlists were found.');
  const container = $('#provider-playlists'); container.replaceChildren();
  result.items.forEach(item => {
    const button = document.createElement('button'); button.textContent = item.name ?? item.attributes?.name ?? 'Untitled playlist';
    button.disabled = Boolean(genreJob || providerImporting);
    button.onclick = async () => {
      if (genreJob || providerImporting) return;
      const importRequest = ++providerRequest;
      providerImporting = importRequest;
      updateImportButtons(); renderPlaylist();
      $('#provider-status').textContent = 'Importing songs…';
      try {
        const result = await providers.spotifyTracks(item.id);
        if (importRequest !== providerRequest) return;
        const enriched = enrichImportedTracks(result.tracks, catalog, playlist);
        enriched.issues.push(...result.issues); importSummary(enriched, result.warning);
        $('#provider-status').textContent = result.warning || 'Playlist read finished. Review the import summary below.';
        providerImporting = 0;
        await findMissingTags();
      } catch (error) { if (importRequest === providerRequest) $('#provider-status').textContent = error.message; }
      finally {
        if (providerImporting === importRequest) providerImporting = 0;
        updateImportButtons(); renderPlaylist();
      }
    };
    container.append(button);
  });
}
$('#connect-spotify').onclick = async () => { try { persist(); await providers.connectSpotify(publicConfig.spotifyClientId); } catch (error) { $('#provider-status').textContent = error.message; } };
$('#catalog-count').textContent = catalog.length;
render(); if (matchMedia('(max-width:800px)').matches) setSidebar(false); if (initial.warning) announce(initial.warning);
async function initializeConnections() {
  let setupError = '';
  if (backend) {
    try { publicConfig = resolvePublicConfig(config, await providers.requestJSON(`${backend}/api/config`)); }
    catch { setupError = 'The backend is unavailable. The local discovery map still works. '; }
  }
  $('#provider-status').textContent = `${setupError}Spotify: ${publicConfig.spotifyClientId ? 'configured' : 'developer setup needed'}. ${publicConfig.spotifyClientId ? 'Connect to choose a playlist. Reconnect after a page refresh to read Spotify again.' : 'Demo exploration and text import are available without connecting.'}`;
  try { if (await providers.finishSpotify(publicConfig.spotifyClientId)) { $('#import-dialog').showModal(); await listProvider(); await findMissingTags(); } }
  catch (error) { announce(error.message); }
}
initializeConnections();
