# TuneScape implementation blueprint

Latest scope decision, December 2: Spotify is the only required streaming integration for this version; Apple Music import is deferred. Emotion/feeling and additional search modes are also deferred. The next discovery-quality and usability work is queued in [plan2.md](plan2.md). This decision supersedes the earlier both-provider requirements below, which remain as historical planning context.

Status: local implementation built. The user reports successful Spotify playlist import on December 2; deployed Spotify import and genre coverage still need verification. Apple Music import is deferred by the latest scope decision. See SPEC.md, SETUP.md, and review evidence for scope and limits.
Created: November 30, 2026.
Updated: December 2, 2026 — initial JavaScript app implemented; clarified both providers, Render, and statistical ownership with the user.
Project: CMU Project 3 / Capstone 2.
Available working window: approximately 2.5 days. The published submission deadline is December 2 at 11:59 p.m.; use that deadline as the hard boundary.

## 1. Product goal and agreed priorities

Build an interactive music-discovery app where someone clicks an unexplored area of a musical map, discovers songs matching that location, and adds favorites to a TuneScape playlist.

The defining interaction is discovery by clicking the map. A point between jazz and rap should produce plausible jazz/hip-hop crossover recommendations, with an understandable explanation of why each song was selected.

Decisions established with the user:

- Implement in JavaScript: browser code, recommendation logic, backend, and tests. Use HTML/CSS for structure and styling; no Python or TypeScript requirement.
- Begin with a sample playlist and text/CSV input so the discovery loop can be built immediately.
- Streaming-service import is required for both Spotify and Apple Music, explicitly confirmed December 2. Neither developer setup is ready; the user has Spotify Premium and believes they also have Apple Music.
- Combine a landscape of genre regions, a constellation of song clusters, and an analytical view with explicit axes.
- Use the 2.5-day window to deliver a complete discovery loop, then integrate and validate the required providers. Access checks start immediately, rather than waiting until integration day.
- Center design discussions on the user's statistical perspective: similarity, weighting, uncertainty, data quality, and recommendation evaluation.
- Use the HW8 Agent Toolkit's history search and independent `fix-the-pattern` checker during implementation; see `AGENTS.md` and section 12.

This file is the working blueprint. Revise it as evidence changes the design, recording the reason for material decisions.

December 2 implementation decisions:

- Use native browser JavaScript modules with a dependency-free Node server, rather than Vite. This keeps the existing GitHub Pages path deployable without introducing a build system during the final day.
- The user can host the backend on Render. Configuration is prepared; deployment credentials/connections and actual deployment are not available in this session.
- The user clarified that the personal-code requirement discussed earlier applies to CS majors in their course context; as a statistician, they own statistical design, effective AI use, and evaluation. Do not require a personal code quota based on the earlier interpretation.
- Explore regression for recommendation quality, genre/emotion weights, and coordinate mapping as separate modeling questions. Start with a transparent baseline and user fit ratings; there is no labeled training dataset or trained regression model yet.
- The local demo catalog has provisional AI-curated tags. A verified primary enrichment API and human listening evaluation remain open requirements; do not describe the catalog as API-derived ground truth.

## 2. User journey

1. Open the app and immediately explore a sample playlist without signing in.
2. Optionally paste/upload a playlist or connect a supported streaming account.
3. See playlist songs positioned in labeled musical regions.
4. Hover, focus, or tap a song to inspect its title, artist, tags, and available metadata.
5. Click an empty location to request discoveries matching that musical neighborhood.
6. Read a short ranked list with explanations and data-source context.
7. Add a song to a local TuneScape playlist; see its marker appear on the map.
8. Open an available listening link. Keep the saved TuneScape playlist across refreshes and allow export.

Import, local playlist editing, streaming-service playlist write-back, and embedded playback are separate capabilities. Initial required integration means real playlist import, not merely a button linking to a service. Local additions must not imply they have updated Spotify or Apple Music.

## 3. Scope and completion criteria

