# imgproxy vs. emgr (local_fs) vs. emgr (S3): three-way benchmark harness

A docker-compose harness that runs **three** engines side by side --
`imgproxy`, `emgr` on the local-filesystem storage backend, and `emgr` on an
S3-compatible (MinIO) storage backend -- against the same local image
corpus, driven by the same load generator, so their raw processing
performance *and* their storage-backend architecture can be compared
directly.

**Read the "What this does and does not prove" section before trusting any
number this produces.** Several of the differences it measures are real
architectural differences between the engines, not bugs in the harness --
they're called out explicitly below instead of being averaged away. In
particular, read "Three engines, one asymmetry" before drawing any
conclusion from the local_fs-vs-S3 comparison specifically -- that
comparison is the actual point of the three-way split, not an afterthought.

## Quick start

```bash
cd bench-imgproxy

# 1. Generate the deterministic fixture corpus (one-time, needs Python +
#    Pillow + numpy -- see fixtures/generate.py). Already generated in this
#    checkout; re-run only if you want to regenerate it.
python3 -m venv .venv && source .venv/bin/activate
pip install pillow numpy
python3 fixtures/generate.py
deactivate

# 2. Run the full harness: builds emgr (both flavours), pulls the pinned
#    imgproxy/nginx/minio/k6 images, brings the stack up, waits for every
#    engine to be healthy, and runs the default (short) scenario sweep
#    across all three engines.
./driver/run.sh

# 3. Look at the results.
ls results/*.json

# 4. Tear down.
docker compose down -v
```

Widen the sweep for a real measurement pass (the default is intentionally
short, to validate the harness quickly):

```bash
ENGINES="imgproxy emgr emgr_s3" SCENARIOS="cold warm" \
  CONCURRENCIES="1 10 50 100" DURATION=30s ./driver/run.sh
```

## What's in this directory

| Path                   | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `compose.yaml`         | The stack: `origin` (nginx, serves the fixture corpus), `emgr` (local_fs backend, built from the repo's own `Dockerfile`, `fs_deploy` target), `emgr_s3` (S3/MinIO backend, same `Dockerfile`, `s3_deploy` target), `minio` + `minio_init` (S3-compatible object store `emgr_s3` writes to, plus a one-shot bucket-creation/public-ACL container), `imgproxy` (pinned `darthsim/imgproxy:v4.0.13`), `driver` (pinned `grafana/k6:2.2.0`, run on demand) |
| `origin/nginx.conf`    | Static file server for the corpus, gzip off, no caching headers, ignores query strings                                                                                                                                                                                                                                                                                                                                                                  |
| `fixtures/generate.py` | Deterministic fixture corpus generator (see below)                                                                                                                                                                                                                                                                                                                                                                                                      |
| `fixtures/corpus/`     | The generated images nginx serves                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `driver/k6-script.js`  | The load test script: URL builders per engine, scenario logic, metrics                                                                                                                                                                                                                                                                                                                                                                                  |
| `driver/run.sh`        | Orchestrates bring-up, healthchecks, and the scenario sweep                                                                                                                                                                                                                                                                                                                                                                                             |
| `results/`             | JSON reports + full k6 logs land here, one file per (engine, scenario, concurrency)                                                                                                                                                                                                                                                                                                                                                                     |

## The fixture corpus: generated, not downloaded

See [The fairness of the benchmark](fairness.md).

## The URL API this targets, and why

emgr's signed-URL rewrite (`adr/0002-url-api-shape.md` at the repo root,
issue #53/#27) has landed. Both `emgr` and `emgr_s3` speak the same
imgproxy-style signed-path grammar -- the storage backend changes where the
redirect *points*, never the request URL shape:

```http
GET /{signature}/{processing_options}/{base64url source}.{extension}
-> 301 Location: <CDN_BASE_URL>/<key>
```

`{signature}` is the literal `unsigned` in this harness
(`ALLOW_UNSIGNED_REQUESTS=true` set on both emgr services in
`compose.yaml` -- emgr fails closed at startup without either a signing key
or that flag, so this opt-out is mandatory, not incidental), mirroring
imgproxy's own `insecure` signature segment. `{processing_options}` is
`rs:fit:{w}:{h}/el:0` (fit within WxH, preserve aspect ratio, forbid
upscaling). `{base64url source}` is the unpadded base64url encoding of the
full source image URL, chosen over emgr's `plain/` source form because the
source URL contains slashes and a base64url segment never does. Both
builders live in `driver/k6-script.js`'s `urlBuilders` map (`emgr` and
`emgr_s3`, byte-identical bodies -- see that file's comment on why they
still need separate entries despite the identical grammar: each closes
over a different `ENGINE_BASE_URL`).

