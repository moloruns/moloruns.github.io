# TuneScape — discovery quality and usability

Created December 2, 2026. Status: first implementation pass completed; human listening, deployed verification and optional catalog expansion remain open.

## Current scope

- Spotify is the only streaming-service integration required for this version. This supersedes the earlier requirement for both Spotify and Apple Music.
- Focus on genre/subgenre exploration and discovery. Emotion/feeling modes and additional search modes are deferred.
- Preserve the login-free sample, existing collection controls, local persistence and exports.
- Spotify-only integration does not by itself require replacing the public Apple catalog metadata fallback. That fallback is separate from Apple Music account connection and playlist import.
- Do not edit `prompt_log.txt`; it belongs exclusively to the user.

## Starting point

The app imports Spotify playlists, enriches genres, displays collection-relative subgenre placement and contours, reveals style names on zoom, and supports filters and per-song corrections.

New-song discovery still uses the 64-entry demo catalog with provisional AI-curated broad-genre weights. Source-backed subgenres currently support collection exploration; they do not yet support outside-collection recommendations. Automated tests establish implementation behavior, not musical quality.

## 1. Check and improve discovery quality

### First implementation pass

- [x] Audit the current discovery catalog: recording identity, duplicates, broad weights, source attribution, listening destinations, and coverage across genres and blends.
- [x] Prepare a small listening-review worksheet using existing fit-rating/export functionality where practical. Include a single-genre location, genre blends in different regions, and sparse or uncertain matches.
- [ ] Have the user judge whether recommendations fit their selected location. Record disagreements and missing coverage without treating unreviewed examples as verified.
- [x] Make provisional tags and unspecified-recording compositions clear in the interface. No structural catalog errors were found; musical corrections await listening/source verification.

### Next substantive improvement, if time permits

- [ ] Evaluate a bounded expansion and enrichment of the discovery catalog using verifiable song identities and traceable genre/style evidence.
- [ ] Keep artist estimates distinct from song annotations and catalog labels; retain explicit unknowns and ambiguous matches.
- [ ] Specify how finer styles should affect outside-collection discovery before implementing it. Collection-relative map position alone must not be presented as verified musical similarity.
- [ ] Enable subgenre discovery only where the catalog supplies suitable evidence; keep an honest empty state otherwise.
- [ ] Preserve exclusion of saved songs and duplicate recordings, and explanations tied to the evidence actually used.

Completion evidence: a documented set of human-reviewed recommendations, corrected catalog issues, and explicit remaining coverage limits. Catalog size alone is not the acceptance criterion. Do not make an unbounded live recommendation service or a trained regression model a prerequisite for submission.

## 2. Finish usability polish

- [x] Simplify streaming controls and setup copy to Spotify-only; remove Apple Music connection/import prompts from the active user flow. Keep the public metadata fallback separately explained where relevant.
- [x] Give a first-time visitor a short path: try the sample or import Spotify → explore the map → zoom for subgenres → inspect a song → discover and save.
- [x] Clearly distinguish collection exploration from new-song discovery, including the current catalog and subgenre limitations.
- [ ] Check progress, cancellation, partial results, reconnect prompts and service failures during import/enrichment. Preserve saved songs and personal corrections.
- [x] Make missing tags, unsupported map genres, no filter matches and no suitable recommendations understandable, with useful next actions.
- [x] Check map labels, controls, scrolling, song details and dialogs on desktop and phone-sized screens, including keyboard access and visible focus.
- [ ] Rehearse import → enrichment → exploration → discovery → save → refresh → export, fixing failures in that core journey before decorative work.

Completion evidence: the core journey is understandable and usable in desktop/mobile browser checks, with no lost collection edits or misleading success states.

## Implementation order and verification

1. Align Spotify-only UI and documentation, then audit discovery data and first-use behavior.
2. Make bounded catalog corrections and usability fixes supported by that audit.
3. Collect human listening judgments; decide whether catalog enrichment and finer discovery fit the remaining time.
4. Run checks appropriate to the changes and the core browser journey. Record results in `SPEC.md`/`REVIEW.md`.
5. Follow `AGENTS.md` history-search and fresh independent checker requirements before choosing recommendation changes. Include ordinary, different-genre and uncertain/no-match cases; do not claim unexecuted behavior passes.

