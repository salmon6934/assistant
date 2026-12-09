export function validateChatRequest(req, res, next) {
  const { message, conversationId, provider, userName } = req.body ?? {};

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

  if (
    provider !== undefined &&
    (typeof provider !== 'string' || provider.trim().length === 0)
  ) {
    return res.status(400).json({
      error: {
        code: 'INVALID_PROVIDER',
        message: 'Field "provider" must be a non-empty string when provided.',
      },
    });
  }

  req.validatedBody = {
    message: message.trim(),
    conversationId: conversationId ? conversationId.trim() : undefined,
    provider: provider ? provider.trim().toLowerCase() : undefined,
    userName:
      typeof userName === 'string' && userName.trim() ? userName.trim().slice(0, 40) : undefined,
  };

  return next();
}