| Capability | Delivery decision | Acceptance condition |
| --- | --- | --- |
| Click-to-discover genre map | Core, first build | Different regions yield meaningfully different, explained recommendations. |
| Landscape and constellation | Core, shared map | Named genre regions contain selectable song markers, with a clear legend and navigable layout. |
| Analytical axes | Planned second view | Axis labels have defined units/meaning; coordinates use available data rather than fabricated values. |
| Sample playlist | Core | Works on the public URL without authentication. |
| Text/CSV input | Initial input method | Valid rows import; ambiguous, unmatched, and invalid rows are reported. |
| Spotify import | Required integration | An authorized eligible account can select and import an accessible playlist on the deployed app. |
| Apple Music import | Provisionally required integration | An authorized eligible account can import a library playlist on the deployed app. |
| Discovery catalog | Core | Contains real songs outside the loaded playlist and enough crossover examples to evaluate discovery. |
| Save/export playlist | Core | Add/remove prevents duplicates, survives refresh, and exports a useful track list. |
| Listening links | Core | Available service links resolve to the intended recording or are clearly labeled as searches. |
| Mood, BPM, era modes | Staged expansion | Enable only after verifying sufficient coverage and defining each attribute. |
| Region mode | Conditional on data | Clearly identifies whether region means artist origin, musical tradition, or another documented attribute. |
| Embedded playback and service write-back | Later expansion | Add only after the core and required imports pass; requires separate authorization and behavior checks. |

Sample input is an early milestone and a permanent demo option. It does not fulfill the streaming import requirement. If provider access blocks a required integration, record that requirement as blocked and discuss the concrete limitation; do not silently mark it complete or optional.

## 4. First implementation session: remove uncertainty

Complete these checks before committing to provider-specific UI or a large catalog:

- Obtain a representative list of approximately 15–20 songs, including jazz-rap crossovers, multi-genre songs, obscure tracks, and different releases of the same song. Use a provisional sample while waiting for user selections.
- Check which developer accounts, credentials, and subscriptions the user already has. Keep credentials out of chat, source files, and logs; configure them locally or through hosting secrets.
- Verify one real playlist read for each required streaming provider using the actual account access available. Record eligible playlist types, pagination, scopes, and failure cases.
- Compare metadata candidates on the sample: track identification success, genre/subgenre coverage, permitted use/caching, request limits, and authentication requirements.
- Consider Last.fm tags and Audiomack metadata as candidates, not confirmed dependencies. A streaming catalog's existence does not prove it supplies BPM or mood.
- Choose one primary enrichment source after this check. Keep provider-specific code behind small adapters.
- Identify a hosting path for the JavaScript backend and test an early deployed frontend-to-backend request.

Timebox initial investigation to roughly 60–90 focused minutes. A timebox limits investigation; it does not turn missing credentials into a working integration. Continue the independent map work if account setup is pending, and surface the exact blocker early.

Known provider considerations, checked November 30, 2026:

