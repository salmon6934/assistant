import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
export const DEFAULT_MAX_DEPTH = 8;
export const DEFAULT_MAX_VISITED = 25_000;

export const EXCLUDED_DIR_NAMES = new Set([
  '.git',
  'node_modules',
  '.ssh',
  '.gnupg',
  '.aws',
  '.azure',
  '.kube',
  'appdata',
  'windows',
  'system32',
  'program files',
  'program files (x86)',
  '$recycle.bin',
  '.venv',
  '__pycache__',
  'dist',
  'build',
]);

const SENSITIVE_FILE_PATTERNS = [
  /^\.env(\..+)?$/i,
  /\.pem$/i,
  /\.key$/i,
  /\.pfx$/i,
  /\.p12$/i,
  /^id_rsa(\..*)?$/i,
  /^id_ed25519(\..*)?$/i,
];

export function getApprovedSearchDirs() {
  const envDirs = process.env.APPROVED_SEARCH_DIRS;
  if (envDirs && envDirs.trim()) {
    return envDirs
      .split(';')
      .map((d) => path.resolve(d.trim()))
      .filter((d) => fs.existsSync(d));
  }

  const home = os.homedir();
  const defaults = [
    path.join(home, 'Documents'),
    path.join(home, 'Downloads'),
    path.join(home, 'Desktop'),
    'E:\\Resume',
  ];

  return defaults.map((d) => path.resolve(d)).filter((d) => fs.existsSync(d));
}

export function isSensitiveDirName(dirName) {
  return EXCLUDED_DIR_NAMES.has(dirName.toLowerCase());
}

export function isSensitiveFileName(fileName) {
  return SENSITIVE_FILE_PATTERNS.some((re) => re.test(fileName));
}

export function isPathWithinApprovedDirs(targetPath, approvedDirs) {
  const resolvedTarget = path.resolve(targetPath).toLowerCase();
  return approvedDirs.some((dir) => {
    const resolvedDir = path.resolve(dir).toLowerCase();
    return (
      resolvedTarget === resolvedDir ||
      resolvedTarget.startsWith(`${resolvedDir}${path.sep}`)
    );
  });
}
