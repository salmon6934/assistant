import crypto from 'node:crypto';
import { Router } from 'express';
import { validateChatRequest } from '../middleware/validateChat.js';
import { runAssistantTurn } from '../assistant/agentRunner.js';
import { conversationManager } from '../assistant/conversationManager.js';
import { memoryService } from '../memory/memoryService.js';

const router = Router();

router.get('/conversations', (req, res) => {
  const limit = Number(req.query.limit) || 30;
  const channel =
    req.query.channel === 'voice' || req.query.channel === 'chat' ? req.query.channel : null;
  res.json({
    conversations: conversationManager.listConversations({ limit, channel }),
  });
});

router.get('/:conversationId', (req, res) => {
  const history = conversationManager.getHistory(req.params.conversationId);
  if (!history) {
    return res.status(404).json({
      error: {
        code: 'CONVERSATION_NOT_FOUND',
        message: 'Conversation not found.',
      },
    });
  }
  return res.json(history);
});

router.post('/', validateChatRequest, async (req, res, next) => {
  try {
    const { message, conversationId, provider: requestedProvider, userName } = req.validatedBody;
    const channel = req.body?.channel === 'voice' ? 'voice' : 'chat';
    const activeConversationId = conversationId || crypto.randomUUID();
    const preferredName = userName || req.headers['x-user-name'];

    const contextMessages = conversationManager.buildContextMessages(
      activeConversationId,
      message,
      { userName: preferredName, channel }
    );

    const relevantMemories = memoryService.retrieveRelevantMemories(message, {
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

    const result = await runAssistantTurn({
      provider: requestedProvider,
      messages: contextMessages,
    });

    if (!result.isFallback) {
      conversationManager.appendTurn(activeConversationId, message, result.content, {
        provider: result.provider,
        model: result.model,
        toolsUsed: result.toolsUsed || [],
        channel,
      });
    }

    res.json({
      conversationId: activeConversationId,
      reply: result.content,
      expectsFollowUp: Boolean(result.expectsFollowUp),
      responseStatus: result.responseStatus || 'answered',
      clientAction: result.clientAction || null,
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

router.delete('/conversations/all', (_req, res) => {
  const result = conversationManager.clearAll();
  return res.json({
    cleared: true,
    ...result,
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
