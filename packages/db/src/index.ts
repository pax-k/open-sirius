/**
 * Outbox and job queue interfaces; later the Drizzle schemas, migrations and Postgres implementations.
 *
 * Pure: no (Postgres)
 * Contract home for: Postgres tables, outbox and job payloads (constitution V)
 * Roadmap: R0.3, R0.4, R0.8 (auth tables), R1.1, R2.5, R4.1, R5.3
 *
 * See docs/adr/0004-postgres-outbox-and-job-table.md. The Postgres versions use Bun.sql with the
 * SKIP LOCKED queries below. The in-memory classes are test doubles (MOCK markers on each).
 */

export interface OutboxRow {
  id: number;
  aggregate: string;
  aggregateId: string;
  type: string;
  payload: unknown;
  createdAt: string;
}

export type NewOutboxRow = Omit<OutboxRow, "id" | "createdAt">;

export interface Outbox {
  append(row: NewOutboxRow): Promise<void>;
  claim(limit: number): Promise<OutboxRow[]>;
  markDone(ids: number[]): Promise<void>;
}

/** Reference query for the Postgres outbox poller. */
export const OUTBOX_CLAIM_SQL = `
SELECT * FROM outbox
WHERE processed_at IS NULL
ORDER BY id
LIMIT $1
FOR UPDATE SKIP LOCKED`;

/**
 * MOCK(R0.3): test double in the main export. Production code must not import it. Real: the Postgres
 * outbox and its SKIP LOCKED poller; R0.3 moves this class to this package's `testing` export.
 */
export class InMemoryOutbox implements Outbox {
  private rows: OutboxRow[] = [];
  private nextId = 1;

  async append(row: NewOutboxRow): Promise<void> {
    this.rows.push({ ...row, id: this.nextId++, createdAt: new Date().toISOString() });
  }

  async claim(limit: number): Promise<OutboxRow[]> {
    return this.rows.slice(0, limit);
  }

  async markDone(ids: number[]): Promise<void> {
    const done = new Set(ids);
    this.rows = this.rows.filter((r) => !done.has(r.id));
  }
}

export type JobState = "queued" | "running" | "done" | "dead";

export interface Job<T = unknown> {
  id: number;
  kind: string;
  payload: T;
  attempts: number;
  runAt: number;
  state: JobState;
  lastError?: string;
}

export interface JobQueue {
  enqueue<T>(kind: string, payload: T, runAt?: number): Promise<number>;
  claim(kind: string, limit: number, now?: number): Promise<Job[]>;
  complete(id: number): Promise<void>;
  fail(id: number, error: string, now?: number): Promise<void>;
}

/**
 * Retries with exponential backoff (2^attempts seconds) until `maxAttempts`, then marks the job dead.
 * MOCK(R0.4): test double in the main export. Production code must not import it. Real: the Postgres
 * job table with a visibility timeout; R0.4 moves this class to this package's `testing` export.
 */
export class InMemoryJobQueue implements JobQueue {
  readonly jobs = new Map<number, Job>();
  private nextId = 1;

  constructor(private readonly maxAttempts = 5) {}

  async enqueue<T>(kind: string, payload: T, runAt = Date.now()): Promise<number> {
    const id = this.nextId++;
    this.jobs.set(id, { id, kind, payload, attempts: 0, runAt, state: "queued" });
    return id;
  }

  async claim(kind: string, limit: number, now = Date.now()): Promise<Job[]> {
    const ready = [...this.jobs.values()].filter((j) => j.kind === kind && j.state === "queued" && j.runAt <= now).slice(0, limit);
    for (const job of ready) job.state = "running";
    return ready;
  }

  async complete(id: number): Promise<void> {
    const job = this.jobs.get(id);
    if (job) job.state = "done";
  }

  async fail(id: number, error: string, now = Date.now()): Promise<void> {
    const job = this.jobs.get(id);
    if (!job) return;
    job.attempts++;
    job.lastError = error;
    if (job.attempts >= this.maxAttempts) {
      job.state = "dead";
    } else {
      job.state = "queued";
      job.runAt = now + 2 ** job.attempts * 1000;
    }
  }
}
