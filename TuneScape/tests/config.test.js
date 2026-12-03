import test from 'node:test';
import assert from 'node:assert/strict';
import { resolvePublicConfig } from '../src/services/config.js';

test('C18 frontend Spotify ID survives an unconfigured or invalid backend value', () => {
  const frontend = { spotifyClientId: ' frontend-client ' };
  for (const backend of [undefined, null, {}, { spotifyClientId: '' }, { spotifyClientId: '  ' }, { spotifyClientId: null }, { spotifyClientId: 123 }]) {
    assert.equal(resolvePublicConfig(frontend, backend).spotifyClientId, 'frontend-client');
  }
  assert.deepEqual(frontend, { spotifyClientId: ' frontend-client ' });
});

test('C19 backend-only configuration and explicit backend precedence still work', () => {
  const backend = { spotifyClientId: ' backend-client ', appleConfigured: true };
  assert.deepEqual(resolvePublicConfig({}, backend), { spotifyClientId: 'backend-client', appleConfigured: true });
  assert.equal(resolvePublicConfig({ spotifyClientId: 'frontend-client' }, backend).spotifyClientId, 'backend-client');
});

test('C20 missing credentials remain unconfigured and provider readiness stays independent', () => {
  assert.deepEqual(resolvePublicConfig(), { spotifyClientId: '', appleConfigured: false });
  assert.deepEqual(resolvePublicConfig({ spotifyClientId: '  ' }, { spotifyClientId: null, appleConfigured: true }), { spotifyClientId: '', appleConfigured: true });
  assert.deepEqual(resolvePublicConfig({ spotifyClientId: 'client' }, { appleConfigured: false }), { spotifyClientId: 'client', appleConfigured: false });
});
