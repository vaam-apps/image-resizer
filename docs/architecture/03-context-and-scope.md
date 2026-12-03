# 3. Context and scope

```mermaid
flowchart LR
  app["Client app<br/>[Software system]<br/>Builds signed URLs"]
  emgr["EmgR<br/>[Software system: Rust, Axum]<br/>Resizes and caches images"]
  origin["Origin<br/>[External system]<br/>Serves the source image"]
  store["Storage backend<br/>[S3, MinIO or local FS]<br/>Holds the processed images"]
  cdn["Cached-bytes URL<br/>[CDN_BASE_URL]<br/>The download endpoint, or a CDN in front of it"]
  otel["OTLP collector<br/>[External system]<br/>Receives traces and metrics"]
  app -->|GET signed URL, HTTPS| emgr
  emgr -->|Fetches the source, HTTP| origin
  emgr -->|Writes the result| store
  emgr -->|301 to CDN_BASE_URL| app
  app -->|Reads the cached bytes| cdn
  emgr -->|OTLP, with --features otel| otel
```

| Neighbour       | What crosses the boundary                                                                     |
| --------------- | --------------------------------------------------------------------------------------------- |
| Client app      | `GET /{signature}/{processing_options}/{source}.{extension}`; a `301` to the cached result    |
| Origin          | The source image, fetched on a cache miss                                                     |
| Storage backend | Processed images, keyed by hash (`STORAGE_TYPE`: `LOCAL_FS` or `S3`)                          |
| Cached bytes    | The redirect `Location`, built from `CDN_BASE_URL`; `GET /api/images/files/{key}` serves them |
| Observability   | OTLP traces and metrics, and `/metrics` for Prometheus, with `--features otel`                |
