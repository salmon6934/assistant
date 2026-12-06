const DEFAULT_COOLDOWN_MS = 30_000;
const MAX_COOLDOWN_MS = 300_000;
const MAX_RETRY_WAIT_MS = 2_000;

export class FailoverTracker {
  constructor({
    defaultCooldownMs = DEFAULT_COOLDOWN_MS,
    maxCooldownMs = MAX_COOLDOWN_MS,
  } = {}) {
    this.defaultCooldownMs = defaultCooldownMs;
    this.maxCooldownMs = maxCooldownMs;
    this.states = new Map();
  }

  _ensure(providerId) {
    if (!this.states.has(providerId)) {
      this.states.set(providerId, {
        cooldownUntil: 0,
        consecutiveFailures: 0,
        successCount: 0,
        failureCount: 0,
        lastLatencyMs: null,
        lastError: null,
        lastUsedAt: null,
      });
    }
    return this.states.get(providerId);
  }

  isAvailable(providerId, now = Date.now()) {
    const state = this._ensure(providerId);
    return now >= state.cooldownUntil;
  }

  recordSuccess(providerId, latencyMs) {
    const state = this._ensure(providerId);
    state.consecutiveFailures = 0;
    state.cooldownUntil = 0;
    state.successCount += 1;
    state.lastLatencyMs = latencyMs;
    state.lastError = null;
    state.lastUsedAt = new Date().toISOString();
  }

  recordFailure(providerId, err) {
    const state = this._ensure(providerId);
    state.consecutiveFailures += 1;
    state.failureCount += 1;
    state.lastUsedAt = new Date().toISOString();
    state.lastError = {
      code: err?.code || 'PROVIDER_ERROR',
      statusCode: err?.statusCode || 502,
      message: err?.message || 'Unknown provider failure',
      at: state.lastUsedAt,
    };

    const isRateLimit = err?.statusCode === 429 || err?.code === 'RATE_LIMITED';
    const shouldCooldown =
      isRateLimit || Boolean(err?.retryable) || err?.code === 'AUTH_ERROR';

    if (shouldCooldown) {
      const backoffMs = Math.min(
        this.defaultCooldownMs * 2 ** (state.consecutiveFailures - 1),
        this.maxCooldownMs
      );
      const requestedMs =
        err?.retryAfterMs && Number.isFinite(err.retryAfterMs)
          ? Math.min(err.retryAfterMs, this.maxCooldownMs)
          : 0;
      const cooldownMs = Math.max(backoffMs, requestedMs);
      state.cooldownUntil = Date.now() + cooldownMs;
    }
  }

  getRetryDelayMs(attemptIndex, err) {
    if (err?.retryAfterMs && Number.isFinite(err.retryAfterMs)) {
      // Only wait inline if retry-after is short; otherwise fail over immediately
      if (err.retryAfterMs <= MAX_RETRY_WAIT_MS) {
        return err.retryAfterMs;
      }
      return null;
    }
    const expMs = 250 * 2 ** attemptIndex;
    return Math.min(expMs, MAX_RETRY_WAIT_MS);
  }

  getStatus(providerId) {
    const state = this._ensure(providerId);
    const now = Date.now();
    const inCooldown = now < state.cooldownUntil;
    return {
      inCooldown,
      cooldownRemainingMs: inCooldown ? state.cooldownUntil - now : 0,
      consecutiveFailures: state.consecutiveFailures,
      successCount: state.successCount,
      failureCount: state.failureCount,
      lastLatencyMs: state.lastLatencyMs,
      lastError: state.lastError,
      lastUsedAt: state.lastUsedAt,
    };
  }

  reset(providerId) {
    if (providerId) {
      this.states.delete(providerId);
    } else {
      this.states.clear();
    }
  }
}

export const failoverTracker = new FailoverTracker();
