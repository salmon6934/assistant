import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ALLOWLIST_PATH = path.resolve(__dirname, './apps.json');

const EXPLORER_EXE = 'C:\\Windows\\explorer.exe';
const TASKMGR_EXE = 'C:\\Windows\\System32\\taskmgr.exe';
const POWERSHELL_EXE = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const DANGEROUS_CHARS_RE = /[;&|`$><\r\n/\\]/;

const SYSTEM_APPS = {
  task_manager: {
    displayName: 'Task Manager',
    command: TASKMGR_EXE,
    args: [],
  },
  file_explorer: {
    displayName: 'File Explorer',
    command: EXPLORER_EXE,
    args: [],
  },
  settings: {
    displayName: 'Settings',
    command: EXPLORER_EXE,
    args: ['ms-settings:'],
  },
};

const SYSTEM_ALIASES = {
  'task manager': 'task_manager',
  task_manager: 'task_manager',
  taskmgr: 'task_manager',
  'file explorer': 'file_explorer',
  file_explorer: 'file_explorer',
  explorer: 'file_explorer',
  settings: 'settings',
  'windows settings': 'settings',
  'system settings': 'settings',
};

const LAUNCH_BUILDERS = {
  exe(entry) {
    const cwd = entry.cwd && fs.existsSync(entry.cwd) ? entry.cwd : undefined;
    return {
      installed: fs.existsSync(entry.target),
      command: entry.target,
      args: Array.isArray(entry.args) ? entry.args : [],
      cwd,
    };
  },
  aumid(entry) {
    return {
      installed: true,
      command: EXPLORER_EXE,
      args: [`shell:AppsFolder\\${entry.target}`],
    };
  },
  uri(entry) {
    const escapedTarget = String(entry.target).replace(/'/g, "''");
    return {
      installed: true,
      command: POWERSHELL_EXE,
      args: [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `Start-Process -WindowStyle Normal -FilePath '${escapedTarget}'`,
      ],
    };
  },
};

function normalizeName(name) {
  return name.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

function compactKey(name) {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function getAllowlistPath() {
  const envPath = (process.env.APP_ALLOWLIST_PATH || '').trim();
  return envPath ? path.resolve(envPath) : DEFAULT_ALLOWLIST_PATH;
}

function loadAllowlistEntries(allowlistPath = getAllowlistPath()) {
  if (!fs.existsSync(allowlistPath)) {
    return [];
  }

  let parsed;
  try {
    parsed = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
  } catch {
    return [];
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return [];
  }

  return Object.entries(parsed)
    .filter(([, entry]) => entry && typeof entry === 'object' && typeof entry.target === 'string')
    .map(([key, entry]) => ({
      key,
      displayName: entry.displayName || key,
      aliases: Array.isArray(entry.aliases) ? entry.aliases : [],
      type: entry.type || 'exe',
      target: entry.target,
      args: Array.isArray(entry.args) ? entry.args : [],
      cwd: entry.cwd,
    }));
}

/**
 * Returns the list of user-configured allowed applications from apps.json.
 */
export function listAllowedApps(allowlistPath = getAllowlistPath()) {
  return loadAllowlistEntries(allowlistPath).map(({ key, displayName, type, target }) => ({
    key,
    displayName,
    type,
    target,
  }));
}

// Preserved alias for callers such as sttService.js.
export const listShortcutApps = listAllowedApps;

function findMatchingApp(entries, rawName) {
  const normalized = normalizeName(rawName);
  const compact = compactKey(rawName);

  return entries.find((entry) => {
    const candidates = [entry.key, entry.displayName, ...entry.aliases];
    return candidates.some(
      (candidate) =>
        normalizeName(candidate) === normalized || compactKey(candidate) === compact
    );
  });
}

export function resolveAllowedApp(rawName, allowlistPath = getAllowlistPath()) {
  if (typeof rawName !== 'string' || !rawName.trim()) {
    return {
      allowed: false,
      invalidInput: true,
      reason: 'Application name must be a non-empty string.',
    };
  }

  if (DANGEROUS_CHARS_RE.test(rawName) || rawName.includes('..')) {
    return {
      allowed: false,
      invalidInput: true,
      reason: 'Application name contains disallowed characters or path traversal.',
    };
  }

  const normalized = normalizeName(rawName);
  const compact = compactKey(rawName);
  const systemKey =
    SYSTEM_ALIASES[normalized] ||
    Object.entries(SYSTEM_ALIASES).find(([alias]) => compactKey(alias) === compact)?.[1];

  if (systemKey && SYSTEM_APPS[systemKey]) {
    const sys = SYSTEM_APPS[systemKey];
    return {
      allowed: true,
      installed: fs.existsSync(sys.command),
      key: systemKey,
      displayName: sys.displayName,
      command: sys.command,
      args: sys.args,
    };
  }

  const entries = loadAllowlistEntries(allowlistPath);
  const matched = findMatchingApp(entries, rawName);

  if (matched) {
    const builder = LAUNCH_BUILDERS[matched.type];
    if (!builder) {
      return {
        allowed: false,
        invalidInput: false,
        requiresConfirmation: true,
        requestedApp: rawName.trim(),
        supportedApps: [
          ...entries.map((a) => a.displayName),
          ...Object.keys(SYSTEM_APPS),
        ],
      };
    }

    const launchSpec = builder(matched);
    return {
      allowed: true,
      installed: launchSpec.installed,
      key: matched.key,
      displayName: matched.displayName,
      command: launchSpec.command,
      args: launchSpec.args,
      cwd: launchSpec.cwd,
    };
  }

  return {
    allowed: false,
    invalidInput: false,
    requiresConfirmation: true,
    requestedApp: rawName.trim(),
    supportedApps: [
      ...entries.map((a) => a.displayName),
      ...Object.keys(SYSTEM_APPS),
    ],
  };
}
