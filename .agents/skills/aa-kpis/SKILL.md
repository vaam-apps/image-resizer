---
name: aa-kpis
description: How to write the KPIs of a change in AA-SSDLC, both business goals and quality goals, each with a measure, a baseline, a target, a counter-measure, a source and a human owner. Load when you fill the KPI slot of a change record, propose a target, turn a quality KPI into a check, or read KPIs back after a release.
license: Apache-2.0
---

# KPIs

A KPI says how you will know the change worked. The agent proposes KPIs. A human approves
every target.

## Two kinds

| Kind | Example | Read by | When |
|---|---|---|---|
| Business | Share of sign-ups that finish onboarding | A person, from production data | After the release |
| Quality | p95 latency of `GET /orders` under 200 ms | A check in CI | On every pull request |

A quality KPI becomes a guardrail (`aa-guardrails`). An agent cannot validate a business KPI
in CI. Name the person who reads it and when.

## Rules

1. **Measurable.** A number, a unit, and a source that a machine or a named person reads.
2. **A baseline.** Give today's value. If nobody knows it, write `unknown: measure first`,
   and make measuring the first task.
3. **A counter-measure.** Pair each target with what must not get worse, because a measured
   target invites gaming. Faster checkout pairs with an unchanged error rate. Test coverage
   pairs with a mutation score.
4. **An owner.** A person, not a team and not an agent.
5. **Five or fewer per change.** A change that needs more is several changes.
6. **No target without approval.** An agent may suggest a value, marked `proposed`.

## Quality KPIs to start from

| Goal | Measure | Typical source |
|---|---|---|
| Correct | The acceptance tests from the intent pass | The test suite |
| Tests that test | Mutation score at or above the baseline | cargo-mutants, Stryker, mutmut |
| Secure | No new high or critical finding; no secret in the diff | SAST and secret scanning |
| Dependencies | No known vulnerability; every new package checked | The audit tool of the ecosystem |
| Fast enough | Latency or build time within a stated budget | A benchmark or a load test |
| Accessible | No axe violation on the changed screens | axe in the end-to-end tests |
| Readable docs | prose-check and context-budget pass | `aa-plain-language`, `aa-context-budget` |

## After the release

The owner reads each business KPI at the stated time and records the value in the change
record. When the result calls for more work, the value goes into a new intent.
