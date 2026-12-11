# ssai-stitcher

Server-side ad insertion for HLS radio streams: detects ad breaks, gets decisions from `ad-server`,
stitches ad audio into the playlist and fires beacons to `tracker` for the listener. See
[ARCHITECTURE.md#apps](../../ARCHITECTURE.md#apps), [Key flows 2](../../ARCHITECTURE.md#2-ad-request)
and [HLS](../../docs/domain/standards.md#hls).

Roadmap: R0.5 (readiness), R4.2, R4.3 ([ROADMAP.md](../../ROADMAP.md)).

## Endpoints today

| Method | Path | Returns |
|---|---|---|
| GET | `/healthz` | `{ service, ok: true }` |
| GET | `/readyz` | `{ service, ready: true }` |
| GET | `/live/:station/playlist.m3u8` | Hard-coded HLS media playlist (`application/vnd.apple.mpegurl`) with a 30 s ad break between `#EXT-X-CUE-OUT:30` and `#EXT-X-CUE-IN` |

## Run

From `apps/ssai-stitcher` (setup: [docs/development.md](../../docs/development.md)):

```sh
bun run dev
curl http://localhost:4005/live/demo/playlist.m3u8
```

## Mocked

- `/readyz` always reports ready (`MOCK(R0.5)` in `src/app.ts`); real readiness checks the stores this app uses.
- The playlist is static (`:station` only names segments): no upstream fetch, break detection, `ad-server` call or stitching (`MOCK(R4.2, R4.3)` in `src/app.ts`).
- No server-side beacons are fired to `tracker` (R4.3).
