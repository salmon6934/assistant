import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.js';

test('Express API endpoints respond cleanly with expected status codes', async () => {
  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.equal((await health.json()).status, 'ok');

    const providers = await fetch(`${base}/api/providers`);
    assert.equal(providers.status, 200);
    assert.ok(Array.isArray((await providers.json()).providers));

    const tasks = await fetch(`${base}/api/tasks`);
    assert.equal(tasks.status, 200);

    const memories = await fetch(`${base}/api/memories`);
    assert.equal(memories.status, 200);

    const apps = await fetch(`${base}/api/apps`);
    assert.equal(apps.status, 200);

    const voiceStatus = await fetch(`${base}/api/voice/status`);
    assert.equal(voiceStatus.status, 200);

    const interviewList = await fetch(`${base}/api/interview/sessions`);
    assert.equal(interviewList.status, 200);

    const badInterview = await fetch(`${base}/api/interview/sessions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(badInterview.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
