# TuneScape implementation specification

AI-generated working evidence, December 2, 2026. This is not the student's README or reflection.

## Current requirements

Discover real music by clicking an arbitrary genre mixture, explain the match, and save discoveries to a persistent local playlist. Generalize across genres; matching only one material part of a mixture is insufficient. Provide landscape/constellation and explicit-axis views, sample/text inputs, and both Spotify and Apple Music playlist import. Missing data stays unknown. Provider write-back and embedded playback are outside this implementation.

The user confirmed both providers, Spotify Premium, possible Apple Music subscription, Render hosting availability, and neither developer setup ready. They clarified that their course responsibility centers on statistical design and effective AI use rather than a personal code quota. They want to explore regression for recommendations, genre/emotion weights, and coordinates. No labeled training set or regression outcome definition has yet been supplied. The app collects optional fit ratings, but trains no model.

## Implemented baseline

- Eight fixed genre anchors. Normalize recognized positive tags; aliases are genre-level rules, never song-specific adjustments. Unknown tags contribute no weight. Missing genres give no map coordinate.
- Landscape positions are weighted anchor means. Display offsets are separate from scoring. Pointer transforms account for zoom and SVG letterboxing.
- A click yields normalized affinities proportional to `(squared distance + .0016)^-2`. The layout is a design choice; weights are not calibrated probabilities.
- Rank full genre vectors by cosine similarity. Require cosine >= .82 and candidate weight >= .12 for every target component >= .22. Thresholds are provisional. Exclude playlist recordings and deduplicate candidates; tie by ID. No eligible candidate means an empty result.
- Analytical mode uses Euclidean distance on the two displayed genre weights, accepts distance <= .18, and does not silently use the landscape target. A point at zero on both axes can match a song belonging to other genres; the UI discloses this.
- Local catalog: 64 entries, 12 initial sample entries. Tags are AI-curated demo estimates awaiting human listening review. References are explicitly labeled; most Last.fm URLs are unverified lookup links. The Bonobo release page was inspected, but no source establishes the numeric weights. Three classical entries describe compositions without a specific performer/recording and are marked in details.
- Text input strictly matches artist/title against this catalog. It reports unresolved rows without assigning invented genres. Provider imports retain unmatched tracks in the playlist without map positions. Distinct explicit ISRCs stay distinct.
- Add/remove persists locally; CSV export contains only artist/title. Fit ratings export their target, candidate genre weights, judgment, and baseline version for future evaluation. No training claims.
- Spotify uses PKCE, state validation, short-lived in-memory access tokens, read scopes, and `/playlists/{id}/items`. Apple uses MusicKit user authorization and a short-lived ES256 developer token signed on the backend. Both paginate and surface partial failures. The Node server allows only public frontend files and API routes.

## Complete automated case inventory

Every case below is executable in `tests/*.test.js`; `tests/execution.txt` records the run. Synthetic fixtures establish mathematical behavior, not perceived musical quality.

| ID | Explicit input | Expected judgment and rationale |
| --- | --- | --- |
| C01 | Click jazz anchor; candidates pure jazz, pure hip-hop, 50/50 blend | Pure jazz first; when already saved, no candidate sufficiently matches. Ordinary case. |
| C02 | Click midpoint jazz/hip-hop; pure and balanced candidates plus actual demo catalog | Balanced candidate only among synthetic candidates; real results cover both material genres. A mixture cannot be satisfied by one half. |
| C03 | Click rock/electronic midpoint; then explicit 20/80 target | Balanced candidate first at midpoint, 20/80 candidate first for skewed target. Demonstrates another pair and sensitivity to proportions. |
| C04 | 50/50 jazz/hip-hop with only jazz/unknown candidates; uniform eight-genre target; invalid weights | Empty results; no NaN positions, no invented metadata. Closest available is not necessarily acceptable. |
| C05 | Duplicate ISRC, distinct live ISRC, saved recording, equal scores | Duplicate exclusion, alternate recording retained, stable ties, unchanged inputs. |
| C06 | Axes at (.5,.5), (0,0), (1,1), candidates blend/other/pure | Displayed-axis matches, legitimate zero weights, impossible-region empty result. |
| C07 | CSV header reversal, quoted commas/quotes/newlines, duplicates, ambiguous recordings, missing rows, text and export round trip | Valid rows resolve; each rejected row is reported; spreadsheet formula text is escaped. |
| C08 | Unknown provider recording and conflicting explicit ISRC | Preserve unknown track without a map point; do not attach conflicting catalog tags. |
| C09 | Pointer input under zoom and letterboxing | Correct underlying world coordinates. |
| C10 | New, deliberately empty, and inaccessible browser storage | Load sample only for absent storage; empty stays empty; failures give warnings. |
| C11 | Spotify current item wrapper, null song, episode, local file | Preserve identity and source; report unsupported entries. |
| C12 | Apple library song with/without genres and a video | Map known labels; unknown stays unknown; video reported. |
| C13 | Two provider pages; second-page outage | Read all pages or retain first page with an incomplete-import warning. |
| C14 | Off-origin next URL, cyclic next URL, HTTP 401/429 | Reject token-leaking URLs and cycles; show actionable failure messages. |
| C15 | Synthetic P-256 private key and fixed time | Verify JWT signature, ES256 header, origin array, one-hour lifetime. No live credentials. |
| C16 | HTTP requests for frontend, config, unconfigured token endpoint, disallowed origin, private files | Public assets/health succeed; private files excluded; missing setup explicit. |
| C17 | Nonadjacent 40% jazz / 60% electronic blend | The landscape's projected point does not recover the source mixture; axes at (.4,.6) return the blend. This explicitly tests the disclosed projection limit rather than forcing a particular song into results. |
| C18 | Frontend client ID plus empty, whitespace, absent or invalid backend ID | Keep the frontend client ID; the server's default empty configuration must not erase it. |
| C19 | Backend-only ID, or both frontend and backend IDs | Use the nonempty backend ID, preserving existing deployment precedence. |
| C20 | Neither ID configured; independent Apple readiness | Keep Spotify unconfigured without inventing an ID; Apple readiness does not depend on Spotify. |

Final local evidence: 17/17 Node cases pass. `tests/browser-smoke.mjs` generated `tests/browser-execution.txt`: eight local Chrome checks covering sample loading, add/remove and reload, alternate blend and ratings, axes empty state, CSV/setup errors, actual zoomed pointer input, mobile overflow, and uncaught exceptions. The independent review in REVIEW.md evaluated C01–C16 first; C17 and the storage-getter fix were added in response and checked separately.

