# Performance notes for the image resize pipeline

## Overview

This document describes the actual performance-relevant mechanisms in the
download -> process -> store pipeline: what bounds concurrency, what copies
memory (and what doesn't), and what the build profiles actually do. It used
to also carry a set of throughput/memory/CPU multipliers ("3-5x throughput",
"50% memory reduction", ...) that didn't trace to any measurement in this
repo, plus a `[profile.release]` block that never existed in `Cargo.toml`.
Both were removed (#31): a number nobody can reproduce is worse than no
number at all in a project whose pitch is speed. What's below is limited to
mechanisms you can read in the source and numbers you can reproduce with the
commands given.

The same discipline applies to #134, which replaced every C/C++ image codec
(`mozjpeg`, the `webp` crate/libwebp, `libavif`/AOM/dav1d) and the global
allocator (`mimalloc`) with pure-Rust equivalents. Every number in this
document that was measured against one of the old C implementations is
marked inline as `**TODO(re-measure)**` rather than carried forward or
guessed at; re-measurement is tracked separately from this documentation
pass.

## HTTP client configuration

- **Connection pooling**: `reqwest::Client` reuses connections, with a
  configurable pool size per host (`connection_pool_size`, default 50).
- **HTTP/2**: configurable (`enable_http2`); reqwest negotiates it via ALPN
  when the origin supports it. Note: `PerformanceConfig::default()` and the
  `high_throughput`/`low_latency` presets all set this `true`, but the
  plain (no `PERFORMANCE_PROFILE`) construction path actually used at
  startup - `PerformanceConfig::from(&EnvConfig)`'s fallback branch,
  `src/config/performance.rs` - defaults an unset `ENABLE_HTTP2` to
  `false`, not `true`. A deployment that never sets `ENABLE_HTTP2` and
  never sets `PERFORMANCE_PROFILE` therefore runs with HTTP/2 off, despite
  every other default in this codebase agreeing on `true`. See
  `docs/configuration/performance.md` for the same discrepancy documented
  against the full settings table.
- **Keep-alive / timeouts**: both configurable (`keep_alive_timeout`,
  `http_timeout`), applied per request via a client pinned to the
  already-validated `(host, addr)` pair (`ImageService::build_pinned_client`,
  `src/services/image/handler.rs`) - see the SSRF guard notes there for why
  the client is rebuilt per validated address rather than reused across
  hosts.

## Concurrency bounds

See [Performance: concurrency bounds and image processing](PERFORMANCE_IMAGE_PROCESSING.md).

## Memory handling

- **Downloads are read in chunks with the size cap enforced per chunk**, not
  after the whole body is buffered (#22): `download_image` streams the
  response body via `bytes_stream()` and aborts the moment the running total
  exceeds `max_image_size`, so a chunked-encoded (no `Content-Length`) or
  dishonest origin can't force an unbounded buffer. This is *not* end-to-end
  streaming decode, though - the validated chunks are still accumulated into
  one contiguous in-memory buffer before decoding starts, since the `image`
  crate decodes from a complete buffer, not incrementally from a byte
  stream.
- **No double copy between download and processing** (#31): that
  accumulation buffer is a `bytes::BytesMut`, and `download_image` returns
  it via `.freeze()` - a type conversion into `bytes::Bytes`, not a copy.
  `process_image` takes that `Bytes` and clones the handle (an atomic
  refcount bump) to move it into the blocking task, instead of the previous
  `Bytes::copy_from_slice(&vec)` that re-copied the entire image body just
  to change its container type.
- **Pre-allocated output buffers**: `estimate_output_size` sizes the output
  `Vec<u8>` up front from the format and pixel count, using `checked_mul` on
  `usize` rather than plain `u32` multiplication (#26/#36) - `u32`
  arithmetic wraps silently on overflow in release builds, `checked_mul`
  instead falls back to `usize::MAX` (an allocation that will fail loudly)
  for a request that would otherwise wrap into a tiny, wrong buffer size.
- **Explicit decode limits** (`image::Limits`, #26): width/height/alloc
  bounds derived from `max_src_resolution_mp`, set explicitly instead of
  inheriting the `image` crate's default 512MiB `max_alloc`, as defense in
  depth behind the header-only resolution check that runs before a full
  decode is attempted.

## Image processing

See [Performance: concurrency bounds and image processing](PERFORMANCE_IMAGE_PROCESSING.md).

## Build profiles

There is no `[profile.release]` override in `Cargo.toml` - `cargo build
--release` uses Cargo's own stock release profile. Two named, opt-in
profiles exist for cases that want more:

```toml
# Maximum-speed profile - what the Docker image actually builds with
# (see Dockerfile: every `cargo build` invocation there passes
# `--profile perf`).
[profile.perf]
inherits = "release"
lto = "fat"
opt-level = 3
codegen-units = 1
# Deliberately NOT panic = "abort": this service decodes attacker-supplied
# image bytes, and a panic inside a codec would take the whole process down
# with it - a trivial DoS. Unwinding keeps a future catch boundary around
# the decode stage possible. See #29.
panic = "unwind"
strip = true

# Minimum-size profile, used for the healthcheck binary.
[profile.prod]
inherits = "release"
lto = true
opt-level = "z"
codegen-units = 1
strip = true
```

Neither is the default for a plain `cargo build`/`cargo test`/`cargo bench`
- they only apply when `--profile perf`/`--profile prod` is passed
explicitly (as the Dockerfile does for the shipped binaries).

## Runtime configuration

- **Tokio runtime**: no longer built via the `#[tokio::main]` attribute
  macro (that only accepts compile-time literals, so a fixed worker count
  was baked in). `src/main.rs` now builds the runtime by hand with
  `tokio::runtime::Builder::new_multi_thread().worker_threads(n)`, where `n`
  is `TOKIO_WORKER_THREADS` if set, else `effective_cpu_count()` - the same
  cgroup-aware CPU count used to size `max_concurrent_processing`
  (`src/modules/utils/cgroup.rs`, #44), not `num_cpus::get()` directly, so a
  CPU-quota-limited container sizes the runtime for its actual quota rather
  than the host's full core count.
- **Allocator**: the platform `System` allocator (`src/main.rs`), replacing
  `mimalloc`/`libmimalloc-sys` (#134, dropped along with every other C/C++
  dependency). No throughput/latency comparison between the two has been
  run for this workload - tracked in **#144**. The benchmarks below will not
  answer it: `#[global_allocator]` was declared in the binary
  (`src/main.rs`), and criterion benches link the library target
  (`src/lib.rs`), which never had one - so they measured `System` before and
  after alike. Answering it needs a load test against the real binary, and
  the metric to watch is RSS under sustained concurrency rather than
  throughput.

## Benchmarking

Reproduce the pipeline numbers (decode + resize + optional filters +
encode, via `ImageService::process_image_blocking`, the same code path
production traffic runs - see that function's doc comment):

```bash
cargo bench --features local_fs --bench pipeline -- --sample-size 20 --measurement-time 2 --warm-up-time 1
```

Other benches cover the pipeline stages and cache-key hashing in isolation:
`cargo bench --features local_fs --bench decode|resize|encode|cache_key`.

This document does not embed a snapshot of those numbers - they move too
often (six documented, code-verified changes since this document was first
written: the `fast_image_resize` kernel swap, DCT-scaled JPEG decode, wave-2
features, the JPEG encoder cutover, full-size mozjpeg decode, and #134's
swap of every codec - JPEG, WebP, AVIF - plus the allocator to pure-Rust
implementations) for a copy pasted here to stay honest for long.
**`.bench-baseline/BASELINE.md`
is the current, single source of truth for every criterion number**,
including the full per-filter/per-format table, the observation that
upscaling runs ~8x slower than the equivalent downscale (what motivates the
upscale guard above), and a running log of measurement traps this project
has already fallen into once (stale encoder defaults, redirect-blended
end-to-end metrics, DCT-scale threshold assumptions) so the next person
re-running these benches doesn't repeat them.

**End-to-end, against imgproxy**: the criterion numbers above are
single-operation micro-benchmarks inside the Rust binary; they do not cover
routing, source fetch, storage round trips, or the redirect hop. The full
three-way comparison against imgproxy (`bench-imgproxy/`, a k6 harness) is
also tracked in `.bench-baseline/BASELINE.md`, and is summarized honestly in
the [README's Performance section](docs/architecture/10-quality-requirements.md#performance). That cold-cache
comparison ran the full processing pipeline through the old C codecs, so the
ratio it reported is void after #134: **TODO(re-measure)** (was:
~3.48x slower on p50, ~2.86x less throughput than imgproxy on a cold cache).
emgr is still expected to be measurably faster than imgproxy on a warm
cache regardless of that re-measurement - imgproxy has no result cache of
its own, so that comparison is architectural (cache hit vs. full
reprocessing), not a processing-speed win, and doesn't run through any of
the codecs #134 touched. The cold and warm numbers are the same
architectural trade-off seen from two sides, not two independent facts.

No throughput/memory/CPU-utilization multiplier is claimed anywhere in this
document that doesn't trace to a command and a number in
`.bench-baseline/BASELINE.md` or `bench-imgproxy/README.md`.
