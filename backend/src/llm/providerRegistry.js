import { config } from '../config/env.js';
import { ProviderError } from './baseProvider.js';
import { groqProvider } from './providers/groq.js';
import { freemodelProvider } from './providers/freemodel.js';
import { geminiProvider } from './providers/gemini.js';

const providers = new Map([
  ['groq', groqProvider],
  ['freemodel', freemodelProvider],
  ['gemini', geminiProvider],
]);

let activeDefaultProvider = providers.has(config.defaultProvider)
  ? config.defaultProvider
  : 'groq';

export function getProvider(name) {
  const id = (name || activeDefaultProvider).trim().toLowerCase();
  const provider = providers.get(id);
  if (!provider) {
    throw new ProviderError(`Unknown LLM provider "${id}".`, {
      provider: id,
      code: 'UNKNOWN_PROVIDER',
      statusCode: 400,
      retryable: false,
    });
  }
  return provider;
}

export function getDefaultProviderName() {
  return activeDefaultProvider;
}

export function setDefaultProvider(name) {
  const provider = getProvider(name);
  activeDefaultProvider = provider.id;
  return activeDefaultProvider;
}

export function listProviders() {
  return Array.from(providers.values()).map((p) => ({
    id: p.id,
    configured: p.isConfigured(),
    model: p.getDefaultModel(),
    isDefault: p.id === activeDefaultProvider,
  }));
}
