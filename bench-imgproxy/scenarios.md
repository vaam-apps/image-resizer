# The benchmark scenarios, and which metric to trust

Part of [README.md](README.md).

## Which metric to trust

Each `results/*.json` report (`driver/k6-script.js`'s `handleSummary`)
exports two views of latency and throughput, and they are **not**
interchangeable:

| Metric                                       | What it measures                                                    | Comparable across engines? |
| -------------------------------------------- | ------------------------------------------------------------------- | -------------------------- |
| `http_req_duration`                          | latency of a single HTTP request                                    | **No**                     |
| `throughput_rps` (from `http_reqs.rate`)     | HTTP requests/sec                                                   | **No**                     |
| `iteration_duration`                         | wall-clock for one complete delivered image, redirect hops included | **Yes**                    |
| `images_per_second` (from `iterations.rate`) | delivered images/sec                                                | **Yes**                    |
| `http_reqs_per_iteration`                    | HTTP requests issued per delivered image                            | the tell, see below        |

The reason: `emgr` and `emgr_s3` answer a resize request with a `301`
redirect to wherever the derivative is stored, and k6 follows it, so
delivering **one** image costs emgr two HTTP requests (`http_reqs_per_iteration`
reads `2.00` for both emgr flavours). `imgproxy` streams the transformed
bytes back on the original request, so it costs `1.00`. `http_req_duration`
and the `throughput_rps` derived from `http_reqs.rate` are per-*request*
metrics, so they silently compare "the average of a near-instant 301 and a
real transform" (emgr) against "a real transform" (imgproxy) — that mixture
drags emgr's reported median down and roughly doubles emgr's apparent
`throughput_rps`, in a way that has nothing to do with which engine
processes images faster. This produced a real, previously-reported error:
emgr's cold-cache p50 read as "at parity" with imgproxy (22.87 vs 20.66 ms,
per-request) when the true per-delivered-image figure was 75.81 vs 20.76 ms
— 3.65x slower, not parity (measured under the old C codec stack, pre-#134:
**TODO(re-measure)** — the methodology lesson about which metric to
trust holds regardless of which codecs emgr links). See
`.bench-baseline/BASELINE.md`'s 2026-08-21 section for the full before/after
comparison on real data.

**Always read `iteration_duration` and `images_per_second` when comparing
engines.** `http_req_duration` and `throughput_rps` are kept in the report
for continuity with earlier runs and for tracking a single engine's own
trend over time (where the per-engine request-count ratio is constant), not
for cross-engine comparison. Check `http_reqs_per_iteration` first whenever
you're unsure which metrics in a given report are safe to compare — `1.00`
means per-request and per-image are the same thing for that engine, `2.00`
means they are not.

## Scenarios

