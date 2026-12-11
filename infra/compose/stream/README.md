# Sample stream origin

Files here are served by the `stream-origin` service (Compose profile `stream`). Start it and
check it serves this folder:

```bash
docker compose -f infra/compose/docker-compose.yml --profile stream up -d
curl -s http://localhost:8088/README.md
```

Placeholder until R4.2 (SSAI stitching); the R4.5 acceptance uses the same station. R4.2 adds a
sample HLS audio station here: a playlist plus segments, with `EXT-X-CUE-OUT` / `EXT-X-CUE-IN`
ad-break markers, for `ssai-stitcher` to rewrite ([ROADMAP.md](../../../ROADMAP.md#m4-audio-delivery)).

The sample audio must be generated here (for example an ffmpeg sine tone or text-to-speech) or be
CC0. Never fetch it from a real station.

Profiles and ports: [docs/development.md](../../../docs/development.md#compose-profiles).
