import { config } from './env.js';
import { getDb } from '../database/db.js';

const KEY_MAP = {
  groq_api_key: 'groqApiKey',
  gemini_api_key: 'geminiApiKey',
  default_provider: 'defaultProvider',
  spotify_client_id: 'spotifyClientId',
};

export function loadRuntimeConfigToEnv(dbProvider = getDb) {
  const db = dbProvider();
  const rows = db.prepare('SELECT key, value FROM app_settings').all();
  for (const row of rows) {
    const prop = KEY_MAP[row.key];
    if (prop && typeof row.value === 'string' && row.value.trim()) {
      config[prop] = row.value.trim();
    }
  }
  return getApiKeyStatus();
}

export function getApiKeyStatus() {
  return {
    hasGroqKey: Boolean(config.groqApiKey),
    hasGeminiKey: Boolean(config.geminiApiKey),
    defaultProvider: config.defaultProvider || 'groq',
    hasSpotifyClientId: Boolean(config.spotifyClientId),
  };
}

export function updateRuntimeKeys(
  { groqApiKey, geminiApiKey, defaultProvider, spotifyClientId } = {},
  dbProvider = getDb
) {
  const db = dbProvider();
  const now = new Date().toISOString();

  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );
  const remove = db.prepare('DELETE FROM app_settings WHERE key = ?');

  const applySetting = (dbKey, configProp, rawVal) => {
    if (rawVal === undefined) return;
    const clean = typeof rawVal === 'string' ? rawVal.trim() : '';
    if (!clean) {
      remove.run(dbKey);
      config[configProp] = '';
      return;
    }
    upsert.run(dbKey, clean, now);
    config[configProp] = clean;
  };

  applySetting('groq_api_key', 'groqApiKey', groqApiKey);
  applySetting('gemini_api_key', 'geminiApiKey', geminiApiKey);
  applySetting('spotify_client_id', 'spotifyClientId', spotifyClientId);

  if (typeof defaultProvider === 'string' && ['groq', 'gemini'].includes(defaultProvider.trim().toLowerCase())) {
    const cleanProvider = defaultProvider.trim().toLowerCase();
    upsert.run('default_provider', cleanProvider, now);
    config.defaultProvider = cleanProvider;
  }

  return getApiKeyStatus();
}
