import Groq from 'groq-sdk';
import { config } from '../../config/env.js';
import { ProviderError, normalizeProviderError, normalizeResponse } from '../baseProvider.js';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful, concise personal desktop AI assistant. Answer clearly and accurately.';

let client = null;
let cachedKey = '';

function getGroqClient() {
  if (!config.groqApiKey) {
    throw new ProviderError(
      'Groq API key is not configured. Set GROQ_API_KEY in backend/.env.',
      { provider: 'groq', code: 'PROVIDER_NOT_CONFIGURED', statusCode: 503, retryable: false }
    );
  }

  if (!client || cachedKey !== config.groqApiKey) {
    client = new Groq({ apiKey: config.groqApiKey });
    cachedKey = config.groqApiKey;
  }

  return client;
}

export const groqProvider = {
  id: 'groq',

  isConfigured() {
    return Boolean(config.groqApiKey);
  },

  getDefaultModel() {
    return config.groqModel;
  },

  async generate({
    message,
    messages,
    model = config.groqModel,
    temperature = 0.7,
    maxTokens = 1024,
  }) {
    const groq = getGroqClient();
    const start = Date.now();

    const chatMessages =
      Array.isArray(messages) && messages.length > 0
        ? messages
        : [
            { role: 'system', content: DEFAULT_SYSTEM_PROMPT },
            { role: 'user', content: message },
          ];

    try {
      const completion = await groq.chat.completions.create({
        model,
        messages: chatMessages,
        temperature,
        max_tokens: maxTokens,
      });

      const content = completion?.choices?.[0]?.message?.content?.trim();
      if (!content) {
        throw new ProviderError('Groq returned an empty response.', {
          provider: 'groq',
          code: 'EMPTY_RESPONSE',
          statusCode: 502,
          retryable: true,
        });
      }

      return normalizeResponse({
        provider: 'groq',
        model: completion.model || model,
        content,
        latencyMs: Date.now() - start,
        usage: completion.usage
          ? {
              inputTokens: completion.usage.prompt_tokens,
              outputTokens: completion.usage.completion_tokens,
              totalTokens: completion.usage.total_tokens,
            }
          : null,
      });
    } catch (err) {
      throw normalizeProviderError(err, 'groq', model);
    }
  },
};

export async function generateGroqReply(options) {
  return groqProvider.generate(options);
}
