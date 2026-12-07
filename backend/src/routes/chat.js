import crypto from 'node:crypto';
import { Router } from 'express';
import { validateChatRequest } from '../middleware/validateChat.js';
import { runAssistantTurn } from '../assistant/agentRunner.js';
import { conversationManager } from '../assistant/conversationManager.js';

const router = Router();

router.post('/', validateChatRequest, async (req, res, next) => {
  try {
    const { message, conversationId, provider: requestedProvider } = req.validatedBody;
    const activeConversationId = conversationId || crypto.randomUUID();

    const contextMessages = conversationManager.buildContextMessages(
      activeConversationId,
      message
    );

    const result = await runAssistantTurn({
      provider: requestedProvider,
      messages: contextMessages,
    });

    if (!result.isFallback) {
      conversationManager.appendTurn(activeConversationId, message, result.content);
    }

    res.json({
      conversationId: activeConversationId,
      reply: result.content,
      provider: result.provider,
      model: result.model,
      usage: result.usage,
      latencyMs: result.latencyMs,
      failoverUsed: Boolean(result.failoverUsed),
      isFallback: Boolean(result.isFallback),
      toolsUsed: result.toolsUsed || [],
      attempts: result.attempts || [],
      historyLength: conversationManager.getHistory(activeConversationId)?.messages.length || 0,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/reset', (req, res) => {
  const { conversationId } = req.body ?? {};
  if (typeof conversationId !== 'string' || conversationId.trim().length === 0) {
    return res.status(400).json({
      error: {
        code: 'INVALID_CONVERSATION_ID',
        message: 'Field "conversationId" is required and must be a non-empty string.',
      },
    });
  }

  const existed = conversationManager.reset(conversationId.trim());
  return res.json({
    reset: true,
    conversationId: conversationId.trim(),
    existed,
  });
});

router.delete('/:conversationId', (req, res) => {
  const { conversationId } = req.params;
  const existed = conversationManager.reset(conversationId);
  return res.json({
    reset: true,
    conversationId,
    existed,
  });
});

export default router;
