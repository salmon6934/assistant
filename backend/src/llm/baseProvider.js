export class ProviderError extends Error {
  constructor(
    message,
    {
      provider,
      code = 'PROVIDER_ERROR',
      statusCode = 502,
      retryable = false,
      retryAfterMs = null,
    } = {}
  ) {
    super(message);
    this.name = 'ProviderError';
    this.provider = provider;
    this.code = code;
    this.statusCode = statusCode;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

export function normalizeResponse({
  provider,
  model,
  content = '',
  toolCalls = [],
  usage = null,
  latencyMs = 0,
}) {
  return {
    provider,
    model,
    content: typeof content === 'string' ? content.trim() : '',
    toolCalls: Array.isArray(toolCalls) ? toolCalls : [],
    usage: usage
      ? {
          inputTokens: usage.inputTokens ?? null,
          outputTokens: usage.outputTokens ?? null,
          totalTokens: usage.totalTokens ?? null,
        }
      : null,
    latencyMs,
  };
}

export function normalizeProviderError(err, provider, model) {
  if (err instanceof ProviderError) {
    return err;
  }

  const status = err?.status || err?.statusCode || err?.code;
  const numericStatus = typeof status === 'number' ? status : 502;
  const retryAfterHeader = err?.headers?.['retry-after'] || err?.headers?.get?.('retry-after');
  const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
  const retryAfterMs = Number.isFinite(retryAfterSec) ? retryAfterSec * 1000 : null;

  if (numericStatus === 401 || numericStatus === 403) {
    return new ProviderError(
      `${provider} authentication failed. Verify the API key in backend/.env.`,
      { provider, code: 'AUTH_ERROR', statusCode: 401, retryable: false }
    );
  }

  if (numericStatus === 429) {
    return new ProviderError(
      `${provider} rate limit reached. Please wait a moment and try again.`,
      { provider, code: 'RATE_LIMITED', statusCode: 429, retryable: true, retryAfterMs }
    );
  }

  if (numericStatus === 400 || numericStatus === 404) {
    return new ProviderError(
      `${provider} rejected the request for model "${model}". Check model configuration.`,
      { provider, code: 'BAD_REQUEST', statusCode: numericStatus, retryable: false }
    );
  }

  return new ProviderError(`${provider} provider request failed. Please try again.`, {
    provider,
    code: 'PROVIDER_UNAVAILABLE',
    statusCode: numericStatus >= 500 ? numericStatus : 502,
    retryable: true,
  });
}
