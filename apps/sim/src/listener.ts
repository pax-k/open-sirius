/**
 * One fake listener: requests a VAST ad from ad-server and prints what came back. Run with `bun run listen`.
 *
 * MOCK(R1.10, R2.7): one request, no beacons, then exit. Real: R1.10 makes the listener play the ad and
 * fire impression and quartile beacons to tracker; the load generator is R2.7 (ARCHITECTURE.md#3-events).
 */
import { serviceUrl } from "@open-sirius/config";

const url = `${serviceUrl("ad-server")}/vast?zone=zone-morning-show`;

const TIMEOUT_MS = 5000;

try {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  const body = await res.text();
  console.log(`GET ${url} -> ${res.status}`);
  console.log(body.slice(0, 200));
  process.exit(res.ok ? 0 : 1);
} catch (err) {
  console.error(`could not reach ad-server at ${url} (timeout ${TIMEOUT_MS} ms): ${String(err)}`);
  console.error("hint: start it first with `bun run --filter @open-sirius/ad-server dev`");
  process.exit(1);
}
