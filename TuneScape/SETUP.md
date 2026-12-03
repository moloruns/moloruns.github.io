# TuneScape setup


## Run locally

Install Node.js 22 or newer, then run from `TuneScape/`:

```sh
npm start
npm test
```

There are no npm dependencies and no build step. Open `http://127.0.0.1:4173/`. Do not open `index.html` as a `file:` URL: browser modules need HTTP. In this implementation session a verified temporary Node runtime was extracted to `/private/tmp/node-v22.23.5-darwin-arm64/bin/node`; that is not a permanent installation.

Optional browser checks: start the app on port 4174 (`PORT=4174 npm start`) and an isolated Chrome instance with remote debugging on port 9223, then run `node tests/browser-smoke.mjs`. This script clears only that preview origin's local storage in the connected browser tab; use a disposable Chrome profile. It records eight interaction checks and saves screenshots to the operating system's temporary directory. CI runs the Node suite only.

The frontend also works under `/TuneScape/` on GitHub Pages. All asset paths are relative. The blueprint proposed Vite; native modules now avoid a build dependency and preserve the repository's existing Pages structure.

## Provider status

Spotify is the only active streaming import for this version. The user reports successful local Spotify import; deployed import still needs verification. Apple Music import is deferred and its connection controls are removed. The public Apple catalog metadata fallback remains available without an Apple account.

### Spotify

1. Create an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard). The app owner needs Premium; allowlist the test account under the app's development access settings. Check [current access limits](https://developer.spotify.com/documentation/web-api/concepts/quota-modes).
2. Register exact redirect URLs: `http://127.0.0.1:4173/` for this local preview, and `https://moloruns.github.io/TuneScape/` for Pages. If serving from Render, register that exact frontend URL as well. Spotify permits HTTP for explicit loopback addresses; it does not accept `localhost` as the redirect host. See [redirect rules](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri).
3. Set the public client ID in `config.js` or the backend's `SPOTIFY_CLIENT_ID`. A nonempty backend ID takes priority; an empty backend setting preserves the frontend ID. Refresh the browser after editing `config.js`. **No client secret is used.** The app uses [Authorization Code with PKCE](https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow).
4. Connect Spotify in the import dialog, then select a playlist you own or collaborate on. Current development APIs restrict playlist contents and use `/items`; see the [2026 migration guide](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide).
5. Test a playlist spanning multiple pages, one with unavailable items, denial, expiry, and rate limiting. A browser refresh drops the in-memory access token; reconnect to read another playlist. Existing local songs persist.

### Apple catalog metadata

The backend can look up missing genres in Apple’s public catalog without Apple Music account authorization or MusicKit keys. This is a metadata fallback, not an Apple Music playlist import. Older MusicKit adapters and optional backend settings remain dormant for possible future use; they are not needed for this release.

### Render — next deployment step

The same Node web service can host both the frontend and the metadata backend. This is the recommended first deployment: it needs only one public URL and leaves `config.js`’s `backendUrl` empty (the app recognizes its own `onrender.com` origin).

1. Commit and push the app files and `.github/workflows/tunescape-tests.yml` to the GitHub repository Render will use. The implementation session has not committed or pushed these files, and has not created a Render service.
2. In Render choose **New → Web Service**, connect the repository and select the intended branch. Set **Root Directory** to `TuneScape`, **Runtime** to Node, **Build Command** to `npm test`, **Start Command** to `npm start`, **Health Check Path** to `/api/health`, and the Free instance if available for the account. Set `NODE_VERSION=22`. Let Render supply `PORT`; the server already binds to `0.0.0.0`.
3. Set the public `SPOTIFY_CLIENT_ID` (no client secret). Once Render assigns the service URL, set `FRONTEND_ORIGIN` to that HTTPS origin, for example `https://your-service.onrender.com`, without a path or trailing slash.
4. Register the exact frontend redirect URL in Spotify, including the trailing slash: `https://your-service.onrender.com/`. Keep the local redirect too. Open the app at that same URL and reconnect Spotify.
5. Verify `/api/health` returns `{"ok":true}`, `/api/config` returns your public client ID, and an actual browser import completes with genre enrichment. Check Listen, Add, refresh and export. A new browser origin has separate local storage; your local preview collection does not automatically appear on Render.

