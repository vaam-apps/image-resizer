# Processing options: JPEG tuning, trim, padding and presets

Part of [api-reference.md](api-reference.md).

### JPEG tuning (`jpgo:`)

```text
jpgo:{progressive}:{no_subsample}
```

- `progressive` (`true`/`false`/`1`/`0`) — encode JPEG progressively
  instead of baseline sequential.
- `no_subsample` — encode chroma at full resolution (4:4:4) instead of
  this service's default 4:2:2.

Either slot left blank keeps this deployment's configured default
(`JPEG_PROGRESSIVE`/`JPEG_NO_SUBSAMPLING`, resolved in
`encode_single_image`, `src/services/image/handler.rs:1056-1061`). imgproxy's
remaining four slots (`trellis_quant`, `overshoot_deringing`,
`optimize_scans`, `quant_table`) are **not implemented and are rejected
with `400`** if a third argument or beyond is present — there is no
equivalent knob in the `jpeg-encoder` encoder this service routes JPEG
through; it does not implement trellis quantisation at all.

### Trim (`t:`)

```text
t:{threshold}:{color}:{equal_hor}:{equal_ver}
```

Removes uniform-colour borders. Always the *first* geometry operation
applied, right after decode/autorotate and before crop/resize
(`src/services/image/handler.rs:644-653`).

- `threshold` (required) — colour-similarity tolerance, compared as the
  maximum per-channel (Chebyshev) distance from the target colour. This is
  a simpler, more predictable metric than imgproxy's own perceptual
  "smart" trim.
- `color` (optional hex, no leading `#`) — the colour to treat as
  background. Defaults to auto-detecting from the image's own top-left
  corner pixel — a deliberately simpler stand-in for imgproxy's
  multi-corner smart detection.
- `equal_hor` / `equal_ver` (optional booleans, default `false`) — when
  set, the two opposing trim amounts on that axis are clamped to their
  minimum, so only a symmetric amount is cut.

### Padding (`pd:`)

```text
pd:{top}:{right}:{bottom}:{left}
```

CSS-shorthand-style cascading fallback, reproducing imgproxy's exact
positional-with-fallback parse (`options.rs:947-993`):

- `right` falls back to `top` when omitted/empty.
- `bottom` falls back to `top` (not `right`) when omitted/empty.
- `left` falls back to `right`'s already-resolved value when omitted/empty.

So `pd:10` pads every side by 10, `pd:10:20` pads top/bottom 10 and
left/right 20, `pd:10:20:30` pads top 10, left/right 20, bottom 30 — same
as CSS's 1/2/3/4-value shorthand, even though the underlying parse is
positional, not a value-count switch. At least the `top` argument must be
present. Applied after `ex:` (extend), always enlarging the canvas via a
`background`-coloured fill.

### Presets (`pr:`) and the processing-option allowlist

```text
pr:{name}[:{name2}...]
```

`pr:` is parsed in `src/modules/url/mod.rs` (`parse_with_config`,
`mod.rs:119-159`), not in `options.rs` like every option above — it's
expanded into the option segments it names *before* `ProcessingOptions`
ever sees them, so it isn't a "code" in the same sense as `rs`/`q`/etc.

- `PRESETS` (env var; imgproxy: `IMGPROXY_PRESETS`) configures named,
  reusable option-segment lists: `thumbnail=rs:fill:300:300/q:80,default=el:1`.
  See `src/modules/url/presets.rs`.
- A preset named `default` is applied automatically ahead of every
  request's own segments, even when the request never names a preset —
  overridable by a later explicit option in the same request, since
  segments apply in order.
- A `pr:{name}` segment referencing an unknown preset returns `400`
  (`UnknownPreset`).
- Presets cannot reference other presets — rejected at config-load time.
- `ALLOWED_PROCESSING_OPTIONS` (env var; imgproxy:
  `IMGPROXY_ALLOWED_PROCESSING_OPTIONS`) is a comma-separated allowlist of
  option codes permitted **directly** in a request URL. It does **not**
  apply to options used *inside* a preset's own definition — this is what
  lets an operator hand out a restricted set of presets while forbidding
  the raw options they're built from. An option excluded by the allowlist
  returns `400` (`OptionNotAllowed`).

See [Configuration](../getting-started/configuration.md) for how to set
both env vars.
