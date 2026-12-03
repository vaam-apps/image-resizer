# Security, codecs and cache keys

Part of [overview.md](overview.md).

## Security boundary

- **HMAC-SHA256 signed URLs** (`src/modules/signing/`), imgproxy-compatible
  (`HMAC-SHA256(key, salt || signed_path)`, constant-time comparison). Signing configuration fails
  closed at process startup (`SigningConfig::from_env`) rather than silently accepting unsigned
  traffic if misconfigured — an explicit `ALLOW_UNSIGNED_REQUESTS=true` opt-in is required to use
  the `/unsigned/...` escape hatch for local development.
- **SSRF guard** (`src/services/image/source_guard.rs`) applied to every source fetch (and every
  watermark fetch, which reuses the same guarded path):
  - Scheme allowlist: only `http`/`https` (`validate_scheme`).
  - Optional `ALLOWED_SOURCES` prefix allowlist, matched structurally (parsed scheme/host/port/path
    segments, never raw-text `starts_with`) to close userinfo-spoofing and subdomain-boundary
    bypasses (`is_allowed_source`, `matches_allowed_prefix`).
  - Private/loopback/link-local/CGNAT/IPv6-ULA range blocking, including decimal/octal/hex IPv4
    literal decoding (`is_blocked_ip_with_policy`, `parse_ip_literal`), independently toggleable via
    `ALLOW_LOOPBACK_SOURCE_ADDRESSES`/`ALLOW_LINK_LOCAL_SOURCE_ADDRESSES`.
  - **DNS-rebinding pinning:** the address is resolved and validated once, then the HTTP client is
    pinned to that exact `SocketAddr` for the connection (`build_pinned_client`) — a second,
    attacker-controlled DNS answer at connect time can never be observed.
  - **Per-hop redirect revalidation:** redirects are followed manually (`reqwest`'s own redirect
    handling is disabled), and every check above re-runs for each hop's new location
    (`fetch_validated`, `src/services/image/handler.rs:204-278`) — an `ALLOWED_SOURCES` match is
    recomputed per hop, so a bypass on one allowlisted host never carries over to a redirect target
    that doesn't independently match.
- **Streaming download size cap.** `Content-Length` is checked as a cheap early rejection, but the
  real enforcement streams the body and aborts once the running total exceeds the cap — closing the
  gap a dishonest origin or chunked transfer encoding (no `Content-Length`) would otherwise leave
  open (`download_image`, `src/services/image/handler.rs:291-347`).
- **Decompression-bomb guard.** Image dimensions are read from the header only
  (`peek_dimensions`/`ImageReader::into_dimensions`) and checked against `MAX_SRC_RESOLUTION_MP`
  *before* any full decode is attempted, so a small-on-disk/huge-decoded source is rejected without
  ever allocating the decoded buffer (`process_image_blocking_with_limits`'s call site,
  `src/services/image/handler.rs:617-618`; `check_source_resolution`, `:3007-3024`).
- **Strict storage-key grammar** (`src/services/storage/key_validation.rs`) rejects any key that
  doesn't match exactly what `CacheService::generate_key` can produce, closing IDOR/traversal
  against both the download route and every storage backend.
- **`/metrics` bearer-token auth** (`src/modules/metrics_auth/`), gated behind the `otel` feature,
  fails closed at startup the same way signing does. `/health` is deliberately left unauthenticated
  — it is the target of Kubernetes liveness/readiness/startup probes, which have no practical way to
  carry a bearer token, and it only ever returns the literal string `"OK"`.

## Codec choices

