import {
  getDefaultProviderName,
  getProvider,
  listProviders,
} from './providerRegistry.js';
import { failoverTracker } from './failover.js';

const DEFAULT_MAX_RETRIES_PER_PROVIDER = 1;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function buildProviderOrder(requestedProvider) {
  const configuredIds = listProviders()
    .filter((p) => p.configured)
    .map((p) => p.id);

  const primary = requestedProvider || getDefaultProviderName();
  const ordered = [];

  if (primary) {
    ordered.push(primary);
  }

  // Only add backup providers when no explicit single provider was forced,
  // or include backups after primary so failover can still rescue outages.
  for (const id of configuredIds) {
    if (!ordered.includes(id)) {
      ordered.push(id);
    }
  }

  return ordered;
}

export class LLMGateway {
  constructor({
    tracker = failoverTracker,
    maxRetriesPerProvider = DEFAULT_MAX_RETRIES_PER_PROVIDER,
    logger = console,
    sleepFn = sleep,
  } = {}) {
    this.tracker = tracker;
    this.maxRetriesPerProvider = Math.max(0, maxRetriesPerProvider);
    this.logger = logger;
    this.sleepFn = sleepFn;
  }

  async generate({
    provider: requestedProvider,
    allowFailover = true,
    ...requestOptions
  }) {
    const candidates = allowFailover
      ? buildProviderOrder(requestedProvider)
      : [requestedProvider || getDefaultProviderName()];

    // Validate requested provider early if explicitly passed
    if (requestedProvider) {
      getProvider(requestedProvider);
    }

    const attemptsLog = [];

    for (const providerId of candidates) {
      const adapter = getProvider(providerId);

      if (!adapter.isConfigured()) {
        attemptsLog.push({
          provider: providerId,
          skipped: true,
          reason: 'PROVIDER_NOT_CONFIGURED',
        });
        continue;
      }

      if (!this.tracker.isAvailable(providerId)) {
        const status = this.tracker.getStatus(providerId);
        this.logger.warn(
          `[LLMGateway] Skipping "${providerId}" (cooldown ${status.cooldownRemainingMs}ms remaining)`
        );
        attemptsLog.push({
          provider: providerId,
          skipped: true,
          reason: 'IN_COOLDOWN',
          cooldownRemainingMs: status.cooldownRemainingMs,
        });
        continue;
      }

      for (let attempt = 0; attempt <= this.maxRetriesPerProvider; attempt += 1) {
        try {
          const result = await adapter.generate(requestOptions);
          this.tracker.recordSuccess(providerId, result.latencyMs);
          this.logger.info(
            `[LLMGateway] Selected "${providerId}" (model=${result.model}, latency=${result.latencyMs}ms, attempt=${attempt + 1})`
          );

          return {
            ...result,
            failoverUsed: providerId !== (requestedProvider || getDefaultProviderName()),
            attempts: attemptsLog,
          };
        } catch (err) {
          this.tracker.recordFailure(providerId, err);
          attemptsLog.push({
            provider: providerId,
            attempt: attempt + 1,
            code: err.code || 'PROVIDER_ERROR',
            statusCode: err.statusCode || 502,
            message: err.message,
          });
          this.logger.warn(
            `[LLMGateway] Provider "${providerId}" failed (attempt=${attempt + 1}, code=${err.code}, status=${err.statusCode}): ${err.message}`
          );

          const hasMoreRetries = attempt < this.maxRetriesPerProvider;
          const isRateLimited = err.statusCode === 429 || err.code === 'RATE_LIMITED';
          if (!err.retryable || !hasMoreRetries || isRateLimited) {
            // Do not hammer a rate-limited or non-retryable provider; move to backup
            break;
          }

          const delayMs = this.tracker.getRetryDelayMs(attempt, err);
          if (delayMs === null) {
            break;
          }
          await this.sleepFn(delayMs);
        }
      }
    }

    // All providers failed or were in cooldown -> graceful fallback response
    this.logger.error('[LLMGateway] All providers failed; returning fallback response.');
    return {
      provider: 'fallback',
      model: 'none',
      content:
        'I could not reach any configured AI provider right now due to temporary limits or outages. Please try again in a moment.',
      usage: null,
      latencyMs: 0,
      isFallback: true,
      failoverUsed: true,
      attempts: attemptsLog,
    };
  }
}

export const llmGateway = new LLMGateway();
