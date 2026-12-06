import crypto from 'node:crypto';
import { Router } from 'express';
import { validateChatRequest } from '../middleware/validateChat.js';

const router = Router();

router.post('/', validateChatRequest, (req, res) => {
  const { message, conversationId } = req.validatedBody;
  const activeConversationId = conversationId || crypto.randomUUID();

  // Placeholder echo response until LLM provider integration in Day 2 (Task 2.1)
  res.json({
    conversationId: activeConversationId,
    reply: `Backend received: "${message}"`,
    timestamp: new Date().toISOString(),
  });
});

export default router;
