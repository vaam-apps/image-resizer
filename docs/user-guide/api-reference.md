# API Reference

`emgr` exposes a small HTTP API for resizing and then downloading images.
This page is the source of truth for it. There is no OpenAPI spec and no
generated client any more — [GH #53](https://github.com/vaam-store/image-resizer/issues/53)
deleted `openapi.yaml` and the codegen pipeline that consumed it, replacing
the old query-parameter `GET /api/images/resize?...` endpoint with an
imgproxy-compatible signed URL path (implemented under
[#27](https://github.com/vaam-store/image-resizer/issues/27) alongside HMAC
signing — see the [rationale in ADR 0002](https://github.com/vaam-store/image-resizer/blob/main/adr/0002-url-api-shape.md)).
This was a hard cutover: the old query-parameter route is gone, not
aliased, and there is nothing left to regenerate a client from.

## Base URL

There is no versioned path prefix (no `/api/v1`) — every route below is
relative to the service root, e.g. `http://localhost:3000`.

## The most important divergence from imgproxy: `g:` is grayscale, not gravity

In imgproxy, `g:` is the **gravity** option. In `emgr`, `g:` is
**grayscale** — gravity is `gr:` instead.

This isn't a typo or an oversight; it's a deliberate, recorded decision
([ADR 0002, "Amendment 2026-08-20: the `g:` option collision"](https://github.com/vaam-store/image-resizer/blob/main/adr/0002-url-api-shape.md#amendment-2026-08-20-the-g-option-collision-73)).
`g:` was already grayscale in this service before anyone noticed imgproxy
uses the same prefix for gravity, and the repository owner chose to keep
`g:` as grayscale rather than break it.

**Practical consequence, verified against `parse_bool`/the `g` match arm
(`options.rs:383-386`, `731-740`):** `g:` here accepts exactly one
argument, and it must parse as a boolean (`true`/`false`/`1`/`0`). Every
real imgproxy gravity token (`ce`, `no`, `so`, `ea`, `we`, `noea`, `nowe`,
`soea`, `sowe`, `sm`, `obj`, `objw`, or a 3-argument `fp:{x}:{y}`) fails
that boolean parse — so an imgproxy URL that tries to use `g:` for gravity
does not get silently misread into a different, wrong result; it gets
rejected with `400 Bad Request`. That's a real, verified improvement on
the "silently misread" outcome the collision could in principle produce —
but it's still a hard migration break, not a compatible fallback: any
client library that assumes imgproxy's `g:` means gravity gets a `400`
instead of the anchored crop it expected, and has to be changed to send
`gr:` for gravity while reserving `g:` for grayscale. If you are migrating
from imgproxy and use gravity at all, rewrite `g:` to `gr:` first.

Every other short option code below matches imgproxy's own vocabulary.

## Endpoints

### Resize an image (signed URL)

```http
GET /{signature}/{processing_options}/{plain|base64 source}.{extension}
```

Fetches the source image, resizes/transforms it, stores the result, and
redirects to it (`301`) — it does not stream the resized bytes back
directly (see [Download a resized image](#download-a-resized-image)
below).

#### `{signature}`

Either:

- A URL-safe base64 (no padding) HMAC-SHA256 signature over
  `salt || {processing_options}/{source}.{extension}` — the request path
  *after* the signature segment, leading `/` included, exactly as received
  on the wire, still percent-encoded — keyed by `SIGNING_KEY`/`SIGNING_SALT`
  ([Configuration](../getting-started/configuration.md#signed-urls)).
  Computed as `base64url_nopad(HMAC-SHA256(key, salt || signed_path))`
  (`src/modules/signing/verify.rs:9-20`) and verified in constant time
  (`verify_signature`, `src/modules/signing/verify.rs:31-43`).
- The literal string `unsigned` — only accepted when the operator has set
  `ALLOW_UNSIGNED_REQUESTS=true`. Refused with `403` otherwise
  (`src/modules/api/resize.rs:90-108`).

An invalid, missing, or (when not explicitly allowed) `unsigned` signature
returns `403 Forbidden` *before* the processing-options grammar is parsed
at all — an unauthenticated caller never gets parse-error feedback as an
oracle (`src/modules/api/resize.rs:85-89`).

**This service fails closed at startup, not per-request.** If
`SIGNING_KEY`/`SIGNING_SALT` are unset (or invalid hex) *and*
`ALLOW_UNSIGNED_REQUESTS` is not explicitly `true`, the process refuses to
start at all, rather than coming up and serving `403` to every caller
(`SigningConfig::from_env`, `src/modules/signing/config.rs:42-68`). Signing
is the default; `unsigned` is a local-development escape hatch, never a
fallback an operator accidentally ends up running in production.

#### `{processing_options}`

The options, from the simple ones to watermarks, are in [Processing options](processing-options.md).

JPEG tuning, trim, padding and presets are in [Processing options: JPEG tuning, trim, padding and presets](processing-options-tuning.md).

#### Processing pipeline order

Several options interact, and the order they're applied in is not obvious
from the URL alone — for example, `t:` (trim) always runs before `c:`
(crop), and `rot:`/`fl:` run *after* resize, not before. `sm:` (metadata
strip/keep) is not a geometry step at all — it's resolved once at the very
top of the encode stage (node N below) and only affects what the chosen
encoder writes, not any pixel transform. This is the exact order
`ImageService` applies them in
(`src/services/image/handler.rs:521-1134`):

```mermaid
flowchart TD
    A["Decode source bytes<br/>(DCT-scaled for JPEG — decode_jpeg_scaled,<br/>handler.rs:620-621, 3380-3409)"] --> B["Autorotate<br/>(EXIF Orientation, ar: — handler.rs:639-642)"]
    B --> C["Trim<br/>(t: — handler.rs:650-653)"]
    C --> D["Explicit crop<br/>(c: — handler.rs:663-666)"]
    D --> E["Resize<br/>(rs:/fit/fill/force/auto,<br/>zoom/dpr/enlarge/min-width/min-height —<br/>handler.rs:1169-1210)"]
    E --> F["Rotate<br/>(rot: — handler.rs:1222)"]
    F --> G["Flip<br/>(fl: — handler.rs:1223)"]
    G --> H["Grayscale<br/>(g: — handler.rs:1226-1230)"]
    H --> I["Blur<br/>(bl: — handler.rs:1232-1236)"]
    I --> J["Extend<br/>(ex: — handler.rs:833-844)"]
    J --> K["Padding<br/>(pd: — handler.rs:846-849)"]
    K --> L["Watermark composite<br/>(wm: — handler.rs:875-880)"]
    L --> M["Alpha flatten / normalise<br/>(bg: — handler.rs:906-940)"]
    M --> N["Encode<br/>(q:/fq:/jpgo:/mb:/webpo:/sm:, format from<br/>the URL's .extension — handler.rs:993-1131)"]
```

Two ordering consequences worth calling out explicitly:

- Because trim runs before crop and crop runs before resize, `c:`'s
  `width`/`height` are measured against the *trimmed* image, not the
  original source.
- Because `rot:`/`fl:` run *after* resize (matching imgproxy's own
  pipeline), a 90°/270° rotation's effect on *which axis* gets which
  requested dimension is already accounted for earlier, in the resize-box
  calculation itself (`effective_resize_box`,
  `src/services/image/handler.rs:2685-2829`) — the rotation you see here
  is purely the final pixel rotation.

#### `{plain|base64 source}.{extension}`

The trailing `.{extension}` is mandatory and always determines the output
format — it is stripped from whatever precedes it, regardless of what that
looks like. Recognised extensions
(`KNOWN_EXTENSIONS`, `src/modules/url/source.rs:20`):

| Extension      | Output format | Notes                                                                                                                                                                                                                         |
| -------------- | ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `jpg` / `jpeg` | JPEG          | Encoded via `jpeg-encoder` (not `image`'s built-in encoder) so `jpgo:`/`mb:` actually reach the encoder. Pure Rust — replaces `mozjpeg`/libjpeg-turbo as of #134.                                                             |
| `png`          | PNG           | Fixed `CompressionType::Best`; no continuous quality knob (`fq:png:N` is rejected at parse time).                                                                                                                             |
| `webp`         | WebP          | Decoded and encoded via `vaam-image-webp`, this org's fork of `image-rs/image-webp`. Pure Rust — replaces the `webp` crate/libwebp as of #134. `webpo:lossless` for lossless.                                                 |
| `avif`         | AVIF          | **Encode and decode.** `ravif` (wrapping `rav1e`) for encode, `avif-decode` (wrapping `rav1d`) for decode (`src/services/image/avif_codec.rs`). Pure Rust — replaces `libavif`/AOM/dav1d as of #134. See the AVIF note below. |
| `gif`          | GIF           | Supports decode and encode, including multi-frame animation when the source is itself animated and the request is `.gif` or `.webp`.                                                                                          |
| `auto`         | Negotiated    | Not a real format — resolved against the request's `Accept` header before any `ResizeQuery` is built. See [`.auto` content negotiation](examples.md#auto-content-negotiation) in the examples.                                |

An unrecognised or missing extension returns `400`
(`src/modules/url/source.rs:84-97`).

**AVIF now supports both directions.** This service can both *produce*
AVIF output and *decode* an AVIF source. As of #134 both directions are
pure Rust: `ravif` (wrapping `rav1e`) as the encode backend, `avif-decode`
(wrapping `rav1d`, the Rust port of `dav1d`) as the decode backend
(`src/services/image/avif_codec.rs`), replacing `libavif` (AOM for encode,
dav1d for decode; vendored C, built via `cmake`). On the encode side this
is a return to `ravif`/`rav1e` after an earlier measurement
(`adr/0004-avif-measurement.md`, `adr/0005-avif-measurement-libavif-mozjpeg.md`)
moved production to `libavif`/AOM — those ADRs are the historical record
of that call and are not revised here. #134's swap is about removing every
C/C++ dependency from the build, not a re-run of that perceptual-quality
comparison, so whether AOM's measured edge over `rav1e` still holds
against the `rav1e` release in use today is unmeasured:
**TODO(re-measure)**. `image`'s own `avif`/`avif-native` features
are still not used for either direction (`ImageFormat`'s doc comment,
`src/models/params.rs`).

**HEIC is not supported at all** — neither as a source nor as an output
extension. `heic` is not in `KNOWN_EXTENSIONS`, so a `.heic` request
returns `400` before any decode is attempted, and there is no HEIC decoder
in this service's dependency tree regardless.

- **Base64 form** (default): a single URL-safe base64 (no padding) segment
  encoding the source URL, e.g. `aHR0cHM6Ly9leGFtcGxlLmNvbS9waG90by5qcGc.webp`
  decodes to `https://example.com/photo.jpg` with output format `webp`.
- **Plain form**: prefix with `plain/` followed by the literal,
  percent-encoded-where-needed source URL, e.g.
  `plain/https://example.com/photo.jpg.webp` — the `.webp` at the very end
  is still the grammar's extension, not part of the URL, so the decoded
  source here is `https://example.com/photo.jpg`.

A malformed source (missing/unrecognized extension, invalid base64, empty)
returns `400 Bad Request`.

#### Worked example

With `SIGNING_KEY=6d792d7369676e696e672d6b6579` and
`SIGNING_SALT=6d792d73616c74` (hex for `my-signing-key` / `my-salt` —
placeholders only, never use these for anything real), resizing
`https://images.example.com/photo.jpg` to fill 300x300 at quality 80,
output JPEG:

```http
GET /de7BKgwO8wFeNZWRWgp3UB9jKwOkVoYM_eMKau2ECgw/rs:fill:300:300/q:80/aHR0cHM6Ly9pbWFnZXMuZXhhbXBsZS5jb20vcGhvdG8uanBn.jpg
```

(Pinned by a test — `src/modules/signing/verify.rs`'s
`documented_example` module — so this example can't silently drift from
what the code actually computes.)

#### Responses

| Status                    | Meaning                                                                                                                                                                                                                                                                                                                          |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `301 Moved Permanently`   | Resize succeeded. `Location` header points at the [download endpoint](#download-a-resized-image) for the result — never a redirect back to the caller-supplied source (see [GH #25](https://github.com/vaam-store/image-resizer/issues/25)). Carries `Vary: Accept` when the output format was resolved via `.auto` negotiation. |
| `400 Bad Request`         | The signed-URL path is malformed (bad processing option, option excluded by `ALLOWED_PROCESSING_OPTIONS`, unknown preset, missing/unrecognized extension, invalid base64/percent-encoding, ...), or the source URL doesn't decode as an image, or exceeds a configured size/resolution limit. `Cache-Control: no-store`.         |
| `403 Forbidden`           | The signature is missing, invalid, or `unsigned` while `ALLOW_UNSIGNED_REQUESTS` isn't set. `Cache-Control: no-store`.                                                                                                                                                                                                           |
| `502 Bad Gateway`         | The origin server for the source image (or a watermark URL) failed (unreachable, non-2xx, or the connection dropped mid-transfer). `Cache-Control: no-store`.                                                                                                                                                                    |
| `503 Service Unavailable` | The service is shedding load (download/processing concurrency limits reached). `Cache-Control: no-store`.                                                                                                                                                                                                                        |

### Download a resized image

```http
GET /api/images/files/{key}
```

Unchanged from before #53, and deliberately **not** part of the signed-URL
scheme above: it only ever serves bytes already produced and cached by a
successful resize, addressed by a content hash that
`key_validation::validate_cache_key` rejects anything malformed against
(traversal, absolute paths, wrong shape) — there's no attacker-controlled
fetch or CPU cost here to gate with a signature, unlike the resize route.

Downloads a previously-resized image by its cache key (the value of the
`Location` header from a successful resize above — not something you
construct by hand). The key is exactly what `CacheService::generate_key`
produces: an optional `STORAGE_SUB_PATH` prefix followed by a
64-character lowercase hex SHA-256 digest and one of
`.jpg`/`.png`/`.webp`/`.avif`/`.gif`.

#### Responses

| Status            | Meaning                                                                                                                                                                                                                                                                          |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200 OK`          | Returns the image bytes with `Content-Type` derived from the key's own extension (`image/jpeg`, `image/png`, `image/webp`, `image/avif`, or `image/gif` — `content_type_for_key`, `src/modules/api/download.rs:55-74`) and `Cache-Control: public, max-age=31536000, immutable`. |
| `404 Not Found`   | No image exists for the given key. `Cache-Control: no-store`.                                                                                                                                                                                                                    |
| `502 Bad Gateway` | The storage backend failed to serve the image. `Cache-Control: no-store`.                                                                                                                                                                                                        |

### Health check

```http
GET /health
```

Returns `200 OK` with a plain-text body of `OK` — not JSON, and no
version field. `GET /` redirects here (`307 Temporary Redirect`).

### Metrics

```http
GET /metrics
```

Only mounted when the binary is built with `--features otel` (see
[`src/modules/router/router.rs`](https://github.com/vaam-store/image-resizer/blob/main/src/modules/router/router.rs));
absent otherwise. Returns metrics in Prometheus text format.

**Requires a bearer token by default.** Send
`Authorization: Bearer {METRICS_AUTH_TOKEN}`. A missing or wrong token
returns `401 Unauthorized` with a `WWW-Authenticate: Bearer realm="metrics"`
header (`src/modules/metrics_auth/middleware.rs:50-59`) — `401`, not
`403`, since a corrected `Authorization` header on the *same* connection
can succeed, unlike signed-URL verification. Like signing itself, this
**fails closed at startup**: an `otel`-featured build with no
`METRICS_AUTH_TOKEN` configured and no explicit
`ALLOW_UNAUTHENTICATED_METRICS=true` refuses to start
(`MetricsAuthConfig::from_env`, `src/modules/metrics_auth/config.rs:45-81`).
See [Configuration](../getting-started/configuration.md#metrics-and-health-authentication).

## Error response body

Error responses (`400`/`403`/`401`/`404`/`502`/`503` above) return a
plain-text body (`content-type: text/plain`).
