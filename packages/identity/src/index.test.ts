import { expect, test } from "bun:test";
import { resolveListenerId } from "./index";

const all = { deviceAccess: true, fingerprinting: true };

test("device ID wins when consented", () => {
  expect(resolveListenerId({ deviceId: "D", appUserId: "A", consent: all }).kind).toBe("device");
});

test("device ID is skipped without consent", () => {
  expect(resolveListenerId({ deviceId: "D", appUserId: "A", consent: { ...all, deviceAccess: false } }).kind).toBe("app");
});

test("IP + user agent is stable and not usable for reach", () => {
  const a = resolveListenerId({ ip: "1.2.3.4", userAgent: "ua", consent: all });
  const b = resolveListenerId({ ip: "1.2.3.4", userAgent: "ua", consent: all });
  expect(a.id).toBe(b.id);
  expect(a.usableForReach).toBe(false);
});

test("falls back to anonymous without fingerprinting consent", () => {
  const res = resolveListenerId({ ip: "1.2.3.4", userAgent: "ua", consent: { deviceAccess: true, fingerprinting: false } }, () => "n");
  expect(res).toEqual({ id: "x:n", kind: "anonymous", usableForReach: false });
});
