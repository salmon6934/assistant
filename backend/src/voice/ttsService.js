import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { runVoiceWorkerOp } from './pythonWorker.js';
import { VOICE_DIR, resolveVoicePythonExe } from './voicePaths.js';

const execFileAsync = promisify(execFile);

const VOICE_TMP_DIR = path.join(os.tmpdir(), 'quixi-voice');
const TTS_SCRIPT = path.join(VOICE_DIR, 'tts_speak.ps1');
const EDGE_TTS_SCRIPT = path.join(VOICE_DIR, 'tts_edge.py');
const KOKORO_MODEL_PATH = path.join(VOICE_DIR, 'models', 'kokoro', 'kokoro-v1.0.int8.onnx');
const KOKORO_VOICES_PATH = path.join(VOICE_DIR, 'models', 'kokoro', 'voices-v1.0.bin');
const KOKORO_PREVIEWS_DIR = path.join(VOICE_DIR, 'models', 'kokoro', 'previews');
const KOKORO_PREVIEW_TEXT = 'Hi Boss! How are you doing?';
const DEFAULT_EDGE_VOICE = 'en-US-AvaMultilingualNeural';
const DEFAULT_KOKORO_VOICE = 'af_bella';

const KOKORO_VOICES = [
  { name: 'af_bella', culture: 'Kokoro · en-US · Bella', gender: 'Female', enabled: true },
  { name: 'af_heart', culture: 'Kokoro · en-US · Heart', gender: 'Female', enabled: true },
  { name: 'af_nicole', culture: 'Kokoro · en-US · Nicole', gender: 'Female', enabled: true },
  { name: 'af_sky', culture: 'Kokoro · en-US · Sky', gender: 'Female', enabled: true },
  { name: 'am_adam', culture: 'Kokoro · en-US · Adam', gender: 'Male', enabled: true },
  { name: 'am_michael', culture: 'Kokoro · en-US · Michael', gender: 'Male', enabled: true },
  { name: 'bf_emma', culture: 'Kokoro · en-GB · Emma', gender: 'Female', enabled: true },
  { name: 'bm_george', culture: 'Kokoro · en-GB · George', gender: 'Male', enabled: true },
];
const KOKORO_VOICE_SET = new Set(KOKORO_VOICES.map((v) => v.name));

function hasKokoroModels() {
  return (
    Boolean(resolveVoicePythonExe()) &&
    fs.existsSync(KOKORO_MODEL_PATH) &&
    fs.existsSync(KOKORO_VOICES_PATH)
  );
}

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
    .replace(/\bhttps?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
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
    const localNeural = hasKokoroModels() ? KOKORO_VOICES : [];
    return [...EDGE_NEURAL_VOICES, ...localNeural, ...sapiVoices];
  } catch {
    const localNeural = hasKokoroModels() ? KOKORO_VOICES : [];
    return [...EDGE_NEURAL_VOICES, ...localNeural];
  }
}