(`openapi.yaml` has since been deleted along with the OpenAPI codegen,
#53.)

## Fairness controls -- what was actually done, and why it matters

See [The fairness of the benchmark](fairness.md).

## Three engines, one asymmetry: what local_fs vs. S3 actually measures

See [The fairness of the benchmark](fairness.md).

## Normal bridge networking (GH #57) -- and the workaround it replaced

See [The fairness of the benchmark](fairness.md).

## Which metric to trust

See [The benchmark scenarios, and which metric to trust](scenarios.md).

## Scenarios

See [The benchmark scenarios, and which metric to trust](scenarios.md).

## Known, deliberate omission: shrink-on-load

See [The benchmark scenarios, and which metric to trust](scenarios.md).

## Running from a clean checkout

The harness itself only requires Docker and `docker compose` (v2). No
network access is needed at benchmark time -- images are pinned to specific
tags/digests below and pulled once; the fixture corpus is either already
generated on disk or regenerated locally from `fixtures/generate.py`
(needs Python + Pillow + numpy, only for that one-time step).

Pinned versions (not `latest`, matching the root `Dockerfile`'s own pinning
convention):

- `darthsim/imgproxy:v4.0.13` (digest-pinned in `compose.yaml`)
- `nginx:1.27-alpine` (digest-pinned)
- `minio/minio:RELEASE.2024-11-07T00-52-20Z` (digest-pinned)
- `minio/mc:RELEASE.2024-11-05T11-29-45Z` (digest-pinned, one-shot bucket
  creation/public-ACL only)
- `grafana/k6:2.2.0` (digest-pinned)
- `busybox:1.36` (digest-pinned, one-shot volume permissions fixup only)
- `emgr`/`emgr_s3`: both built from the repo root's own `Dockerfile`,
  `fs_deploy`/`s3_deploy` targets respectively (neither has OTel
  instrumentation, so none of the three engines pays a tracing tax the
  others don't)

## Status of this harness as delivered

**All three engines -- `imgproxy`, `emgr` (local_fs), and `emgr_s3` -- are
validated end-to-end with real numbers below.** `emgr_s3` was blocked for a
time by a pre-existing bug outside this harness's scope; that bug is now
fixed -- see "Resolved: `emgr_s3` GLIBC_2.38 startup crash" below for the
root cause and the fix, and `.bench-baseline/BASELINE.md`'s 2026-08-21
section for the s3 numbers this unblocked.

### Validated: imgproxy vs. emgr (local_fs), cold cache, concurrency 2

**TODO(re-measure).** This run predates #134: it measured emgr built
against the old C codec stack (`mozjpeg`, the `webp` crate/libwebp,
`libavif`/AOM/dav1d). Every number in the table and the analysis below
describes that implementation, not the current pure-Rust one
(`jpeg-decoder`/`jpeg-encoder`, `vaam-image-webp`, `ravif`/`avif-decode`).
Kept here as the historical record of the last validated run, not as a
current comparison.

Real `k6` run, `SCENARIO=cold`, `VUS=2`, `DURATION=20s`, both against the
same `origin` corpus, both with zero non-2xx/timeout/connection errors
(`results/imgproxy-cold-vus2.json`, `results/emgr-cold-vus2.json`):

| Metric                         | imgproxy    | emgr (local_fs) |
| ------------------------------ | ----------: | --------------: |
| Requests (2xx)                 | 1001        | 337             |
| Non-2xx / timeout / conn error | 0 / 0 / 0   | 0 / 0 / 0       |
| Throughput                     | 50.01 req/s | 33.59 req/s     |
| p50 (med)                      | 24.75 ms    | 24.03 ms        |
| p90                            | 83.14 ms    | 181.76 ms       |
| p99                            | 176.34 ms   | 284.60 ms       |
| p99.9                          | 187.74 ms   | 554.05 ms       |
| max                            | 199.44 ms   | 560.26 ms       |
| avg response size              | 152,091 B   | 232,918 B       |

At this (deliberately low, `MAX_CONCURRENT_PROCESSING=2`) concurrency
level, imgproxy sustained roughly 1.5x emgr's throughput and had a visibly
tighter tail (p99.9/p50 ratio ~7.6x for imgproxy vs. ~23x for emgr) —
**under the old C codec stack; TODO(re-measure)**. Two
confounds worth naming before reading more into this than that: (1) emgr's
average response is ~53% larger than imgproxy's for the same request mix
-- see "Output size at comparable quality" above, the two are not
guaranteed to be encoding at matched quality, so part of emgr's tail cost
may be encoding larger payloads, not being slower per byte; (2) this is
`local_fs` emgr specifically, which (per "Three engines, one asymmetry"
above) pays for serving its own response bytes on top of producing them --
this is *not yet* the number that isolates image-processing speed from
storage-serving cost. That isolation is exactly what the `emgr_s3` leg
below was meant to provide.

### Resolved: `emgr_s3` GLIBC_2.38 startup crash

`compose.yaml`, `driver/run.sh` and `driver/k6-script.js` were fully wired
for the three-way comparison from the start (`docker compose config`
validates cleanly, `origin`/`minio`/`minio_init`/`imgproxy`/`emgr` all
reached `healthy` and the bucket was created and made public correctly),
but for a time `emgr_s3` built successfully and then **crashed on
startup**:

```text
/app/emgr: /lib/aarch64-linux-gnu/libc.so.6: version `GLIBC_2.38' not found (required by /app/emgr)
```

This was a **pre-existing bug in the repo root `Dockerfile`**, not
something introduced by this harness, and not something this harness's
`bench-imgproxy/` scope could fix on its own (the fix belonged in
`Dockerfile`). Root cause, confirmed by diffing the two binaries with
`objdump -T`:

- The `builder` stage (`FROM rust@sha256:...`) was Debian 13 "trixie"
  (glibc 2.41). `base_deploy` (`FROM gcr.io/distroless/cc-debian12@sha256:...`)
  is Debian 12 "bookworm" (glibc ~2.36) -- a **major Debian version
  mismatch between the compile stage and the runtime stage**.
- Only the `s3`-feature binary referenced `GLIBC_2.38` symbols
  (`__isoc23_sscanf`, `__isoc23_strtol` -- ISO C23 `sscanf`/`strtol`
  variants that Debian 13's newer glibc headers alias to by default). The
  `local_fs`-feature binary (`emgr`) referenced no symbol newer than
  `GLIBC_2.34`. This pointed at the `s3` feature's native C dependency
  chain (almost certainly `aws-lc-sys`, the only C code the `s3` feature
  compiles) picking up the builder's newer glibc headers at compile time,
  in a way `local_fs`'s pure-Rust dependency tree never does.
- `base_deploy`'s glibc (Debian 12) predates `GLIBC_2.38` entirely, so the
  binary failed to even start, regardless of runtime configuration -- not
  fixable from `compose.yaml` (no env var, build arg, or Cargo feature flag
  changes which glibc headers the builder's C toolchain links against).

**The fix:** the `builder` stage in `Dockerfile` was pinned to a
Debian-12-based ("bookworm") Rust image, so it now matches `base_deploy`'s
Debian 12 distroless runtime instead of drifting ahead of it on Debian 13.
That removes the version mismatch at its source -- both stages now link
against and ship the same glibc generation -- while leaving `local_fs`
behavior unchanged (it never depended on the newer glibc symbols in the
first place).

`emgr_s3` now builds and runs correctly with no changes needed on this
harness's side -- `compose.yaml`, `driver/run.sh`'s healthcheck loop
(`emgr:18081`, `emgr_s3:18087`), and `driver/k6-script.js`'s
`urlBuilders.emgr_s3` were already in place and are now validated
end-to-end: `emgr_s3` builds, starts, becomes healthy, and served every
request in the measurement runs recorded in `.bench-baseline/BASELINE.md`'s
2026-08-21 section (both cold and warm cache, zero non-2xx/timeout/
connection errors).
