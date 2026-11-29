---
name: aa-guardrails
description: How AA-SSDLC builds and protects the guardrails of a change, meaning its tests, lint, type checks, SAST, dependency and secret checks and docs checks. They go in a separate pull request, are shown failing first, sit under code owners, and are never weakened by the code they guard. Load when you write or change a test or a CI check, add a dependency, or are tempted to skip, disable or loosen a check.
license: Apache-2.0
---

# Guardrails

Guardrails are the checks that decide whether a change is finished. They come from the KPIs
and the threat note, and you write them before the code they judge.

## The order

1. Write the checks in a **guardrail pull request**, separate from the implementation.
2. Run them against the current code and show that the new ones fail. A check that passes
   before the change proves nothing.
3. A human reviews and merges the guardrail pull request.
4. Build. The implementation pull request passes every check and changes none.

A low-tier change may put its guardrails and its implementation in one pull request.

## What a guardrail can be

| Kind | Checks | Examples |
|---|---|---|
| Tests | Behaviour named in the intent and the KPIs | Acceptance, unit and property tests |
| Static | Format, lint, types | The linter and type checker of the repository |
| SAST | Insecure patterns | CodeQL, Semgrep, or what the repository runs |
| Dependencies | Known vulnerabilities, licences, the lockfile | The audit tool of the ecosystem |
| Secrets | Credentials in the diff | A secret scanner |
| Docs | Plain language, the context budget, links | `aa-plain-language`, `aa-context-budget` |

Run every check through one script per CI job, so the same command runs locally and in CI.

## Protect them

- Put tests, CI configuration, and the lint and SAST configuration under CODEOWNERS.
- Make the checks required in branch protection.
- Treat a change to a guardrail as high tier.

## Rules in an implementation pull request

Never do any of these to make a check pass:

- delete, skip or mark as expected-to-fail a test;
- lower a threshold, a coverage floor or a budget;
- add a lint suppression without a reason line that a human reviews;
- change the expected value of a test to match new output.

If a guardrail is wrong, stop. Open a guardrail pull request that says why, and wait for it.

## Tests that test

- Assert behaviour that a user or a caller sees, not the implementation.
- One reason to fail per test.
- Use mutation testing where the ecosystem has a tool, and record the score as a KPI.

## A new dependency

Before you add a package, check and record in the change record:

1. It exists in the registry under that exact name.
2. Its age, its maintainers and its download count, so that a new or unknown package stands out.
3. Its licence is one the repository allows.
4. The lockfile pins it.

A package that fails a check needs a human decision.
