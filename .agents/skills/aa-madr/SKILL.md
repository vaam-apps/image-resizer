---
name: aa-madr
description: Architecture decision records in the MADR 4 format (Markdown Architectural Decision Records), with the AA-SSDLC rules on who may accept one, numbering, and how to change a past decision. Load when a change makes a decision that is hard to reverse, when you record, amend, supersede or review an ADR, or when a request conflicts with an accepted ADR.
license: Apache-2.0
---

# ADRs in MADR format

An ADR records one decision that is hard to reverse: the problem, the options, the choice and
its consequences. It is an explanation page (`aa-diataxis`). Source:
[adr.github.io/madr](https://adr.github.io/madr/), MADR 4.0.0.

## When to write one

Write an ADR when the decision changes one of these:

- a public API or contract;
- the data model or the security model;
- a runtime dependency or vendor;
- a rule every contributor follows.

A reversible choice gets one line in the change record instead.

## Write it

An ADR is short: **about 250 words, 350 at most**, front matter and tables included.

1. Copy [the template](assets/adr.md) to `docs/decisions/NNNN-title-with-dashes.md`, with the
   next free number. Set `status: proposed`.
2. **Decision first.** The title says the decision ("Use X for Y"). The first lines under it
   give the decision and its date in one or two sentences, before any context.
3. **Tables over paragraphs.** Considered options are one table: option, good, bad. "Do
   nothing" counts as an option. Consequences are a short list.
4. **A diagram only when the decision changes a flow or a structure.** Mermaid, per `aa-c4`,
   never as decoration.
5. **No restated context.** Link the issue, the change record and the pages instead.
6. Fill "Confirmation": the check that proves the code follows the decision, ideally a
   guardrail (`aa-guardrails`).
7. Add a row to `docs/decisions/README.md`, the index.
8. Run [`adr-budget.mjs`](scripts/adr-budget.mjs) on the file. It counts the words and exits 1
   over 350; `--max N` and `--soft N` change the limits. Run it in CI on `docs/decisions/*.md`.

Keep MADR 4's section names wherever a section remains, so MADR tools can read the file.

## When the repository already has its own template

The repository's folder, numbering, file names and template win. The decision rules and the
short form of this skill still apply. One decision per ADR, decision first, within the word
budget. `proposed` from an agent. No rewrite of an accepted decision.

Fill a table like this once, in the first ADR or the index:

| MADR field | Repository field |
|---|---|
| `status` | `<its status line>` |
| `decision-makers` | `<its deciders>` |
| Considered options | `<its heading>` |
| Confirmation | `<its heading, or "none">` |

A field the template lacks goes under its closest heading, not in a new template.

## Who decides

- An agent writes ADRs as `proposed`, never as `accepted`.
- A human sets `accepted` or `rejected`, and the date. List them in `decision-makers`.
- The build waits for acceptance (gate 3 of `aa-ssdlc`).

## Change a decision

- **Never rewrite an accepted decision.** It records what the team decided at that time.
- **Status is a living line.** A change of status (proposed, accepted, superseded) or a dated
  amendment is one line at the top, under the title, newest first.
- **A correction** (a typo, a broken link, a clearer sentence) may be edited. Add a dated
  line to that log.
- **A new decision:** write a new ADR. Set the old one to
  `status: superseded by ADR-NNNN`, and link back from the new one.
- **A request that conflicts with an accepted ADR:** say so and cite the ADR. Do not build it
  until a new ADR supersedes the old one.

## Keep it short

One decision per ADR, within the budget above. The first lines state the decision. Link to
the arc42 section, the change record and the code instead of repeating them. Each option gets
one row. A rewrite into the short form keeps every decision, deferral and constraint; it
drops only restated context and repetition, and adds no claim.