Subsequent Spotify configuration repair: 20/20 Node cases pass. `tests/spotify-config-browser-execution.txt` records the real local backend returning an empty ID while the frontend still starts a correctly configured PKCE authorization request. That request was intercepted before network access to Spotify; live sign-in and import remain unverified. The user-configured public client ID is preserved.

## Verification boundaries and open requirements

The user reports Spotify playlist import now works locally. Live Spotify genre coverage, Apple Music import, deployed frontend/backend communication, primary track-level API enrichment, human-reviewed musical usefulness, and a trained regression model remain unverified. Current tests do not establish actual user authorization, service eligibility, or subjective song quality. Public deployment and latest-commit CI are pending. Existing GitHub Pages destination is preserved; no separate Sites hosting project is created.


## Spotify genre fallback — additional complete cases

Artist genres are provisional estimates for a recording. Normalize recognized tags within each artist, average classified artists equally, retain all raw tags, and label estimates in the collection and song details. Existing genres are preserved. Missing or unsupported tags receive no map position. Identity comes from Spotify IDs, never a title-only search. This applies to all songs, with no artist or title overrides.

| ID | Explicit input | Expected judgment and rationale |
| --- | --- | --- |
| C21 | Two arbitrary songs sharing an artist with jazz rap tags | One artist request; both mapped 50/50 jazz/hip-hop with artist-estimate provenance. Ordinary tagging case. |
| C22 | Three artists: three rock aliases, one deep-house tag, one unsupported tag | 50/50 rock/electronic; no extra weight for a longer alias list; evidence reports 2 of 3 classified artists. Different combination. |
| C23 | Empty/missing artist genres, or country plus unrelated/negated strings | No genre vector or map point; raw unsupported evidence retained. No-good-match case. |
| C24 | Saved song without artist IDs; mismatched returned recording/artist IDs | Recover artists through exact recording ID and keep original song ID; reject identity mismatch. |
| C25 | Existing provider soul tag conflicts with demo rock tag | Preserve existing source and genre; no fallback network requests. |
| C26 | Second artist request fails; retry after partial completion; cancellation before write | Completed updates retained, retry skips known tracks and fetches fresh missing metadata, late cancelled result discarded. |

Execution: tests/execution.txt records 26/26 passing Node cases. tests/spotify-genres-browser-execution.txt records G01–G06: reconnect guidance, existing-song repair, automatic new-import tags and unknowns, stop/removal during pending lookup, refresh persistence, and serialization of import with tagging. G06 holds a saved-song response while attempting a second import: playlist selection must stay disabled until the lookup ends. A pending playlist read also disables manual tagging in source. The browser assertion observes this disabled state with an already-tagged collection, so it does not independently isolate the reverse-race guard. Browser provider responses are fixtures; no actual Spotify access token or private playlist was read during these checks. User-reported import success is separate from genre-coverage validation.


## Independent catalog fallback — complete added cases

Requirement: empty Spotify genres must not prevent independent source-backed catalog tagging, and identity/genre uncertainty must remain explicit. Exact title and complete artist-credit comparison plus available duration (2s tolerance) select candidate descriptions. Version words are retained. All matching candidates must share one nonempty raw label. Tags are broad estimates, not verified recording IDs or audio measurements. Existing usable tags survive. Raw unsupported tags are visible without a map point. Spotify diagnostic counts distinguish absent and unsupported tags.

| ID | Input and expected judgment |
| --- | --- |
| C27 | Last Time / Shungu, Liv.e; Apple credits Shungu & Liv.e, matching duration and Alternative Rap → Hip-hop catalog estimate with source retained and no provider-ID replacement. |
| C28 | Teardrop / Massive Attack / Electronic → electronic; different title version, artist, kind or duration → no-match. Missing collaborator → no-match. |
| C29 | No candidates → no-match; Alternative → unsupported and visible; different or missing candidate labels → ambiguous; same-label duplicate entries → estimate; existing soul tags preserved. |
| C30 | Concurrent public queries → serial 3.1s request spacing and per-query caching; empty input rejected; outage not cached and retry succeeds. Fake clock verifies spacing without external calls. |
| C31 | Second catalog query fails → first update preserved; abort before write → no late update; backend404 → restart instructions. |
| C32 | Backend route validates inputs, returns slim public genre records, and enforces configured origins. |
| C33 | Spotify empty vs unsupported source arrays → distinct explanations. |

33/33 Node cases pass in tests/execution.txt. G01–G06 remain passing with updated G01 showing disconnected catalog fallback (fixture no-match). L01–L02 in tests/catalog-browser-execution.txt establish the real public catalog-to-backend-to-browser path for a seeded Last Time entry; L03 uses a simulated old backend to verify actionable restart instructions. The 15-query live sample is recorded separately, includes all outcomes, and does not validate the user's full playlist or musical accuracy. Exact matching intentionally misses some feature-credit/version formatting differences rather than silently conflating recordings.


## Uploaded playlist investigation — featured credits and match diagnostics

The current general requirement is to recognize the same complete credited recording description when services distribute featured guests between title and artist fields, without dropping guests, lead artists, versions, or duration checks. Artist/title examples must not become hardcoded genre assignments.

| ID | Input and expected judgment |
| --- | --- |
| C34 | You Deh Home / Melo-Zed, Lex Amor vs Apple title You Deh Home (feat. Lex Amor), artist Melo-Zed → Electronic estimate. An unrelated hip-hop fixture with two guests moved into a bracketed featuring field also matches. Different/missing guest, changed lead artist, live suffix, duration conflict, or removed Pt. 1 remain no-match. |
| C35 | Empty result set, different title, different credits, and duration mismatch → separate diagnostic counts preserved in source evidence. |

Implementation normalizes only explicitly labeled parenthesized/bracketed feat./ft./featuring blocks. Complete normalized credited-name sets must agree and lead artist must remain the same. Live/remix/instrumental and part/version words remain in the base title. Existing genre-source agreement requirements are unchanged. Song details expose search/title/credit/duration counts for subsequent lookup attempts. No source API, anchors, genre weights, or unsupported genre mapping was added during this investigation.

