# SigNoz configs (vendored)

The `obs` Compose profile mounts these files into SigNoz's containers
([ADR 0012](../../../docs/adr/0012-signoz-for-observability.md)). They are unchanged copies from
SigNoz Foundry's Docker Compose example at tag `v0.5.0`
(`docs/examples/docker/compose/pours/deployment/` in https://github.com/SigNoz/foundry), because
SigNoz no longer ships its own Compose files.

| File | Used by |
|---|---|
| `ingester/ingester.yaml` | `signoz-ingester`: OTLP receivers on 4317/4318, exporters to SigNoz's ClickHouse |
| `ingester/opamp.yaml` | `signoz-ingester`: remote config from `signoz-signoz-0` |
| `telemetrystore/clickhouse/config-0-0.yaml` | `signoz-telemetrystore-clickhouse-0-0` |
| `telemetrystore/clickhouse/functions.yaml` | the same ClickHouse: the `histogramQuantile` UDF |
| `telemetrykeeper/clickhousekeeper/keeper-0.yaml` | `signoz-telemetrykeeper-clickhousekeeper-0` |

The hostnames inside these files are the Compose service names, so keep the names in sync.

## Upgrading

Upgrade SigNoz, the collector, the MCP server and these files together, because the MCP server only
supports the latest SigNoz. Re-fetch each file at the new Foundry tag:

```bash
gh api 'repos/SigNoz/foundry/contents/docs/examples/docker/compose/pours/deployment/<path>?ref=<tag>' --jq .content | base64 -d
```

Then compare the upstream `compose.yaml` at that tag with the `obs` services in
`../docker-compose.yml`, and update the image tags there.
