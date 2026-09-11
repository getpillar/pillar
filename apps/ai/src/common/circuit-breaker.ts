import { logger } from "./logger.js";

export type CircuitBreakerState = "CLOSED" | "OPEN" | "HALF_OPEN";

export interface CircuitBreakerOptions {
  /**
   * Number of consecutive provider failures required to trip the circuit from CLOSED to OPEN.
   * Default: 5
   */
  failureThreshold?: number;

  /**
   * Cooldown period in milliseconds before an OPEN circuit transitions to HALF_OPEN to test recovery.
   * Default: 30,000ms (30 seconds)
   */
  resetTimeoutMs?: number;

  /**
   * Number of consecutive successful probe requests required in HALF_OPEN to close the circuit.
   * Default: 2
   */
  halfOpenSuccessThreshold?: number;
}

export interface CircuitBreakerStats {
  state: CircuitBreakerState;
  failureCount: number;
  successCount: number;
  consecutiveFailures: number;
  lastFailureTime: string | null;
  lastSuccessTime: string | null;
  lastStateChange: string;
  nextAttemptTime: number | null;
  trippedCount: number;
}

/**
 * Custom error thrown when an LLM operation is rejected immediately because the circuit is OPEN.
 */
export class CircuitBreakerOpenError extends Error {
  public readonly code = "LLM_CIRCUIT_OPEN";
  public readonly state: CircuitBreakerState = "OPEN";
  public readonly nextAttemptTime: number | null;

  constructor(message: string, nextAttemptTime: number | null = null) {
    super(message);
    this.name = "CircuitBreakerOpenError";
    this.nextAttemptTime = nextAttemptTime;
    Object.setPrototypeOf(this, CircuitBreakerOpenError.prototype);
  }
}

/**
 * Determines whether an error qualifies as an upstream LLM provider outage.
 *
 * True for:
 * - HTTP 500, 502, 503, 504
 * - HTTP 429 (Rate Limit / Quota Exhausted)
 * - Connection errors (ECONNREFUSED, ENOTFOUND, ETIMEDOUT, fetch failed)
 * - Request Abort / Timeouts from LLM calls
 * - Provider-specific outage messages ("overloaded", "resource exhausted", etc.)
 *
 * False for:
 * - Guardrail rejections (prompt injection, content policy)
 * - Client 4xx validation errors (bad request, schema violation)
 * - Application-level logic errors
 */
export function isProviderOutageError(error: unknown): boolean {
  if (!error) return false;

  const err = error as Record<string, unknown>;
  const message = String(err.message || error).toLowerCase();
  const name = String(err.name || "").toLowerCase();
  const status = Number(err.status ?? err.statusCode ?? 0);

  // Explicitly ignore guardrail and client input validation errors
  if (
    message.includes("guardrail") ||
    message.includes("injection") ||
    message.includes("validation failed") ||
    name.includes("zoderror")
  ) {
    return false;
  }

  // HTTP status codes that represent upstream provider issues
  if (status >= 500 && status <= 599) return true;
  if (status === 429) return true;

  // Network and transport errors
  if (
    message.includes("econnrefused") ||
    message.includes("enotfound") ||
    message.includes("etimedout") ||
    message.includes("ehostunreach") ||
    message.includes("fetch failed") ||
    message.includes("network error")
  ) {
    return true;
  }

  // Timeouts and aborts from model execution
  if (
    name.includes("aborterror") ||
    name.includes("timeouterror") ||
    message.includes("aborted") ||
    message.includes("timed out") ||
    message.includes("timeout")
  ) {
    return true;
  }

  // Upstream AI provider specific error text
  if (
    message.includes("overloaded") ||
    message.includes("service unavailable") ||
    message.includes("resource exhausted") ||
    message.includes("rate limit") ||
    message.includes("quota exceeded") ||
    message.includes("bad gateway") ||
    message.includes("gateway timeout") ||
    message.includes("internal server error")
  ) {
    return true;
  }

  return false;
}

/**
 * Enterprise Production-Grade Circuit Breaker for LLM Providers.
 *
 * Tracks failure states and prevents cascading failures by failing fast during provider outages.
 */
export class LLMCircuitBreaker {
  private state: CircuitBreakerState = "CLOSED";
  private failureThreshold: number;
  private resetTimeoutMs: number;
  private halfOpenSuccessThreshold: number;

  private failureCount = 0;
  private successCount = 0;
  private consecutiveFailures = 0;
  private halfOpenSuccesses = 0;

  private lastFailureTime: number | null = null;
  private lastSuccessTime: number | null = null;
  private lastStateChange: number = Date.now();
  private nextAttemptTime: number | null = null;
  private trippedCount = 0;

  constructor(options?: CircuitBreakerOptions) {
    this.failureThreshold = options?.failureThreshold ?? 5;
    this.resetTimeoutMs = options?.resetTimeoutMs ?? 30_000;
    this.halfOpenSuccessThreshold = options?.halfOpenSuccessThreshold ?? 2;
  }

  /**
   * Current circuit state (CLOSED, OPEN, or HALF_OPEN).
   * Automatically handles transition from OPEN to HALF_OPEN when resetTimeoutMs expires.
   */
  public getState(): CircuitBreakerState {
    if (this.state === "OPEN" && this.nextAttemptTime) {
      if (Date.now() >= this.nextAttemptTime) {
        this.transitionTo("HALF_OPEN");
      }
    }
    return this.state;
  }

  /**
   * Returns true if the circuit is available to process calls (CLOSED or eligible in HALF_OPEN).
   */
  public isAvailable(): boolean {
    const currentState = this.getState();
    return currentState === "CLOSED" || currentState === "HALF_OPEN";
  }

