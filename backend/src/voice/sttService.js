import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import ffmpegPath from 'ffmpeg-static';
import { listAllowedApps } from '../tools/apps/allowlist.js';
import { runVoiceWorkerOp } from './pythonWorker.js';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const VOICE_DIR = path.join(REPO_ROOT, 'voice');
const VOICE_TMP_DIR = path.join(VOICE_DIR, 'tmp');
const PYTHON_EXE = path.join(VOICE_DIR, '.venv', 'Scripts', 'python.exe');
const STT_SCRIPT = path.join(VOICE_DIR, 'stt_transcribe.py');

const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB
const TRANSCRIBE_TIMEOUT_MS = 120_000;

function mimeToExt(mimeType = '') {
  const lower = String(mimeType).toLowerCase();
  if (lower.includes('wav')) return '.wav';
  if (lower.includes('ogg')) return '.ogg';
  if (lower.includes('mp4') || lower.includes('m4a')) return '.m4a';
  if (lower.includes('mpeg') || lower.includes('mp3')) return '.mp3';
  return '.webm';
}

export function getSttStatus() {
  return {
    engine: 'faster-whisper',
    model: process.env.WHISPER_MODEL || 'base.en',
    pythonReady: fs.existsSync(PYTHON_EXE),
    scriptReady: fs.existsSync(STT_SCRIPT),
  };
}

export async function convertToWhisperWav(inputPath, outputPath) {
  await execFileAsync(
    ffmpegPath || 'ffmpeg',
    ['-y', '-i', inputPath, '-vn', '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', outputPath],
    { windowsHide: true, timeout: 30_000 }
  );
}

function buildInitialPrompt() {
  const apps = listAllowedApps().map((a) => a.displayName);
  const terms = [...new Set([...apps, 'Task Manager', 'File Explorer', 'Settings'])];
  return `Hey Quixi, OK Quixi. Open ${terms.join(', ')}.`;
}

export async function transcribeAudioFile(filePath, { model = process.env.WHISPER_MODEL || 'base.en' } = {}) {
  if (!fs.existsSync(PYTHON_EXE)) {
    const err = new Error('Local Whisper Python environment is not installed at voice/.venv.');
    err.code = 'STT_NOT_CONFIGURED';
    err.statusCode = 503;
    throw err;
  }

  const start = Date.now();
  if (!fs.existsSync(VOICE_TMP_DIR)) {
    fs.mkdirSync(VOICE_TMP_DIR, { recursive: true });
  }

  const wavPath = path.join(VOICE_TMP_DIR, `${crypto.randomUUID()}.wav`);
  try {
    await convertToWhisperWav(filePath, wavPath);
    const initialPrompt = buildInitialPrompt();

    let parsed;
    try {
      parsed = await runVoiceWorkerOp(
        {
          op: 'stt',
          wav_path: wavPath,
          model,
          prompt: initialPrompt,
        },
        { timeoutMs: TRANSCRIBE_TIMEOUT_MS }
      );
    } catch {
      const { stdout } = await execFileAsync(
        PYTHON_EXE,
        [STT_SCRIPT, wavPath, '--model', model, '--prompt', initialPrompt],
        {
          cwd: VOICE_DIR,
          windowsHide: true,
          timeout: TRANSCRIBE_TIMEOUT_MS,
          maxBuffer: 2 * 1024 * 1024,
        }
      );
      parsed = JSON.parse(stdout.trim() || '{}');
    }

    return {
      text: parsed.text || '',
      language: parsed.language || 'en',
      durationSeconds: parsed.durationSeconds || 0,
      model,
      latencyMs: Date.now() - start,
    };
  } catch (err) {
    if (err.code === 'STT_NOT_CONFIGURED') throw err;
    const wrapped = new Error(`Local speech transcription failed: ${err.message}`);
    wrapped.code = 'STT_TRANSCRIPTION_FAILED';
    wrapped.statusCode = 500;
    throw wrapped;
  } finally {
    fs.rmSync(wavPath, { force: true });
  }
}

export async function transcribeAudioBuffer(buffer, mimeType = 'audio/webm', { model } = {}) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    const err = new Error('Recorded audio buffer is empty.');
    err.code = 'EMPTY_AUDIO';
    err.statusCode = 400;
    throw err;
  }

  if (buffer.length > MAX_AUDIO_BYTES) {
    const err = new Error('Audio recording exceeds the 15 MB limit.');
    err.code = 'AUDIO_TOO_LARGE';
    err.statusCode = 413;
    throw err;
  }

  if (!fs.existsSync(VOICE_TMP_DIR)) {
    fs.mkdirSync(VOICE_TMP_DIR, { recursive: true });
  }

  const rawPath = path.join(VOICE_TMP_DIR, `${crypto.randomUUID()}${mimeToExt(mimeType)}`);
  try {
    fs.writeFileSync(rawPath, buffer);
    return await transcribeAudioFile(rawPath, model ? { model } : undefined);
  } finally {
    fs.rmSync(rawPath, { force: true });
  }
}
