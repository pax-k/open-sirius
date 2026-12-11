/**
 * Deadline propagation, timeouts and a per-dependency circuit breaker.
 *
 * Pure: no (reads the clock, uses timers)
 * Contract home for: none (defines the `x-deadline-ms` header name)
 * Roadmap: R1.5, R3.1, R4.2
 *
 * Every synchronous call on the request path passes the remaining time down as `x-deadline-ms`
 * (ARCHITECTURE.md#latency-budgets).
 */

export const DEADLINE_HEADER = "x-deadline-ms";

export class Deadline {
  private constructor(readonly at: number) {}

  static in(ms: number, now = Date.now()): Deadline {
    return new Deadline(now + ms);
  }

  /** Reads the incoming header, falling back to `defaultMs` when it's missing or invalid. */
  static fromRequest(req: Request, defaultMs: number, now = Date.now()): Deadline {
    const header = Number(req.headers.get(DEADLINE_HEADER));
    return Deadline.in(Number.isFinite(header) && header > 0 ? header : defaultMs, now);
  }

  remaining(now = Date.now()): number {
    return Math.max(0, this.at - now);
  }

  expired(now = Date.now()): boolean {
    return this.remaining(now) === 0;
  }

  /** Timeout for a downstream call: min(own timeout, remaining − margin), never negative. */
  budgetFor(timeoutMs: number, marginMs = 5, now = Date.now()): number {
    return Math.max(0, Math.min(timeoutMs, this.remaining(now) - marginMs));
  }

  headers(now = Date.now()): Record<string, string> {
    return { [DEADLINE_HEADER]: String(this.remaining(now)) };
  }
}

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`timed out after ${ms} ms`);
  }
}

/** Runs `fn` with an AbortSignal that fires after `ms`. */
export async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  if (ms <= 0) throw new TimeoutError(ms);
  const signal = AbortSignal.timeout(ms);
  try {
    return await fn(signal);
  } catch (err) {
    if (signal.aborted) throw new TimeoutError(ms);
    throw err;
  }
}

export type BreakerState = "closed" | "open" | "half-open";

/** Opens after N consecutive failures; lets one probe through after `resetAfterMs`. */
export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;
  private _state: BreakerState = "closed";

  constructor(
    private readonly failureThreshold = 5,
    private readonly resetAfterMs = 10_000,
  ) {}

  get state(): BreakerState {
    return this._state;
  }

  canRequest(now = Date.now()): boolean {
    if (this._state === "open" && now - this.openedAt >= this.resetAfterMs) this._state = "half-open";
    return this._state !== "open";
  }

  recordSuccess(): void {
    this.failures = 0;
    this._state = "closed";
  }

  recordFailure(now = Date.now()): void {
    this.failures++;
    if (this._state === "half-open" || this.failures >= this.failureThreshold) {
      this._state = "open";
      this.openedAt = now;
    }
  }
}