Recorded evidence: 35/35 Node cases pass; tests/playlist-coverage-execution.txt records the 24-song live-source audit. Without durations, the baseline was 7 supported, 3 unsupported, 1 ambiguous and 13 no-match; the repair yields 8 supported and 12 no-match, with the other categories unchanged. The user's browser reported 4 unsupported and no ambiguous; its stored durations are absent from CSV, so the text-only audit does not fully reproduce browser eligibility. Broader title queries did not add qualifying matches. MusicBrainz returned recordings without tags in five searches, empty results in four, and persistent errors in three; it was evaluated but not integrated. Full playlist findings are kept in gitignored .local/playlist-coverage.json, not published app assets.

## stats.fm artist metadata fallback

Requirement: improve missing-genre coverage with available public metadata, identify artists by the IDs retained during Spotify import, and keep artist estimates separate from track measurements. The user requested stats.fm after learning that Last.fm tag API access now requires Pro. No Last.fm integration or credential was added. `prompt_log.txt` remains user-owned and untouched.

The backend calls only the documented public stats.fm artist-by-Spotify-ID endpoint, with no account credentials. Each requested ID must appear in a returned artist's Spotify external IDs; zero matches remain missing and multiple matches remain ambiguous. Shared IDs are cached for one hour in a bounded process cache, requests are serialized with 1.1s spacing, and failed responses are not cached. Invalid IDs and batches over 50 are rejected. The frontend retains original Spotify IDs, existing genres, and prior evidence. Recognized tags are normalized within each classified artist, then those artists contribute equally. Unrecognized tags remain visible in selected-song evidence, without arbitrary map placement. Raw source tags can be noisy and are not verified musical truth.

Lookup runs automatically after Spotify import and through Find missing tags, after the existing Spotify fallback and before Apple. It also works disconnected when saved artist IDs are available. A stats.fm outage allows Apple fallback; Stop discards late responses. No browser-to-stats.fm credentials or private account details are used.

| ID | Explicit input and expected judgment |
| --- | --- |
| C36 | Two arbitrary songs sharing a Spotify artist ID and stats.fm jazz-rap tags → one request, jazz/hip-hop estimate, correct source label, original IDs and prior evidence preserved. |
| C37 | Artists with three rock aliases, deep house, and unsupported Afrobeat → equal rock/electronic weights from two classified artists, third artist's tags retained. |
| C38 | No result, unrelated returned ID, unsupported tags, duplicate matching identities, incomplete IDs, or existing tags → distinct unknown states or preserved existing genres; wrong frontend response IDs rejected. |
| C39 | Concurrent overlapping artist batches, elapsed cache lifetime, fetch failure/retry, malformed IDs, and oversized batch → spaced serialized requests, bounded cache reuse/expiry, retryable failures, validated inputs. |
| C40 | Second request fails; late response after Stop; old backend404 → completed work retained, no late update, explicit restart instruction. |
| C41 | Public backend route with unrelated source fields and disallowed Origin → slim genre/identity evidence only, input validation and existing CORS restriction enforced. |
| C42 | Legacy song successfully recovers Spotify artist IDs, then Spotify's artist endpoint fails → IDs persist through an identity callback, so stats.fm can tag the song; cancellation before identity delivery prevents a late identity write. |

Executed evidence: 42/42 Node cases pass in tests/execution.txt. tests/statsfm-browser-execution.txt records SF01 live public artist lookup/map/details/existing-tag preservation, SF02 reload persistence, SF03 simulated stats.fm outage followed by Apple fallback, and SF04 late-response cancellation. The browser uses an isolated seeded collection, not the user's stored playlist or real Spotify authorization. Automatic import calls the same findMissingTags path; its new stats.fm branch is browser-tested through the manual retry. C42 was added after independent review identified the legacy recovery/outage edge; the identity callback has Node execution and main.js wiring inspection, not an additional browser run.

Source audit: .local/statsfm-coverage.json contains 24 title/complete-credit searches and linked artist lookups (46 requests): 14 artist-estimate candidates, 4 unsupported, 6 without qualifying text matches. Ten candidates concern songs Apple did not map. This candidate evaluation is deliberately distinct from the production ID lookup and does not establish the exact number newly tagged in the user's browser. Audio accuracy and unsupported-genre expansion remain open.

## Styles, subgenres, and song corrections

The user chose filters and song-level corrections first, ahead of finding new songs by subgenre. Requirement: preserve finer source labels independently of the eight broad map weights, let users filter their collection by every selected label, and let per-song annotations override estimates without erasing source evidence. Musical genre/subgenre boundaries are not a strict tree, so the UI calls these “Styles & subgenres.” No title, artist, or example-specific ranking rules are used.

Existing stats.fm and Spotify artist evidence supplies style estimates; Apple matched/unsupported catalog evidence supplies catalog labels. Ambiguous source matches contribute no styles. New Apple imports preserve raw genre names, which older imports may have discarded. Generic broad labels are excluded from source facets; unrecognized specific labels (including styles outside the map) remain usable. Case, whitespace, hyphens, and a small explicit spelling-equivalence list normalize labels. No substring or parent-weight inference invents a subgenre.

Selected filters combine with AND. Artist estimates are included initially and can be excluded. A match can use tags from different credited artists; this remains a track associated with those artist profiles, not proof of a song-level mixture. Tags show their attribution in tooltips and original source details. Facet counts count each song once per style. Map markers and collection rows share the filter; songs lacking broad weights remain listed with an explicit unmapped count. Filtering keeps marker coordinates fixed. The later subgenre-terrain model below adds local placement changes when tags or the collection change. Demo discovery is unavailable while a style filter is active, with an explanation and a clear-filter action; the demo catalog has no finer evidence.

A `songStyles` annotation contains a normalized tag list, user source, and timestamp. Its presence supersedes all source suggestions for filtering, even when its list is empty. Reset removes the override and restores suggestions. Source evidence, recording IDs, and broad weights are preserved; background metadata updates also preserve corrections. Annotation editing is available for saved songs, has a 20-tag/80-character-per-tag limit, and survives reload. JSON export keeps user annotations and their original style evidence; the existing CSV remains a track list. Filters themselves reset on reload.

Complete additional case inventory (C01–C42 and earlier browser cases above remain applicable):