  /**
   * Executes an asynchronous LLM provider operation wrapped by the circuit breaker.
   * Fails fast immediately if the circuit is OPEN.
   */
  public async execute<T>(fn: () => Promise<T>): Promise<T> {
    const currentState = this.getState();

    if (currentState === "OPEN") {
      const remainingCooldownMs = Math.max(
        0,
        (this.nextAttemptTime ?? 0) - Date.now(),
      );
      const remainingSeconds = Math.ceil(remainingCooldownMs / 1000);
      throw new CircuitBreakerOpenError(
        `LLM Provider Circuit Breaker is OPEN. Upstream AI provider is experiencing an outage. Try again in ${remainingSeconds}s.`,
        this.nextAttemptTime,
      );
    }

    try {
      const result = await fn();
      this.recordSuccess();
      return result;
    } catch (error: unknown) {
      if (isProviderOutageError(error)) {
        this.recordFailure(error);
      }
      throw error;
    }
  }

  /**
   * Records a successful execution.
   */
  public recordSuccess(): void {
    this.successCount++;
    this.lastSuccessTime = Date.now();

    if (this.state === "HALF_OPEN") {
      this.halfOpenSuccesses++;
      if (this.halfOpenSuccesses >= this.halfOpenSuccessThreshold) {
        logger.info(
          {
            previousState: "HALF_OPEN",
            newState: "CLOSED",
            halfOpenSuccesses: this.halfOpenSuccesses,
          },
          "[CircuitBreaker] Upstream LLM provider has recovered. Circuit is now CLOSED.",
        );
        this.transitionTo("CLOSED");
      }
    } else if (this.state === "CLOSED") {
      // Gradually reset consecutive failures on steady successes
      this.consecutiveFailures = 0;
    }
  }

  /**
   * Records a provider failure. Trips circuit to OPEN if threshold is reached.
   */
  public recordFailure(error?: unknown): void {
    this.failureCount++;
    this.consecutiveFailures++;
    this.lastFailureTime = Date.now();

    const errMessage =
      error instanceof Error ? error.message : String(error || "Unknown error");

    if (this.state === "CLOSED") {
      if (this.consecutiveFailures >= this.failureThreshold) {
        logger.warn(
          {
            consecutiveFailures: this.consecutiveFailures,
            failureThreshold: this.failureThreshold,
            lastError: errMessage,
          },
          "[CircuitBreaker] LLM provider failure threshold reached! Tripping circuit to OPEN.",
        );
        this.transitionTo("OPEN");
      }
    } else if (this.state === "HALF_OPEN") {
      logger.warn(
        { lastError: errMessage },
        "[CircuitBreaker] Probe call failed during HALF_OPEN trial. Returning circuit to OPEN.",
      );
      this.transitionTo("OPEN");
    }
  }

  /**
   * Manually trip the circuit into OPEN state (for testing or emergency runbook intervention).
   */
  public trip(reason = "Manual trip"): void {
    logger.warn(
      { reason },
      "[CircuitBreaker] Circuit manually tripped to OPEN",
    );
    this.transitionTo("OPEN");
  }

  /**
   * Manually reset the circuit into CLOSED state.
   */
  public reset(): void {
    logger.info("[CircuitBreaker] Circuit manually reset to CLOSED");
    this.failureCount = 0;
    this.consecutiveFailures = 0;
    this.halfOpenSuccesses = 0;
    this.nextAttemptTime = null;
    this.transitionTo("CLOSED");
  }

  /**
   * Returns current statistics and state for monitoring and health check endpoints.
   */
  public getStats(): CircuitBreakerStats {
    const currentState = this.getState();
    return {
      state: currentState,
      failureCount: this.failureCount,
      successCount: this.successCount,
      consecutiveFailures: this.consecutiveFailures,
      lastFailureTime: this.lastFailureTime
        ? new Date(this.lastFailureTime).toISOString()
        : null,
      lastSuccessTime: this.lastSuccessTime
        ? new Date(this.lastSuccessTime).toISOString()
        : null,
      lastStateChange: new Date(this.lastStateChange).toISOString(),
      nextAttemptTime: this.nextAttemptTime,
      trippedCount: this.trippedCount,
    };
  }

  private transitionTo(newState: CircuitBreakerState): void {
    const oldState = this.state;
    this.state = newState;
    this.lastStateChange = Date.now();

    if (newState === "OPEN") {
      this.trippedCount++;
      this.nextAttemptTime = Date.now() + this.resetTimeoutMs;
      this.halfOpenSuccesses = 0;
    } else if (newState === "CLOSED") {
      this.consecutiveFailures = 0;
      this.halfOpenSuccesses = 0;
      this.nextAttemptTime = null;
    } else if (newState === "HALF_OPEN") {
      this.halfOpenSuccesses = 0;
    }

    logger.info(
      {
        oldState,
        newState,
        resetTimeoutMs: this.resetTimeoutMs,
        nextAttemptTime: this.nextAttemptTime
          ? new Date(this.nextAttemptTime).toISOString()
          : null,
      },
      `[CircuitBreaker] Transitioned state: ${oldState} -> ${newState}`,
    );
  }
}

/**
 * Singleton instance of the LLM Circuit Breaker for PillarAI.
 * 5 consecutive provider failures trips the circuit; 30s cooldown before probe.
 */
export const llmCircuitBreaker = new LLMCircuitBreaker({
  failureThreshold: 5,
  resetTimeoutMs: 30_000,
  halfOpenSuccessThreshold: 2,
});
