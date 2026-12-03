# The fairness of the benchmark

Part of [README.md](README.md).

## The fixture corpus: generated, not downloaded

The task brief suggested either the Kodak True Color suite (a widely-mirrored
public-domain corpus) or deterministic generation. **This harness generates
the corpus deterministically** (`fixtures/generate.py`, fixed RNG seed
`0x1BAD_1DEA_C0FF_EE42` -- the same seed the project's own Rust-side fixtures
in `benches/fixtures.rs` use), rather than fetching Kodak images at setup
time, so that:

- the harness has zero runtime dependency on any external mirror staying
  reachable or unchanged,
- the corpus is exactly reproducible byte-for-byte on any machine that runs
  the generator, and
- it mirrors the same fixture philosophy the project already uses for its
  own Rust benchmarks, rather than introducing a second, different corpus
  strategy.

Corpus contents:

| File                | Dimensions | Content                                                                                                                                                                                                    |
| ------------------- | ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `photo_4k.jpg`      | 3840x2160  | Gradient + per-pixel noise ("photo-like"), JPEG q90                                                                                                                                                        |
| `photo_1080p.jpg`   | 1920x1080  | Same generator, JPEG q90                                                                                                                                                                                   |
| `photo_800x600.jpg` | 800x600    | Same generator, JPEG q90                                                                                                                                                                                   |
| `photo_1080p.webp`  | 1920x1080  | Same pixel content as `photo_1080p.jpg`, re-encoded WebP q90 -- exercises WebP source decode (#66; via `vaam-image-webp` as of #134, previously real libwebp via FFI), previously untested by this harness |
| `photo_1080p.avif`  | 1920x1080  | Same pixel content again, AVIF q85 -- exercises AVIF source decode (#67; via `avif-decode`/`rav1d` as of #134, previously `libavif`/dav1d), previously untested by this harness                            |
| `alpha_1024.png`    | 1024x1024  | RGBA with a fully-transparent border whose RGB channels are garbage -- exercises alpha-flattening on PNG->JPEG/WebP conversion                                                                             |
| `flat_1024.png`     | 1024x1024  | Single solid colour, compresses to ~4.5KB                                                                                                                                                                  |

Regenerating produces byte-identical files (no wall-clock or hostname
inputs) -- the corpus doesn't strictly need to be committed to get a
reproducible run, but nothing stops you from committing it either.

**Nothing here is a real photograph.** "Gradient + noise" compresses
similarly to a real photo (unlike a flat colour or a pure gradient) but is
not a substitute for genuine photographic detail (skin tones, foliage,
sky gradients, JPEG-specific artifacts from a real camera pipeline). If a
production go/no-go decision needs to hold up to scrutiny, re-run this
harness against a real photographic corpus (Kodak or otherwise) before
relying on it.

## Fairness controls -- what was actually done, and why it matters

This is the point of the exercise: a benchmark that flatters one side isn't
useful to anyone. Concretely:

1. **Identical CPU and memory limits.** `emgr`, `emgr_s3` and `imgproxy`
   *all three* get `cpus: "2"`, `memory: 1g` (the `engine_limits` YAML
   anchor in `compose.yaml`, applied to all three services from one place
   so they can't drift independently). This is the single most important
   control here -- an unequal limit invalidates everything downstream of it.
   `minio` deliberately does **not** get this treatment -- see item 7 below.

2. **Identical, explicit concurrency knobs**, not left to each engine's own
   auto-detection: `emgr`'s and `emgr_s3`'s `MAX_CONCURRENT_PROCESSING=2` /
   `TOKIO_WORKER_THREADS=2` / `CPU_THREAD_POOL_SIZE=2` match `imgproxy`'s
   `IMGPROXY_WORKERS=2` / `GOMAXPROCS=2`, and match each other exactly.
   emgr's own concurrency sizing (`src/config/performance.rs`'s
   `effective_cpu_count()`) is documented as cgroup-aware (#44), but this
   harness doesn't rely on trusting that detection to have picked up the
   `cpus: "2"` limit correctly on every host -- it pins the numbers
   explicitly on all three sides instead.

   One asymmetry is left in deliberately: `MAX_CONCURRENT_DOWNLOADS=8` for
   both emgr flavours has no imgproxy equivalent (imgproxy has one combined
   worker count, not separate download/processing pools). Since the origin
   is local and the download leg is I/O-bound, not CPU-bound, this was set
   generously high specifically so it can never become *emgr's* bottleneck
   -- i.e. in the direction that would make emgr look artificially worse,
   not better.

3. **Same local origin for all three.** No engine is measured against the
   public internet; all three fetch from the same `origin` nginx container
   serving the same on-disk files, gzip off, no compression variance.

4. **Signature checking disabled on all three** -- imgproxy via unset
   `IMGPROXY_KEY`/`IMGPROXY_SALT` (its documented "insecure mode": the
   signature segment of the URL, `insecure`, is accepted unchecked). Both
   emgr services have HMAC-signed URLs (#27), so this IS a deliberate choice
   on every side: set `ALLOW_UNSIGNED_REQUESTS=true` and use the `unsigned`
   signature segment. emgr fails closed at startup if neither a signing key
   nor that flag is set, so the harness must opt out explicitly -- it
   cannot forget to. All three engines therefore skip signature
   verification, which keeps the comparison about image processing rather
   than HMAC throughput.

5. **Same resize semantics.** The driver requests `rt:fit` from imgproxy
   and `rs:fit:{w}:{h}` from emgr -- both engines fit the source inside
   WxH, preserving aspect ratio, and produce the same output dimensions
   for a given source. This used to be `rt:fill` on the imgproxy side as a
   stopgap: emgr's `rs:{type}:...` parser accepted the resize type but
   silently discarded it and always cropped to exactly WxH regardless of
   what was asked (#59), so asking imgproxy for the honestly-requested
   `fit` made it return fewer pixels (e.g. 800x450 for a 16:9 source at
   800x600) than emgr's always-fill 800x600 -- 33% more work on emgr's
   side, and a differently-composed image, for what was supposed to be an
   identical operation. #59 fixed emgr to honour `fit`/`fill`/`force`/
   `auto` for real, so the driver now asks both engines for `fit` and gets
   an apples-to-apples comparison.

6. **No upscaling requested of any engine.** emgr currently refuses to
   upscale outright (`src/models/params.rs`'s `enlarge` field has no query
   parameter to opt in yet). The driver (`driver/k6-script.js`) filters the
   fixture x size matrix so no combination would require any engine to
   upscale, rather than letting imgproxy silently do more work than emgr is
   capable of on some fraction of requests.

7. **The MinIO asymmetry -- deliberately NOT equalized.** `minio` gets
   generous, un-equalized resource limits (`cpus: "2"`, `memory: 1g` in its
   own block, not shared via `&engine_limits`) because it exists purely to
   serve `emgr_s3` and has no equivalent helper process on the other two
   engines: `imgproxy` and `emgr` (local_fs) are each a single container
   doing all their own work, with nothing analogous to hand storage-serving
   duty off to. Giving `emgr_s3` a companion process whose CPU/memory
   consumption is never charged against `emgr_s3`'s own `engine_limits` is
   a real, structural advantage specific to that one configuration -- not
   a harness bug, but not nothing either. Keep this in mind when
   `emgr_s3` outperforms `emgr` (local_fs): part of that gap is real
   architecture (see "Three engines, one asymmetry" below) and part of it
   is this uncounted helper process. The two are not separated out by this
   harness.

## Three engines, one asymmetry: what local_fs vs. S3 actually measures

This is the reason `emgr_s3` and `minio` exist in this harness at all, not
just an incidental third data point.

`emgr` (local_fs) stores each derivative on a docker volume and points
`CDN_BASE_URL` **back at itself**: `http://emgr:3000/api/images/files`
(see `compose.yaml`'s `emgr` service). When the client follows the 301
redirect a successful resize response produces, it lands back on the exact
same emgr process that just computed the derivative -- so emgr pays the
cost of **producing** the derivative *and* the cost of **serving** its
bytes back out over HTTP, all within the container this harness is
measuring.

`emgr_s3` stores each derivative in MinIO and points `CDN_BASE_URL` **at
MinIO**: `http://minio:9000/emgr-bench` (see `compose.yaml`'s `emgr_s3`
service -- the bucket is made public by `minio_init` specifically so this
redirect resolves with no signing). When the client follows the redirect,
it lands on `minio`, a completely different container -- `emgr_s3` never
touches the response bytes once `PutObject` has completed. It pays the
cost of producing the derivative and a small S3 write, but none of the
cost of serving it back out.

That's a real architectural difference in a production deployment (S3 lets
you offload response-serving to infrastructure that scales independently
of your image-processing fleet, typically fronted by a real CDN in
production, which this harness does not add -- see the "Warm cache"
section's reasoning for why a CDN layer is deliberately out of scope
here). But it is invisible in a plain two-way emgr-vs-imgproxy comparison,
where "emgr" only ever means "emgr, paying both costs" -- and it plausibly
favours S3, especially at higher concurrency where the local_fs flavour is
contending with itself for the same worker pool that's still trying to
process new incoming requests. Whether it does, and by how much, is
exactly what running `ENGINES="emgr emgr_s3"` at a matched concurrency
level and comparing is for. See item 7 in "Fairness controls" above for
the one confound this three-way split does *not* isolate: `minio`'s own
resource cost, which is uncounted against `emgr_s3`'s budget.

## Normal bridge networking (GH #57) -- and the workaround it replaced

All three engines now sit on the same `bench` bridge network as `origin`,
`minio` and each other, each with its own container identity, reached by
service name -- `emgr` fetches source images from `origin` at
`http://origin:80`, exactly like `imgproxy` always has.

That wasn't always true. `emgr`'s SSRF source guard
(`src/services/image/source_guard.rs`) used to block every RFC1918 address
(`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) **unconditionally, with
no override** -- and a plain docker-compose bridge network address for a
sibling `origin` container is always in one of those ranges, so emgr could
not fetch from a normal same-network origin container at all
([GH #57](https://github.com/vaam-store/image-resizer/issues/57)). The
workaround this harness used before #57 landed: `network_mode:
"service:origin"` on both `emgr` and `emgr_s3` (sharing `origin`'s network
namespace entirely, reaching it over `127.0.0.1` -- loopback, not
RFC1918 -- via `ALLOW_LOOPBACK_SOURCE_ADDRESSES=true`), with neither
container able to publish its own service name or its own Docker
`HEALTHCHECK` status as a result.

#57 fixed the actual guard instead: an explicit `ALLOWED_SOURCES` match is
now authoritative for the private-range block, scoped to exactly the host
named -- see that module's doc comment for the full design rationale
(notably, why this is a named-host allowlist and not a blanket
`ALLOW_PRIVATE_SOURCE_ADDRESSES` toggle). `compose.yaml` now sets
`ALLOWED_SOURCES: http://origin:80/` on both `emgr` and `emgr_s3`, which is
all that's needed to make `origin`'s ordinary bridge-network address
(RFC1918) reachable -- no shared network namespace, no loopback, no
`ALLOW_LOOPBACK_SOURCE_ADDRESSES` involved. Loopback and link-local are
untouched by this and still blocked by default, same as ever.

**MinIO never needed either the workaround or the fix, and this was
verified rather than assumed.** The SSRF guard sits in front of exactly
one code path: the *source image fetch*
(`src/services/image/handler.rs`, which calls into
`source_guard::validate_scheme`/`is_allowed_source`/
`resolve_validated_addr` before ever issuing a `reqwest` request). The
storage layer is a completely separate code path --
`src/services/storage/s3_handler.rs`'s `MinIOStorage` talks to MinIO
exclusively through the `aws-sdk-s3` client, which never calls into
`source_guard` at all. `emgr_s3` has always reached `minio` as an ordinary
peer on the `bench` bridge network, by service name
(`http://minio:9000`).

**Consequence for numbers you read here:** every engine's source-image
fetch and (for `emgr_s3`) derivative-store traffic now traverses the same
kind of hop -- a normal container-to-container bridge hop on `bench` --
rather than two emgr flavours using a shared loopback interface while
imgproxy used a bridge hop. This removes the one network-path asymmetry
older runs of this harness had; numbers from before #57 landed were
produced under the loopback-vs-bridge split described above and are not
directly comparable on that dimension.
