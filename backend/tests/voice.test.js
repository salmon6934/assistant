import test from 'node:test';
import assert from 'node:assert/strict';
import { transcribeAudioBuffer } from '../src/voice/sttService.js';
import {
  clearTtsCache,
  getTtsCacheStats,
  sanitizeForSpeech,
  splitSpeechChunks,
  streamSpeechToResponse,
} from '../src/voice/ttsService.js';

test('transcribeAudioBuffer rejects empty and oversized audio cleanly', async () => {
  await assert.rejects(
    () => transcribeAudioBuffer(Buffer.alloc(0)),
    (err) => err.code === 'EMPTY_AUDIO' && err.statusCode === 400
  );

  await assert.rejects(
    () => transcribeAudioBuffer(Buffer.alloc(16 * 1024 * 1024)),
    (err) => err.code === 'AUDIO_TOO_LARGE' && err.statusCode === 413
  );
});

test('sanitizeForSpeech and splitSpeechChunks strip URLs and markdown', () => {
  const cleaned = sanitizeForSpeech('Check **bold** and [docs](https://example.com) and https://foo.bar/test');
  assert.equal(cleaned, 'Check bold and docs and');

  const chunks = splitSpeechChunks('First sentence. Second sentence.', 20);
  assert.deepEqual(chunks, ['First sentence.', 'Second sentence.']);
});

test('streamSpeechToResponse validates empty text and serves offline Kokoro preview', async () => {
  clearTtsCache();
  assert.deepEqual(getTtsCacheStats(), { entries: 0, activeCachedVoice: '' });

  await assert.rejects(
    () => streamSpeechToResponse({ text: '   ' }, {}),
    (err) => err.code === 'EMPTY_TTS_TEXT' && err.statusCode === 400
  );

  const headers = {};
  let sentBody = null;
  const mockRes = {
    writableEnded: false,
    setHeader(k, v) {
      headers[k] = v;
    },
    send(buf) {
      sentBody = buf;
      this.writableEnded = true;
    },
    write() {},
    end() {
      this.writableEnded = true;
    },
  };

  await streamSpeechToResponse(
    { text: 'Hi Boss! How are you doing?', voice: 'af_bella', rate: 1, volume: 100 },
    mockRes
  );
  assert.equal(headers['Content-Type'], 'audio/wav');
  assert.equal(headers['X-TTS-Cache'], 'PREVIEW-HIT');
  assert.ok(Buffer.isBuffer(sentBody) && sentBody.length > 1000);
});
