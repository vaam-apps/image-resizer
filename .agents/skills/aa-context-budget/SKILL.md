---
name: aa-context-budget
description: The budget for AGENTS.md, CLAUDE.md and other files an agent loads on every turn, and for skills. It sets what belongs in them, which is minimal requirements and pointers, and what moves out, such as layouts, status, evidence, run ids and dates. Includes a word-count script for CI. Load before you write or edit AGENTS.md or CLAUDE.md, write a skill, or when an agent guide has grown long.
license: Apache-2.0
---

# Context budget

Every word in AGENTS.md or CLAUDE.md is read on every turn, and agents follow every
instruction they find. Keep these files short.

Evidence: a 2026 study measured repository context files across coding agents. LLM-generated
files lowered task success and raised cost by more than 20%. Files written by developers
helped slightly. Its advice: state only minimal requirements, such as tooling specific to the
repository. Source: Gloaguen et al., [arXiv 2602.11988](https://arxiv.org/abs/2602.11988),
*verified 2026-11-29*.

## The budget

| File | Budget |
|---|---|
| AGENTS.md (CLAUDE.md is a symlink to it) | 400 words |
| A skill's `description` | One or two sentences of what and when, 1024 characters at most |
| A skill's `SKILL.md` | 150 lines; the rest goes in `references/`, loaded on demand |

## What AGENTS.md holds

1. What the repository is, in one paragraph.
2. The commands that differ from the defaults of its tools: build, test, the checks CI runs.
3. Rules that are not negotiable and that a tool does not already enforce.
4. Pointers: the skills to load, the docs index.

## What moves out

| Content | Goes to |
|---|---|
| A layout table that grows with every feature | A reference page, `docs/reference/layout.md` |
| Status, what is built and what is not | A reference page or the roadmap |
| Evidence: run ids, commits, "verified on" dates | The change record, or a page for agents |
| A procedure | A how-to guide |
| Reasons and history | An explanation or an ADR |
| A rule a linter or a test enforces | Nowhere: the tool says it |

## Pages for agents

Procedures, invariants and evidence written only for agents go in `.agents/docs/`, in the
same Diátaxis modes (`aa-diataxis`). Each one sits at the same relative path as its page for
people, and the two link to each other. They load on demand; nothing loads them every turn.

## Check it

```sh
node <skill-dir>/scripts/context-budget.mjs            # AGENTS.md and CLAUDE.md, 400 words
node <skill-dir>/scripts/context-budget.mjs --max 300 --strict AGENTS.md
```

[context-budget.mjs](scripts/context-budget.mjs) exits 1 over budget. It also reports lines
that look like evidence (CI run ids, commit hashes, ticket references, "verified" dates);
`--strict` fails on those too.

A decision or standard id is not a ticket. `ADR-0023`, `AD-021`, `RFC-2119`, `ISO-27001`,
`CVE-2026-1234`, `GHSA-...`, `SP-800` and `UTF-8` pass. A tracker id such as `ANR-1102` is
still reported. A repository exempts other prefixes with `--allow-prefix P`, repeated per
prefix:

```sh
node <skill-dir>/scripts/context-budget.mjs --strict --allow-prefix PEP --allow-prefix D AGENTS.md
```
