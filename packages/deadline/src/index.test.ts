import { expect, test } from "bun:test";
import { CircuitBreaker, DEADLINE_HEADER, Deadline, TimeoutError, withTimeout } from "./index";

test("reads the deadline header, with a default", () => {
  const withHeader = new Request("http://x.test", { headers: { [DEADLINE_HEADER]: "120" } });
  expect(Deadline.fromRequest(withHeader, 250, 0).remaining(0)).toBe(120);
  expect(Deadline.fromRequest(new Request("http://x.test"), 250, 0).remaining(0)).toBe(250);
});

test("downstream budget leaves a margin and never goes negative", () => {
  const d = Deadline.in(100, 0);
  expect(d.budgetFor(80, 5, 0)).toBe(80);
  expect(d.budgetFor(80, 5, 50)).toBe(45);
  expect(d.budgetFor(80, 5, 200)).toBe(0);
});

test("withTimeout rejects slow work", async () => {
  const slow = (signal: AbortSignal) =>
    new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
  expect(withTimeout(10, slow)).rejects.toBeInstanceOf(TimeoutError);
});

test("breaker opens after failures and half-opens after the reset time", () => {
  const b = new CircuitBreaker(2, 1000);
  b.recordFailure(0);
  b.recordFailure(0);
  expect(b.canRequest(500)).toBe(false);
  expect(b.canRequest(1000)).toBe(true);
  expect(b.state).toBe("half-open");
  b.recordFailure(1000);
  expect(b.state).toBe("open");
  b.canRequest(2000);
  b.recordSuccess();
  expect(b.state).toBe("closed");
});
