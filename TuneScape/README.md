# TuneScape

TuneScape is an interactive music discovery app that turns a collection of songs into a map of genres and subgenres. Explore musical neighborhoods, look for connections between genres, and build a playlist as you listen.

**[Open TuneScape](https://moloruns-github-io.onrender.com/)**

## Features

- Zoom and drag around a genre map with contours and song markers.
- Import a Spotify playlist or explore the built-in demo catalog.
- Choose any two genres and adjust their balance to find matching demos.
- Filter by subgenre and add or correct individual song tags.
- Listen through embedded Spotify players.
- Add, remove, clear, and export your TuneScape playlist.

The demo catalog contains 112 entries from 108 main artists: 109 tracks and three compositions with selected recordings.

## Try it

1. Open the app and explore the sample songs, or choose **Import playlist** to connect Spotify.
2. Click a song for details or an empty area of the map for discoveries.
3. Use **Explore two genres** to specify a blend when a map location is ambiguous.
4. Choose **Listen**, then **+** to save a discovery.
5. If imported songs lack genres, open **My playlist → Find missing tags** to retry the lookup.

Your collection is saved in this browser. Editing it does not change your Spotify playlists, and collections do not automatically transfer between devices or between the local and deployed app.

## Run locally

Use Node.js 22. From the repository root:

```sh
cd TuneScape
npm start
```

Open **http://127.0.0.1:4173/**. There are no npm dependencies to install. Run the automated tests in another terminal from `TuneScape/`:

```sh
npm test
```

See [SETUP.md](SETUP.md) for Spotify configuration and Render deployment instructions. The demo experience works without connecting Spotify.

## How it works

The frontend uses JavaScript, HTML, CSS, and SVG. A Node.js backend serves the app and requests public genre metadata. Spotify supplies playlist information; genre enrichment uses Spotify and stats.fm artist tags, with an Apple public catalog fallback.

Broad genre weights determine map placement and recommendation similarity. Available subgenre tags refine positions and contours within the collection. This is a tag-based model, not audio analysis or a trained regression model.

## Limitations

- Artist tags are estimates and may not describe each individual song. Some imports remain untagged.
- Demo genre weights are provisional curated annotations. Supported blends use a coarse weighting convention, not measured musical percentages.
- Discoveries currently come from the demo catalog, so some genre combinations have no matches.
- Demo entries do not yet have verified subgenre metadata; subgenre exploration primarily uses imported songs and personal corrections.
- Spotify import depends on the configured developer app's access. Embedded playback availability depends on Spotify and may be limited to previews.


