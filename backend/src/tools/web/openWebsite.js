import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { validateWebsiteUrl } from './urlValidator.js';

const DEFAULT_BRAVE_PATHS = [
  'C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe',
];

function launchDetached(command, args, spawnFn = spawn) {
  const child = spawnFn(command, args, {
    detached: true,
    stdio: 'ignore',
    shell: false,
    windowsHide: false,
  });
  child.unref();
}

function findBraveExecutable() {
  const envBrave = (process.env.APP_PATH_BRAVE || '').trim();
  const candidates = envBrave ? [envBrave, ...DEFAULT_BRAVE_PATHS] : DEFAULT_BRAVE_PATHS;
  return candidates.find((p) => fs.existsSync(p)) || null;
}

export function openUrlInBrowser(url, spawnFn = spawn) {
  const check = validateWebsiteUrl(url);
  if (!check.valid) {
    const err = new Error(check.error);
    err.code = 'INVALID_URL';
    throw err;
  }

  const braveExe = findBraveExecutable();
  if (braveExe) {
    launchDetached(braveExe, [check.url], spawnFn);
    return {
      opened: true,
      browser: 'Brave Browser',
      url: check.url,
    };
  }

  launchDetached('C:\\Windows\\explorer.exe', [check.url], spawnFn);
  return {
    opened: true,
    browser: 'Default Browser',
    url: check.url,
  };
}

export function createOpenWebsiteTool({ spawnFn = spawn } = {}) {
  return {
    name: 'open_website',
    description:
      'Opens a validated http:// or https:// website URL in Brave Browser. Rejects dangerous protocols such as file:, javascript:, data:, or vbscript:.',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        url: {
          type: 'string',
          minLength: 1,
          maxLength: 2048,
          description: 'The http:// or https:// URL to open in Brave Browser.',
        },
      },
      required: ['url'],
      additionalProperties: false,
    },
    async execute({ url }) {
      return openUrlInBrowser(url, spawnFn);
    },
  };
}

export const openWebsiteTool = createOpenWebsiteTool();
