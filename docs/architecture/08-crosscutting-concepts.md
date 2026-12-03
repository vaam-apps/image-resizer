# 8. Cross-cutting concepts

Configuration and observability, which every part of the service shares. Moved from the README.

## Configuration

The service is configured entirely via environment variables, read by [`src/modules/env/env.rs`](https://github.com/vaam-apps/image-resizer/blob/main/src/modules/env/env.rs). The full, CI-checked reference (kept in sync with `env.rs` by a dedicated `docs-env-drift` CI job) is [`docs/getting-started/configuration.md`](../getting-started/configuration.md); performance-specific knobs (concurrency limits, HTTP client tuning, request-timeout/rate-limit shedding, the `PERFORMANCE_PROFILE` presets) are in [`docs/configuration/performance.md`](../configuration/performance.md). [`.env.example`](https://github.com/vaam-apps/image-resizer/blob/main/.env.example) is a starting point — copy it to `.env` (gitignored).

Most commonly touched:

- `STORAGE_TYPE` — `LOCAL_FS` or `S3` (alias `MINIO`).
- `CDN_BASE_URL` — base URL used to build the redirect `Location`.
- `SIGNING_KEY` / `SIGNING_SALT` — hex-encoded HMAC-SHA256 key/salt for signed URLs ([GH #27](https://github.com/vaam-store/image-resizer/issues/27)). Required unless `ALLOW_UNSIGNED_REQUESTS=true` — the process fails closed at startup without one or the other.
- `METRICS_AUTH_TOKEN` — bearer token required on `/metrics` when built with `--features otel`; also fails closed at startup unless `ALLOW_UNAUTHENTICATED_METRICS=true` ([GH #77](https://github.com/vaam-store/image-resizer/issues/77)).

## Observability

Built with `--features otel`: OpenTelemetry traces/metrics exported via OTLP (`OTLP_SPAN_ENDPOINT`, `OTLP_METRIC_ENDPOINT`), a bearer-token-authenticated `/metrics` Prometheus endpoint, and structured logging (`LOG_LEVEL`). `docker compose up` brings up Jaeger (`tracking` service) as a local OTLP collector/UI.
