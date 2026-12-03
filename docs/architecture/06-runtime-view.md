# 6. Runtime view

How a request travels through the service, from its signed URL to the redirect. Moved from the README. The full lifecycle, rejections included, is in the [overview](overview.md).

## URL shape

Requests use imgproxy's signed-path grammar, not query parameters:

```http
GET /{signature}/{processing_options}/{plain|base64 source}.{extension}
```

- **`{signature}`** — base64url HMAC-SHA256 over the rest of the path, keyed by `SIGNING_KEY`/`SIGNING_SALT` — or the literal `unsigned` when `ALLOW_UNSIGNED_REQUESTS=true`. Signing is the default, not opt-in.
- **`{processing_options}`** — zero or more `/`-delimited `code:args` segments, e.g. `rs:fill:300:300` (resize/crop), `q:80` (quality), `bl:5` (blur), `g:true` (grayscale), `el:1` (allow upscaling), `jpgo:1:0` (progressive JPEG / chroma subsampling), `wm:1` / `wmu:{base64url}` (watermark), `pr:{name}` (preset).
- **`{source}`** — plain or base64url-encoded source image URL.

Full grammar, every response code, and how to compute a signature in Python/JavaScript/bash: [API reference](../user-guide/api-reference.md) and [Examples](../user-guide/examples.md).

Design rationale for choosing this shape over query parameters or OpenAPI codegen: [ADR 0002](https://github.com/vaam-apps/image-resizer/blob/main/adr/0002-url-api-shape.md).

## Request flow

```mermaid
sequenceDiagram
    participant Client
    participant Router as axum router<br/>(src/modules/router/router.rs:48)
    participant Resize as resize_handler<br/>(src/modules/api/resize.rs:23)
    participant RS as ResizeService<br/>(src/services/resize/handler.rs:177)
    participant Storage as StorageService
    participant IS as ImageService<br/>(src/services/image/handler.rs)
    participant Download as download_handler<br/>(src/modules/api/download.rs)

    Client->>Router: GET /{sig}/{options}/{source}.{ext}
    Router->>Resize: route to resize_handler
    Resize->>Resize: verify_or_reject (HMAC, resize.rs:90)<br/>403 on missing/bad signature
    Resize->>RS: resize(query)
    RS->>Storage: check_cache(key)

    alt cache hit
        Storage-->>RS: hit
        RS-->>Resize: cached CDN url
    else cache miss
        RS->>RS: single-flight entry (handler.rs:205)<br/>dashmap keyed by cache key
        alt this caller is leader
            RS->>IS: download_image(url)<br/>bounded by download_semaphore (#30)
            IS-->>RS: image bytes (Bytes, no copy)
            RS->>IS: process_image on spawn_blocking<br/>bounded by processing_semaphore (#30)<br/>decode -> resize -> encode
            IS-->>RS: encoded output
            RS->>Storage: upload(key, bytes)
            RS-->>RS: broadcast result to followers (Drop of InFlightGuard)
        else this caller is follower
            RS->>RS: await leader's broadcast result
        end
        RS-->>Resize: CDN url
    end

    Resize-->>Client: 301 Location: /api/images/files/{key}
    Client->>Router: GET /api/images/files/{key}
    Router->>Download: route to download_handler (unsigned)
    Download->>Storage: fetch bytes for key
    Storage-->>Download: image bytes
    Download-->>Client: 200 image bytes
```

Two independent semaphores shed load with a `503` rather than queue unboundedly — `download_semaphore` (`max_concurrent_downloads`, default 20) and `processing_semaphore` (`max_concurrent_processing`, default CPU count), both in `src/services/image/handler.rs` (#30). A third, separate semaphore bounds total in-flight HTTP requests at the router level (`MAX_CONCURRENT_REQUESTS`, default 512, `src/modules/router/middlewares.rs`, #43). Concurrent requests for the *same* cache key are coalesced by a single-flight leader/follower registry (`src/services/resize/handler.rs`, #37) so only one of them actually does the work — see [`PERFORMANCE_OPTIMIZATIONS.md`](https://github.com/vaam-apps/image-resizer/blob/main/PERFORMANCE_OPTIMIZATIONS.md) for the mechanics of all three.

Never a redirect back to the caller-supplied source ([GH #25](https://github.com/vaam-store/image-resizer/issues/25)) — the `Location` header always points at this service's own storage-backed URL.
