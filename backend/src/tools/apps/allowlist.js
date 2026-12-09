import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ALLOWLIST_PATH = path.resolve(__dirname, './apps.json');

const EXPLORER_EXE = 'C:\\Windows\\explorer.exe';
const TASKMGR_EXE = 'C:\\Windows\\System32\\taskmgr.exe';
const POWERSHELL_EXE = 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe';
const DANGEROUS_CHARS_RE = /[;&|`$><\r\n/\\]/;

function psQuote(value) {
  return `'${String(value).replace(/'/g, "''")}'`;
}

function buildNormalWindowLaunch(filePath, { args = [], cwd } = {}) {
  const parts = [`Start-Process -FilePath ${psQuote(filePath)}`];
  if (cwd) {
    parts.push(`-WorkingDirectory ${psQuote(cwd)}`);
  }
  if (args.length > 0) {
    parts.push(`-ArgumentList @(${args.map(psQuote).join(', ')})`);
  }
  parts.push('-WindowStyle Normal');

  return {
    command: POWERSHELL_EXE,
    args: ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', parts.join(' ')],
    windowsHide: true,
  };
}

const SYSTEM_APPS = {
  task_manager: {
    displayName: 'Task Manager',
    binary: TASKMGR_EXE,
    ...buildNormalWindowLaunch(TASKMGR_EXE),
  },
  file_explorer: {
    displayName: 'File Explorer',
    binary: EXPLORER_EXE,
    ...buildNormalWindowLaunch(EXPLORER_EXE),
  },
  settings: {
    displayName: 'Settings',
    binary: EXPLORER_EXE,
    command: EXPLORER_EXE,
    args: ['ms-settings:'],
    windowsHide: false,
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
    const args = Array.isArray(entry.args) ? entry.args : [];
    const launch = buildNormalWindowLaunch(entry.target, { args, cwd });
    return {
      installed: fs.existsSync(entry.target),
      ...launch,
    };
  },
  aumid(entry) {
    return {
      installed: true,
      command: EXPLORER_EXE,
      args: [`shell:AppsFolder\\${entry.target}`],
      windowsHide: false,
    };
  },
  uri(entry) {
    return {
      installed: true,
      command: EXPLORER_EXE,
      args: [entry.target],
      windowsHide: false,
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
  return loadAllowlistEntries(allowlistPath).map(
    ({ key, displayName, aliases, type, target }) => ({
      key,
      displayName,
      aliases,
      type,
      target,
    })
  );
}

function readRawAllowlistObject(allowlistPath = getAllowlistPath()) {
  if (!fs.existsSync(allowlistPath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(allowlistPath, 'utf8'));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function writeRawAllowlistObject(data, allowlistPath = getAllowlistPath()) {
  fs.mkdirSync(path.dirname(allowlistPath), { recursive: true });
  fs.writeFileSync(allowlistPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function toAppKey(name) {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function addAllowedApp(
  { key, displayName, aliases = [], type = 'aumid', target, args, cwd },
  allowlistPath = getAllowlistPath()
) {
  if (!['exe', 'aumid', 'uri'].includes(type)) {
    throw new Error('Invalid app type. Must be "exe", "aumid", or "uri".');
  }
  if (typeof target !== 'string' || !target.trim()) {
    throw new Error('Application target is required.');
  }

  const cleanDisplay = (typeof displayName === 'string' && displayName.trim()) || target.trim();
  const cleanKey = toAppKey(key || cleanDisplay);
  if (!cleanKey) {
    throw new Error('Unable to derive a valid application key.');
  }

  const cleanAliases = Array.isArray(aliases)
    ? [...new Set(aliases.map((a) => String(a).trim()).filter(Boolean))]
    : [];

  const entry = {
    displayName: cleanDisplay,
    ...(cleanAliases.length > 0 ? { aliases: cleanAliases } : {}),
    type,
    target: target.trim(),
    ...(Array.isArray(args) && args.length > 0 ? { args } : {}),
    ...(typeof cwd === 'string' && cwd.trim() ? { cwd: cwd.trim() } : {}),
  };

  const raw = readRawAllowlistObject(allowlistPath);
  raw[cleanKey] = entry;

  const sorted = Object.fromEntries(
    Object.entries(raw).sort(([a], [b]) => a.localeCompare(b))
  );
  writeRawAllowlistObject(sorted, allowlistPath);

  return { key: cleanKey, ...entry };
}

export function removeAllowedApp(key, allowlistPath = getAllowlistPath()) {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return false;
  const raw = readRawAllowlistObject(allowlistPath);
  if (!Object.prototype.hasOwnProperty.call(raw, cleanKey)) {
    return false;
  }
  delete raw[cleanKey];
  writeRawAllowlistObject(raw, allowlistPath);
  return true;
}

export async function listInstalledStartApps() {
  if (process.platform !== 'win32') return [];
  const { stdout } = await execFileAsync(
    POWERSHELL_EXE,
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      'Get-StartApps | Sort-Object Name | ConvertTo-Json -Compress',
    ],
    { windowsHide: true, timeout: 10000, maxBuffer: 4 * 1024 * 1024 }
  );

  const parsed = JSON.parse((stdout || '').trim() || '[]');
  const items = Array.isArray(parsed) ? parsed : [parsed];

  return items
    .filter((item) => item && typeof item.Name === 'string' && typeof item.AppID === 'string')
    .filter((item) => {
      const id = item.AppID.trim();
      return id && !id.startsWith('http://') && !id.startsWith('https://');
    })
    .map((item) => {
      const appId = item.AppID.trim();
      const isSteamUri = appId.startsWith('steam://');
      return {
        name: item.Name.trim(),
        type: isSteamUri ? 'uri' : 'aumid',
        target: appId,
      };
    });
}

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
      installed: fs.existsSync(sys.binary),
      key: systemKey,
      displayName: sys.displayName,
      command: sys.command,
      args: sys.args,
      windowsHide: Boolean(sys.windowsHide),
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
      windowsHide: Boolean(launchSpec.windowsHide),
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
