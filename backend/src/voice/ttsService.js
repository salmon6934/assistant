import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const VOICE_DIR = path.join(REPO_ROOT, 'voice');
const VOICE_TMP_DIR = path.join(VOICE_DIR, 'tmp');
const TTS_SCRIPT = path.join(VOICE_DIR, 'tts_speak.ps1');

const MAX_TTS_CHARS = 4000;
const TTS_TIMEOUT_MS = 45_000;

export function sanitizeForSpeech(text) {
  return String(text || '')
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_~|>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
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
    if (!trimmed) return [];
    const parsed = JSON.parse(trimmed);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return [];
  }
}

export async function synthesizeSpeechToWav({
  text,
  voice = process.env.TTS_VOICE || '',
  rate = Number(process.env.TTS_RATE ?? 0),
  volume = Number(process.env.TTS_VOLUME ?? 100),
} = {}) {
  const cleanText = sanitizeForSpeech(text);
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
        String(voice || ''),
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
    fs.rmSync(wavPath, { force: true });
  }
}
