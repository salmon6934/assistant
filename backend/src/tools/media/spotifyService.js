import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { config } from '../../config/env.js';
import { getDb } from '../../database/db.js';

const EXPLORER_EXE = 'C:\\Windows\\explorer.exe';
const SPOTIFY_AUMID_URI = 'shell:AppsFolder\\SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify';
const SPOTIFY_SCOPES = [
  'user-read-playback-state',
  'user-modify-playback-state',
  'playlist-read-private',
  'playlist-read-collaborative',
].join(' ');

const pendingStates = new Map();

function toBase64Url(buffer) {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

export function launchSpotifyUri(uri, spawnFn = spawn) {
  return new Promise((resolve, reject) => {
    const child = spawnFn(EXPLORER_EXE, [uri], {
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsHide: false,
    });

    if (typeof child?.once !== 'function') {
      child?.unref?.();
      resolve();
      return;
    }

    let settled = false;
    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      child.unref?.();
      resolve();
    });
  });
}

export function isSpotifyConfigured() {
  return Boolean(config.spotifyClientId);
}

function getStoredToken(dbProvider = getDb) {
  const db = dbProvider();
  return db.prepare('SELECT * FROM oauth_tokens WHERE provider = ?').get('spotify') || null;
}

function saveStoredToken({ accessToken, refreshToken, expiresIn, scope }, dbProvider = getDb) {
  const db = dbProvider();
  const existing = getStoredToken(dbProvider);
  const nextRefresh = refreshToken || existing?.refresh_token || '';
  const expiresAt = Date.now() + Math.max(60, Number(expiresIn) || 3600) * 1000;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO oauth_tokens (provider, access_token, refresh_token, expires_at, scope, updated_at)
     VALUES ('spotify', ?, ?, ?, ?, ?)
     ON CONFLICT(provider) DO UPDATE SET
       access_token = excluded.access_token,
       refresh_token = excluded.refresh_token,
       expires_at = excluded.expires_at,
       scope = excluded.scope,
       updated_at = excluded.updated_at`
  ).run(accessToken, nextRefresh, expiresAt, scope || existing?.scope || '', now);

  return { accessToken, refreshToken: nextRefresh, expiresAt, scope };
}

export function disconnectSpotify(dbProvider = getDb) {
  const db = dbProvider();
  db.prepare('DELETE FROM oauth_tokens WHERE provider = ?').run('spotify');
  return { disconnected: true };
}

export function getSpotifyStatus(dbProvider = getDb) {
  const configured = isSpotifyConfigured();
  const token = getStoredToken(dbProvider);
  return {
    configured,
    connected: Boolean(configured && token?.access_token),
    expiresAt: token?.expires_at || null,
    redirectUri: config.spotifyRedirectUri,
  };
}

export function getSpotifyAuthorizeUrl() {
  if (!isSpotifyConfigured()) {
    const err = new Error(
      'Spotify is not configured. Add your Spotify Client ID in Settings or backend/.env.'
    );
    err.code = 'SPOTIFY_NOT_CONFIGURED';
    throw err;
  }

  const state = crypto.randomBytes(16).toString('hex');
  const codeVerifier = toBase64Url(crypto.randomBytes(32));
  const codeChallenge = toBase64Url(
    crypto.createHash('sha256').update(codeVerifier).digest()
  );

  pendingStates.set(state, codeVerifier);
  setTimeout(() => pendingStates.delete(state), 10 * 60 * 1000).unref?.();

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: config.spotifyClientId,
    scope: SPOTIFY_SCOPES,
    redirect_uri: config.spotifyRedirectUri,
    state,
    code_challenge_method: 'S256',
    code_challenge: codeChallenge,
    show_dialog: 'true',
  });

  return `https://accounts.spotify.com/authorize?${params.toString()}`;
}

async function exchangeToken(bodyParams, fetchFn = fetch) {
  const res = await fetchFn('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      client_id: config.spotifyClientId,
      ...bodyParams,
    }).toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error_description || data.error || `Spotify token error (${res.status}).`);
  }
  return data;
}

export async function handleSpotifyCallback({ code, state }, { fetchFn = fetch, dbProvider = getDb } = {}) {
  const codeVerifier = state ? pendingStates.get(state) : null;
  if (!codeVerifier) {
    const err = new Error('Invalid or expired Spotify OAuth state.');
    err.code = 'INVALID_OAUTH_STATE';
    throw err;
  }
  pendingStates.delete(state);

  const tokenData = await exchangeToken(
    {
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.spotifyRedirectUri,
      code_verifier: codeVerifier,
    },
    fetchFn
  );

  saveStoredToken(
    {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresIn: tokenData.expires_in,
      scope: tokenData.scope,
    },
    dbProvider
  );

  return { connected: true };
}

async function getValidAccessToken({ fetchFn = fetch, dbProvider = getDb } = {}) {
  if (!isSpotifyConfigured()) return null;
  const stored = getStoredToken(dbProvider);
  if (!stored?.access_token) return null;

  if (stored.expires_at > Date.now() + 60_000) {
    return stored.access_token;
  }

  if (!stored.refresh_token) return null;

  const refreshed = await exchangeToken(
    {
      grant_type: 'refresh_token',
      refresh_token: stored.refresh_token,
    },
    fetchFn
  );

  const saved = saveStoredToken(
    {
      accessToken: refreshed.access_token,
      refreshToken: refreshed.refresh_token,
      expiresIn: refreshed.expires_in,
      scope: refreshed.scope,
    },
    dbProvider
  );

  return saved.accessToken;
}

