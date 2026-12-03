# 4. Solution strategy

The choice of image engine, the one decision the rest of the service follows from. Moved from the README; the decision records are listed in [section 9](09-architecture-decisions.md).

## Image engine

- **Resize**: [`fast_image_resize`](https://docs.rs/fast_image_resize) (SIMD), not the `image` crate's own resize kernel — roughly 5x faster on a downscale (`resize_fir/downscale lanczos3`: 3.43ms vs. the `image`-crate kernel's 17ms; see [`.bench-baseline/BASELINE.md`](https://github.com/vaam-apps/image-resizer/blob/main/.bench-baseline/BASELINE.md)).
- **JPEG decode**: [`jpeg-decoder`](https://docs.rs/jpeg-decoder), with DCT-scaled decode at 1/2, 1/4, or 1/8 resolution via `Decoder::scale()` when the requested output is a ≥2x downscale, falling back to a full-size decode otherwise. Chosen specifically for `scale()` — the faster `zune-jpeg` (what the `image` crate decodes JPEG through) has no scaled-decode API at all, so using it here would silently drop that optimization. `jpeg-decoder` is in maintenance mode upstream; it's depended on for an API that isn't going to change, not for ongoing development.
- **JPEG encode**: [`jpeg-encoder`](https://docs.rs/jpeg-encoder), a pure-Rust encoder with its own AVX2 path, replacing `mozjpeg`. It carries the APIs the mozjpeg path relied on (`set_progressive`, `set_quantization_tables`, `add_app_segment` for the raw EXIF/ICC markers), but does not implement trellis quantization, so output is expected to be measurably larger than mozjpeg's at matched quality.
- **WebP encode and decode**: [`vaam-image-webp`](https://github.com/vaam-apps/vaam-image-webp), this org's fork of `image-rs/image-webp` tracking its unreleased lossy VP8 encoder, replacing the `webp` crate (libwebp). No published crate encodes lossy WebP in pure Rust — `image-webp`'s released version is lossless-only, and lossless WebP runs roughly 5-12x larger than lossy on photographic content, which would make the format useless for this service's main job. The fork is temporary by construction: once upstream cuts a release with lossy encoding, this goes back to the crates.io crate and the fork is archived.
- **AVIF encode**: [`ravif`](https://docs.rs/ravif) (wrapping `rav1e`), replacing `libavif-sys`'s AOM backend.
- **AVIF decode**: [`avif-decode`](https://docs.rs/avif-decode) (wrapping `rav1d`, the Rust port of `dav1d`), replacing `libavif-sys`'s dav1d backend. Preferred over depending on `rav1d` directly, whose public surface is still dav1d's C-shaped API — `avif-decode` offers a plain `from_avif` → `to_image` Rust interface. AVIF remains a supported *source* format as well as an output one (it used to be rejected outright before #67/#68).
- **PNG / GIF**: the `image` crate.

**emgr has no C or C++ dependencies (#134)** — every codec above is pure Rust, built by `cargo` like any other dependency and linked directly into the binary. The Docker build and CI no longer install `nasm`, `cmake`, `meson`, or `ninja-build`, and a `no-native-deps` CI job fails the build if any dependency reintroduces native code. This did *not* remove every third-party notice obligation: `jpeg-encoder` is itself licensed `(MIT OR Apache-2.0) AND IJG` — its default quantization and Huffman tables derive from the Independent JPEG Group reference implementation — so the IJG notice in [`NOTICE`](https://github.com/vaam-apps/image-resizer/blob/main/NOTICE) stays required. See `NOTICE` for the full per-codec licence table.

**HEIC is not supported** — neither as a source nor as an output format.

**Metadata (EXIF) is stripped from output by default** (`sm:` option, [GH #5](https://github.com/vaam-store/image-resizer/issues/5)) — a privacy-motivated default, not an accident of a format lacking a metadata-write path. A caller who wants EXIF preserved opts in with `sm:0`.

See [ADR 0001](https://github.com/vaam-apps/image-resizer/blob/main/adr/0001-image-engine.md) (engine choice), [ADR 0003](https://github.com/vaam-apps/image-resizer/blob/main/adr/0003-webp-measurement.md) (WebP byte-size, re-measured) for the reasoning and data behind these choices.
