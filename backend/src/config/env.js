import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '../..');
const repoRoot = path.resolve(backendRoot, '..');

// Load backend/.env first, then fallback to repo root .env without overwriting
dotenv.config({ path: path.join(backendRoot, '.env') });
dotenv.config({ path: path.join(repoRoot, '.env') });

export const config = {
  port: Number(process.env.PORT) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  defaultProvider: (process.env.DEFAULT_LLM_PROVIDER || 'groq').trim().toLowerCase(),
  groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
  groqModel: (process.env.GROQ_MODEL || 'openai/gpt-oss-120b').trim(),
  geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
  geminiModel: (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim(),
  freemodelApiKey: (process.env.FREEMODEL_API_KEY || '').trim(),
  freemodelApiKey2: (process.env.FREEMODEL_API_KEY2 || process.env.freemodel_api_key2 || '').trim(),
  freemodelModel: (process.env.FREEMODEL_MODEL || 'deepseek-v4.1-flash-1017').trim(),
  freemodelBaseUrl: (process.env.FREEMODEL_BASE_URL || 'https://freemodel.in/v1').trim(),
  maxConversationMessages: Number(process.env.MAX_CONVERSATION_MESSAGES) || 6,
  maxContextChars: Number(process.env.MAX_CONTEXT_CHARS) || 3000,
  databasePath: (
    process.env.DATABASE_PATH || path.resolve(repoRoot, 'database', 'assistant.db')
  ).trim(),
  spotifyClientId: (process.env.SPOTIFY_CLIENT_ID || '').trim(),
  spotifyClientSecret: (process.env.SPOTIFY_CLIENT_SECRET || '').trim(),
  spotifyRedirectUri: (
    process.env.SPOTIFY_REDIRECT_URI ||
    `http://127.0.0.1:${Number(process.env.PORT) || 3001}/api/spotify/callback`
  ).trim(),
};
