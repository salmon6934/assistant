import crypto from 'node:crypto';
import express, { Router } from 'express';
import { getSttStatus, transcribeAudioBuffer } from '../voice/sttService.js';
import { listInstalledVoices, prewarmTtsCache, streamSpeechToResponse } from '../voice/ttsService.js';
import { installVoiceEngine } from '../voice/voicePaths.js';
import { stopVoiceWorker } from '../voice/pythonWorker.js';
import { conversationManager } from '../assistant/conversationManager.js';
import { memoryService } from '../memory/memoryService.js';
import { runAssistantTurn } from '../assistant/agentRunner.js';

const router = Router();
const ALLOWED_STT_MODELS = new Set(['tiny.en', 'base.en', 'small.en']);
const CANCEL_PHRASE_RE =
  /^(?:no+|nope|nothing|do nothing|false alarm|never\s*mind|cancel|stop|ignore|ignore that|sorry|my bad|not you|dismiss|go back to sleep|shut up)[.!?,\s]*$/i;
const ENTER_INTERVIEW_RE = /\b(?:enter|open|start|switch\s+to|go\s+to)\s+interview(?:\s+mode)?\b/i;

router.get('/status', (_req, res) => {
  res.json({
    stt: getSttStatus(),
    tts: {
      engine: 'windows-speech',
      ready: process.platform === 'win32',
    },
  });
});

router.post('/setup', async (_req, res, next) => {
  try {
    const result = await installVoiceEngine();
    stopVoiceWorker();
    res.json({
      ...result,
      stt: getSttStatus(),
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  '/transcribe',
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '15mb' }),
  async (req, res, next) => {
    try {
      const mimeType = req.headers['content-type'] || 'audio/webm';
      const requestedModel =
        typeof req.query?.model === 'string' && ALLOWED_STT_MODELS.has(req.query.model.trim())
          ? req.query.model.trim()
          : undefined;
      const result = await transcribeAudioBuffer(req.body, mimeType, { model: requestedModel });
      res.json(result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  '/converse',
  express.raw({ type: ['audio/*', 'application/octet-stream'], limit: '15mb' }),
  async (req, res, next) => {
    const totalStart = Date.now();
    try {
      const mimeType = req.headers['content-type'] || 'audio/webm';
      const requestedConvId = req.headers['x-conversation-id'];
      const requestedProvider = req.headers['x-provider'];
      const requestedUserName = req.headers['x-user-name'];
      const activeConversationId =
        typeof requestedConvId === 'string' && requestedConvId.trim()
          ? requestedConvId.trim()
          : crypto.randomUUID();

      const sttResult = await transcribeAudioBuffer(req.body, mimeType);
      const transcript = (sttResult.text || '').trim();
      if (!transcript) {
        return res.status(422).json({
          error: {
            code: 'EMPTY_TRANSCRIPT',
            message: 'No speech was detected in the recording. Please try speaking again.',
          },
        });
      }

      if (CANCEL_PHRASE_RE.test(transcript)) {
        return res.json({
          cancelled: true,
          conversationId: activeConversationId,
          transcript,
          reply: '',
          toolsUsed: [],
          latency: {
            sttMs: sttResult.latencyMs,
            llmMs: 0,
            totalMs: Date.now() - totalStart,
          },
          timestamp: new Date().toISOString(),
        });
      }

      if (ENTER_INTERVIEW_RE.test(transcript)) {
        return res.json({
          conversationId: activeConversationId,
          transcript,
          reply: 'Entering interview mode.',
          expectsFollowUp: false,
          responseStatus: 'answered',
          clientAction: { navigateSection: 'interview' },
          toolsUsed: [],
          latency: {
            sttMs: sttResult.latencyMs,
            llmMs: 0,
            totalMs: Date.now() - totalStart,
          },
          timestamp: new Date().toISOString(),
        });
      }

      const llmStart = Date.now();
      const contextMessages = conversationManager.buildContextMessages(
        activeConversationId,
        transcript,
        {
          userName:
            typeof requestedUserName === 'string' && requestedUserName.trim()
              ? requestedUserName.trim()
              : undefined,
          channel: 'voice',
        }
      );

      const relevantMemories = memoryService.retrieveRelevantMemories(transcript, {
        limit: 4,
        minScore: 0.3,
      });
      if (relevantMemories.length > 0) {
        const memoryBlock = relevantMemories
          .map((m) => `- [${m.category}] ${m.key}: ${m.content}`)
          .join('\n');
        contextMessages.splice(1, 0, {
          role: 'system',
          content: `Relevant user-approved personal memories (use only when applicable):\n${memoryBlock}`,
        });
      }

      const assistantResult = await runAssistantTurn({
        provider:
          typeof requestedProvider === 'string' && requestedProvider.trim()
            ? requestedProvider.trim().toLowerCase()
            : undefined,
        messages: contextMessages,
      });
      const llmMs = Date.now() - llmStart;

      if (!assistantResult.isFallback) {
        conversationManager.appendTurn(
          activeConversationId,
          transcript,
          assistantResult.content,
          {
            provider: assistantResult.provider,
            model: assistantResult.model,
            toolsUsed: assistantResult.toolsUsed || [],
            channel: 'voice',
          }
        );
      }

      return res.json({
        conversationId: activeConversationId,
        transcript,
        reply: assistantResult.content,
        expectsFollowUp: Boolean(assistantResult.expectsFollowUp),
        responseStatus: assistantResult.responseStatus || 'answered',
        clientAction: assistantResult.clientAction || null,
        provider: assistantResult.provider,
        model: assistantResult.model,
        toolsUsed: assistantResult.toolsUsed || [],
        isFallback: Boolean(assistantResult.isFallback),
        latency: {
          sttMs: sttResult.latencyMs,
          llmMs,
          totalMs: Date.now() - totalStart,
        },
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      return next(err);
    }
  }
);

router.get('/tts/voices', async (_req, res, next) => {
  try {
    const voices = await listInstalledVoices();
    res.json({ voices });
  } catch (err) {
    next(err);
  }
});

router.post('/tts/prewarm', async (req, res, next) => {
  try {
    const { voice, rate, volume, userName, phrases = [], clear = false } = req.body ?? {};
    const stats = await prewarmTtsCache({
      voice,
      rate,
      volume,
      userName,
      phrases,
      clear: Boolean(clear),
    });
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

router.get('/tts', async (req, res, next) => {
  try {
    const { text, voice, rate, volume } = req.query ?? {};
    if (typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({
        error: {
          code: 'INVALID_TTS_TEXT',
          message: 'Query param "text" is required and must be a non-empty string.',
        },
      });
    }

    return await streamSpeechToResponse({ text, voice, rate, volume }, res);
  } catch (err) {
    return next(err);
  }
});

router.post('/tts', async (req, res, next) => {
  try {
    const { text, voice, rate, volume } = req.body ?? {};
    if (typeof text !== 'string' || text.trim().length === 0) {
      return res.status(400).json({
        error: {
          code: 'INVALID_TTS_TEXT',
          message: 'Field "text" is required and must be a non-empty string.',
        },
      });
    }

    return await streamSpeechToResponse({ text, voice, rate, volume }, res);
  } catch (err) {
    return next(err);
  }
});

export default router;