If using a Blueprint instead, select `TuneScape/render.yaml` as the Blueprint path. Its build runs the tests and it no longer asks for Apple Music keys. Supply the two prompted environment values using the chosen public frontend origin and Spotify client ID.

To use GitHub Pages as the frontend, set `FRONTEND_ORIGIN=https://moloruns.github.io` in the Render service's Environment settings and save/redeploy. The CORS origin has no `/TuneScape/` path or trailing slash. `config.js` now selects `https://moloruns-github-io.onrender.com` when opened on `moloruns.github.io`; local and Render-hosted previews continue using their own server. Commit and push this configuration so GitHub Pages receives it. Register `https://moloruns.github.io/TuneScape/` in Spotify.

If Pages imports songs without scanning genres, check both settings above: an empty backend URL skips the extra sources, while a missing `FRONTEND_ORIGIN` makes the backend omit the CORS header browsers require. After both deployments finish, hard-refresh Pages and choose **My playlist → Find missing tags**. Existing songs can be retried without reimporting. A successful health check outside a browser alone does not prove cross-origin access is configured.

No Render connector is available in this session and no deployment has been performed. [Render web-service setup](https://render.com/docs/web-services) and [Blueprint configuration](https://render.com/docs/blueprint-spec) were checked December 2, 2026.

## Data and statistical evaluation

The active demo has 112 entries (109 tracks and three compositions), spanning 108 main artists. Four main artists have two selections; everyone else has one. Primary genres are curated, and 19 blended entries have song-specific references in `data/catalog-evidence.js`. Sources support styles, not exact numeric proportions. The common map convention is 60% primary and 40% shared across supported influences; primary-only categories do not claim musical purity. Every entry has a checked Spotify playback selection; composition details name the chosen performers. Human listening review remains pending.

The stats.fm public artist catalog now provides an additional genre fallback for imported Spotify songs. Last.fm was not integrated: its December 1, 2026 access changes require Pro for new keys and tag methods, and the user chose a free source. Audiomack remains unevaluated. Provider imports preserve songs with missing tags, but those songs cannot appear on the map until metadata is available. CSV input currently reports songs absent from the demo catalog rather than resolving them over an API.

Use **Fits here? Yes/No** to collect your recommendation judgments; **Export your fit ratings** downloads the observations. Decide the outcome, features, data provenance, and train/test separation before fitting a model. Recommendation quality, emotion prediction, and dimensionality reduction need distinct evaluations. No regression has been fitted. Spotify's [API reference](https://developer.spotify.com/documentation/web-api/reference/get-playlist-items) prohibits using Spotify content to train ML/AI models; review source permissions before choosing training data. Current fit examples use the curated demo only.

## Submission work still open

Deployed Spotify import verification; public deployment and portfolio link; latest-commit CI; human evaluation; user-written README/reflection and demo video. The implementation and generated working notes do not establish completion of the assignment.


### Imported Spotify songs show “Genre data unavailable”

After installing the catalog fallback, **restart the local Node server once**: stop the running `npm start` process with Ctrl+C and run `npm start` again from TuneScape. Keep the same port and browser URL so the saved playlist remains available. A refresh alone does not reload backend code. On Render, deploy the updated backend.

Refresh the frontend, then use **Your collection → Find missing tags**. The Apple public catalog fallback works without reconnecting Spotify or importing the songs again. No Apple Developer/MusicKit setup or new API key is needed for this metadata fallback. Apple Music playlist import is deferred for this release.

Connected Spotify artist lookup runs first, followed by stats.fm's public artist lookup using the Spotify artist IDs retained during import. Songs still missing usable tags then use Apple catalog descriptions matching title, complete artist credits, and available duration. Each uncached stats.fm request is spaced by at least 1.1 seconds and cached for one hour; each uncached Apple query takes at least about three seconds. Progress, Stop, and saved partial results remain available. A stats.fm failure still allows Apple fallback.

Results are labeled **Spotify artist estimates**, **stats.fm artist estimates**, or **Apple catalog estimates**. Select a song for original tags and source links. Empty data, unsupported genres, conflicting identities, and no matching entry are reported separately. Unsupported catalog labels appear in the collection but receive no map point. These are genre estimates, not audio features or confirmed cross-service recording IDs.

The stats.fm fallback needs the updated Node backend, but no stats.fm login, API key, subscription, or Spotify token is sent to that service. Its tested public endpoint is `GET https://api.stats.fm/api/v1/artists/list/SPOTIFY?ids=...`. Older saved songs without Spotify artist IDs need a Spotify reconnection and another lookup to recover IDs. Existing usable tags are preserved.

After this backend update, stop your local server with Ctrl+C and start it again. If Node/npm is still unavailable in your terminal, the verified temporary runtime can run it directly:

```sh
cd /Users/mook/Documents/GitHub/moloruns.github.io/TuneScape
/private/tmp/node-v22.23.5-darwin-arm64/bin/node --env-file-if-exists=.env server/index.js
```

Refresh with **⌘⇧R**, then choose **Your collection → Find missing tags**. New Spotify imports run the lookup automatically. Render is only needed when you want the backend available online.

The 24-song text-only stats.fm audit found 14 artist-estimate candidates (10 not mapped by the earlier Apple audit), 4 with unsupported tags, and 6 without qualifying track search matches. These are source-evaluation counts, not the final app coverage: CSV lacks actual Spotify IDs and durations, while the app uses imported artist IDs directly. Live browser verification used public Shungu/Liv.e artist IDs in an isolated seeded collection. The user's complete saved collection still needs a retry. Source tags such as Afrobeat and Highlife still need a considered expansion of the genre model.

### Styles and subgenres

Refresh the page to load the style controls; this change needs no backend restart. Saved stats.fm/Spotify artist tags and Apple catalog labels appear under **Styles & subgenres** above the map. Select several labels to require all of them. **Include artist estimates** controls whether artist-profile tags can match. Songs without broad map weights can still match in the collection.

Choose **Edit song styles** in your collection to label a specific song. Saving replaces source suggestions for that song's filtering; a blank list clears them. **Use source suggestions** removes your override. Original metadata stays available in the editor. Your labels are saved in this browser and can be downloaded with **Export song tags** (JSON). **Export CSV** remains a list of artists and titles. Style edits now update local landscape positions and contours while preserving broad genre weights. The Two genres view still displays those broad weights.

The discovery demo currently has only broad genre weights. Clear style filters to use it; new-song subgenre discovery is a later metadata task. Older Apple imports may lack original raw tags; new imports retain them. Song-level musical accuracy still needs listening and review.

### Subgenre terrain

Refresh the page; no server restart is required. **Use subgenres for landscape placement** is on initially. Switch it off to compare with broad-genre positions. Within each region, a song’s radial offset reflects its tag-profile difference from the tagged songs in your full collection. Genre blends use their broad between-region position as the starting point. Editing or adding songs can change the reference profile and its local directions.

Contours follow the concentration of visible collection songs at their current positions. Filtering changes the contours but leaves song positions fitted to the full collection. **Include artist estimates** changes which metadata enters both the filter and positioning model. Dashed markers have broad placement only; missing tags are not treated as a typical subgenre profile. At least two tagged songs must contribute to a region before it provides relative style placement.

Select a song for its profile difference and reference counts. Two-dimensional directions are approximate, so some profiles can overlap; this is tag similarity, not measured audio similarity. Map clicks still request broad demo discoveries. Use the existing style filters to explore subgenres within your collection.

### Subgenre names while zooming

Refresh the page, select a song or map location, then press **+ twice** (1.5×). Subgenre names appear beside their tagged songs, with song counts and finer dashed outlines for groups of at least two songs. **≈** means the label includes artist estimates. Click a name—or focus it and press Enter—to filter your collection. Crowded labels may be omitted; all eligible styles remain in the dropdown.

Zoom follows the selected song/location. Select another song from your collection to move to its region, or use **Reset** for the full map. No backend restart is needed.

Zoom-label song counts describe the songs inside the current map view. A visible song keeps its style label eligible even if a larger group with that style is offscreen.

### Discovery review and first use

The start panel offers demo exploration or Spotify import. Trying demo songs adds missing sample entries without replacing your saved collection. It clears active search/style filters and returns to the Jazz + Hip-hop discovery view. Style filtering remains collection-only. Demo entries and imported songs with exact IDs offer Listen and direct Spotify links; songs without an identified recording use search. Demo composition details identify the chosen performers.

The offline catalog audit is in `tests/catalog-audit.json`. Run `node tests/catalog-audit.mjs` to regenerate it and the blank `LISTENING_REVIEW.csv` template. Save filled worksheets under another filename before regenerating. The audit checks all 112 entries structurally: no duplicate candidates or invalid weights were found, and all have separate demo playback selections. All genre weights remain provisional. Three entries describe compositions with named playback performances. The offline audit does not contact Spotify; public metadata checks are recorded in `tests/playback-lookup-execution.json` (original 104) and `tests/genre-playback-execution.json` (eight additions), plus `tests/diversity-playback-execution.json` (41 replacements).

Use the footer’s **Listening review worksheet** link to download the CSV. For reproducible cases, open a fresh browser profile with the default 12-song sample; do not clear your personal collection. Clear style filters and follow each row’s view/axis instructions. Listen in the app or use the worksheet's Spotify search link and record Yes/No/Unsure plus a reason. The ten worksheet cases cover single genres, several blends and sparse requests. The audit also records all 45 possible two-genre requests. Counts reflect the current catalog; empty results are intentional where evidence is missing. Existing **Fits here?** buttons and **Export your fit ratings** can capture app judgments too. Human listening is pending; do not report the audit as musical validation.

After this first plan2 update, restart `npm start` once and refresh the page. The restart enables the listening worksheet download; interface changes load on refresh.

### Map controls and Spotify listening

Refresh the page after this update. Scroll the wheel or use a two-finger trackpad gesture over the map to zoom; drag empty space with the left button to pan. Zoom buttons and Reset remain available. Scroll outside the map to move the page. The **Sidebar** button opens/closes the left panel; song and empty-map clicks open the relevant details/discoveries. Escape closes the sidebar. On phones it starts closed. Map filters and keyboard location controls are under **Map controls & filters** in the sidebar.

Select an unsaved map song and choose the compact **+** next to **Listen** in its details. Subgenre names use small text directly on group contours; singletons sit beside their marker. Main genre labels remain larger. Labels can be omitted where they collide.

There are now **112 demo entries (109 tracks and three compositions)**. The diverse catalog uses primary genres and supported blends; save completed worksheet judgments separately.

Choose **▶ Listen** on a discovery card, saved song or selected-song panel. All 112 demo entries now have a selected Spotify recording, checked against Spotify's public player metadata. Previously saved demo entries gain listening controls on refresh without changing personal tags. Details and the player identify the actual recording title and performers, including the selected classical performances. Imported Spotify songs keep their own recording IDs; other songs without a recording link retain search.

The embedded player stays loaded while you explore; **Stop player** unloads it. Spotify determines playback availability and may require sign-in or offer a preview. Public metadata and iframe controls were checked; full playback in your signed-in account remains unverified. No new API credentials or scopes are required for this embed. [Spotify embed documentation](https://developer.spotify.com/documentation/embeds/tutorials/creating-an-embed).

The green location marker now shrinks as you zoom in and returns to its larger overview size when you zoom out. Its center still marks the location you clicked.

Funk and a combined **Afrobeat / Afrobeats** region are now available. The distinct Afrobeat/Afrobeats tags map to provisional Jazz/Funk or Pop/Hip-hop blends and remain separate style filters. Indie rock/pop/folk remain subgenres. Refresh the page to remap retained source evidence on existing imported songs; no reconnect is needed. Personal corrections stay intact. Eight new demo songs populate the new regions and include Listen controls.

### Direct genre blends and revised demos

**Explore two genres** is above the map: choose any pair, adjust Balance, then press **Explore blend**. This opens the **Two genres** view (previously Axes) at those weights. The map presets use the same path. Any landscape location offers **Choose a different genre blend here** to return to the chooser. A spatial midpoint does not identify a unique musical blend; specifying the pair resolves that ambiguity. Some pairs legitimately have no supported demo match.

Refresh to load the revised catalog. Existing saved entries with untouched old demo annotations receive the new classification; personal tags, edited weights, provider identities and saved retired selections are preserved. Old demo playback IDs are retained. “On & On” uses Soul/R&B; song details distinguish the primary genre from supported influences. Imported artist estimates still describe artists, and fine-style tags still have equal influence in the separate collection-relative subgenre layout.
