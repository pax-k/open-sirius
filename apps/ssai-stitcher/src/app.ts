import { createService } from "@open-sirius/obs";

// MOCK(R0.5): /readyz always reports ready. Real: readiness checks the stores this app reads and writes (ARCHITECTURE.md#apps).
const { app, log } = createService("ssai-stitcher");

/** Builds the hard-coded mock playlist; `station` is only used in segment names. */
function mockPlaylist(station: string): string {
  return [
    "#EXTM3U",
    "#EXT-X-VERSION:3",
    "#EXT-X-TARGETDURATION:10",
    "#EXT-X-MEDIA-SEQUENCE:0",
    "#EXTINF:10.0,",
    `${station}-content-000.aac`,
    "#EXTINF:10.0,",
    `${station}-content-001.aac`,
    "#EXT-X-CUE-OUT:30",
    "#EXTINF:10.0,",
    `${station}-ad-000.aac`,
    "#EXTINF:10.0,",
    `${station}-ad-001.aac`,
    "#EXTINF:10.0,",
    `${station}-ad-002.aac`,
    "#EXT-X-CUE-IN",
    "#EXTINF:10.0,",
    `${station}-content-002.aac`,
    "",
  ].join("\n");
}

// MOCK(R4.2, R4.3): a static playlist. Real: fetches the station's upstream HLS playlist, detects ad
// breaks, gets decisions from ad-server within the break's lead time and stitches R4.1's renditions
// into the break (R4.2), then fires server-side beacons to tracker with the listener's IP and user
// agent (R4.3) (ARCHITECTURE.md#2-ad-request, ARCHITECTURE.md#3-events).
app.get("/live/:station/playlist.m3u8", (c) => {
  const station = c.req.param("station");
  return c.body(mockPlaylist(station), 200, { "content-type": "application/vnd.apple.mpegurl" });
});

export { app, log };
