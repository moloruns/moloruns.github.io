import { normalizedText, sameRecording, normalizeGenres } from './music.js';

export function parseCSV(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (c === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      if (row.some(Boolean)) rows.push(row);
      row = []; cell = '';
    } else cell += c;
  }
  if (quoted) throw new Error('An opening quote has no closing quote. Check your CSV and try again.');
  row.push(cell.trim());
  if (row.some(Boolean)) rows.push(row);
  return rows;
}

export function resolveRows(text, catalog, existing = []) {
  if (text.length > 200000) throw new Error('Please import at most 200 KB of text at a time.');
  let rows = parseCSV(text.replace(/^\uFEFF/, ''));
  let artistColumn = 0, titleColumn = 1;
  const header = rows[0]?.map(normalizedText) ?? [];
  if (header.includes('artist') && header.includes('title')) {
    artistColumn = header.indexOf('artist'); titleColumn = header.indexOf('title'); rows = rows.slice(1);
  }
  const added = [], issues = [];
  for (let index = 0; index < rows.length; index++) {
    const raw = rows[index];
    const row = raw.length === 1 ? raw[0].split(/\s+[–—-]\s+/) : raw;
    const artist = row[artistColumn]?.trim(), title = row[titleColumn]?.trim();
    const issue = reason => issues.push({ row: index + 1, artist: artist || '', title: title || '', reason });
    if (!artist || !title) { issue('Missing artist or title'); continue; }
    const matches = catalog.filter(t => normalizedText(t.artist) === normalizedText(artist) && normalizedText(t.title) === normalizedText(title));
    if (!matches.length) { issue('Not in the demo catalog; no genre data assigned'); continue; }
    if (matches.length > 1) { issue('Ambiguous recording; supply a more specific version'); continue; }
    if ([...existing, ...added].some(t => sameRecording(t, matches[0]))) { issue('Already in your playlist'); continue; }
    added.push(matches[0]);
  }
  return { added, issues, total: rows.length };
}

export function enrichImportedTracks(tracks, catalog, existing = []) {
  const added = [], issues = [];
  for (const track of tracks) {
    if ([...existing, ...added].some(t => sameRecording(t, track))) { issues.push({ title: track.title, reason: 'Already in your playlist' }); continue; }
    if (normalizeGenres(track.genres)) { added.push(track); continue; }
    const byId = catalog.filter(c => (track.isrc && c.isrc === track.isrc) || Object.entries(track.providerIds ?? {}).some(([p, id]) => id === c.providerIds?.[p]));
    const matches = byId.length ? byId : catalog.filter(c => sameRecording(c, track));
    if (matches.length === 1 && !(track.isrc && matches[0].isrc && track.isrc !== matches[0].isrc)) {
      added.push({ ...track, genres: matches[0].genres, provenance: matches[0].provenance,
        primaryGenre: matches[0].primaryGenre, secondaryGenres: matches[0].secondaryGenres });
    } else {
      added.push({ ...track, genres: track.genres ?? {}, provenance: track.provenance ?? { kind: 'unknown', note: 'No verified genre metadata' } });
      if (!normalizeGenres(track.genres)) issues.push({ title: track.title, reason: matches.length > 1 ? 'Ambiguous catalog match; no catalog tags assigned' : track.providerIds?.spotify ? 'Saved without track tags; artist genre lookup runs separately' : 'Saved without genre data; not placed on the map' });
    }
  }
  return { added, issues, total: tracks.length };
}

export function exportCSV(tracks) {
  const quote = value => {
    let text = String(value ?? '');
    if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return ['artist,title', ...tracks.map(t => [t.artist, t.title].map(quote).join(','))].join('\r\n');
}
