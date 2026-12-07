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

function toGroqMessages(messages, fallbackMessage) {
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

function toGroqTools(tools) {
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
    tools,
    model = config.groqModel,
    temperature = 0.7,
    maxTokens = 1024,
  }) {
    const groq = getGroqClient();
    const start = Date.now();
    const chatMessages = toGroqMessages(messages, message);
    const groqTools = toGroqTools(tools);

    try {
      const requestPayload = {
        model,
        messages: chatMessages,
        temperature,
        max_tokens: maxTokens,
      };
      if (groqTools) {
        requestPayload.tools = groqTools;
        requestPayload.tool_choice = 'auto';
      }

      const completion = await groq.chat.completions.create(requestPayload);
      const choiceMessage = completion?.choices?.[0]?.message;
      const content = choiceMessage?.content?.trim() || '';
      const rawToolCalls = Array.isArray(choiceMessage?.tool_calls)
        ? choiceMessage.tool_calls
        : [];

      const toolCalls = rawToolCalls.map((tc, idx) => ({
        id: tc.id || `groq_call_${idx}`,
        name: tc.function?.name || '',
        arguments: parseToolArguments(tc.function?.arguments),
      }));

      if (!content && toolCalls.length === 0) {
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
        toolCalls,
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
