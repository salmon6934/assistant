import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runVoiceWorkerOp } from './pythonWorker.js';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const VOICE_DIR = path.join(REPO_ROOT, 'voice');
const VOICE_TMP_DIR = path.join(VOICE_DIR, 'tmp');
const TTS_SCRIPT = path.join(VOICE_DIR, 'tts_speak.ps1');
const EDGE_TTS_SCRIPT = path.join(VOICE_DIR, 'tts_edge.py');
const PYTHON_EXE = path.join(VOICE_DIR, '.venv', 'Scripts', 'python.exe');
const DEFAULT_EDGE_VOICE = 'en-US-AvaMultilingualNeural';

const EDGE_NEURAL_VOICES = [
  { name: 'en-US-AvaMultilingualNeural', culture: 'en-US · Neural', gender: 'Female', enabled: true },
  { name: 'en-US-AriaNeural', culture: 'en-US · Neural', gender: 'Female', enabled: true },
  { name: 'en-US-JennyNeural', culture: 'en-US · Neural', gender: 'Female', enabled: true },
  { name: 'en-US-AndrewMultilingualNeural', culture: 'en-US · Neural', gender: 'Male', enabled: true },
  { name: 'en-US-GuyNeural', culture: 'en-US · Neural', gender: 'Male', enabled: true },
  { name: 'en-GB-SoniaNeural', culture: 'en-GB · Neural', gender: 'Female', enabled: true },
  { name: 'en-IN-NeerjaNeural', culture: 'en-IN · Neural', gender: 'Female', enabled: true },
  { name: 'en-IN-PrabhatNeural', culture: 'en-IN · Neural', gender: 'Male', enabled: true },
];
const EDGE_VOICE_SET = new Set(EDGE_NEURAL_VOICES.map((v) => v.name));

const MAX_TTS_CHARS = 4000;
const TTS_TIMEOUT_MS = 45_000;
const MAX_CACHE_ENTRIES = 80;
const MAX_CACHE_TEXT_CHARS = 220;

const ttsCache = new Map();
let activeCachedVoice = '';

function buildCacheKey(voice, rate, volume, text) {
  return `${voice}|${rate}|${volume}|${text}`;
}

function setCacheEntry(key, buffer) {
  if (!buffer || buffer.length === 0) return;
  if (ttsCache.has(key)) {
    ttsCache.delete(key);
  }
  ttsCache.set(key, buffer);
  while (ttsCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    ttsCache.delete(oldestKey);
  }
}

export function clearTtsCache() {
  ttsCache.clear();
  activeCachedVoice = '';
}

export function getTtsCacheStats() {
  return {
    entries: ttsCache.size,
    activeCachedVoice,
  };
}

export function sanitizeForSpeech(text) {
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~|>]/g, ' ');

  return clean.replace(/\s+/g, ' ').trim();
}

