import { spawn } from 'node:child_process';
import { resolveAllowedApp } from './allowlist.js';

function launchDetached(command, args, { cwd, windowsHide = false, spawnFn = spawn } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawnFn(command, args, {
      cwd,
      detached: true,
      stdio: 'ignore',
      shell: false,
      windowsHide,
    });

    if (typeof child?.once !== 'function') {
      child?.unref?.();
      resolve();
      return;
    }

    let settled = false;
    child.once('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });

    child.once('spawn', () => {
      if (settled) return;
      settled = true;
      child.unref?.();
      resolve();
    });
  });
}

export function createOpenApplicationTool({ spawnFn = spawn } = {}) {
  return {
    name: 'open_application',
    description:
      'Opens an approved Windows application from the explicit application allowlist (apps.json) or built-in Windows system tools (task_manager, file_explorer, settings). Any other application not in the allowlist is not allowed to be opened.',
    permissionLevel: 'action',
    requiresConfirmation: false,
    parameters: {
      type: 'object',
      properties: {
        app: {
          type: 'string',
          minLength: 1,
          maxLength: 64,
          description:
            'Name of the application to open (from the approved allowlist, or "task manager", "file explorer", "settings").',
        },
      },
      required: ['app'],
      additionalProperties: false,
    },
    async execute({ app }) {
      const resolved = resolveAllowedApp(app);

      if (resolved.invalidInput) {
        const err = new Error(resolved.reason);
        err.code = 'INVALID_APPLICATION_NAME';
        throw err;
      }

      if (resolved.requiresConfirmation) {
        return {
          launched: false,
          allowed: false,
          requiresConfirmation: true,
          code: 'APP_NOT_ALLOWED',
          requestedApp: resolved.requestedApp,
          supportedApps: resolved.supportedApps,
          message: `I am not allowed to open "${resolved.requestedApp}" because it is not in the approved application allowlist.`,
        };
      }

      if (!resolved.installed) {
        const err = new Error(
          `${resolved.displayName} was not found on this system at expected locations.`
        );
        err.code = 'APPLICATION_NOT_FOUND';
        throw err;
      }

      try {
        await launchDetached(resolved.command, resolved.args, {
          cwd: resolved.cwd,
          windowsHide: resolved.windowsHide,
          spawnFn,
        });
      } catch (spawnErr) {
        const err = new Error(
          `Failed to launch ${resolved.displayName}: ${spawnErr.message}`
        );
        err.code = 'APPLICATION_LAUNCH_FAILED';
        throw err;
      }

      return {
        launched: true,
        app: resolved.key,
        displayName: resolved.displayName,
        message: `Done! opened ${resolved.displayName}`,
      };
    },
  };
}

export const openApplicationTool = createOpenApplicationTool();
