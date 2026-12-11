import { expect, test } from "bun:test";
import { InMemoryJobQueue, InMemoryOutbox } from "./index";

test("outbox rows are claimed in order and removed once done", async () => {
  const outbox = new InMemoryOutbox();
  await outbox.append({ aggregate: "line_item", aggregateId: "a", type: "updated", payload: {} });
  await outbox.append({ aggregate: "line_item", aggregateId: "b", type: "updated", payload: {} });
  const rows = await outbox.claim(10);
  expect(rows.map((r) => r.aggregateId)).toEqual(["a", "b"]);
  await outbox.markDone([rows[0]!.id]);
  expect((await outbox.claim(10)).map((r) => r.aggregateId)).toEqual(["b"]);
});

test("failed jobs back off, then go dead", async () => {
  const q = new InMemoryJobQueue(2);
  const id = await q.enqueue("transcode", { creativeId: "c" }, 0);
  expect(await q.claim("transcode", 1, 0)).toHaveLength(1);
  await q.fail(id, "boom", 0);
  expect(await q.claim("transcode", 1, 1000)).toHaveLength(0);
  expect(await q.claim("transcode", 1, 2000)).toHaveLength(1);
  await q.fail(id, "boom again", 2000);
  expect(q.jobs.get(id)?.state).toBe("dead");
});
