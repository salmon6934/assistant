import Groq from 'groq-sdk';
import { config } from '../../config/env.js';

const DEFAULT_SYSTEM_PROMPT =
  'You are a helpful, concise personal desktop AI assistant. Answer clearly and accurately.';

let client = null;
let cachedKey = '';

function getGroqClient() {
  if (!config.groqApiKey) {
    const err = new Error(
      'Groq API key is not configured. Set GROQ_API_KEY in backend/.env.'
    );
    err.statusCode = 503;
    err.code = 'PROVIDER_NOT_CONFIGURED';
    throw err;
  }

  if (!client || cachedKey !== config.groqApiKey) {
    client = new Groq({ apiKey: config.groqApiKey });
    cachedKey = config.groqApiKey;
  }

  return client;
}

export async function generateGroqReply({
  message,
  messages,
  model = config.groqModel,
  temperature = 0.7,
  maxTokens = 1024,
}) {
  const groq = getGroqClient();

  const chatMessages = Array.isArray(messages) && messages.length > 0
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
      const err = new Error('Groq returned an empty response.');
      err.statusCode = 502;
      err.code = 'EMPTY_PROVIDER_RESPONSE';
      throw err;
    }

    return {
      provider: 'groq',
      model: completion.model || model,
      content,
      usage: completion.usage || null,
    };
  } catch (err) {
    if (err.statusCode && err.code) {
      throw err;
    }

    const status = err?.status || err?.statusCode || 502;
    const wrapped = new Error(
      status === 401
        ? 'Groq authentication failed. Verify GROQ_API_KEY in backend/.env.'
        : status === 429
          ? 'Groq rate limit reached. Please wait a moment and try again.'
          : status === 404 || status === 400
            ? `Groq rejected the request for model "${model}". Check GROQ_MODEL in backend/.env.`
            : 'Groq provider request failed. Please try again.'
    );
    wrapped.statusCode = [400, 401, 404, 429].includes(status) ? status : 502;
    wrapped.code = status === 429 ? 'RATE_LIMITED' : 'PROVIDER_ERROR';
    throw wrapped;
  }
}
