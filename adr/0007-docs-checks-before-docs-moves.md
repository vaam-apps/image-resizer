# ADR 0007: Check the docs in CI now, move them later

- Status: **Proposed**
- Date: 2026-11-29

Decided 2026-11-29: add the docs checks (agent-guide budget, prose check on changed pages) to CI now. Do not move or split any page until `vaam-apps/emgr-skills` can follow the move.

## Why not move pages now

`vaam-apps/emgr-skills` claims this repository's paths in its `coverage.json` and its skills quote the README. Its `verify-coverage` gate fails on a new page under `docs/` or `adr/` that no skill claims, and on a claimed path that no longer exists.

| Option                                     | Effect on `emgr-skills`                               |
| ------------------------------------------ | ----------------------------------------------------- |
| Split the README and `docs/` by mode now   | Claimed paths and quoted README claims go stale       |
| Checks only, no moves (chosen)             | None, except this ADR is itself an unclaimed new page |
| Move pages and update `emgr-skills` first  | Two pull requests in two repositories, in order       |

## Deferred pages

| Page                                  | Words | Reason                                        |
| ------------------------------------- | ----- | --------------------------------------------- |
| `README.md`                           | 2,499 | Mixed; claimed and quoted by `emgr-skills`    |
| `.bench-baseline/BASELINE.md`         | 6,633 | Measured record; claimed by `emgr-skills`     |
| `docs/user-guide/api-reference.md`    | 4,101 | Reference; claimed by `emgr-skills`              |
| `PERFORMANCE_OPTIMIZATIONS.md`        | 3,343 | Claimed by `emgr-skills`                      |
| `bench-imgproxy/README.md`            | 4,839 | Claimed by `emgr-skills`                      |

## Confirmation

`tools/check-docs.sh`, run by the `checks` job of `.github/workflows/docs.yml`.
