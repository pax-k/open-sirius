# Data model: Kafka client under Bun (R0.2)

In-process types only. This entry adds **no state** (constitution III): no product topic, no table, no
Valkey key. Test topics (`test.r02.<uuid>`) are created and deleted by each integration test and are not
state. Exact TypeScript shapes: [contracts/events-bus.md](contracts/events-bus.md).

## Produce record

| Field | Type | Rules |
|---|---|---|
| `topic` | string | Must exist on the broker; never auto-created |
| `key` | string | Non-empty (else `rejected`); UTF-8 on the wire; partition = `partitionForKey(key, partitions)` |
| `value` | bytes | Opaque; at most 1,000,000 bytes, the client's default `message.max.bytes` (else `rejected`) |
| `headers` | text → text, optional | Passed through unchanged |

Outcome: **ProduceAck** `{ topic, partition, offset }` after `acks=all`, or **DeliveryError**.

## Consumed message

`topic`, `partition`, `offset` (decimal string), `key` (UTF-8, `""` for a foreign null key), `value`
(bytes, empty for a foreign null value), `headers` (UTF-8 text), `timestamp` (ms epoch).

## Delivery error

| Reason | Retriable | When |
|---|---|---|
| `timeout` | yes | The send limit expired before an acknowledgment |
| `unavailable` | yes | No broker reachable, or connect timed out |
| `rejected` | no | Empty key, message too large, unknown topic, authorization or invalid record |
| `closed` | no | `send` before `connect()` or after `close()`; outstanding at close timeout |

Message names the reason and the topic only; never key, value or header values.

## Producer lifecycle

```text
created --connect() ok--> ready --close()--> closed
created --connect() fails--> created   (may call connect() again)
ready: send() allowed; isReady() = true. created/closed: send() rejects "closed"; isReady() = false
```

## Consumer lifecycle

```text
created --run()--> joining --assigned--> running --stop()--> stopped (resolves run())
running --handler throws--> stopped (rejects run() with ConsumerHandlerError; offset not stored)
running --broker unreachable--> running (reconnecting; nothing delivered; resumes from stored offsets)
isReady() = true only while joined to the group
```

Per partition: `onAssigned` → messages in offset order, each stored after `onMessage` resolves →
`onRevoked` (on rebalance or stop).

## Spike check

`id` (S1–S8), `check`, `threshold`, `required`, `measurement`, `result` (pass/fail), plus Bun, client and
Redpanda versions. Recorded in [research.md R2](research.md#r2-spike-checks-thresholds-and-decision-rule).
