const clientId = value => typeof value === 'string' ? value.trim() : '';

// Either deployment setting can supply the public ID. An unconfigured backend
// must not erase a working frontend setting; a configured backend takes priority.
export function resolvePublicConfig(frontend = {}, backend = {}) {
  return {
    spotifyClientId: clientId(backend?.spotifyClientId) || clientId(frontend?.spotifyClientId),
    appleConfigured: backend?.appleConfigured === true
  };
}
