export function validateChatRequest(req, res, next) {
  const { message, conversationId } = req.body ?? {};

  if (typeof message !== 'string' || message.trim().length === 0) {
    return res.status(400).json({
      error: {
        code: 'INVALID_MESSAGE',
        message: 'Field "message" is required and must be a non-empty string.',
      },
    });
  }

  if (
    conversationId !== undefined &&
    (typeof conversationId !== 'string' || conversationId.trim().length === 0)
  ) {
    return res.status(400).json({
      error: {
        code: 'INVALID_CONVERSATION_ID',
        message: 'Field "conversationId" must be a non-empty string when provided.',
      },
    });
  }

  req.validatedBody = {
    message: message.trim(),
    conversationId: conversationId ? conversationId.trim() : undefined,
  };

  return next();
}
