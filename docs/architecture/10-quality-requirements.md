# 10. Quality requirements

The measured performance of the service, against imgproxy. Moved from the README.

## Performance

**Cold cache** (per delivered image, imgproxy v4.0.13, three-way `bench-imgproxy/` harness — see [`.bench-baseline/BASELINE.md`](https://github.com/vaam-apps/image-resizer/blob/main/.bench-baseline/BASELINE.md) for every run, backend, and `FORMATS` configuration this is drawn from):

**TODO(re-measure)** (was: "emgr is roughly 3.48x slower on p50 and delivers roughly 2.86x less throughput than imgproxy on a cold cache," with the gap reported as consistently 3x-4x on p50 / ~2.6x-2.9x on throughput across every measured configuration). That comparison ran the full processing pipeline through the old C codecs (`mozjpeg`, libwebp, `libavif`/AOM/dav1d); with all of them replaced by pure-Rust equivalents (#134), the ratio needs re-measuring before it can be quoted again. This project does not claim parity with imgproxy on raw processing speed, and this README will not pretend otherwise — but until the numbers above are re-run, no specific ratio is asserted either.

**Warm cache** (repeat request for an already-processed image): **emgr ~0.39 ms vs. imgproxy ~21 ms.**

**This is not a processing-speed win — it's a different architecture, and the warm number must never be read as one.** imgproxy has no result cache at all and reprocesses every request from scratch; a production imgproxy deployment normally sits behind a CDN to absorb repeat requests. emgr instead redirects a repeat request straight to its own storage-backed cache before the pipeline ever runs. The cold cost and the warm win are **the same trade-off** seen from two sides: emgr's request path is process → write to storage → `301` → client re-fetches from storage, which is exactly why a cache miss costs an extra round trip (cold) and why a cache hit is nearly free (warm). You cannot remove one without losing the other. Which number matters more depends on your cache-hit rate in production — a number these benchmarks don't measure for you.

Micro-benchmarks (single-operation, criterion, darwin/arm64, synthetic fixture — see [Testing](../development/testing.md#two-fixture-kinds-synthetic-and-photo) for why real photographs measure differently, often faster, for the same operation):

| Operation                                                  | Time                                                                                                                                                             |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------: |
| JPEG decode, 1920x1080                                     | 15.28 ms (`jpeg-decoder`; was 7.23 ms via `mozjpeg` — **2.11x slower**)                                                                                          |
| JPEG encode (baseline)                                     | 2.83 ms (`jpeg-encoder`; was 0.92 ms via `mozjpeg` — **3.09x slower**)                                                                                           |
| JPEG encode (progressive)                                  | 2.84 ms (`jpeg-encoder`; was 24.76 ms via `mozjpeg`'s `JCP_MAX_COMPRESSION` — **faster, but doing less work and shipping a 1.3–2.0x larger file**, see ADR 0006) |
| PNG encode (production path: `CompressionType::Best`)      | 98.93 ms                                                                                                                                                         |
| WebP encode                                                | 107.40 ms (was 20.30 ms via libwebp — **5.29x slower**). Deliberate: the same encoder work cut WebP output size ~46%. See ADR 0006.                              |
| WebP decode, 1920x1080                                     | 45.51 ms — **not comparable to the old 32.82 ms**: this bench decodes fixtures made by the encoder under test, and that encoder changed. See ADR 0006.           |
| AVIF encode (`DEFAULT_AVIF_SPEED = 6`)                     | 93.61 ms (`ravif`/`rav1e`, no assembly; was 62.69 ms via `libavif`/AOM — **1.49x slower** at fixed quality, but *faster* at matched quality, see ADR 0006)       |
| AVIF decode, 1920x1080                                     | 17.81 ms — **not comparable to the old 54.35 ms**: fixtures moved from AOM 4:2:0 to ravif 4:4:4, so the two runs decode different bitstreams. See ADR 0006.      |
| Resize, downscale, Lanczos3 (`fast_image_resize`)          | 3.43 ms                                                                                                                                                          |
| Resize, downscale, Triangle→Bilinear (`fast_image_resize`) | 1.15 ms                                                                                                                                                          |
| Full pipeline, photo → thumbnail JPEG                      | 8.32 ms (was 6.06 ms — **1.37x slower**)                                                                                                                         |
| Full pipeline, 4K photo → large downscale                  | 28.93 ms (was 19.14 ms — **1.51x slower**)                                                                                                                       |
| Full pipeline, alpha resize → WebP                         | 19.80 ms (was 5.30 ms — **3.73x slower**, the WebP encoder trade above)                                                                                          |

**Speed is only half of it — and output size is the half that matters more**, because a
cached service pays encode time once per image but ships the bytes on every delivery. At
DSSIM-matched quality across all 24 Kodak photographs, relative to the C codecs:

| Format                       | ≤ 0.0150 | ≤ 0.0080 | ≤ 0.0035 |
| ---------------------------- | -------- | -------- | -------- |
| JPEG (default)               | 0.995x   | 1.000x   | 1.000x   |
| JPEG progressive (`jpgo:1:`) | 2.014x   | 1.658x   | 1.317x   |
| WebP                         | 1.208x   | 1.174x   | 1.200x   |
| AVIF                         | 1.158x   | 1.101x   | 1.040x   |

Default JPEG is **smaller than mozjpeg's**, by 4–17%. Production used mozjpeg's
`JCP_FASTEST` profile, which has no trellis quantisation, so there was none to lose — and
two lines of encoder configuration (optimized Huffman tables, and 2 progressive scans
instead of 4) took it past parity. Entropy coding only, so the decoded pixels are
unchanged.

**What to serve.** Within the pure-Rust stack, relative to JPEG at matched quality:

|                  | low quality | mid        | high quality |
| ---------------- | ----------- | ---------- | ------------ |
| AVIF             | **0.567x**  | **0.700x** | **0.787x**   |
| WebP             | 0.798x      | 0.951x     | 1.072x       |
| JPEG progressive | 1.382x      | 1.278x     | 1.177x       |

AVIF wins decisively at every level, on both DSSIM and SSIMULACRA2. WebP is worth serving
to clients that accept it but not AVIF below the top quality band — though DSSIM flatters
WebP by ~2.2 SSIMULACRA2 points there, so treat its advantage as nearer 15% than 20%
([ADR 0006](https://github.com/vaam-apps/image-resizer/blob/main/adr/0006-pure-rust-codecs.md) has the detail). Progressive JPEG is no longer a
size win at all — mozjpeg's trellis was doing that work — so its remaining argument is
progressive *rendering*.

Full method, the like-for-like decode comparison, and the accepted regressions are in
[ADR 0006](https://github.com/vaam-apps/image-resizer/blob/main/adr/0006-pure-rust-codecs.md). Reproduce with
`cargo run --release --example codec_report -- encode <corpus-dir> <out-dir>`.

PNG's number above is the one that used to read as 1.71 ms in this table — that measured the `image` crate's default `CompressionType::Fast`, which production never uses; `encode_single_image` builds an explicit `CompressionType::Best` encoder, ~56x more expensive on this fixture. See `.bench-baseline/BASELINE.md`'s "PNG encode correction" section for the full story.

Full methodology, every measured number, and the traps that produced misleading intermediate readings along the way (encoder-profile defaults, redirect-blended metrics, DCT-scale thresholds, the PNG compression-level trap above) are in [`.bench-baseline/BASELINE.md`](https://github.com/vaam-apps/image-resizer/blob/main/.bench-baseline/BASELINE.md), the mechanism-level writeup in [`PERFORMANCE_OPTIMIZATIONS.md`](https://github.com/vaam-apps/image-resizer/blob/main/PERFORMANCE_OPTIMIZATIONS.md), the tunable knobs in [`docs/configuration/performance.md`](../configuration/performance.md), and the end-to-end harness itself in [`bench-imgproxy/README.md`](https://github.com/vaam-apps/image-resizer/blob/main/bench-imgproxy/README.md).
