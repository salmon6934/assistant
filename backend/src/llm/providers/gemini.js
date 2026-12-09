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

  const geminiNativeToolCallIds = new Set();

  for (const msg of messages) {
    if (msg.role === 'system') {
      systemParts.push(msg.content);
      continue;
    }

    if (msg.role === 'assistant' && Array.isArray(msg.toolCalls) && msg.toolCalls.length > 0) {
      if (Array.isArray(msg.rawParts) && msg.rawParts.length > 0) {
        for (const tc of msg.toolCalls) {
          if (tc.id) geminiNativeToolCallIds.add(tc.id);
        }
        contents.push({ role: 'model', parts: msg.rawParts });
        continue;
      }
      // Cross-provider tool calls (e.g. from Groq) lack Gemini thoughtSignature;
      // represent them as plain model text so Gemini 3.x accepts mid-turn failover.
      const summary = msg.toolCalls
        .map((tc) => `[Called tool ${tc.name} with ${JSON.stringify(tc.arguments || {})}]`)
        .join('\n');
      const text = msg.content ? `${msg.content}\n${summary}` : summary;
      contents.push({ role: 'model', parts: [{ text }] });
      continue;
    }

    if (msg.role === 'tool') {
      if (msg.toolCallId && geminiNativeToolCallIds.has(msg.toolCallId)) {
        let parsedResponse = msg.content;
        if (typeof msg.content === 'string') {
          try {
            parsedResponse = JSON.parse(msg.content);
          } catch {
            parsedResponse = { output: msg.content };
          }
        }
        contents.push({
          role: 'user',
          parts: [
            {
              functionResponse: {
                name: msg.toolName,
                response: parsedResponse,
              },
            },
          ],
        });
        continue;
      }

      const rawText = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
      contents.push({
        role: 'user',
        parts: [{ text: `[Tool ${msg.toolName} result]: ${rawText}` }],
      });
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

function toGeminiSchema(schema) {
  if (!schema || typeof schema !== 'object') {
    return { type: 'OBJECT', properties: {} };
  }

  const out = {};
  if (schema.type) {
    out.type = String(schema.type).toUpperCase();
  }
  if (schema.description) {
    out.description = schema.description;
  }
  if (Array.isArray(schema.enum)) {
    out.enum = schema.enum;
  }
  if (schema.properties && typeof schema.properties === 'object') {
    out.properties = {};
    for (const [k, v] of Object.entries(schema.properties)) {
      out.properties[k] = toGeminiSchema(v);
    }
  }
  if (schema.items) {
    out.items = toGeminiSchema(schema.items);
  } else if (out.type === 'ARRAY') {
    out.items = { type: 'STRING' };
  }
  if (Array.isArray(schema.required) && schema.required.length > 0) {
    out.required = schema.required;
  }
  return out;
}

function toGeminiTools(tools) {
  if (!Array.isArray(tools) || tools.length === 0) return undefined;
  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parameters: toGeminiSchema(tool.parameters),
      })),
    },
  ];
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
    tools,
    model = config.geminiModel,
    temperature = 0.7,
    maxTokens = 1024,
  }) {
    const ai = getGeminiClient();
    const start = Date.now();
    const { systemInstruction, contents } = toGeminiPayload(messages, message);
    const geminiTools = toGeminiTools(tools);

    try {
      const genConfig = {
        systemInstruction,
        temperature,
        maxOutputTokens: maxTokens,
      };
      if (geminiTools) {
        genConfig.tools = geminiTools;
      }

      const response = await ai.models.generateContent({
        model,
        contents,
        config: genConfig,
      });

      const candidateParts = response?.candidates?.[0]?.content?.parts || [];
      const content = candidateParts
        .filter((part) => typeof part?.text === 'string' && !part?.thought)
        .map((part) => part.text)
        .join('')
        .trim();

      const rawFunctionCalls = Array.isArray(response?.functionCalls)
        ? response.functionCalls
        : [];

      const toolCalls = rawFunctionCalls.map((fc, idx) => ({
        id: fc.id || `gemini_call_${idx}`,
        name: fc.name || '',
        arguments: fc.args || {},
      }));

      if (!content && toolCalls.length === 0) {
        throw new ProviderError('Gemini returned an empty response.', {
          provider: 'gemini',
          code: 'EMPTY_RESPONSE',
          statusCode: 502,
          retryable: true,
        });
      }

      const usageMeta = response?.usageMetadata;
      return {
        ...normalizeResponse({
          provider: 'gemini',
          model,
          content,
          toolCalls,
          latencyMs: Date.now() - start,
          usage: usageMeta
            ? {
                inputTokens: usageMeta.promptTokenCount,
                outputTokens: usageMeta.candidatesTokenCount,
                totalTokens: usageMeta.totalTokenCount,
              }
            : null,
        }),
        rawParts: candidateParts,
      };
    } catch (err) {
      throw normalizeProviderError(err, 'gemini', model);
    }
  },
};
