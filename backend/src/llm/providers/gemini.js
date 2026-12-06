import { GoogleGenAI } from '@google/genai';
import { config } from '../../config/env.js';
import { ProviderError, normalizeProviderError, normalizeResponse } from '../baseProvider.js';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful, concise personal desktop AI assistant. Answer clearly and accurately.';

let client = null;
let cachedKey = '';

function getGeminiClient() {
  if (!config.geminiApiKey) {
    throw new ProviderError(
      'Gemini API key is not configured. Set GEMINI_API_KEY in backend/.env.',
      { provider: 'gemini', code: 'PROVIDER_NOT_CONFIGURED', statusCode: 503, retryable: false }
    );
  }

  if (!client || cachedKey !== config.geminiApiKey) {
    client = new GoogleGenAI({ apiKey: config.geminiApiKey });
    cachedKey = config.geminiApiKey;
  }

  return client;
}

function toGeminiPayload(messages, fallbackMessage) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return {
      systemInstruction: DEFAULT_SYSTEM_PROMPT,
      contents: [{ role: 'user', parts: [{ text: fallbackMessage }] }],
    };
  }

  const systemParts = [];
  const contents = [];

  for (const msg of messages) {
    if (msg.role === 'system') {
      systemParts.push(msg.content);
      continue;
    }
    contents.push({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    });
  }

  return {
    systemInstruction: systemParts.join('\n\n') || DEFAULT_SYSTEM_PROMPT,
    contents,
  };
}

export const geminiProvider = {
  id: 'gemini',

  isConfigured() {
    return Boolean(config.geminiApiKey);
  },

  getDefaultModel() {
    return config.geminiModel;
  },

  async generate({
    message,
    messages,
    model = config.geminiModel,
    temperature = 0.7,
    maxTokens = 1024,
  }) {
    const ai = getGeminiClient();
    const start = Date.now();
    const { systemInstruction, contents } = toGeminiPayload(messages, message);

    try {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          temperature,
          maxOutputTokens: maxTokens,
        },
      });

      const content = response?.text?.trim();
      if (!content) {
        throw new ProviderError('Gemini returned an empty response.', {
          provider: 'gemini',
          code: 'EMPTY_RESPONSE',
          statusCode: 502,
          retryable: true,
        });
      }

      const usageMeta = response?.usageMetadata;
      return normalizeResponse({
        provider: 'gemini',
        model,
        content,
        latencyMs: Date.now() - start,
        usage: usageMeta
          ? {
              inputTokens: usageMeta.promptTokenCount,
              outputTokens: usageMeta.candidatesTokenCount,
              totalTokens: usageMeta.totalTokenCount,
            }
          : null,
      });
    } catch (err) {
      throw normalizeProviderError(err, 'gemini', model);
    }
  },
};