export function splitSpeechChunks(text, maxChunkChars = 500) {
  const clean = sanitizeForSpeech(text);
  if (!clean) return [];
  if (clean.length <= maxChunkChars) return [clean];

  const sentences = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
  const chunks = [];
  let current = '';

  for (const sentence of sentences) {
    const trimmed = sentence.trim();
    if (!trimmed) continue;

    if (current && current.length + 1 + trimmed.length > maxChunkChars) {
      chunks.push(current);
      current = trimmed;
    } else {
      current = current ? `${current} ${trimmed}` : trimmed;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

export async function listInstalledVoices() {
  const psCommand = `
    Add-Type -AssemblyName System.Speech
    $s = New-Object System.Speech.Synthesis.SpeechSynthesizer
    try {
      $s.GetInstalledVoices() | ForEach-Object {
        $info = $_.VoiceInfo
        [PSCustomObject]@{
          name = $info.Name
          culture = $info.Culture.Name
          gender = $info.Gender.ToString()
          enabled = $_.Enabled
        }
      } | ConvertTo-Json -Compress
    } finally {
      $s.Dispose()
    }
  `;

  try {
    const { stdout } = await execFileAsync(
      'powershell',
      ['-NoProfile', '-Command', psCommand],
      { windowsHide: true, timeout: 10_000 }
    );

    const trimmed = stdout.trim();
    const parsed = trimmed ? JSON.parse(trimmed) : [];
    const sapiVoices = Array.isArray(parsed) ? parsed : [parsed];
    return [...EDGE_NEURAL_VOICES, ...sapiVoices];
  } catch {
    return [...EDGE_NEURAL_VOICES];
  }
}

export async function streamSpeechToResponse(
  {
    text,
    voice = process.env.TTS_VOICE || '',
    rate = Number(process.env.TTS_RATE ?? 0),
    volume = Number(process.env.TTS_VOLUME ?? 100),
  } = {},
  res
) {
  const cleanText = sanitizeForSpeech(text);
  if (!cleanText) {
    const err = new Error('Text for speech synthesis cannot be empty.');
    err.code = 'EMPTY_TTS_TEXT';
    err.statusCode = 400;
    throw err;
  }

  const boundedText =
    cleanText.length > MAX_TTS_CHARS ? cleanText.slice(0, MAX_TTS_CHARS) : cleanText;
  const safeRate = Number.isFinite(Number(rate))
    ? Math.max(-10, Math.min(10, Math.round(Number(rate))))
    : 0;
  const safeVolume = Number.isFinite(Number(volume))
    ? Math.max(0, Math.min(100, Math.round(Number(volume))))
    : 100;

  const requestedVoice = String(voice || '').trim();
  const shouldTryEdge =
    fs.existsSync(PYTHON_EXE) &&
    fs.existsSync(EDGE_TTS_SCRIPT) &&
    (!requestedVoice || EDGE_VOICE_SET.has(requestedVoice) || requestedVoice.endsWith('Neural'));

  if (shouldTryEdge) {
    const start = Date.now();
    const edgeVoice = requestedVoice || DEFAULT_EDGE_VOICE;
    if (activeCachedVoice && activeCachedVoice !== edgeVoice) {
      ttsCache.clear();
    }
    activeCachedVoice = edgeVoice;

    const cacheKey = buildCacheKey(edgeVoice, safeRate, safeVolume, boundedText);
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      ttsCache.delete(cacheKey);
      ttsCache.set(cacheKey, cached);
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-TTS-Cache', 'HIT');
      res.setHeader('X-TTS-First-Chunk-Ms', String(Date.now() - start));
      res.send(cached);
      return;
    }

    let headersSent = false;
    const collectedChunks = boundedText.length <= MAX_CACHE_TEXT_CHARS ? [] : null;
    try {
      await runVoiceWorkerOp(
        {
          op: 'tts_edge_stream',
          text: boundedText,
          voice: edgeVoice,
          rate: safeRate,
          volume: safeVolume,
        },
        {
          timeoutMs: 15_000,
          onChunk: (buf) => {
            if (!buf || buf.length === 0 || res.writableEnded) return;
            if (collectedChunks) collectedChunks.push(buf);
            if (!headersSent) {
              headersSent = true;
              res.setHeader('Content-Type', 'audio/mpeg');
              res.setHeader('Cache-Control', 'no-store');
              res.setHeader('X-TTS-Cache', 'MISS');
              res.setHeader('X-TTS-First-Chunk-Ms', String(Date.now() - start));
            }
            res.write(buf);
          },
        }
      );

      if (headersSent) {
        if (collectedChunks && collectedChunks.length > 0) {
          setCacheEntry(cacheKey, Buffer.concat(collectedChunks));
        }
        if (!res.writableEnded) res.end();
        return;
      }
    } catch {
      if (headersSent) {
        if (!res.writableEnded) res.end();
        return;
      }
      // Fall back to offline Windows Speech synthesis if Edge streaming fails before first chunk
    }
  }

  const result = await synthesizeSpeechToWav({
    text: boundedText,
    voice: requestedVoice,
    rate: safeRate,
    volume: safeVolume,
  });
  res.setHeader('Content-Type', result.mimeType);
  res.setHeader('X-TTS-Latency-Ms', String(result.latencyMs));
  res.send(result.audioBuffer);
}

export async function prewarmTtsCache({
  voice = process.env.TTS_VOICE || '',
  rate = Number(process.env.TTS_RATE ?? 0),
  volume = Number(process.env.TTS_VOLUME ?? 100),
  userName = 'Boss',
  clear = false,
} = {}) {
  if (clear) {
    clearTtsCache();
  }

  const requestedVoice = String(voice || '').trim();
  const shouldTryEdge =
    fs.existsSync(PYTHON_EXE) &&
    fs.existsSync(EDGE_TTS_SCRIPT) &&
    (!requestedVoice || EDGE_VOICE_SET.has(requestedVoice) || requestedVoice.endsWith('Neural'));

  if (!shouldTryEdge) {
    return { prewarmed: false, reason: 'NON_EDGE_VOICE', ...getTtsCacheStats() };
  }

  const edgeVoice = requestedVoice || DEFAULT_EDGE_VOICE;
  const safeRate = Number.isFinite(Number(rate))
    ? Math.max(-10, Math.min(10, Math.round(Number(rate))))
    : 0;
  const safeVolume = Number.isFinite(Number(volume))
    ? Math.max(0, Math.min(100, Math.round(Number(volume))))
    : 100;
  const safeName = typeof userName === 'string' && userName.trim() ? userName.trim() : 'Boss';
  const wakeGreeting = `Yes ${safeName}?`;

  if (activeCachedVoice && activeCachedVoice !== edgeVoice) {
    ttsCache.clear();
  }
  activeCachedVoice = edgeVoice;

  const cacheKey = buildCacheKey(edgeVoice, safeRate, safeVolume, wakeGreeting);
  if (!ttsCache.has(cacheKey)) {
    const chunks = [];
    await runVoiceWorkerOp(
      {
        op: 'tts_edge_stream',
        text: wakeGreeting,
        voice: edgeVoice,
        rate: safeRate,
        volume: safeVolume,
      },
      {
        timeoutMs: 15_000,
        onChunk: (buf) => {
          if (buf && buf.length > 0) chunks.push(buf);
        },
      }
    );
    if (chunks.length > 0) {
      setCacheEntry(cacheKey, Buffer.concat(chunks));
    }
  }

  return { prewarmed: true, voice: edgeVoice, ...getTtsCacheStats() };
}

export async function synthesizeSpeechToWav({
  text,
  voice = process.env.TTS_VOICE || '',
  rate = Number(process.env.TTS_RATE ?? 0),
  volume = Number(process.env.TTS_VOLUME ?? 100),
  userName = 'Boss',
} = {}) {
  const cleanText = sanitizeForSpeech(text, userName);
  if (!cleanText) {
    const err = new Error('Text for speech synthesis cannot be empty.');
    err.code = 'EMPTY_TTS_TEXT';
    err.statusCode = 400;
    throw err;
  }

  const boundedText =
    cleanText.length > MAX_TTS_CHARS ? cleanText.slice(0, MAX_TTS_CHARS) : cleanText;

  if (!fs.existsSync(VOICE_TMP_DIR)) {
    fs.mkdirSync(VOICE_TMP_DIR, { recursive: true });
  }

  const id = crypto.randomUUID();
  const txtPath = path.join(VOICE_TMP_DIR, `${id}.txt`);
  const mp3Path = path.join(VOICE_TMP_DIR, `${id}.mp3`);
  const wavPath = path.join(VOICE_TMP_DIR, `${id}.wav`);
  const start = Date.now();

  try {
    fs.writeFileSync(txtPath, boundedText, 'utf8');

    const safeRate = Number.isFinite(Number(rate))
      ? Math.max(-10, Math.min(10, Math.round(Number(rate))))
      : 0;
    const safeVolume = Number.isFinite(Number(volume))
      ? Math.max(0, Math.min(100, Math.round(Number(volume))))
      : 100;

    const requestedVoice = String(voice || '').trim();
    const shouldTryEdge =
      fs.existsSync(PYTHON_EXE) &&
      fs.existsSync(EDGE_TTS_SCRIPT) &&
      (!requestedVoice || EDGE_VOICE_SET.has(requestedVoice) || requestedVoice.endsWith('Neural'));

    if (shouldTryEdge) {
      try {
        const edgeVoice = requestedVoice || DEFAULT_EDGE_VOICE;
        try {
          await runVoiceWorkerOp(
            {
              op: 'tts_edge',
              text: boundedText,
              out_file: mp3Path,
              voice: edgeVoice,
              rate: safeRate,
              volume: safeVolume,
            },
            { timeoutMs: 15_000 }
          );
        } catch {
          await execFileAsync(
            PYTHON_EXE,
            [
              EDGE_TTS_SCRIPT,
              '--text-file',
              txtPath,
              '--out-file',
              mp3Path,
              '--voice',
              edgeVoice,
              '--rate',
              String(safeRate),
              '--volume',
              String(safeVolume),
            ],
            { cwd: VOICE_DIR, windowsHide: true, timeout: 15_000 }
          );
        }

        const audioBuffer = fs.readFileSync(mp3Path);
        if (audioBuffer.length > 0) {
          return {
            audioBuffer,
            mimeType: 'audio/mpeg',
            engine: 'edge-tts',
            voice: edgeVoice,
            charCount: boundedText.length,
            latencyMs: Date.now() - start,
          };
        }
      } catch {
        // Fall back to offline Windows Speech synthesis if Edge TTS is unreachable
      }
    }

    await execFileAsync(
      'powershell',
      [
        '-NoProfile',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        TTS_SCRIPT,
        '-TextFile',
        txtPath,
        '-OutWav',
        wavPath,
        '-Voice',
        requestedVoice,
        '-Rate',
        String(safeRate),
        '-Volume',
        String(safeVolume),
      ],
      { windowsHide: true, timeout: TTS_TIMEOUT_MS }
    );

    const audioBuffer = fs.readFileSync(wavPath);
    return {
      audioBuffer,
      mimeType: 'audio/wav',
      engine: 'windows-speech',
      charCount: boundedText.length,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    const wrapped = new Error(`Speech synthesis failed: ${err.message}`);
    wrapped.code = 'TTS_SYNTHESIS_FAILED';
    wrapped.statusCode = 500;
    throw wrapped;
  } finally {
    fs.rmSync(txtPath, { force: true });
    fs.rmSync(mp3Path, { force: true });
    fs.rmSync(wavPath, { force: true });
  }
}
