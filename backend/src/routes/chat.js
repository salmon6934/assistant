import crypto from 'node:crypto';
import { Router } from 'express';
import { validateChatRequest } from '../middleware/validateChat.js';
import { generateGroqReply } from '../llm/providers/groq.js';

const router = Router();

router.post('/', validateChatRequest, async (req, res, next) => {
  try {
    const { message, conversationId } = req.validatedBody;
    const activeConversationId = conversationId || crypto.randomUUID();

    const result = await generateGroqReply({ message });

    res.json({
      conversationId: activeConversationId,
      reply: result.content,
      provider: result.provider,
      model: result.model,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

export default router;
