import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { resolveAllowedApp } from '../src/tools/apps/allowlist.js';
import { createOpenApplicationTool } from '../src/tools/apps/openApplication.js';
import { validateWebsiteUrl } from '../src/tools/web/urlValidator.js';
import { createBrowserTools } from '../src/tools/browser/browserTools.js';

test('allowlist and openApplicationTool launch approved apps and block unknown/unsafe names', async () => {
  const sys = resolveAllowedApp('task manager');
  assert.equal(sys.allowed, true);
  assert.equal(sys.installed, true);

  const blocked = resolveAllowedApp('unknown_random_app_xyz');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.requiresConfirmation, true);

  const dangerous = resolveAllowedApp('notepad & calc');
  assert.equal(dangerous.invalidInput, true);

  let spawnedCmd = null;
  const tool = createOpenApplicationTool({
    spawnFn(cmd, args) {
      spawnedCmd = { cmd, args };
      const ee = new EventEmitter();
      ee.unref = () => {};
      queueMicrotask(() => ee.emit('spawn'));
      return ee;
    },
  });

  const res = await tool.execute({ app: 'task manager' });
  assert.equal(res.launched, true);
  assert.ok(spawnedCmd.cmd.toLowerCase().includes('powershell.exe'));

  const denied = await tool.execute({ app: 'unknown_random_app_xyz' });
  assert.equal(denied.launched, false);
  assert.equal(denied.code, 'APP_NOT_ALLOWED');
});

test('urlValidator and browser tools enforce safe URLs and delegate to browserService', async () => {
  assert.equal(validateWebsiteUrl('https://example.com').valid, true);
  assert.equal(validateWebsiteUrl('javascript:alert(1)').valid, false);
  assert.equal(validateWebsiteUrl('file:///C:/Windows/System32').valid, false);

  const calls = [];
  const mockService = {
    async navigate(url) {
      calls.push(['navigate', url]);
      return { url, title: 'Example Domain' };
    },
    async getPageTitle() {
      calls.push(['title']);
      return { url: 'https://example.com', title: 'Example Domain' };
    },
    async extractText() {
      calls.push(['extract']);
      return { url: 'https://example.com', text: 'Example text' };
    },
    async submitForm(args) {
      calls.push(['submit', args]);
      return { submitted: true };
    },
  };

  const tools = createBrowserTools(mockService);
  const nav = await tools.browserNavigateTool.execute({ url: 'https://example.com' });
  assert.equal(nav.title, 'Example Domain');
  const title = await tools.browserGetTitleTool.execute({});
  assert.equal(title.title, 'Example Domain');
  const text = await tools.browserExtractTextTool.execute({});
  assert.equal(text.text, 'Example text');
  const form = await tools.browserSubmitFormTool.execute({ fields: { q: 'quixi' } });
  assert.equal(form.submitted, true);
  assert.equal(calls.length, 4);
});