Run via `driver/run.sh`, which sweeps `ENGINES x SCENARIOS x CONCURRENCIES`.
Each `k6` invocation covers every valid (fixture, size, format) combination
(rotated round-robin across iterations), and reports p50/p90/p99/p99.9,
throughput, and separate counts for 2xx / non-2xx / timeout / connection
error (`driver/k6-script.js`'s `outcome_*` counters).

### Cold cache

Every request carries a unique `?variant=<vu>-<iter>-<timestamp>` query
string appended to the *source* URL. Both engines fold the full source URL
into their cache key, so this forces a genuine cache miss on every request
without changing the actual image bytes served (nginx ignores query
strings for static files) or the requested transform -- decode/resize/encode
cost is identical to what the warm scenario pays, only the cache lookup
differs. **This is the real processing-cost comparison** -- where imgproxy
(libvips) and emgr (pure-Rust `image` crate) actually differ -- and the one
to trust most.

### Warm cache

Every request is bit-for-bit identical (fixed `variant=fixed`). **This is
deliberately not an apples-to-apples comparison across the three engines,**
and is reported as its own scenario specifically so it isn't mistaken for
one:

- `emgr` and `emgr_s3` both store each derivative and 301-redirect to it.
  On a cache hit either can skip decode/resize/encode entirely -- but
  `emgr` redirects the client back to itself (see "Three engines, one
  asymmetry" above), while `emgr_s3` redirects to `minio`. The driver
  follows the redirect (k6's default behavior), so the reported latency
  covers the full round trip a real client would experience, and that
  round trip's *destination* differs between the two emgr flavours even
  though both call it a cache hit.
- `imgproxy` has **no built-in result cache**. Every single request is
  fully reprocessed from scratch, warm or not -- imgproxy's documented
  deployment pattern is to put a CDN or reverse-proxy cache in front of it,
  which this harness deliberately does not add (adding one would make the
  comparison "emgr vs. imgproxy+CDN", a different and also-useful question,
  but not this one).

So "warm cache" numbers show each engine's real, distinct production
architecture -- redirect-to-self vs. redirect-to-object-store vs.
reprocess-every-time -- not three implementations of the same operation.
Expect both emgr flavours to look dramatically better than imgproxy here
**by design**, not because their image processing is faster; and expect
`emgr_s3` to look better than `emgr` (local_fs) for the same
"who serves the response bytes" reason covered in "Three engines, one
asymmetry."

### Concurrency sweep

`CONCURRENCIES` (default `"1 10"`, widen to `"1 10 50 100"` for a real run)
-- each level runs as its own `k6` invocation with `constant-vus` at that
VU count, so results are directly comparable level-to-level without a
ramp-up period muddying the numbers.

### Format / resolution mix

Every valid combination of the 7 corpus fixtures, 3 target sizes
(`300x300`, `640x480`, `1200x800` by default), and 4 output formats
(`jpg`, `png`, `webp`, `avif` by default -- `avif` added so the harness
exercises AVIF encode (#68; via `ravif`/`rav1e` as of #134, previously
`libavif`/AOM) in addition to the source-side WebP/AVIF decode the two new
`photo_1080p.webp`/`photo_1080p.avif` fixtures above add; override with
`FORMATS=jpg,png,webp` to reproduce a pre-AVIF run) is exercised within a
single run, rotated round-robin across iterations -- see `COMBOS` in
`driver/k6-script.js`.

### Output size at comparable quality

`driver/k6-script.js` records `Content-Length` per (fixture, size, format)
combination as a tagged `response_bytes` Trend metric, reported alongside
latency in every scenario's JSON report -- no separate run needed.

**This is where quality-comparability breaks down, and it matters:**

- **emgr has no exposed quality parameter at all.** `src/models/params.rs`'s
  `ResizeQuery` has no `quality` field; JPEG output is hardcoded at quality
  75 (`image` crate's `JpegEncoder::new()` default, documented in
  `adr/0001-image-engine.md`). The driver cannot ask emgr for a specific
  quality because emgr doesn't accept one.
- `imgproxy` defaults to a different quality level per format when `q:` is
  omitted (this harness does not set `q:` explicitly, to match "ask each
  engine for its own default output," which is arguably the more honest
  comparison for a tool that doesn't expose the knob on one side -- but it
  does mean the two are not guaranteed to be encoding at the same visual
  quality target).
- **WebP: fixed since this section was first written, then the implementation
  changed again by #134.** `adr/0001` measured emgr's WebP as lossless-only
  (~4.8x the equivalent JPEG). That was fixed when emgr started encoding
  lossy WebP through real libwebp (the `webp` crate), the same underlying
  encoder imgproxy uses, making the WebP column a fair comparison. As of
  #134, WebP encode goes through `vaam-image-webp` instead (this org's fork
  of `image-rs/image-webp`, pure Rust, tracking its unreleased lossy VP8
  encoder) -- still lossy, so the comparison stays fair in kind, but
  whether it matches real libwebp's output size closely enough to keep the
  numbers below is unmeasured: **TODO(re-measure)**. Note `adr/0001`'s
  numbers came from a synthetic noise fixture at unmatched quality and
  should not be trusted regardless -- `adr/0003-webp-measurement.md`
  re-measured properly against the Kodak corpus with DSSIM-matched quality
  and found (real-libwebp) WebP ~14-16% smaller than JPEG; that figure
  describes the libwebp implementation this section just described as
  replaced, and has not been re-run against `vaam-image-webp`:
  **TODO(re-measure)**. `adr/0001`'s AVIF figures have the same
  methodological flaw, were never re-measured against the `libavif`/AOM
  encoder `adr/0005` later shipped, and are further still from today's
  `ravif`/`rav1e` implementation (#134).

Read the byte-size numbers as "what each engine produces by default today,"
not "what each engine produces at an equivalent quality target" -- those
are different questions, and only the first one is answerable right now
given emgr's current API surface.

## Known, deliberate omission: shrink-on-load

`imgproxy` (via libvips) supports shrink-on-load: a scaled JPEG/WebP decode
that skips fully decoding pixels the resize step would immediately throw
away. `emgr`'s fallback JPEG decode path -- `image`'s own `zune-jpeg` --
has no equivalent: `adr/0001-image-engine.md` verified directly against
`zune-jpeg`'s source that there is no public API for a DCT-domain scaled
decode. (This is distinct from `emgr`'s primary JPEG decode path, which
does DCT-scale via `jpeg-decoder`'s `Decoder::scale()` as of #134 --
`mozjpeg` provided the same capability before it -- chosen specifically
for that API; see [Image engine](../docs/architecture/04-solution-strategy.md#image-engine). `zune-jpeg`
is reached only as a fallback on a primary-decoder failure.) Neither path
has a scaled-decode option for WebP or AVIF. The project's own criterion
baseline (`.bench-baseline/BASELINE.md`) shows decode already a
substantial share of the pipeline at 1920x1080 (was: 6.78ms JPEG decode
vs. 17.39ms for a full lanczos3 downscale, measured via `mozjpeg` --
decode is not a rounding error next to resize cost; not re-measured
against `jpeg-decoder`: **TODO(re-measure)**).

**If imgproxy wins the cold-cache scenario by a wide margin on the large
downscale combinations (4K/1080p source -> 300x300 or 640x480 output), this
is very likely why**, not evidence of a generally faster engine across the
board. Compare the 800x600-source rows (where there's little room for
shrink-on-load to matter) against the 4K-source rows specifically before
drawing a conclusion either way.