emgr has no C or C++ dependencies (#134) — every codec below is pure Rust, built by `cargo` and
linked directly into the binary. A `no-native-deps` CI job fails the build if any dependency
reintroduces native code, and the Docker build no longer installs `nasm`, `cmake`, `meson`, or
`ninja-build`. This did not remove every third-party notice obligation: `jpeg-encoder` is itself
licensed `(MIT OR Apache-2.0) AND IJG`, so the Independent JPEG Group notice in `NOTICE` stays
required — see [License](../about/license.md).

- **JPEG decode and encode** go through `jpeg-decoder`/`jpeg-encoder`, pure-Rust crates, replacing
  `mozjpeg`/libjpeg-turbo (#134) — DCT-scaled decode (`jpeg-decoder`'s `Decoder::scale()`) when a
  resize makes a smaller decode safe, full-size decode otherwise, with a fallback to the
  `image`-crate (`zune-jpeg`) decoder on any `jpeg-decoder` failure. `jpeg-decoder` was picked
  specifically for `scale()` — the faster `zune-jpeg` (what `image` decodes JPEG through) has no
  scaled-decode API at all, so decoding through it here would silently drop that optimization.
  `jpeg-encoder` carries the progressive-mode and raw APP-marker APIs the mozjpeg path relied on,
  but does not implement trellis quantisation. See `adr/0001-image-engine.md` for the original
  engine decision; `.bench-baseline/BASELINE.md`'s "Post-#67 baseline" numbers describe the
  since-replaced mozjpeg implementation and have not been re-measured against the new one:
  **TODO(re-measure)**.
- **Resampling** uses the `fast_image_resize` crate rather than `image`'s own `DynamicImage::resize`
  kernel — several times faster at equivalent measured quality (DSSIM); see `.bench-baseline/
  BASELINE.md`'s "Current baseline" section. `fast_image_resize` was already pure Rust and is
  unaffected by #134.
- **WebP encode and decode** go through [`vaam-image-webp`](https://github.com/vaam-apps/vaam-image-webp),
  this org's fork of `image-rs/image-webp` tracking its unreleased lossy VP8 encoder, replacing the
  `webp` crate (real libwebp via FFI, used for encode) and the dedicated
  `ImageService::decode_webp_libwebp`/`libwebp_decode` FFI path (used for decode) (#134). No
  published crate encodes lossy WebP in pure Rust as of this writing — `image-webp`'s released
  version is lossless-only, and lossless WebP runs roughly 5-12x larger than lossy on photographic
  content, which would make the format useless for this service's main job; the fork is pinned by
  `rev`, not `branch`, and is temporary by construction, meant to be dropped once upstream cuts a
  release with lossy encoding. See `adr/0001-image-engine.md` (original rationale for the
  `webp`-crate cutover this replaces) and `adr/0003-webp-measurement.md` (its now-superseded
  byte-size measurement). The libwebp-vs-`image-webp` numbers this section used to carry (~29%
  *slower* on the synthetic fixture, ~2.24x *faster* on 24 real Kodak photographs, pixel-identical
  DSSIM 0.0) described that older comparison and are unmeasured against `vaam-image-webp`:
  **TODO(re-measure)**. The synthetic-vs-real inversion those numbers showed is still why the
  criterion suite benches both fixture kinds — see
  [Testing](../development/testing.md#two-fixture-kinds-synthetic-and-photo).
- **AVIF encode and decode** go through pure-Rust crates instead of `libavif` (AOM + dav1d,
  vendored C, previously `src/services/image/avif_codec.rs`) (#134): `ravif` (wrapping `rav1e`) for
  encode, `avif-decode` (wrapping `rav1d`, the Rust port of `dav1d`) for decode. On the encode side
  this is a return to `ravif`/`rav1e` after `adr/0004-avif-measurement.md` and
  `adr/0005-avif-measurement-libavif-mozjpeg.md` record the earlier evaluation that moved production
  to `libavif`/AOM — those ADRs are the historical record of that call and are not revised here.
  #134's motivation is dependency composition, not a re-run of that perceptual-quality comparison,
  so whether AOM's measured edge over `rav1e` still holds against the `rav1e` release in use today
  is unmeasured: **TODO(re-measure)**. See the `ravif`/`avif-decode` dependency comments in
  `Cargo.toml` for the current codec/dependency choice. `adr/0004` measured the encoders this
  replaced *before* #67/#68 and its figures were already void; #134 does not revive them.

## Cache key design

`CacheService::generate_key` (`src/services/cache/handler.rs`) hashes a version byte followed by
every resize-affecting parameter, each **length-prefixed** rather than delimiter-separated:
`hasher.update(len_be_bytes); hasher.update(field_bytes)` per field. This matters because `url` is
fully attacker-controlled — a fixed delimiter byte (e.g. `|` or `\0`) could appear inside the URL
itself and be used to forge a byte stream that collides with a different, legitimate parameter
combination. A 4-byte big-endian length prefix makes every field boundary unambiguous regardless of
the field's own content, so the mapping from `(field_1, .., field_n)` to the hashed stream is
injective. The leading version byte (currently `11`, `CACHE_KEY_VERSION`, `src/services/cache/
handler.rs:147`) is bumped whenever the hashed layout or the encoder/decoder producing the cached
bytes changes in a way that would otherwise let old and new entries collide or serve stale output —
see the version history documented directly in that file's `CACHE_KEY_VERSION` doc comment,
including a case where a bump was deliberately *not* taken (issue #67's WebP decoder swap to
libwebp) because the output was measured perceptually identical (DSSIM 0.0 across 24 real photos)
and a bump would have forced a full reprocessing storm for zero visible benefit. The two most recent
bumps: v10 for #5's metadata-strip-by-default cutover, v11 for the AVIF encoder moving from
`ravif`/`rav1e` to `libavif`/AOM.
