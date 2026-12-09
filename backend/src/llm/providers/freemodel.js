import { config } from '../../config/env.js';
import { ProviderError, normalizeProviderError, normalizeResponse } from '../baseProvider.js';

const DEFAULT_SYSTEM_PROMPT =
  'You are Quixi, a helpful personal desktop AI assistant. Answer clearly and accurately.';

function toOpenAIMessages(messages, fallbackMessage) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return [
      { role: 'system', content: DEFAULT_SYSTEM_PROMPT },
      { role: 'user', content: fallbackMessage },
    ];
  }

  return messages.map((msg) => {
    if (msg.role === 'assistant' && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
      return {
        role: 'assistant',
        content: msg.content || '',
        tool_calls: msg.toolCalls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments || {}),
          },
        })),
      };
    }

    if (msg.role === 'tool') {
      return {
        role: 'tool',
        tool_call_id: msg.toolCallId,
        content: typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content),
      };
    }

    return {
      role: msg.role,
      content: msg.content,
    };
  });
}

function toOpenAITools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  return tools.map((tool) => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

function parseToolArguments(rawArgs) {
  if (!rawArgs) return {};
  if (typeof rawArgs === 'object') return rawArgs;
  try {
    return JSON.parse(rawArgs);
  } catch {
    return { __raw: rawArgs, __parseError: true };
  }
}

export const freemodelProvider = {
  id: 'freemodel',

  isConfigured() {
    return Boolean(config.freemodelApiKey);
  },

  getDefaultModel() {
    return config.freemodelModel;
  },

  async generate({
    message,
    messages,
    tools,
    model = config.freemodelModel,
    temperature = 0.7,
    maxTokens = 1024,
  }) {
    if (!config.freemodelApiKey) {
      throw new ProviderError(
        'FreeModel API key is not configured. Set FREEMODEL_API_KEY in backend/.env.',
        { provider: 'freemodel', code: 'PROVIDER_NOT_CONFIGURED', statusCode: 503, retryable: false }
      );
    }

    const start = Date.now();
    const chatMessages = toOpenAIMessages(messages, message);
    const openAITools = toOpenAITools(tools);

    const requestPayload = {
      model,
      messages: chatMessages,
      temperature,
      max_tokens: maxTokens,
    };
    if (openAITools) {
      requestPayload.tools = openAITools;
      requestPayload.tool_choice = 'auto';
    }

    try {
      const res = await fetch(`${config.freemodelBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${config.freemodelApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestPayload),
        signal: AbortSignal.timeout(30_000),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data?.error?.message || `FreeModel API error (${res.status}).`);
        err.status = res.status;
        throw err;
      }

      const msg = data?.choices?.[0]?.message;
      const rawToolCalls = Array.isArray(msg?.tool_calls) ? msg.tool_calls : [];
      const toolCalls = rawToolCalls.map((tc) => ({
        id: tc.id,
        name: tc.function?.name,
        arguments: parseToolArguments(tc.function?.arguments),
      }));

      const content = msg?.content?.trim() || '';
      if (!content && toolCalls.length === 0) {
        throw new ProviderError('FreeModel returned an empty response.', {
          provider: 'freemodel',
          code: 'EMPTY_RESPONSE',
          statusCode: 502,
          retryable: true,
        });
      }

      return normalizeResponse({
        provider: 'freemodel',
        model: data?.model || model,
        content,
        toolCalls,
        usage: {
          inputTokens: data?.usage?.prompt_tokens ?? null,
          outputTokens: data?.usage?.completion_tokens ?? null,
          totalTokens: data?.usage?.total_tokens ?? null,
        },
        latencyMs: Date.now() - start,
      });
    } catch (err) {
      throw normalizeProviderError('freemodel', err, model);
    }
  },
};
