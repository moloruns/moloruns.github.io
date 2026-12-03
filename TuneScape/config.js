// Public configuration only. Never place private keys or client secrets here.
export const config = {
  spotifyClientId: '9bfcd8f5952d46359a7e4c37fb68ddc2',
  // GitHub Pages needs the remote API; local and Render previews use their own server.
  backendUrl: globalThis.location?.hostname === 'moloruns.github.io'
    ? 'https://moloruns-github-io.onrender.com'
    : ''
};
