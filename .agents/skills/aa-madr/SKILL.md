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
 A
reversible choice gets one line in the change record instead.

## Write it

1. Copy [the template](assets/adr.md) to `docs/decisions/NNNN-title-with-dashes.md`, with the
   next free number.
2. Set `status: proposed`. Fill the context, the drivers and at least two options. "Do
   nothing" counts as an option.
3. State the outcome as "Chosen option: X, because Y", where Y names the drivers it meets.
4. List the consequences, good and bad.
   Keep the headings as MADR writes them, so MADR tools can read the file.
5. Fill "Confirmation": the check that proves the code follows the decision, ideally a
   guardrail (`aa-guardrails`).
6. Add a row to `docs/decisions/README.md`, the index.

## Who decides

- An agent writes ADRs as `proposed`, never as `accepted`.
- A human sets `accepted` or `rejected`, and the date. List them in `decision-makers`.
- The build waits for acceptance (gate 3 of `aa-ssdlc`).

## Change a decision

- **Never rewrite an accepted ADR.** It records what the team decided at that time, and why.
- **A correction** that does not change the decision (a typo, a broken link, a clearer
  sentence): edit it and add a dated line under "More Information".
- **A new decision:** write a new ADR. Set the old one to
  `status: superseded by ADR-NNNN`, and link back from the new one.
- **A request that conflicts with an accepted ADR:** say so and cite the ADR. Do not build it
  until a new ADR supersedes the old one.

## Keep it short

One decision per ADR. The context explains the forces, not the history of the project.
Each option gets two to four pros and cons. Link to the arc42 section, the change record and
the code instead of repeating them.