async function spotifyApi(apiPath, options = {}, deps = {}) {
  const fetchFn = deps.fetchFn || fetch;
  const token = await getValidAccessToken(deps);
  if (!token) {
    const err = new Error('Spotify account is not connected.');
    err.code = 'SPOTIFY_NOT_CONNECTED';
    throw err;
  }

  const res = await fetchFn(`https://api.spotify.com/v1${apiPath}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });

  if (res.status === 204) return { ok: true, status: 204, data: null };
  const data = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, data };
}

async function ensureActiveDevice(deps = {}) {
  const spawnFn = deps.spawnFn || spawn;
  const listRes = await spotifyApi('/me/player/devices', {}, deps);
  const devices = listRes.data?.devices || [];
  const active = devices.find((d) => d.is_active) || devices[0];
  if (active?.id) return active.id;

  // Launch Spotify desktop app and wait briefly for it to register a Connect device
  await launchSpotifyUri(SPOTIFY_AUMID_URI, spawnFn);
  for (let i = 0; i < 6; i += 1) {
    await new Promise((r) => setTimeout(r, 700));
    const retry = await spotifyApi('/me/player/devices', {}, deps);
    const found = (retry.data?.devices || [])[0];
    if (found?.id) return found.id;
  }
  return null;
}

async function startPlayback(payload, fallbackUri, deps = {}) {
  const spawnFn = deps.spawnFn || spawn;
  const deviceId = await ensureActiveDevice(deps);
  const query = deviceId ? `?device_id=${encodeURIComponent(deviceId)}` : '';
  const playRes = await spotifyApi(
    `/me/player/play${query}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
    deps
  );

  if (playRes.ok) {
    return { autoPlayed: true, premiumRequired: false };
  }

  if (playRes.status === 403) {
    // Free Spotify accounts cannot use remote playback API; open exact URI in desktop app
    await launchSpotifyUri(fallbackUri, spawnFn);
    return { autoPlayed: false, premiumRequired: true };
  }

  const msg = playRes.data?.error?.message || `Spotify playback failed (${playRes.status}).`;
  throw new Error(msg);
}

export async function playTrackByQuery(query, deps = {}) {
  const spawnFn = deps.spawnFn || spawn;
  const status = getSpotifyStatus(deps.dbProvider);

  if (!status.connected) {
    const uri = `spotify:search:${encodeURIComponent(query)}`;
    await launchSpotifyUri(uri, spawnFn);
    return {
      opened: true,
      autoPlayed: false,
      connected: false,
      query,
      uri,
      message: `Opened Spotify search for "${query}" (connect Spotify in Settings for auto-play).`,
    };
  }

  const searchRes = await spotifyApi(
    `/search?q=${encodeURIComponent(query)}&type=track&limit=1`,
    {},
    deps
  );
  const track = searchRes.data?.tracks?.items?.[0];
  if (!track) {
    const err = new Error(`No Spotify track found matching "${query}".`);
    err.code = 'SPOTIFY_TRACK_NOT_FOUND';
    throw err;
  }

  const artistNames = (track.artists || []).map((a) => a.name).join(', ');
  const playback = await startPlayback({ uris: [track.uri] }, track.uri, deps);

  return {
    opened: true,
    autoPlayed: playback.autoPlayed,
    premiumRequired: playback.premiumRequired,
    connected: true,
    trackName: track.name,
    artists: artistNames,
    uri: track.uri,
    message: playback.autoPlayed
      ? `Playing "${track.name}" by ${artistNames} on Spotify.`
      : `Opened "${track.name}" by ${artistNames} in Spotify.`,
  };
}

export async function listUserPlaylists(limit = 30, deps = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 30, 1), 50);
  const res = await spotifyApi(`/me/playlists?limit=${safeLimit}`, {}, deps);
  if (!res.ok) {
    throw new Error(res.data?.error?.message || `Failed to load Spotify playlists (${res.status}).`);
  }

  return (res.data?.items || []).map((pl) => ({
    id: pl.id,
    name: pl.name,
    uri: pl.uri,
    trackCount: pl.tracks?.total ?? 0,
    owner: pl.owner?.display_name || '',
  }));
}

export async function playPlaylistByName(name, deps = {}) {
  const playlists = await listUserPlaylists(50, deps);
  const needle = String(name || '').trim().toLowerCase();
  const match =
    playlists.find((p) => p.name.toLowerCase() === needle) ||
    playlists.find((p) => p.name.toLowerCase().includes(needle));

  if (!match) {
    const err = new Error(`No Spotify playlist found matching "${name}".`);
    err.code = 'SPOTIFY_PLAYLIST_NOT_FOUND';
    throw err;
  }

  const playback = await startPlayback({ context_uri: match.uri }, match.uri, deps);
  return {
    opened: true,
    autoPlayed: playback.autoPlayed,
    premiumRequired: playback.premiumRequired,
    playlistName: match.name,
    trackCount: match.trackCount,
    uri: match.uri,
    message: playback.autoPlayed
      ? `Playing your "${match.name}" playlist on Spotify.`
      : `Opened your "${match.name}" playlist in Spotify.`,
  };
}
