import { catalog } from '../../data/catalog.js';
import { legacyCatalog } from '../../data/catalog-legacy.js';
import { normalizedText } from '../logic/music.js';

const current = new Map(catalog.map(t => [t.id, t]));
const identity = t => `${normalizedText(t.artist)}\n${normalizedText(t.title)}`;
const legacy = new Map(legacyCatalog.map(t => [identity(t), t]));
const weights = genres => JSON.stringify(Object.entries(genres ?? {}).sort(([a], [b]) => a.localeCompare(b)));

// Refresh only our exact previous annotations. Never delete retired selections,
// rewrite provider identities, or replace user/source edits and personal styles.
export function refreshDemoAnnotation(track) {
  if (track.provenance?.kind !== 'curated' || track.provenance.revision) return track;
  const old = legacy.get(identity(track));
  const updated = old && current.get(old.id);
  if (!updated || (track.id.startsWith('demo-') && track.id !== old.id)) return track;
  if (weights(track.genres) !== weights(old.genres)) return track;
  if (!Object.entries(old.provenance).every(([key, value]) => track.provenance[key] === value)) return track;
  return { ...track, genres: updated.genres, primaryGenre: updated.primaryGenre,
    secondaryGenres: updated.secondaryGenres, provenance: updated.provenance };
}