async function synthesizeKokoroBuffer({ text, voice, rate, volume }) {
  const result = await runVoiceWorkerOp(
    {
      op: 'tts_kokoro',
      text,
      voice,
      rate,
      volume,
    },
    { timeoutMs: 30_000 }
  );
  if (!result?.audio_b64) {
    throw new Error('Kokoro returned empty audio.');
  }
  return Buffer.from(result.audio_b64, 'base64');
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
  const isKokoroVoice = hasKokoroModels() && KOKORO_VOICE_SET.has(requestedVoice);

  if (isKokoroVoice) {
    const start = Date.now();
    if (boundedText === KOKORO_PREVIEW_TEXT && safeRate === 1 && safeVolume === 100) {
      const previewPath = path.join(KOKORO_PREVIEWS_DIR, `${requestedVoice}.wav`);
      if (fs.existsSync(previewPath)) {
        res.setHeader('Content-Type', 'audio/wav');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-TTS-Cache', 'PREVIEW-HIT');
        res.setHeader('X-TTS-Engine', 'kokoro-preview');
        res.setHeader('X-TTS-First-Chunk-Ms', String(Date.now() - start));
        res.send(fs.readFileSync(previewPath));
        return;
      }
    }

    if (activeCachedVoice && activeCachedVoice !== requestedVoice) {
      ttsCache.clear();
    }
    activeCachedVoice = requestedVoice;

    const cacheKey = buildCacheKey(requestedVoice, safeRate, safeVolume, boundedText);
    const cached = ttsCache.get(cacheKey);
    if (cached) {
      ttsCache.delete(cacheKey);
      ttsCache.set(cacheKey, cached);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-TTS-Cache', 'HIT');
      res.setHeader('X-TTS-Engine', 'kokoro-onnx');
      res.setHeader('X-TTS-First-Chunk-Ms', String(Date.now() - start));
      res.send(cached);
      return;
    }

    const wavBuffer = await synthesizeKokoroBuffer({
      text: boundedText,
      voice: requestedVoice,
      rate: safeRate,
      volume: safeVolume,
    });
    if (boundedText.length <= MAX_CACHE_TEXT_CHARS) {
      setCacheEntry(cacheKey, wavBuffer);
    }
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-TTS-Cache', 'MISS');
    res.setHeader('X-TTS-Engine', 'kokoro-onnx');
    res.setHeader('X-TTS-First-Chunk-Ms', String(Date.now() - start));
    res.send(wavBuffer);
    return;
  }

  const shouldTryEdge =
    Boolean(resolveVoicePythonExe()) &&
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
      // Fall back to local Kokoro (if available) or Windows Speech if Edge fails before first chunk
    }
  }

  if (hasKokoroModels()) {
    try {
      const start = Date.now();
      const wavBuffer = await synthesizeKokoroBuffer({
        text: boundedText,
        voice: DEFAULT_KOKORO_VOICE,
        rate: safeRate,
        volume: safeVolume,
      });
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('X-TTS-Engine', 'kokoro-fallback');
      res.setHeader('X-TTS-Latency-Ms', String(Date.now() - start));
      res.send(wavBuffer);
      return;
    } catch {
      // Fall through to Windows Speech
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
  phrases = [],
  clear = false,
} = {}) {
  if (clear) {
    clearTtsCache();
    if (hasKokoroModels()) {
      runVoiceWorkerOp({ op: 'warmup_kokoro' }, { timeoutMs: 15_000 }).catch(() => {
        // Ignore background Kokoro warmup errors
      });
    }
  }

  const requestedVoice = String(voice || '').trim();
  const isKokoroVoice = hasKokoroModels() && KOKORO_VOICE_SET.has(requestedVoice);
  const shouldTryEdge =
    !isKokoroVoice &&
    Boolean(resolveVoicePythonExe()) &&
    fs.existsSync(EDGE_TTS_SCRIPT) &&
    (!requestedVoice || EDGE_VOICE_SET.has(requestedVoice) || requestedVoice.endsWith('Neural'));

  if (!isKokoroVoice && !shouldTryEdge) {
    return { prewarmed: false, reason: 'NON_NEURAL_VOICE', ...getTtsCacheStats() };
  }

  const targetVoice = isKokoroVoice ? requestedVoice : requestedVoice || DEFAULT_EDGE_VOICE;
  const safeRate = Number.isFinite(Number(rate))
    ? Math.max(-10, Math.min(10, Math.round(Number(rate))))
    : 0;
  const safeVolume = Number.isFinite(Number(volume))
    ? Math.max(0, Math.min(100, Math.round(Number(volume))))
    : 100;
  const safeName = typeof userName === 'string' && userName.trim() ? userName.trim() : 'Boss';
  const wakeGreeting = `Yes ${safeName}?`;

  if (activeCachedVoice && activeCachedVoice !== targetVoice) {
    ttsCache.clear();
  }
  activeCachedVoice = targetVoice;

  const cacheOne = async (rawPhrase) => {
    const clean = sanitizeForSpeech(rawPhrase);
    if (!clean || clean.length > MAX_CACHE_TEXT_CHARS) return;
    if (activeCachedVoice !== targetVoice) return;
    const key = buildCacheKey(targetVoice, safeRate, safeVolume, clean);
    if (ttsCache.has(key)) return;

    if (isKokoroVoice) {
      const wavBuffer = await synthesizeKokoroBuffer({
        text: clean,
        voice: targetVoice,
        rate: safeRate,
        volume: safeVolume,
      });
      if (wavBuffer.length > 0 && activeCachedVoice === targetVoice) {
        setCacheEntry(key, wavBuffer);
      }
      return;
    }

    const chunks = [];
    await runVoiceWorkerOp(
      {
        op: 'tts_edge_stream',
        text: clean,
        voice: targetVoice,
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
    if (chunks.length > 0 && activeCachedVoice === targetVoice) {
      setCacheEntry(key, Buffer.concat(chunks));
    }
  };

  await cacheOne(wakeGreeting);

  const extraPhrases = Array.isArray(phrases)
    ? phrases.filter((p) => typeof p === 'string' && p.trim() && p.trim() !== wakeGreeting)
    : [];

  if (extraPhrases.length > 0) {
    (async () => {
      await new Promise((r) => setTimeout(r, 2500));
      for (const phrase of extraPhrases) {
        if (activeCachedVoice !== targetVoice) break;
        try {
          await cacheOne(phrase);
        } catch {
          // Ignore individual prewarm failures
        }
        await new Promise((r) => setTimeout(r, isKokoroVoice ? 20 : 120));
      }
    })();
  }

  return { prewarmed: true, voice: targetVoice, queued: extraPhrases.length, ...getTtsCacheStats() };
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
    const pythonExe = resolveVoicePythonExe();
    const shouldTryEdge =
      Boolean(pythonExe) &&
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
            pythonExe,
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
