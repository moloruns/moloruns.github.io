// Explicit live probe: public song metadata only, no account credentials.
import { writeFile } from 'node:fs/promises';
import { createCatalogSearch } from '../server/catalog.js';
import { matchCatalogGenre } from '../src/logic/catalog-genres.js';
const search = createCatalogSearch();
const inputs = [
  ['Shungu, Liv.e', 'Last Time', 'Shungu'], ['Massive Attack', 'Teardrop'],
  ['Nujabes', 'Feather'], ['Radiohead', 'Everything in Its Right Place'],
  ['Mos Def', 'Mathematics'], ['Daft Punk', 'Digital Love'],
  ['Lianne La Havas', 'Green & Gold'], ['Hiatus Kaiyote', 'Nakamarra'],
  ['Floating Points', 'Silhouettes (I, II & III)'], ['Madlib', 'Road of the Lonely Ones'],
  ['Miles Davis', 'So What'], ['Fleet Foxes', 'Blue Ridge Mountains'],
  ['J Dilla', 'Time: The Donut of the Heart'], ['Sabrina Carpenter', 'Feather'],
  ['TuneScape nonexistent artist 91827', 'No such recording 91827']
];
const rows = [];
for (const [artist, title, queryArtist = artist] of inputs) {
  try {
    const result = matchCatalogGenre({ artist, title }, await search(queryArtist, title));
    rows.push({ artist, title, status: result.status, tags: result.tags, candidateCount: result.matches.length, references: result.matches.map(r => r.url) });
    console.log(`${artist} / ${title}: ${result.status} (${result.tags.join(', ')})`);
  } catch (error) { rows.push({ artist, title, error: error.message }); console.log(`${artist}: lookup error`); }
}
await writeFile(new URL('./catalog-live-execution.json', import.meta.url), JSON.stringify({ timestamp: new Date().toISOString(), source: 'Apple iTunes Search, US', note: 'Title/artist matching only for this sample; Spotify durations unavailable. Live search evidence, not audio validation or full user-playlist coverage.', rows }, null, 2) + '\n');
