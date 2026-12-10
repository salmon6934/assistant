import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { config } from '../config/env.js';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../../..');
export const VOICE_DIR = path.join(REPO_ROOT, 'voice');

export function getUserDataVoiceVenvDir() {
  return path.join(path.dirname(config.databasePath), 'voice', '.venv');
}

export function resolveVoicePythonExe() {
  const candidates = [
    path.join(VOICE_DIR, '.venv', 'Scripts', 'python.exe'),
    path.join(getUserDataVoiceVenvDir(), 'Scripts', 'python.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export function getTargetVoiceVenvDir() {
  try {
    fs.accessSync(VOICE_DIR, fs.constants.W_OK);
    return path.join(VOICE_DIR, '.venv');
  } catch {
    return getUserDataVoiceVenvDir();
  }
}

async function findSystemPython() {
  const candidates = [
    { cmd: 'py', args: ['-3'] },
    { cmd: 'python', args: [] },
    { cmd: 'python3', args: [] },
  ];
  for (const c of candidates) {
    try {
      await execFileAsync(c.cmd, [...c.args, '--version'], { windowsHide: true, timeout: 5000 });
      return c;
    } catch {
      // Try next candidate
    }
  }
  const err = new Error(
    'Python 3.11+ was not found on PATH. Please install Python from python.org (check "Add python.exe to PATH") and try again.'
  );
  err.code = 'SYSTEM_PYTHON_NOT_FOUND';
  err.statusCode = 400;
  throw err;
}

export async function installVoiceEngine() {
  const existing = resolveVoicePythonExe();
  if (existing) {
    return { installed: true, alreadyConfigured: true, pythonPath: existing };
  }

  const sysPy = await findSystemPython();
  const targetVenv = getTargetVoiceVenvDir();
  fs.mkdirSync(path.dirname(targetVenv), { recursive: true });

  await execFileAsync(sysPy.cmd, [...sysPy.args, '-m', 'venv', targetVenv], {
    windowsHide: true,
    timeout: 120_000,
  });

  const pipExe = path.join(targetVenv, 'Scripts', 'pip.exe');
  await execFileAsync(
    pipExe,
    ['install', '--upgrade', 'faster-whisper', 'edge-tts', 'kokoro-onnx'],
    {
      windowsHide: true,
      timeout: 300_000,
      maxBuffer: 8 * 1024 * 1024,
    }
  );

  return {
    installed: true,
    alreadyConfigured: false,
    pythonPath: path.join(targetVenv, 'Scripts', 'python.exe'),
  };
}
