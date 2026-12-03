// Offline audit of every demo entry. This does not verify recordings or musical fit.
// The worksheet is a generated blank template: save completed judgments separately.
import { writeFile } from 'node:fs/promises';
import { catalog, samplePlaylist } from '../data/catalog.js';
import { GENRES, normalizeGenres, normalizedText, sameRecording, recommend, affinitiesAt } from '../src/logic/music.js';
import { genrePair } from '../src/logic/genre-pair.js';
import { effectiveStyles } from '../src/logic/styles.js';
import { spotifyTrackId, demoRecording } from '../src/logic/navigation.js';

const findings = [], pairs = [];
for (const [i, track] of catalog.entries()) {
  if (!track.id || !track.title || !track.artist) findings.push({ id: track.id, issue: 'Missing identity text' });
  const weights = Object.entries(track.genres ?? {});
  if (!weights.length || weights.some(([tag, weight]) => !GENRES.some(g => g.id === tag) || !Number.isFinite(weight) || weight <= 0) || Math.abs(weights.reduce((sum, [, w]) => sum + w, 0) - 1) > 1e-9) findings.push({ id: track.id, issue: 'Invalid or unnormalized broad weights' });
  for (const other of catalog.slice(i + 1)) if (sameRecording(track, other)) pairs.push([track.id, other.id]);
  try { if (new URL(track.provenance.reference).protocol !== 'https:') throw new Error(); }
  catch { findings.push({ id: track.id, issue: 'Missing or unsafe reference URL' }); }
}
const cases = [
  { id: 'Q01', name: 'Single genre: Jazz', mode: 'analysis', axes: ['jazz', 'hiphop'], point: { x: 1, y: 0 }, action: 'Select Two genres; in Sidebar → Map controls & filters: Jazz horizontal 100; Hip-hop vertical 0; Explore location', judgment: 'Listen for Jazz fit, not personal liking.' },
  { id: 'Q02', name: 'Jazz + Hip-hop', ...genrePair('jazz', 'hiphop'), action: 'Sidebar → Map controls & filters → Jazz + hip-hop', judgment: 'Does each result support both Jazz and Hip-hop?' },
  { id: 'Q03', name: 'Rock + Electronic', ...genrePair('rock', 'electronic'), action: 'Sidebar → Map controls & filters → Rock + electronic', judgment: 'Does each result support both Rock and Electronic?' },
  { id: 'Q04', name: 'Folk + Rock', mode: 'analysis', axes: ['folk', 'rock'], point: { x: .65, y: .35 }, action: 'Select Two genres; in Sidebar → Map controls & filters: Folk horizontal 65; Rock vertical 35; Explore location', judgment: 'Do the relative Folk and Rock weights make musical sense?' },
  { id: 'Q05', name: 'Sparse Classical + Hip-hop', mode: 'analysis', axes: ['classical', 'hiphop'], point: { x: .5, y: .5 }, action: 'Select Two genres; in Sidebar → Map controls & filters: Classical horizontal 50; Hip-hop vertical 50; Explore location', judgment: 'An empty result is appropriate if the catalog has no support; do not force a match.' },
  { id: 'Q06', name: 'Single genre: Funk', mode: 'analysis', axes: ['funk', 'jazz'], point: { x: 1, y: 0 }, action: 'Select Two genres; Funk horizontal 100; Jazz vertical 0; Explore location', judgment: 'Listen for Funk fit, not personal liking.' },
  { id: 'Q07', name: 'Jazz + Funk', ...genrePair('jazz', 'funk'), action: 'Sidebar → Map controls & filters → Jazz + funk', judgment: 'Does each result support both Jazz and Funk?' },
  { id: 'Q08', name: 'Shared Afrobeat / Afrobeats region', mode: 'landscape', point: { x: .46, y: .48 }, action: 'Landscape; location horizontal 46, vertical 48; Explore location', judgment: 'Do traditional and contemporary examples belong in this shared region, with appropriate neighboring affinities?' },
  { id: 'Q09', name: 'Afrobeat / Afrobeats + Hip-hop', mode: 'analysis', axes: ['afro', 'hiphop'], point: { x: .6, y: .25 }, action: 'Select Two genres; Afrobeat / Afrobeats horizontal 60; Hip-hop vertical 25; Explore location', judgment: 'Do both Afrobeat / Afrobeats and Hip-hop weights fit this recording?' },
  { id: 'Q10', name: 'Sparse Afrobeat / Afrobeats + Classical', mode: 'analysis', axes: ['afro', 'classical'], point: { x: .5, y: .5 }, action: 'Select Two genres; Afrobeat / Afrobeats horizontal 50; Classical vertical 50; Explore location', judgment: 'Leave empty when the catalog has no evidence for this combination.' }
].map(c => ({ ...c, results: recommend(catalog, samplePlaylist, affinitiesAt(c.point), c).map(({ track, score, reason }) => ({ id: track.id, title: track.title, artist: track.artist, kind: track.kind, score, reason })) }));
const artistCounts = Object.fromEntries([...new Set(catalog.map(t => normalizedText(t.artist)))].map(a => [a, catalog.filter(t => normalizedText(t.artist) === a).length]));
const pairCases = GENRES.flatMap((a, i) => GENRES.slice(i + 1).map(b => {
  const request = genrePair(a.id, b.id);
  return { ...request, results: recommend(catalog, samplePlaylist, null, request).map(r => ({id:r.track.id,title:r.track.title,genres:r.track.genres})) };
}));
const report = {
  distinctMainArtists: Object.keys(artistCounts).length,
  repeatedMainArtists: Object.fromEntries(Object.entries(artistCounts).filter(([,n]) => n > 1)),
  pairCases,
  scope: 'Offline structural checks of all demo entries; recommendations evaluated against the unchanged 12-entry sample collection (revised annotations). No live lookup or human listening performed.',
  entries: catalog.length,
  sampleEntries: samplePlaylist.length,
  structuralFindings: findings,
  possibleDuplicatePairs: pairs,
  compositionsWithoutRecording: catalog.filter(t => t.kind === 'composition').map(t => ({ id: t.id, title: t.title, composer: t.artist })),
  entriesWithoutProviderIdOrISRC: catalog.filter(t => !t.isrc && !Object.values(t.providerIds ?? {}).some(Boolean)).length,
  entriesWithSpotifyDirectLink: catalog.filter(t => t.links?.spotify).length,
  entriesWithSpotifyPlaybackSelection: catalog.filter(t => spotifyTrackId(t)).length,
  compositionPlaybackSelections: catalog.filter(t => t.kind === 'composition').map(t => ({ id: t.id, recording: demoRecording(t) })),
  entriesWithFineStyleEvidence: catalog.filter(t => effectiveStyles(t).length).length,
  provisionalWeights: catalog.filter(t => t.provenance?.kind === 'curated').length,
  referenceLabels: Object.fromEntries([...new Set(catalog.map(t => t.provenance?.referenceLabel))].map(label => [label, catalog.filter(t => t.provenance?.referenceLabel === label).length])),
  coverage: GENRES.map(g => ({ genre: g.id, positiveWeightEntries: catalog.filter(t => normalizeGenres(t.genres)?.[g.id] > 0).length, pureEntries: catalog.filter(t => normalizeGenres(t.genres)?.[g.id] === 1).length })),
  blendedEntries: catalog.filter(t => Object.values(normalizeGenres(t.genres) ?? {}).filter(w => w > 0).length > 1).length,
  reviewCases: cases,
  humanReview: 'PENDING; numeric scores and structural validity do not establish musical quality.'
};
await writeFile(new URL('./catalog-audit.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
const cells = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
const baseline = 'Use a fresh browser profile with the default 12 sample entries and no personal songs; clear style filters. Do not clear your personal collection. Saved candidates are excluded, so another collection changes results.';
const rows = [['case', 'baseline', 'setup', 'question', 'rank', 'entry_id', 'title', 'artist', 'spotify_search', 'fits_yes_no_unsure', 'notes', 'review_status']];
for (const c of cases) {
  for (const [i, result] of (c.results.length ? c.results : [null]).entries()) rows.push([
    c.id, baseline, c.action, c.judgment, result ? i + 1 : '', result?.id, result?.title ?? 'No eligible result', result?.artist,
    result ? `https://open.spotify.com/search/${encodeURIComponent(`${result.artist} ${result.title}`)}` : '', '', '', 'PENDING'
  ]);
}
await writeFile(new URL('../LISTENING_REVIEW.csv', import.meta.url), rows.map(row => row.map(cells).join(',')).join('\r\n') + '\r\n');
console.log(JSON.stringify({ entries: report.entries, structuralFindings: findings.length, possibleDuplicates: pairs.length, compositions: report.compositionsWithoutRecording.length, withoutExactIdentity: report.entriesWithoutProviderIdOrISRC, fineStyles: report.entriesWithFineStyleEvidence, cases: cases.map(c => ({ id: c.id, count: c.results.length })), humanReview: 'PENDING' }, null, 2));
if (findings.length || pairs.length) process.exitCode = 1;
