# Agent guide: image-resizer

`CLAUDE.md` is a symlink to this file. Edit `AGENTS.md` only.

## What this is

EmgR is an imgproxy-compatible image resizing service in Rust (Axum and Tokio). It fetches a
source image and resizes it as an HMAC-signed URL says. It caches the result to a storage backend
and redirects the caller to the cached bytes. The crate is `emgr`: a service, never published to
crates.io. Start at `README.md`; the docs are in `docs/`, the arc42 in `docs/architecture/`. The decision
records are kept in the private context repository; `adr/` keeps a stub at each old path.

## How we work

This repository follows AA-SSDLC. Load the `aa-ssdlc` skill before any change. It holds the
gates, the risk tiers and the documentation rules. Install or update the skills with
`npx skills add vaam-apps/aa-ssdlc`, pinned in `skills-lock.json`.

Rules of this repository that override the skills:

- None.

## Commands

CI runs these (`.github/workflows/ci.yml`):

```sh
cargo test --no-default-features --features local_fs --all-targets   # also: s3, local_fs,otel
cargo clippy --features local_fs --all-targets -- -D warnings
python3 .github/scripts/check_env_docs.py
```

## Commits

Conventional Commits. `pr-title.yml` checks the pull request title too, and
release-please reads it to choose the next version.