- Spotify development mode requires the app owner to have Premium and allows up to five authenticated, allowlisted users. Preserve a login-free sample experience for public visitors. See [Spotify quota modes](https://developer.spotify.com/documentation/web-api/concepts/quota-modes).
- Do not design around access to Spotify Audio Features, Audio Analysis, or Recommendations for a new app. See [Spotify endpoint changes](https://developer.spotify.com/blog/2024-11-27-changes-to-the-web-api).
- Confirm current playlist endpoints and response fields when implementing; do not copy an older tutorial unquestioningly. See [Spotify migration guidance](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide).
- Apple Music integration involves MusicKit authorization and developer-token setup. Verify account eligibility and actual library access before promising a working connection. See [MusicKit](https://developer.apple.com/musickit/).
- Candidate metadata references: [Audiomack API](https://audiomack.com/data-api/docs) and [Last.fm track tags](https://www.last.fm/fr/api/show/track.getTopTags).

## 5. Musical data and recommendation model

### Shared track representation

Normalize provider responses into a common JavaScript data structure:

- Internal track ID, title, artist names, and provider IDs/URLs.
- ISRC and duration when available, helping distinguish recordings.
- Genre/subgenre tags and normalized weights.
- Optional BPM, mood attributes, original release year, and clearly defined region.
- Per-attribute provenance: source, retrieval date, and whether the value is observed, inferred, or manually curated.
- Match status and missing-data flags.

Use explicit unknown values for absent metadata. Do not convert missing BPM to zero or assume missing mood means neutral. Artist-level tags may be a fallback, but must remain distinguishable from track-level tags. Preserve remixes/live versions when they are different recordings; flag ambiguous matches instead of automatically choosing one.

### Catalog and input

Maintain two distinct collections: the user's current playlist and the broader discovery catalog. Imported songs alone cannot provide new-song recommendations.

Start with a modest, inspectable catalog, approximately 60–100 tracks if data collection permits, containing several genres and crossover examples. Expand from the verified metadata source. Curated annotations are acceptable if labeled and sourced; do not invent measurements or present guesses as API facts. Cache only what the provider permits.

Text/CSV input initially supports artist and title, with optional provider URL/ID. Preserve unresolved rows in an import summary. Handle quoted commas, blank lines, duplicates, and partial metadata.

### Genre map and click interpretation

1. Define a small initial vocabulary of major genres and curated aliases/subgenres.
2. Normalize positive tag weights into a genre vector. Tag frequency is a heuristic signal, not a calibrated probability.
3. Place labeled genre anchors in stable positions. Use weighted anchor positions as the initial layout for songs.
4. Translate a clicked map position into normalized genre affinities using a smooth distance-to-anchor weighting rule.
5. Rank eligible discovery tracks against that target vector using cosine similarity as the initial baseline.
6. Exclude current playlist songs and duplicate recordings; use stable tie-breaking.
7. Explain results using the strongest shared genre signals. Mark weak matches, and show an honest empty state when there is insufficient evidence.

Treat anchor arrangement, falloff, minimum-match threshold, and subgenre mapping as design parameters to evaluate with listening examples. Do not claim the layout is an objective geography of music.

Keep visual overlap adjustments separate from musical scores. A small collision-avoidance offset must not change a recommendation. A two-dimensional projection loses information; rank with the genre vectors rather than only pixel distance.

### Other map dimensions

- Analytical view: start with two selectable genre-affinity axes, using the same normalized tag model. Label these as relative tag weights, not measured acoustic percentages.
- BPM/era: add quantitative axes only when coverage is sufficient; display units and distinguish original release from reissue dates.
- Mood: define the attributes before implementing, such as perceived energy and emotional tone; distinguish these from lyrical sentiment.
- Region: define the meaning and source before enabling. Show unknowns separately.
- Preserve the selected song and playlist across view changes. Explain what proximity means in each view; numeric-axis discovery must score the displayed attributes, not silently reuse a different interpretation.

## 6. Interface blueprint

Use one shared map component rather than three unrelated applications:

- Landscape layer: restrained genre-region shading and labels.
- Constellation layer: song points, selection highlights, and limited optional relationship lines.
- Analytical view: explicit selectable axes, with the same tracks and detail/recommendation panels.

Desktop layout: compact import/view controls, a large map, and a discovery/playlist side panel. On phones, use a full-width map and a collapsible results panel.

Support zoom/reset, touch selection, visible focus states, keyboard-accessible song/results lists, and a keyboard alternative for choosing a discovery location. Use labels and shapes as well as color. Keep transitions restrained and respect reduced-motion preferences.

Design loading, empty playlist, unmatched import, no close recommendations, missing metadata, authorization denial/expiry, rate limiting, and service outage states alongside the happy path. Preserve local playlist edits when a request fails.

## 7. JavaScript architecture

Proposed starting stack:

- Frontend: plain JavaScript ES modules, HTML, and CSS; no build step in the first implementation.
- Map: SVG for the initial catalog size; use a focused visualization helper only if it saves meaningful work. No WebGL requirement.
- Backend: Node.js built-in HTTP server for public configuration, MusicKit signing, health checks, and optional frontend hosting.
- Persistence: browser local storage for the user's small TuneScape playlist; a versioned catalog file/cache for discovery data. Neither is being claimed as a database requirement.
- Tests: Node's built-in test runner for deterministic logic, with mocked provider responses.
- Hosting: frontend under the portfolio's TuneScape path, plus a compatible Node host for the backend. Confirm the repository's publishing configuration before selecting build output paths. GitHub Pages alone does not execute a Node backend.

Proposed structure, to create during implementation:

```text
TuneScape/
  plan.md
  index.html
  package.json
  src/
    main.js
    styles.css
    map/                 # rendering, interactions, view state
    logic/               # normalization, matching, ranking, import parsing
    services/            # frontend API clients
    storage.js
  server/
    index.js
    providers/           # Spotify, Apple Music, metadata adapters
  data/                  # sample playlist and permitted catalog data
  tests/                 # deterministic fixtures and tests
  README.md
  prompt_log.txt
  REFLECTION.md
.github/workflows/
  tunescape-tests.yml
```

Separate pure calculations from DOM and network access. Choose authentication flows after checking provider guidance; validate redirects/state and request only needed scopes. Keep private keys/client secrets on the backend, use environment variables, and keep tokens out of URLs/logs and exported playlists. Never put a private secret in a frontend build-time variable. Render imported text safely.

Use bounded requests, cancellation or stale-response protection, and friendly retry behavior so rapid map clicks/import changes do not show outdated results.

## 8. Work sequence across 2.5 days

Calendar availability is not a commitment to 60 hours of work. Keep focused work blocks and reserve the final half-day for finishing and submission. Do not schedule beyond the actual deadline.

### Day 1: prove the discovery experience

- Run the provider/data feasibility checks and identify account setup dependencies.
- Initialize the JavaScript project, normalized track schema, and representative fixtures.
- Implement a baseline genre model and recommendation function with tests.
- Build the sample playlist, landscape/constellation map, and click-to-discover panel.
- Add local playlist changes and listening links.
- Deploy an early usable version, including a backend connectivity check.

Exit condition: a visitor can click between two genres, inspect plausible discoveries, and save a song. Record examples where the model behaves poorly and adjust based on evidence.

### Day 2: required imports and coherent views

- Complete real Spotify and Apple Music import adapters, starting with whichever has usable credentials first.
- Normalize imported tracks, resolve metadata, and show partial-import summaries.
- Finish text/CSV import and playlist persistence/export.
- Add the analytical genre-affinity view and preserve selection across views.
- Improve mobile interactions, overlap handling, recommendation explanations, and error states.
- Add BPM, era, or mood only after the core and integrations are working and the data justifies the mode.

Exit condition: each required provider has either passed an actual deployed import check or has a documented external blocker surfaced to the user. A sample-only app is not completion of the required integration scope.

### Final half-day: verify and submit

- Freeze feature additions; resolve failures affecting the core experience.
- Test the deployed app on desktop and phone-sized screens, including login-free/incognito access.
- Verify the latest commit's CI result and public portfolio link.
- Finish project-specific documentation and check that the prompt log includes significant prompts verbatim.
- User writes the reflection independently, records the deployed demo video, checks viewing access, and submits the form.
- Recheck the exact submitted URLs and leave time before the deadline.

If time is tight, remove extra metadata modes, decorative effects, embedded playback, and service write-back first. Any change to a required import needs an explicit scope decision, not silent omission.

## 9. Verification and evidence

Use the HW 9 setup on `pokejam-tests` as a reference. Its workflow currently runs PokeJam's Node tests; TuneScape needs its own tests and workflow on the branch used for this project. Do not merge unrelated branch changes just to copy the pattern.

Initial meaningful test groups:

1. Genre blending: curated crossover fixtures rank sensibly at the midpoint, and a click near a single anchor changes the ranking as expected.
2. Eligibility: existing playlist recordings and duplicates are excluded; ties are deterministic; input data is not mutated.
3. Missing/weak data: unknown or unusable tags yield a defined result, without NaN coordinates or invented values; weak matches are not labeled strong.
4. Import normalization: quoted CSV, ambiguous titles, duplicate IDs, and representative provider pages normalize correctly; partial failures remain visible.
5. Interaction correctness: map-coordinate transforms remain correct after zoom/resize, and stale requests do not replace newer results.

Keep routine CI independent of live credentials and provider availability. Separately perform live import checks with authorized accounts and manual browser checks for clicking/tapping, keyboard access, persistence, and error recovery. Compare the first recommendations against a small human-reviewed set; a passing algorithm test alone does not establish musical usefulness.

## 10. Assignment and documentation

Target substantial visualization and thoughtful third-party API usage as the two technical categories, with frontend/backend communication as additional substance. Do not count a local JSON file as a database or ordinary SVG rendering as WebGL.

Maintain separate project README, prompt log, and reflection files. The user writes the README and unaided reflection under the assignment's rules; label any AI-generated documentation as required. Record actual prompts, tools, decisions, changes, and test results as work happens, with honest incremental commits. Include SPEC.md/REVIEW.md if adopting the assignment's referenced agentic workflow. Deliver a public demo, portfolio link, demo video, submission form, and passing latest-commit CI. Prepare to explain the architecture and statistical choices in the oral exam. See the [assignment](https://www.cs.cmu.edu/~113/project3.html#requirements).

Keep attribution specific to this project and the required documentation. Record contributions accurately and focus design discussions on the statistical model, musical usefulness, and user experience.

## 11. Inputs to resolve at implementation start

- Both streaming services are mandatory (confirmed December 2).
- Neither developer setup is ready (confirmed December 2). Spotify Premium is available; Apple Music subscription needs confirmation. Developer account creation/configuration must precede live authorization checks.
- A representative playlist or short artist/title list; meanwhile use a provisional sample.
- Preferred genres and a few examples of recommendations the user considers good or bad.
- Render is the chosen backend host. Actual account connection/deployment and any strict zero-cost constraint remain unverified.

These inputs do not block the initial data model and sample discovery loop. They do gate live provider integration and final hosting choices.

## 12. HW8 Agent Toolkit: implementation and review workflow

Source: [moloruns/Agent-Toolkit](https://github.com/moloruns/Agent-Toolkit), inspected local commit `8cc295f183a5940f8d2d6d4f738f3403faa2f742`.

### Setup completed on December 2

- Installed the original `fix-the-pattern` skill at `../.agents/skills/fix-the-pattern/SKILL.md`, pinned to the inspected commit. The installed file matches the local toolkit's skill.
- Registered the read-only `prompt_history` stdio server in the local Codex user configuration, preserving other settings. It runs the existing sibling checkout's `.venv/bin/python` and `server/history_server.py` under `/Users/mook/Documents/GitHub/Agent-Toolkit`.
- The toolkit is development tooling. Its existing Python server does not change TuneScape's JavaScript implementation language or become an application dependency.
- Ran the toolkit's 15 existing tests from its repository root: all passed, including the MCP transport search/error test.
- Independently connected over MCP stdio, listed `search_prompt_history`, and retrieved the user-attributed Game Finder instruction at source line 416 using `specific examples`. This confirms local transport and retrieval, not attachment to this running chat.
- Added `AGENTS.md` so the implementing agent has explicit instructions to use the toolkit and respect the checker/implementer separation.

The implementation session on December 2 successfully called `search_prompt_history` through the attached MCP tool. It recovered the user-attributed Game Finder example-generalization instruction at lines 415–416, read the complete truncated record and later corrections directly, and used the installed checker skill. Earlier transport checks alone were not treated as session attachment evidence.

### Apply the toolkit to TuneScape

1. Read current requirements and examples; recover relevant prior intent using short, project-filtered history queries.
2. Express the general requirement in a sentence before selecting a recommendation mechanism. The jazz/rap midpoint is an example of genre-mixture discovery, not a special case to hard-code.
3. Prepare a proposal and explicit cases for an ordinary request, a different combination, and an ambiguous/no-good-match request. Include source references and execution evidence as they become available.
4. Have a fresh checker session invoke `$fix-the-pattern` against the proposal or implemented diff. The checker reports underlying intent, general mechanism, varied cases, and calibrated claims using the skill's status categories.
5. The implementing agent addresses supported findings and reruns relevant checks. Save review evidence in `REVIEW.md`; maintain `SPEC.md` for the agreed behavior/cases when adopting this workflow.

The history tool searches seven HW3–7 logs, not TuneScape's developing history. Read this plan and `prompt_log.txt` directly for current decisions. Historical source attribution and later corrections matter; a missing keyword result is not proof that no decision exists. Keep old logs in the toolkit rather than copying them into the app.

### Handoff and portability

Start the next implementing agent in this repository and ask it to read `TuneScape/AGENTS.md` and this plan, then verify `search_prompt_history` before using historical claims. An independent checker should start with explicit artifact paths and current requirements, without the producer's inherited reasoning.

The skill lives in this repository; the MCP registration is local to this computer and depends on the sibling toolkit checkout. Another machine needs the toolkit's documented environment setup and its own MCP registration. This setup does not claim that every hosted agent can run a local stdio server.


## December 2 — missing Spotify tags

User reports all imported songs show “genre data unavailable.” General requirement: imported songs need source-backed genre information beyond the demo catalog; distinguish recording metadata, artist estimates, unsupported tags, and absent evidence. Saved imports must be repairable without duplicate songs.

Implemented a provisional Spotify artist fallback using single-artist lookups by Spotify ID, with recording-ID recovery for older saved imports. It runs after import and reconnection, and can be retried via Your collection → Find missing tags. Existing usable genres take precedence. Each classified artist contributes equally after its recognized tags are normalized; raw artist tags and classification counts are retained. Missing/unsupported evidence leaves a song unmapped. Requests run sequentially and reuse artist responses within a batch; errors stop the batch with completed updates retained and an explicit retry option. Stop cancels pending updates.

This is a bounded fallback, not a claim to have chosen or validated the primary track-level enrichment source. Spotify documents artist genres as deprecated and possibly empty: https://developer.spotify.com/documentation/web-api/reference/get-an-artist . No extra developer credential or Render deployment is needed for this fallback. MusicBrainz public recording search was probed with Nujabes/Feather; the highest result was a bootleg, reinforcing the need for recording identity checks before adopting search-based enrichment. Last.fm would require separate API setup; no credential is available. A representative source comparison and human validation remain open. User supplied no individual songs, reporting the issue affects all tracks; automated checks therefore use explicit fixtures, not a measured sample of their playlist.


## December 2 — Spotify returns no artist genres; add catalog fallback

User reports 0 estimates for 24 songs. For the concrete song Last Time / Shungu, Liv.e, the saved source evidence says both artists have no tags. This is an upstream coverage gap, not evidence for inventing genre weights or expanding aliases until a title maps.

General requirement: obtain source-backed tags independently of Spotify's empty artist fields, match complete recording descriptions conservatively, distinguish absent/unsupported/conflicting evidence, and repair existing saved imports. Implemented Apple's public iTunes Search as a broad catalog fallback after artist lookups, or directly when not connected to Spotify. It needs the local Node backend or configured Render backend, but no MusicKit account, subscription, API key, or Spotify reconnection. Existing useful tags retain priority.

Source selection evidence: the live 15-entry provisional sample in tests/catalog-live-execution.json produced 7 supported matches, 2 unsupported broad labels, 3 conflicting-label cases, and 3 no-matches (including an intentionally nonexistent recording). Last Time matched Alternative Rap. This is only one song from the user's actual playlist; the other 23 remain unverified. MusicBrainz search had previously shown ambiguous recordings and incomplete tags; no Last.fm key is available. This fallback is useful but does not fulfill the richer primary multi-tag-source evaluation requirement. Broad catalog labels cannot infer genre mixtures, mood, BPM, or subjective similarity.

Catalog selection uses complete normalized artist credits (provider separators tolerated), exact normalized title with version words preserved, and duration within two seconds when available. Multiple eligible entries must agree on a nonempty raw genre label; conflicting labels stay ambiguous. Missing/unsupported matches remain unmapped; unsupported source tags are shown in the collection. Matched genres are labeled Apple catalog estimates, and no catalog ID is attached as a verified provider ID. Raw candidate metadata and source links are retained. Requests serialize at >=3.1-second spacing (Apple documents approximately 20/minute), cache public results for 24h with a 500-query bound, cap queued work at 8, and honor cancellation/timeouts. The fixed endpoint accepts only bounded artist/title inputs.

Official source: https://performance-partners.apple.com/search-api . Live browser check L01–L02 used real public metadata through the backend for a seeded Last Time entry, verifying saved tags and map placement. No user account or existing user browser storage was accessed. Refresh alone cannot load the new backend route: the user must restart their local server once, then Find missing tags. An old server returns explicit restart instructions.


## December 2 — actual 24-song coverage investigation

User provided a collection CSV with 12 sample songs and 24 imported songs. Automatic review initially rejected external batch disclosure; the user subsequently explicitly authorized the Apple artist/title lookups and later MusicBrainz lookups for the remaining 12 songs. No user account credentials, audio or lyrics were accessed. Full results remain in gitignored .local/playlist-coverage.json.

Live Apple results exposed a general featured-credit formatting mismatch. Added complete credit reconciliation across explicitly labeled feat./ft./featuring title blocks and artist fields, preserving lead identity, guest identities, version words and duration tolerance. This recovers one additional title/artist match; the CSV has no duration, so actual browser coverage still needs checking. Added source diagnostics showing returned entries and title/credit/duration filtering in song details.

Coverage without durations: 7 supported before, 8 after; 3 unsupported, 1 ambiguous, and 12 still no-match. The user's duration-aware browser previously had 4 unsupported and 0 ambiguous. Worldwide, African and Afro-Beat labels are outside the current eight-anchor model; they were not assigned to unrelated genres. Broadening title queries did not recover additional qualifying entries. The MusicBrainz evaluation produced five nonempty searches without recording tags, four empty searches, and three repeated503 errors; this does not establish a useful fallback for this playlist, so no MusicBrainz app integration was added. Further automatic coverage requires better metadata and/or verified recording IDs, and genre-model expansion for unsupported musical traditions. Do not describe the whole tagging issue as solved.

## December 2 — stats.fm source evaluation and integration

The user approved evaluating Last.fm, then chose stats.fm after its paid-access requirement was identified. [Last.fm's November 26 announcement](https://support.last.fm/t/api-update-pro-will-not-be-required-to-use-scrobbling-methods/121188) makes Pro required from December 1 for new keys and non-scrobbling methods. No Last.fm key was configured or integration implemented. User instruction: never edit prompt_log.txt; AGENTS.md now records this ownership explicitly.

Evaluated stats.fm's [public API contract](https://api.stats.fm/docs/openapi.yaml), [official client](https://github.com/statsfm/statsfm.js), and live public catalog. Its public artist lookup by Spotify ID returned genres without login or an API key. The client library is open source; this does not establish that the hosted service or its data have an unrestricted open-data license. No deployment, account access, or publishing action was taken.

The 24-song title/credit audit found 14 artist-estimate candidates, 4 unsupported and 6 no-text-match results, including 10 potential additions to Apple's coverage. Production uses exact saved Spotify artist IDs instead of selecting artists by name. The new backend adapter supplies bounded, cached, serialized public ID lookups; the app runs it after Spotify artist lookup and before Apple. Existing tags/IDs/evidence are preserved, missing and ambiguous identities stay unknown, and all new tags are labeled stats.fm artist estimates. Both automatic Spotify import and manual repair use this flow. No stats.fm credentials or Render setup are required locally; the backend needs restarting once to load the new endpoint.

42/42 Node tests and four browser checks pass. The live browser check uses a seeded Shungu/Liv.e song and actual public artist metadata. Independent review identified a legacy recovery/outage edge; recovered artist IDs now persist before subsequent genre requests, with C42 verifying stats.fm continuation and cancellation. No user's Spotify token or browser storage was read, and the CSV lacks actual Spotify IDs/durations, so full real playlist coverage remains unverified. Four audited songs still have unsupported musical traditions; genre-model expansion and listening validation remain separate work. Full playlist audit stays in .local/, ignored by Git.

## December 2 — finer styles and per-song annotations

The user selected collection/map filters and song-level corrections as the first subgenre change, ahead of outside-collection discovery. Existing source labels are now a separate dimension from broad map weights. Filters require all selected styles, can exclude artist estimates, and retain unsupported styles without inventing coordinates. User song annotations override source suggestions, can deliberately be empty, reset to source metadata, persist locally, and export as JSON. Stats.fm artist estimates are never relabeled as song observations. New Apple imports retain raw genre names as well as the broad vector.

The current stats.fm v1 track schema has no genre property, consistent with the public response checked for catalog track 12873700. The published schema also describes a newer TrackRelease.genres field, but a direct v3 track URL returned 404; useful song-level coverage is not established. The current integration continues to use public artist metadata. The first version makes these estimates inspectable and correctable; it does not claim audio analysis or verified subgenre recommendations. Discovery returns to the broad demo catalog when filters are cleared.

Producer validation: C43–C46 cover fine evidence, varied conjunctions, uncertain/missing sources, override/reset/persistence, and Apple raw labels. ST01–ST04 cover browser filtering, editing, background-update preservation, escaping, JSON export and mobile layout. Full inventory is in SPEC.md; execution is in tests. The user-owned prompt_log.txt was not edited.

## December 2 — subgenres shape the landscape

The user chose collection-relative subgenre difference as the meaning of distance from a main genre cluster. Implemented weighted collection tag profiles, cosine-based radial offsets around broad mixture positions, approximate local PCA directions, and contours from the resulting visible collection density. The prior version’s unchanged-map-position limitation is superseded: song styles now affect Landscape positions and contours while broad weights and Axes remain unchanged. Missing styles do not count as evidence of centrality. Filtering hides songs without refitting positions; modifying the collection/tags or artist-estimate inclusion refits the model.

The UI provides a placement comparison toggle, explicit broad-only markers, profile differences and reference counts in details, and an explanation of approximate directions and metadata limits. Broad demo discovery remains separate; no external metadata or audio service was added. C47–C50 and LM01–LM05 specify ordinary/different/sparse/blend cases, density consistency, edits, persistence, toggles and mobile behavior. Full model parameters and limits are in SPEC.md. User-owned prompt_log.txt is untouched.

## December 2 — reveal subgenre names on zoom

Added source-backed labels and finer group contours at 1.5× Landscape zoom. Counts, artist-estimate attribution, collision handling and keyboard filtering make the terrain inspectable. Zoom now follows the selected song/location so edge genre regions are not cropped by a fixed center. Labels/contours honor filters and evidence inclusion; unknown metadata supplies no names. Ranking and song positioning remain unchanged. Complete C51–C54 and Z01–Z04 inventory and limits are in SPEC.md. prompt_log.txt remains user-owned and untouched.

The independent zoom-label review identified an offscreen global anchor hiding a visible same-style member. Labels now choose anchors and counts from members inside the current view; singleton rules apply to that subset. The exact blended-genre regression passes at both 1.5× and 2.5× (C54), and in the browser (Z04). All 54 Node cases, four zoom-label browser cases, five landscape checks and eight general smoke checks passed. The smoke pointer test now scrolls the map into view and verifies an empty click target before testing coordinate conversion.

## December 2 — plan2 first implementation pass

Implemented Spotify-only active import/listening UI, first-use demo/import guidance, additive demo exploration, search/style recovery, missing-map explanations, provisional discovery labels and explicit composition cards. Public Apple catalog enrichment remains separate from streaming import. An offline 64-entry audit and five-case blank listening worksheet document identity/metadata limits; no musical weights or ranking rules were changed. First-pass tests pass; human listening and real deployed import are pending. Current task status and evidence are in plan2.md. prompt_log.txt remains untouched.