| Case | Inputs and expected judgment |
| --- | --- |
| C43 | Experimental Hip-Hop/Jazz Rap plus broad Hip-Hop/Rap → distinct finer labels with stats.fm artist provenance; spelling variants unify, Spotify raw tags are recognized, broad weights imply nothing further. |
| C44 | Jungle+Breakcore and Chamber Folk+Baroque Pop → require every selected label. A Jazz/Hip-hop vector alone, ambiguous identities, excluded artist evidence, and missing metadata cannot satisfy a fine label. Highlife remains filterable without a map point. Repeated collaborator tags count once per song. |
| C45 | Replace Alternative R&B/Neo Soul artist suggestions with user Jazz Rap/Experimental Hip Hop → override for filtering, retained evidence and broad base position. Empty suppresses suggestions, reset restores, invalid limits reject, storage persists. |
| C46 | New Apple Alternative R&B/R&B-Soul import retains fine raw tags with catalog attribution; unsupported Highlife catalog evidence filters without an invented position. |
| ST01 | Browser fixtures exercise both hip-hop and electronic conjunctions, artist exclusion, no-match state, unchanged coordinates, unsupported Highlife, and honest unavailable fine discovery. |
| ST02 | Save/reload/filter personal labels with artist estimates disabled, then save empty and reset → persisted precedence and restoration with original evidence retained. |
| ST03 | Save a correction while a genre lookup is pending, then deliver source metadata → broad metadata updates and personal correction both survive. |
| ST04 | Overlong and HTML-like tags, JSON export, 390px viewport and Escape dismissal → validation, text rendering, complete annotation export, no horizontal overflow and accessible dismissal. |

Execution records: `tests/execution.txt` (46 Node cases) and `tests/styles-browser-execution.txt` (ST01–ST04). Tests use fixtures; they establish behavior, not musical correctness or live metadata coverage.

## Collection-relative subgenre terrain

User request: factor subgenres into map contours and each song’s distance from a main genre center. Clarification: **Subgenre difference within my collection**, rather than a fixed external genre taxonomy. General requirement: use the available fine labels to position related profiles locally and let the resulting concentrations shape terrain, preserving broad blends and explicit unknowns.

`src/logic/landscape.js` computes a full-collection reference before any style filtering. Each song contributes a unit-length binary vector of its unique eligible style labels. For each broad region, the prototype is the mean of those vectors weighted by each song’s broad genre share. Unknown/empty styles and songs without a broad position do not enter prototypes. User annotations retain precedence; the artist-estimate checkbox controls evidence inclusion. At least two tagged songs must contribute to a region; a single song cannot establish relative placement.

For each supported region, distance is `1 − cosine(song tag vector, prototype)`, clipped to [0,1]. The local radius is 80 base-map pixels times the sum of distances weighted by the song’s broad mixture. Regions with fewer than two tagged peers supply no offset contribution; details list exactly the profiles used. The starting point remains the existing broad-weight barycenter, so pure-genre songs are displaced relative to that genre’s anchor and blends relative to their between-region base. The 80-pixel scale is a provisional display choice, not an empirically fitted musical distance.

Direction comes from two weighted principal directions of the within-region tag vectors (40 deterministic power iterations per direction), combined across a song’s broad mixture. The full-dimensional distance supplies the radius; PCA only supplies orientation. A residual outside the retained directions or cancelling blend directions uses a deterministic tag-derived bearing. This fallback angle has no musical semantics. Input/tag order is canonicalized for reproducible reloads. Two-dimensional compression can overlap distinct profiles; no exact pairwise-neighborhood guarantee is made. A maximum 3.3-pixel ID-derived overlap offset is display-only and excluded from distance and contours.

Terrain uses Gaussian density at the semantic song positions, with a fixed 40-pixel bandwidth on a 64×46 grid. Each visible collection song contributes its broad-region weights. Four contour levels (.18/.36/.58/.8 of each region’s own maximum) are interpolated with marching triangles. Shapes are concentration lines, not confidence intervals, popularity scores, or comparable probability levels across genres. Demo discoveries do not enter prototypes or terrain. Empty collections have no data contours. Filtering changes visible density without refitting song positions. Editing/removing/importing metadata invalidates the model; toggling artist estimates refits it.

Missing style metadata, a deliberately empty override, and insufficient peers retain broad-only placement and explicit labels. Unsupported broad genres stay unmapped even with fine tags. The comparison toggle disables local offsets; Axes retains the original broad-weight coordinates and has no density contours. Broad recommendation ranking and its limitations remain unchanged, with UI explanation that map clicks still use broad genres. Finer new-song discovery remains deferred.

Complete added case inventory (C01–C46 and previous browser cases remain applicable):

| Case | Inputs → expected judgment |
| --- | --- |
| C47 | Repeated Jazz Rap, partial Experimental Hip Hop overlap, and distinct Trap → same profiles coincide; partial profile is nearer than the distinct profile; increasing difference increases radius; title/artist text has no role; input is unchanged. |
| C48 | Jungle/Breakcore and Chamber/Traditional Folk plus a .4 Electronic/.6 Folk blend → the same rule works across regions; blend base is preserved; finite bounded coordinates and input-order reproducibility. |
| C49 | Missing or empty styles, Highlife without broad weights, a sole Rock peer, excluded artist metadata, empty override, disabled layout, empty collection → honest null/insufficient/disabled states or broad-only positions; identical supported profiles have zero style distance. |
| C50 | Density of actual semantic points, an explicitly shifted point, subset filtering, and a tag correction → contours move with positions, edits reshape them, empty/above-peak levels are empty, filters do not refit the model. |
| LM01 | Browser comparison toggle → changed song positions and contour paths; restoration is exact, details expose reference counts, unknowns remain explicit. |
| LM02 | Filter then exclude/restore artist estimates → filters keep retained coordinates but change terrain; evidence inclusion refits fine placement and restores reproducibly. |
| LM03 | Correct a song, reload, reset → positions and contours update, persist reproducibly and restore; broad weights survive. |
| LM04 | Switch to Axes and edit tags → axes coordinates stay unchanged, terrain is absent, control is disabled until Landscape returns. |
| LM05 | Empty collection, sample discovery, 390px browser → no invented contours, broad discovery still works, no horizontal overflow or uncaught exceptions. |

Execution: tests/execution.txt (50 Node cases), tests/landscape-browser-execution.txt (LM01–LM05). Fixtures validate mathematical/UI behavior; listening quality, source accuracy, and adequacy for larger real collections remain evaluation tasks.

## Subgenre names at closer zoom

User requested subgenres on the contours when zooming in. Landscape now reveals source-backed style names from 1.5× zoom, with a song count and `≈` when any counted tag relies exclusively on artist estimates. Labels group filtered, mapped collection songs inside the current zoom viewport by canonical style and dominant broad region; ties follow the existing genre order. Counts and artist markers describe those viewport members. Their anchor is an actual visible tagged member in the densest 36-pixel neighborhood, rather than a centroid that could fall into an empty gap. Unknown/unsupported broad positions do not produce labels; fine labels are never inferred from broad weights.

