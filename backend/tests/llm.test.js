import test from 'node:test';
import assert from 'node:assert/strict';
import { config } from '../src/config/env.js';
import { groqProvider } from '../src/llm/providers/groq.js';
import { freemodelProvider } from '../src/llm/providers/freemodel.js';
import { geminiProvider } from '../src/llm/providers/gemini.js';
import { FailoverTracker } from '../src/llm/failover.js';
import { LLMGateway, buildProviderOrder } from '../src/llm/gateway.js';

test('freemodelProvider parses OpenAI-compatible response and tool calls', async () => {
  const origFetch = globalThis.fetch;
  const origKey = config.freemodelApiKey;
  config.freemodelApiKey = 'test-fm-key';
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        model: 'deepseek-v4.1-flash-1017',
        choices: [
          {
            message: {
              content: '',
              tool_calls: [
                {
                  id: 'call_1',
                  function: { name: 'get_current_datetime', arguments: '{"tz":"UTC"}' },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  try {
    const res = await freemodelProvider.generate({ message: 'What time is it?' });
    assert.equal(res.provider, 'freemodel');
    assert.equal(res.toolCalls.length, 1);
    assert.equal(res.toolCalls[0].name, 'get_current_datetime');
    assert.deepEqual(res.toolCalls[0].arguments, { tz: 'UTC' });
  } finally {
    globalThis.fetch = origFetch;
    config.freemodelApiKey = origKey;
  }
});

test('FailoverTracker opens cooldown on retryable/rate-limit failure and resets on success', () => {
  const tracker = new FailoverTracker({ defaultCooldownMs: 5000, maxCooldownMs: 10000 });
  assert.equal(tracker.isAvailable('groq'), true);

  tracker.recordFailure('groq', { statusCode: 429, code: 'RATE_LIMITED', message: '429' });
  assert.equal(tracker.isAvailable('groq'), false);
  assert.ok(tracker.getStatus('groq').cooldownRemainingMs > 0);

  tracker.recordSuccess('groq', 120);
  assert.equal(tracker.isAvailable('groq'), true);
});

test('LLMGateway fails over on simulated outage and returns fallback when all fail', async () => {
  const silentLogger = { info() {}, warn() {}, error() {} };
  const tracker = new FailoverTracker({ failureThreshold: 1, cooldownMs: 10000 });
  const gateway = new LLMGateway({
    tracker,
    maxRetriesPerProvider: 0,
    logger: silentLogger,
    sleepFn: async () => {},
  });

  const order = buildProviderOrder('groq');
  assert.equal(order[0], 'groq');

  const origGroqGen = groqProvider.generate;
  const origGroqCfg = groqProvider.isConfigured;
  const origFmGen = freemodelProvider.generate;
  const origFmCfg = freemodelProvider.isConfigured;
  const origGemGen = geminiProvider.generate;
  const origGemCfg = geminiProvider.isConfigured;

  let backupCalled = false;
  groqProvider.isConfigured = () => true;
  groqProvider.generate = async () => {
    const err = new Error('Simulated 503 outage');
    err.statusCode = 503;
    err.retryable = false;
    throw err;
  };
  freemodelProvider.isConfigured = () => true;
  freemodelProvider.generate = async () => {
    backupCalled = true;
    return {
      provider: 'freemodel',
      model: 'mock-fm',
      content: 'Recovered via backup',
      toolCalls: [],
      usage: null,
      latencyMs: 5,
    };
  };

  try {
    const res = await gateway.generate({ message: 'ping', provider: 'groq' });
    assert.equal(backupCalled, true);
    assert.equal(res.provider, 'freemodel');
    assert.equal(res.failoverUsed, true);
    assert.equal(res.content, 'Recovered via backup');

    // Simulate total outage across all configured providers -> graceful fallback
    freemodelProvider.generate = async () => {
      const err = new Error('Outage');
      err.retryable = false;
      throw err;
    };
    geminiProvider.isConfigured = () => true;
    geminiProvider.generate = async () => {
      const err = new Error('Outage');
      err.retryable = false;
      throw err;
    };

    const fallback = await gateway.generate({ message: 'ping', provider: 'freemodel' });
    assert.equal(fallback.isFallback, true);
    assert.ok(fallback.content.length > 0);
  } finally {
    groqProvider.generate = origGroqGen;
    groqProvider.isConfigured = origGroqCfg;
    freemodelProvider.generate = origFmGen;
    freemodelProvider.isConfigured = origFmCfg;
    geminiProvider.generate = origGemGen;
    geminiProvider.isConfigured = origGemCfg;
  }
});
