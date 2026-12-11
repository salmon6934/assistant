import { config } from '../config/env.js';

function makeError(message, code, statusCode = 500) {
  const err = new Error(message);
  err.code = code;
  err.statusCode = statusCode;
  return err;
}

function extractJsonObject(rawText) {
  const text = String(rawText || '').trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  const firstBrace = candidate.indexOf('{');
  const lastBrace = candidate.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw makeError('Interview model returned invalid JSON.', 'INTERVIEW_INVALID_JSON', 502);
  }
  try {
    return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
  } catch {
    throw makeError('Interview model returned malformed JSON.', 'INTERVIEW_INVALID_JSON', 502);
  }
}

export async function callInterviewLlmJson({
  messages,
  temperature = 0.6,
  maxTokens = 900,
} = {}) {
  const apiKey = config.freemodelApiKey2;
  if (!apiKey) {
    throw makeError(
      'Interview API key (FREEMODEL_API_KEY2) is not configured in backend/.env.',
      'INTERVIEW_API_KEY_MISSING',
      503
    );
  }

  const res = await fetch(`${config.freemodelBaseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: config.freemodelModel,
      messages,
      temperature,
      max_tokens: maxTokens,
    }),
    signal: AbortSignal.timeout(35_000),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw makeError(
      data?.error?.message || `Interview API request failed (${res.status}).`,
      'INTERVIEW_API_ERROR',
      res.status >= 400 && res.status < 600 ? res.status : 502
    );
  }

  const content = data?.choices?.[0]?.message?.content?.trim() || '';
  if (!content) {
    throw makeError('Interview API returned an empty response.', 'INTERVIEW_EMPTY_RESPONSE', 502);
  }

  return {
    json: extractJsonObject(content),
    model: data?.model || config.freemodelModel,
  };
}