Groups with two or more songs receive two finer dashed concentration outlines (26-pixel Gaussian bandwidth, .4/.7 of the group's peak); a singleton gets a label but no cluster outline. Outlines are rendered for the labels that fit. Label text stays screen-sized, with collision checks against other labels, saved markers and broad-region names. At most five labels fit narrow views and ten wider views; crowded labels may be omitted, and the style dropdown remains available. Long displayed names are shortened; accessible labels/tooltips retain the full name and source scope. Clicking a label or pressing Enter/Space applies the existing style filter without changing placement or ranking.

Zoom-in starts around the selected song or selected map location, with viewport bounds clamped to the full map. Selecting another song or location while zoomed recenters the view. Reset restores the full map; Axes does not render style labels/outlines. Resizing reflows labels. No placement mathematics, broad ranking, provider queries or stored data schema changed.

| Case | Input and expected behavior |
| --- | --- |
| C51 | Jazz Rap, Jungle, artist-estimated Experimental Hip Hop, unsupported Highlife and missing labels → exact eligible names/counts/regions; source scope retained; exclusion respected; singleton has no group contour. |
| C52 | Nearby style names at 1× and 1.5×, narrow viewport and offscreen region → reveal threshold, on-member anchor, nonoverlapping contained labels, no offscreen names. |
| C53 | Hip-hop/Electronic/Classical edge centers at 2.5× then reset → chosen center remains visible, bounds stay on-map, reset returns the full 1000×700 view. |
| C54 | Two pure Hip-hop songs and a .51 Hip-hop/.49 Electronic blend with the same style; zoom onto the blend at 1.5× and 2.5× → offscreen global anchor cannot hide the visible name; count is one and no singleton cluster outline. |
| Z01 | Browser zoom and keyboard label activation → source names/counts and artist marker appear, group/singleton outlines differ, filter applies, song coordinates remain unchanged. |
| Z02 | Artist exclusion, zoom to Electronic, reset and Axes → no stale source labels, chosen edge region visible, detail hides correctly. |
| Z03 | 390px viewport and empty style evidence → labels stay on-map without overlapping, no horizontal overflow, no invented labels or uncaught exceptions. |
| Z04 | Browser zoom onto that blend → label remains visible, accessible count explicitly describes the current view, and no singleton outline. |

Recorded evidence: tests/execution.txt (54 Node cases), tests/map-labels-browser-execution.txt (Z01–Z04). Fixtures verify presentation and interaction, not musical accuracy of metadata.

## Plan2 first pass — Spotify scope, catalog audit and usability

Spotify is the sole active streaming import and listening destination. Apple Music account/import controls and readiness text are removed; dormant adapters remain, and the public Apple metadata fallback is retained. Imported/saved records are unchanged. New first-use actions either open Spotify import or add missing sample entries, clear view filters and show the initial Jazz/Hip-hop neighborhood. They never replace the collection. Collection search/style recovery restores the full list and keyboard focus. Missing map-position counts explain the broad-weight requirement. Empty discovery results offer genre-blend actions without suggesting deletion of saved songs.

Discovery cards and context explicitly identify provisional demo tags. Composition entries are marked in cards so a search is not mistaken for a specified recording. No ranking, genre weights, thresholds, source selection or landscape calculations change in this pass.

`tests/catalog-audit.mjs` scans every demo entry for valid positive normalized broad weights, identity text, duplicate candidates via the existing recording rule, and HTTPS reference structure. Its report does not claim that a URL resolves or verifies a song. `tests/catalog-audit.json` records 64 entries, zero structural findings/duplicate pairs, three unspecified-recording compositions, 64 entries without provider IDs or ISRCs, zero direct Spotify links and zero fine-style evidence. All weights remain provisional; source references and musical accuracy are unverified by this audit.

The generated `LISTENING_REVIEW.csv` provides five reproducible cases against the unchanged 12-entry sample: Q01 Jazz on Axes (5 results), Q02 Jazz/Hip-hop (6), Q03 Rock/Electronic (5), Q04 Folk/Rock on Axes (1), Q05 sparse Classical/Hip-hop on Axes (0). Seventeen candidate judgments and one empty-result check are PENDING. User listening judgments must be saved separately from the regeneratable blank template. Expansion and outside-collection subgenre recommendations remain deferred pending suitable evidence and time.

| Case | Inputs → expected result |
| --- | --- |
| P01 | Open first-use import, then sample-only collection → Spotify connection and local-copy explanation, no Apple Music prompts; onboarding states demo songs have broad tags only and default map help explains how to obtain subgenre tags. |
| P02 | Personal tagged song, incompatible filters, demo action twice, add discovery, reload → focus recovery, 12 sample additions without duplicates or replacement, personal tags retained, provisional/composition labels and Spotify links visible, new addition persists. |
| P03 | Impossible axis request, empty-result blend action, unmapped song and both metadata services failing → discovery recovery, explicit missing map position, existing song/tag preservation and retry controls restored. |
| P04 | Delayed metadata response, Stop, then release response and export → no late mutation; CSV and annotations remain exportable. |
| P05 | 390px first-use panel and import dialog → no horizontal overflow, focusable action, downloadable review worksheet with the explicit fresh-profile/sample-only baseline and no uncaught exceptions. |

Existing cases C01–C54 and B01–B08 remain the algorithm/import/browser regression baseline. Human listening, real Spotify login/import, deployed behavior and live metadata identity verification are separate from these fixture checks.

Independent review identified two instruction gaps: the worksheet lacked its sample-only baseline, and starter copy implied demo songs would reveal subgenres. The generated CSV now states the fresh-profile/default-12-entry baseline in every row, warns that saved songs alter eligibility, and tells readers not to clear their personal collection. Starter copy states the demo limitation; overview map help checks for eligible mapped style evidence before suggesting zoom. Updated P01/P05 assertions pass.

## Map navigation, left sidebar, catalog range and embedded listening

Current user requirements supersede the earlier fixed-button zoom and below-map details. Wheel/two-finger trackpad scroll (including Ctrl-wheel pinch events) zooms around the pointer at 1–5×. The page remains scrollable outside the map. Left-drag on empty space pans with a 5px threshold; a drag never requests a discovery. Pointer capture/cancellation is handled on the stable SVG root. Buttons and Reset remain. Pan/zoom clamp to the full map bounds. Song and empty-map clicks open a collapsible left sidebar containing selected-song details, optional player, map controls, discoveries and collection; HUD/close/Escape hide it. Phones start with an overlay drawer closed. Clicking a map song does not recenter an already panned view; the + button initially centers on a selected song.

Unsaved selected songs have an Add to playlist action in details. The existing same-recording rule prevents duplicates; saved state and personal annotations persist. Subgenre names are 10 screen pixels, broad region names 14; markers/tooltips also remain screen-sized. Group label centers sit on actual vertices from the group's finer density contours; collision checks can omit crowded labels. Singletons retain adjacent labels without fabricated contours. Counts/source scope remain viewport-relative. This supersedes the prior boxed callouts and 13px subgenre text.

Catalog: 104 entries (101 tracks, three unspecified-recording compositions), with stable original IDs and sample membership. Forty additions come from five artist/label release pages: Bonobo/Black Sands, Sufjan Stevens/The Age of Adz, Flying Lotus/Cosmogramma, Tycho/Dive, Khruangbin/Mordechai. Each addition links its source. Titles/release associations were checked on these pages; numeric genre weights remain provisional AI annotations, not API observations or human listening judgments. No hard-coded display positions or ranking bonuses were added. Using the explicit rectangle x=.3–.7, y=.3–.7 as an audit-only definition of interior, broad positions increased from 6 to 24 entries (18 additions). This is coverage under the model, not objective musical geography. The catalog still has no exact Spotify track IDs or fine-style evidence. The audit and blank worksheet were regenerated; Q03 now has six results (18 candidate judgments total, plus the empty-result case).

Spotify embeds load only after Listen is selected on a song with a valid 22-character provider track ID or exact HTTPS open.spotify.com track URL. No search/album/third-party URL is embedded, and no recording is guessed. A persistent player container survives map/collection rendering; Stop removes the iframe. Demo entries without an ID retain Spotify search. The Spotify-owned iframe determines playback/sign-in/preview availability. No Web Playback SDK, additional OAuth scope, or YouTube integration was added. Sources: https://developer.spotify.com/documentation/embeds/tutorials/creating-an-embed and https://developer.spotify.com/documentation/web-playback-sdk (checked December 2). Real audio playback was not verified.

| Case | Input → expected result |
| --- | --- |
| C55 | Interior pointer zoom, extreme zoom levels, scaled drag → anchor preserved except boundary clamping, finite 1–5× bounds, correct pan delta. |
| C56 | Exact provider ID/Spotify track URL versus album/search/foreign URL/no ID → only exact track identities permit an embed. |
| C57 | Entire expanded catalog → over 100 tracks, stable legacy IDs, no duplicate candidates, 40 source-referenced additions and at least ten new interior points under the declared audit rectangle. |
| C58 | Two tagged Hip-hop songs → 20px hit box, smaller text layout and center on actual contour vertex. |
| N01 | Real wheel, Ctrl-wheel and left-drag → map zoom/pan, stable page scroll, no drag-induced location selection, Reset restores bounds. |
| N02 | HUD toggle, song click, Add, empty-map press with a forced redraw before release → sidebar opens correctly, unsaved song adds once and updates selected state; Axes reveals its relocated controls. |
| N03 | Tagged group at zoom → compact 10px text, transparent hit regions and concentration paths. |
| N04 | Exact-ID fixture, explicit Listen, map redraw, Stop; unknown demo entry → no eager load, correct iframe URL, stable player, removal and honest search fallback. Iframe network blocked in test. |
| N05 | 390px layout → closed initial drawer, toggle/close and focus return without overflow. |

C01–C58 pass. N01–N05 and B01–B08 browser checks pass; accounts, actual touch hardware and Spotify audio remain outside this fixture validation. Keyboard alternatives remain available.

Safari-specific gesturestart/change/end handlers use cumulative pinch scale around the initial anchor and avoid double-counting simultaneous wheel events. N01 additionally exercises these handlers with synthetic GestureEvent-shaped events in Chrome; native Safari/hardware pinch is not verified. Reference: https://developer.apple.com/documentation/webkitjs/gestureevent .

An intermittent empty-space click failure was reproduced by forcing a map redraw between pointerdown and pointerup: replacing the decorative rectangle removed the original click target. Decorative direct SVG children now ignore pointer events so empty-space input targets the stable SVG root. Song and style groups remain interactive. N02 includes the forced-redraw regression.

Sidebar height follows the full map section, including its toolbar, instead of an independent viewport-height cap. On desktop, size containment keeps sidebar contents from determining the grid row height; the panel stretches to the map and scrolls internally. The phone overlay spans the same section from top to bottom. An isolated Chrome layout check verified matching top/bottom edges at 1440×900, 1800×800, 900×1100 and 390×844, including expanded controls, long collection content and reopening the sidebar. All checked states retained internal scrolling without horizontal page overflow; the wide-screen result was visually inspected.

## Demo playback and location-marker scale

The user's follow-up requires in-page listening for demo entries as well as imports, and a smaller green location marker at higher zoom. `data/playback.js` contains explicit playback selections for all 104 entries, separate from genre weights and imported identities. Public stats.fm searches and Spotify release pages supplied candidates; every selected ID was checked against Spotify's public embed metadata on December 2. `tests/playback-lookup-execution.json` records all returned titles, artists, IDs and reported playability. All 104 reported playable in that request context; this is not an audio listening or signed-in playback test. Selected versions and classical performers are named in details and the player.

The shared listening controls expose Listen on discoveries, collection cards and map-song details. Explicit imported IDs/direct track URLs take priority. Older saved demo entries resolve the checked selection using stable demo ID plus matching title and artist, without changing saved annotations. A foreign or changed record cannot gain playback merely by reusing a demo ID. Unknown non-demo songs retain search. The player remains loaded during map rendering and is removed by Stop. This supersedes the earlier demo-search-only behavior.

The location marker stays anchored at the clicked map coordinates, while its screen footprint is proportional to 1/√zoom, independent of SVG viewport size. It therefore shrinks on zoom-in, stays small after a zoomed map click and grows back on zoom-out; it does not alter genre affinities or discovery ranking.

| Case | Input → expected result |
| --- | --- |
| C56 (updated) | Exact imported ID/direct link, known demo, unknown recording and mismatched demo identity → explicit IDs win, checked demo fallback only, no invented links. |
| C59 | All 104 current and legacy demo objects, personal annotations and the three compositions → valid distinct IDs, identical lookup without mutation, performer credits retained. |
| N04 (updated) | Imported fixture, Hip-hop demo, Electronic demo, classical composition, unknown non-demo → correct iframe lifecycle, chosen recording credits and search fallback. External iframe network blocked for deterministic UI checks. |
| N06 | Legacy saved demo and discovery cards, 1×→1.5× zoom, native map click and Reset → Listen available without lost tags; cursor becomes smaller, remains centered on the click and returns to overview size. |

Producer execution: C01–C59, N01–N06 and P01–P05 pass. Public metadata lookup and fixture browser evidence are separate; real account playback and subjective recording/genre suitability remain unverified.

A separate live, signed-out Chrome check loaded the Feather demo embed from the app: Spotify displayed the correct track, artwork, Preview label and play control. No account was used and audio was not started. This checks visible live embed rendering, not full-track listening.

Map dragging now suppresses browser text selection. Selection is disabled only within the map SVG, including genre and subgenre labels; empty-space pointer presses prevent native selection and focus the map without scrolling. Sidebar text remains selectable. Updated N01 checks native dragging and broad-label selection styles, and N03 checks subgenre selection styles. N01–N06 pass after this change.

## Funk and one shared Afrobeat / Afrobeats region

The user chose to retain Indie rock/pop/folk as subgenres of their existing families, add Funk, and place Afrobeat and Afrobeats within ONE broad region. The general requirement is that neighboring influences determine each song's placement and matching through the same blend model, regardless of artist identity. Fela Kuti is an example, not a positioning rule.

The vocabulary now has ten dimensions. Existing anchors are unchanged; Funk is at (.27,.46), and the shared Afrobeat / Afrobeats anchor at (.46,.48). Both participate in the existing barycenter, cosine ranking, substantial-component gate, axes, collection profiles and density contours. Tags are explicitly mapped: Afrobeat → .60 shared region + .25 Funk + .15 Jazz; Afrobeats → .60 shared region + .25 Pop + .15 Hip-hop. Afropop maps to .60 shared region + .40 Pop; Afrofunk to an equal shared-region/Funk blend. Jazz-funk, funk-rock, funk-soul and G-funk have explicit family mixtures. Additional supplied tags contribute through the existing equal-tag/equal-classified-artist estimator. These numeric priors are provisional design annotations, not evidence that every recording has those exact influences. Artist estimates remain identified as artist estimates; unknown or ambiguous tags remain unknown. There is no artist-name or title-specific positioning/ranking logic.

The source labels `afrobeat` and `afrobeats` remain distinct for filtering and zoomed style labels. Broad `funk` is excluded from fine-style suggestions. Indie rock/pop/folk keep their specific styles; plain `indie` remains too ambiguous to assign a broad region. The shared display name is an app grouping requested by the user, not a claim that the two musical traditions are identical. Reference for the distinction: https://musicbrainz.org/genres (checked December 2); the numeric mappings are not supplied by this source.

Saved source estimates are refreshed locally on load when retained tags now support Funk or the shared region. The active estimate's source is respected; previously unknown or Apple-fallback rows can recover from supported retained Spotify/stats.fm evidence. Ambiguous artist candidates/catalog matches are excluded. Personal song-style corrections, identities, original evidence and curated/manual broad weights are preserved. Loading does not write local storage or contact metadata services; the next ordinary save persists the refreshed estimates. Personal style labels still change only fine placement/filtering, not broad weights. Estimates without retained raw tags cannot be reconstructed.

Eight new demo recordings bring the catalog to 112 entries (109 tracks, three compositions): The Payback, Flash Light, Dean Town, Chameleon, Water No Get Enemy, Zombie, Ye and Calm Down. Their genre mixtures are explicitly provisional curated weights. Exact recording titles/artists were verified against Spotify public embed metadata (`tests/genre-playback-execution.json`); all eight reported playable in that request context. Those requests do not verify audio, full-track availability or musical suitability. All 112 demos now have selected playback identities. The original 12-song starter playlist and existing demo IDs are unchanged. New Jazz + funk and Afrobeat / Afrobeats + pop shortcuts use the shared blend controls. Long region labels wrap on narrow maps, including the shared label, to avoid overlap with Funk.

| Case | Inputs → expected judgment and rationale |
| --- | --- |
| C60 | Indie rock/pop/folk, Afrobeat/Afrobeats, broad Funk and ambiguous/unsupported labels → ten broad dimensions, one shared region, distinct fine styles; no invented generic Indie or unrelated African/Brazilian classifications. |
| C61 | Unfamiliar artists tagged Afrobeat versus Afrobeats; Jazz-funk; added Jazz evidence → both retain a majority shared-region weight, corresponding neighbor distances differ, and extra evidence pulls toward its anchor without artist-name rules. |
| C62 | Ordinary Funk, traditional/contemporary Afro blends, Jazz-funk, saved song, unknown and Afro/Classical requests → shared ranking favors supported blends, excludes saved songs and rejects unsupported combinations; new axes work. |
| C63 | Saved Spotify/stats.fm estimates, previously unsupported catalog tags and catalog fallbacks → reclassify from retained evidence without network or mutation; source scope, personal corrections and save/reload stability remain. |
| C64 | Ambiguous candidates, unsupported metadata, only personal styles, curated/manual weights → no silent broad reclassification. |
| C65 | Eight new demos and tagged collection fixtures → playback selection for every addition, ordinary recommendations in both regions, and actual collection density contours. |
| G01–G04 | Desktop/mobile browser fixtures → migrated songs and contours, distinct filters/zoom label, discoveries, Listen/Add/new axes, saved corrections, no overflow or console exceptions. Spotify iframe network blocked. |

Producer execution: C01–C65 pass, G01–G04 pass, and N01–N06 navigation regressions pass. The full case inventory also includes existing source/API, style, landscape and label checks in the earlier SPEC sections and all `tests/*.test.js`; these establish fixture behavior, not subjective listening quality. The offline catalog audit reports no structural findings or duplicate candidates. The blank listening worksheet now includes Q01–Q10: 27 candidate judgments and two empty-result checks; human review remains PENDING. A two-dimensional map cannot reconstruct every high-dimensional mixture from a point; Axes remains the precise pairwise alternative.

Independent review identified a real provider spelling gap: previously retained catalog data includes `Afro-Beat` and `afro-beat`. Explicit hyphen/space variants now normalize to the same traditional/contemporary broad mapping and fine-style facet. C60 covers the spelling families; C63 checks a previously unsupported `Afro-Beat` catalog record while preserving its raw tag, and G01/G02 exercise a saved `afro-beat` artist label through reload, map placement and the canonical Afrobeat filter. The revised 65 Node cases and four genre browser cases pass.

Selected-song actions now place a compact 40px “+” immediately after Listen, with a descriptive accessible name and Add-to-playlist tooltip. Close details sits in a separate footer below the song information. A disposable browser check at 1440px and 390px verified button adjacency, no page overflow, adding once and closing details. The existing add/playback handlers are unchanged.

## December 2 — catalog diversity and explicit genre pairs

Current requirement: provide a broad demo selection with no more than two entries per main artist and few repeats; use primary genres with supported song-level blends; resolve ambiguous landscape mixtures by letting the user specify any two genres. Hip-hop/Electronic illustrates a general problem, not a special ranking rule. The 23:59 America/New_York deadline remains in effect; this is a bounded change, not a 3D rewrite.

Implementation:

- `data/catalog.js` has 112 active entries, 109 tracks and three compositions, 108 main artists, and exactly four repeated main artists (Herbie Hancock, Radiohead, Nujabes, Fela Kuti). 41 replacements receive new IDs 113–153. Original IDs never change meaning. `catalog-legacy.js` exists only for safe migration; retired entries are absent from discovery, retained in users' collections and in playback lookup.
- `demoAnnotation` uses an explicit primary genre. Nineteen supported blends use 60% primary and 40% divided across secondary influences, a coarse map convention rather than measured audio proportions. `catalog-evidence.js` records the song-specific source and interpretation. Primary-only annotations without a genre reference remain curated judgments. Spotify identity references are not genre evidence.
- Badu's old 65% Soul/R&B, 20% Hip-hop, 15% Jazz was an unsupported demo annotation, not the subgenre calculation. It is now Soul/R&B. The local fine-style model remains equal unique-tag influence, collection-relative cosine difference and bounded PCA direction; artist tags are still estimates and personal tags override them. No regression or acoustic measurement is implied.
- `refreshDemoAnnotation` updates an active legacy entry only when its title/artist, old weights and original provenance still match. Demo IDs also must agree. It preserves user style overrides and provider IDs; edited, unknown, provider-estimated, wrong-recording and retired entries stay unchanged. Text/provider imports use the current annotations.
- `genrePair` creates two tag coordinates that sum to one; it never consults landscape anchors. The visible form and all blend shortcuts use that request. Same-genre selection swaps the other choice to keep two distinct axes. Balance changes the next submitted search; ordinary map clicks can still set other axis coordinates. Every landscape selection offers a button to focus the chooser. Landscape itself remains a many-to-one projection; the UI does not claim to infer a unique pair from an ambiguous click.
- Ranking remains the existing generic axes distance (maximum .18) or landscape cosine matching, excluding saved/duplicate recordings. At a balanced request both axes must have substantial evidence; other influences can differ and the interface says so. Empty pairs remain empty. No title-specific ranking boosts or pair-specific branches were added.

Case inventory and evidence:

- Existing C01–C65 cover broad ranking, import, metadata, persistence, styles, terrain, labels, navigation and server contracts. C57 now checks stable IDs without depending on catalog array positions; C65 locates the eight genre-expansion entries by stable IDs.
- C66: >100 tracks, all ten primary categories, no recycled identities, maximum two entries per main artist and few repeats.
- C67: primary-only Badu and Pink Floyd examples; every blend has explicit source support; unsupported secondary specifications fall back to primary only.
- C68–C69: exact legacy annotation refresh, provider-ID preservation, retired playback, personal styles, saved reload, imported enrichment; manual/source edits, live versions, mismatched IDs and absent provenance are preserved.
- C70: all 45 pairs at 30/70, 50/50 and 70/30. Synthetic correct mixtures beat pure-genre decoys, unknowns stay excluded, saved tracks stay excluded, reversing the order preserves the candidate, invalid pairs are rejected.
- C71: real Hip-hop/Electronic, Jazz/Hip-hop and Rock/Electronic candidates, plus empty Classical/Hip-hop and Afro/Classical. Real category support is still subject to human musical review.
- C72: all active demos versus imported counterparts with checked Spotify IDs and actual title/credit differences; all legacy demo identities; saved-recording exclusion, import deduplication and enrichment. Different known recording IDs remain distinct and do not receive title-only enrichment; explicit imported IDs override legacy playback fallback.
- D01–D06 (`pair-browser.mjs`): all 45 form submissions and explicit controls, proportions/same-choice handling, presets, ambiguous-center recovery, Enter submission, legacy annotation persistence, retired playback controls, 390px layout and drawer focus. D06 checks an imported recording with different title punctuation is excluded from discovery and has no duplicate Add action. Exact outputs: `pair-browser-cases.json`. No account or full audio playback used.
- `diversity-playback-execution.json`: public Spotify embed identity/playability metadata for the 41 replacements. Rejected the incorrectly matched Tears for Fears running version; used the original title and original Near Light artist performance. No claim of full signed-in playback or listening validation.
- `catalog-audit.json` and the blank `LISTENING_REVIEW.csv` cover every current entry and ten human-review scenarios; all 45 direct pair outputs also recorded. No invalid weights or duplicate candidates. Human listening remains PENDING.

Render preparation: Node serves both frontend and backend, listens on Render's PORT/0.0.0.0, and has health/config routes. `render.yaml` runs `npm test`, uses the free plan and no longer requests deferred MusicKit credentials. SETUP.md documents exact environment/redirect steps. App files are still untracked in the local Git checkout; neither commit/push nor Render deployment is claimed. Deployed Spotify import and production listening remain unverified.

Final producer execution for this revision: 72 Node cases and six pair browser cases pass. The catalog now attaches its checked Spotify recording IDs for matching, not just playback. Guarded legacy lookup supplies identity without rewriting saved objects; different known recording IDs preserve alternative performances. The audit reports zero entries without exact identity, zero structural findings and zero duplicate candidates. Earlier counts above describe historical revisions.

### Clear playlist

The collection export controls include Clear playlist. Native confirmation states the full song count, removal of saved tags, and that Spotify playlists are unchanged. Cancellation preserves data. Confirmation invalidates pending provider imports, aborts genre lookup, clears selection/search/style filters, and saves an empty array rather than removing storage (so reload does not restore samples). The button is disabled for an empty collection. Storage failure retains the existing persistence warning.

Disposable Chrome execution verified native cancel/confirm, clearing all 12 entries despite an active search filter, zero count and disabled button, empty persistence after reload, sample re-addition, and no browser exceptions. The check used an isolated profile and local server; no user playlist or deployed service was modified.
