import { expect, test } from "bun:test";
import { app } from "./app";

test("GET /healthz is 200", async () => {
  const res = await app.request("/healthz");
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ service: "ssai-stitcher", ok: true });
});

test("GET /readyz is 200", async () => {
  const res = await app.request("/readyz");
  expect(res.status).toBe(200);
});

test("GET /live/:station/playlist.m3u8 returns a mock HLS playlist with an ad break", async () => {
  const res = await app.request("/live/kexp/playlist.m3u8");
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("application/vnd.apple.mpegurl");
  const body = await res.text();
  expect(body.startsWith("#EXTM3U\n")).toBe(true);
  expect(body).toContain("#EXT-X-CUE-OUT:30");
  expect(body).toContain("#EXT-X-CUE-IN");
  expect(body).toContain("kexp-content-000.aac");
  expect(body).toContain("kexp-ad-000.aac");
  expect(body.indexOf("#EXT-X-CUE-OUT:30")).toBeLessThan(body.indexOf("#EXT-X-CUE-IN"));
});
