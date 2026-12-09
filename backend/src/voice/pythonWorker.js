import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const VOICE_DIR = path.join(REPO_ROOT, 'voice');
const PYTHON_EXE = path.join(VOICE_DIR, '.venv', 'Scripts', 'python.exe');
const WORKER_SCRIPT = path.join(VOICE_DIR, 'voice_worker.py');

let workerProc = null;
let readyPromise = null;
const pending = new Map();

function rejectAllPending(reason) {
  for (const [, entry] of pending) {
    clearTimeout(entry.timer);
    entry.reject(new Error(reason));
  }
  pending.clear();
}

export function stopVoiceWorker() {
  if (workerProc && !workerProc.killed) {
    try {
      workerProc.kill();
    } catch {
      // Ignore kill errors
    }
  }
  workerProc = null;
  readyPromise = null;
  rejectAllPending('Voice worker stopped.');
}

process.once('exit', stopVoiceWorker);

function ensureWorker() {
  if (!fs.existsSync(PYTHON_EXE) || !fs.existsSync(WORKER_SCRIPT)) {
    return Promise.reject(new Error('Python voice worker is not configured.'));
  }

  if (workerProc && !workerProc.killed && readyPromise) {
    return readyPromise;
  }

  readyPromise = new Promise((resolve, reject) => {
    const proc = spawn(PYTHON_EXE, ['-u', WORKER_SCRIPT], {
      cwd: VOICE_DIR,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    workerProc = proc;

    let settledReady = false;
    const readyTimer = setTimeout(() => {
      if (!settledReady) {
        settledReady = true;
        reject(new Error('Voice worker startup timed out.'));
      }
    }, 15_000);

    const rl = readline.createInterface({ input: proc.stdout });
    rl.on('line', (line) => {
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }

      if (msg.ready && !settledReady) {
        settledReady = true;
        clearTimeout(readyTimer);
        resolve(proc);
        return;
      }

      if (msg.id && pending.has(msg.id)) {
        const entry = pending.get(msg.id);
        if (typeof msg.chunk === 'string') {
          try {
            entry.onChunk?.(Buffer.from(msg.chunk, 'base64'));
          } catch (err) {
            pending.delete(msg.id);
            clearTimeout(entry.timer);
            entry.reject(err);
          }
          return;
        }
        pending.delete(msg.id);
        clearTimeout(entry.timer);
        if (msg.ok) {
          entry.resolve(msg.result);
        } else {
          entry.reject(new Error(msg.error || 'Voice worker error.'));
        }
      }
    });

    proc.on('error', (err) => {
      clearTimeout(readyTimer);
      if (!settledReady) {
        settledReady = true;
        reject(err);
      }
      workerProc = null;
      readyPromise = null;
      rejectAllPending(err.message);
    });

    proc.on('exit', (code) => {
      clearTimeout(readyTimer);
      if (!settledReady) {
        settledReady = true;
        reject(new Error(`Voice worker exited early with code ${code}.`));
      }
      if (workerProc === proc) {
        workerProc = null;
        readyPromise = null;
      }
      rejectAllPending(`Voice worker exited (${code}).`);
    });
  });

  return readyPromise;
}

export async function runVoiceWorkerOp(payload, { timeoutMs = 45_000, onChunk = null } = {}) {
  const proc = await ensureWorker();
  const id = crypto.randomUUID();

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Voice worker op "${payload.op}" timed out after ${timeoutMs}ms.`));
    }, timeoutMs);

    pending.set(id, { resolve, reject, timer, onChunk });

    try {
      proc.stdin.write(`${JSON.stringify({ id, ...payload })}\n`);
    } catch (err) {
      pending.delete(id);
      clearTimeout(timer);
      reject(err);
    }
  });
}