The submission deadline remains December 2 at 11:59 p.m. America/New_York; this plan does not reset the original development window. Public deployment, deployed Spotify verification, latest-commit CI, the portfolio link and submission materials remain separate completion tasks from `plan.md`. Reserve time for those before expanding features.

## First-pass evidence — December 2

- `tests/catalog-audit.json`: all 64 entries structurally inspected, with zero invalid weight records or duplicate candidates. All 64 lack exact provider IDs/ISRCs; all weights remain provisional, three entries are compositions, and no entries have fine-style evidence. Source links were inspected structurally, not verified live. This audit does not establish recording identity or musical quality.
- `LISTENING_REVIEW.csv`: generated blank worksheet with 17 candidate judgments plus one sparse-result check across five cases. Human review is PENDING. Download from the app footer; save completed answers separately.
- `tests/execution.txt`: all 54 Node cases pass, including the public worksheet route and private-file restrictions.
- `tests/plan2-browser-execution.txt`: P01–P05 pass for Spotify-only UI, additive sample/reset controls, personal-tag persistence, empty-state recovery, simulated metadata outages/cancellation, exports and mobile layout.
- `tests/browser-execution.txt`: B01–B08 pass for the core desktop/mobile flow. No real Spotify authorization/import or human listening was performed in this pass.
- Broad ranking, catalog weights and subgenre placement mathematics are unchanged. No unsupported musical correction was inferred from structural checks.

Next: review the worksheet's candidates, then use those judgments and verified source coverage to choose bounded catalog corrections/enrichment. Real deployed Spotify import, full partial-import rehearsal, deployment/CI and submission materials are still open. Restart the Node backend once to enable the worksheet download route, then refresh the frontend.

## Expanded scope — navigation and catalog (December 2)

The user explicitly requested wheel/trackpad zoom, left-drag panning, a collapsible left sidebar, Add from map-song details, smaller on-contour labels, more than 100 base songs and in-page listening. These changes are implemented; see the current SPEC section and tests/navigation-browser-execution.txt. The catalog now contains 104 entries, including 101 tracks, and 18 additional model-interior points. Release references support identity; weights still need listening review. Spotify embeds support exact-ID imported songs and all 104 demo playback selections. The earlier 64-entry audit/counts above describe the first pass, not the current catalog. No catalog subgenre inference or ranking formula change was introduced.

## Genre expansion — December 2

Implemented the user's follow-up: Funk plus one shared Afrobeat / Afrobeats region, with style-dependent neighboring influences; Indie remains specific subgenres. Preserved the distinct source labels, refreshed eligible saved metadata locally, and added eight demo recordings with checked Spotify playback selections. Current catalog: 112 entries (109 tracks and three compositions). Provisional genre weights and subjective quality still need listening review; the blank worksheet now covers ten cases. See the final SPEC section for mapping decisions, cases and execution evidence.

## Catalog diversity and direct pairs — December 2

- Implemented the clarified cap: at most two selections per main artist, with four repeated main artists. The active catalog contains 112 entries across 108 main artists. Replaced 41 concentrated selections with 41 different artists and checked each replacement's Spotify embed identity. Retired IDs remain playable in saved collections.
- Revised demos to explicit primary categories and 19 supported blends. Sources support the genre interpretation; the shared 60/40 map convention is not an audio measurement. “On & On” is Soul/R&B. Old unmodified demo annotations refresh without overwriting personal edits or provider identities.
- Added visible controls for any two of the ten genres, a balance slider, and direct Two genres results. Presets use chosen tag coordinates rather than landscape midpoints. Every landscape selection can open the chooser; no third region overrides a specified pair. The landscape remains available for collection exploration.
- User clarified that Hip-hop/Electronic is an example of a general ambiguity. The implementation and checks cover all 45 pairs, including sparse combinations with no results.
- Render setup is the next external step. Blueprint now runs tests and omits deferred Apple credential prompts. SETUP.md gives a single-service frontend/backend path. No deployment or Git push has occurred.
