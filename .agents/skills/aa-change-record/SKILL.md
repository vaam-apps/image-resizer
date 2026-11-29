---
name: aa-change-record
description: The change record of AA-SSDLC, a short record with fixed slots for one change (intent, risk tier, KPIs, threat note, decisions, guardrails, evidence, validation). Load when you start a change, open its issue or guardrail pull request, add evidence before review, or record a validation. It also says which parts of the record become lasting documentation.
license: Apache-2.0
---

# The change record

One record per change. It lives in the issue or in the description of the guardrail pull
request, and the implementation pull request links to it. It is not documentation: what lasts
moves into the docs (see "What moves into the docs").

## Write it

1. Copy [the template](assets/change-record.md).
2. Fill each slot in five lines or fewer. Tables have no limit.
3. Write `unknown` when you do not know. Never guess a baseline or a target.
4. Fill the KPIs with `aa-kpis` and the threat note with `aa-threat-note`.
5. Before review, fill the evidence table with each command you ran and its exit code.

## The slots

| Slot | Holds | Filled at gate |
|---|---|---|
| Intent | The problem in one or two sentences, the users, what is out of scope | 1 |
| Risk tier | `low`, `medium` or `high`, and why, in one line | 1 |
| KPIs | The KPI table | 2 |
| Threat note | The note, or `low tier: none` | 3 |
| Decisions | One line per reversible decision; a link per ADR with its status | Any |
| Guardrails | The guardrail pull request, and what each check proves | 3 |
| Evidence | Each check: command, exit code, a note | 4 |
| Validation | Who reviewed, the date, `accepted` or `rejected` and why | 5 |

## What moves into the docs

When the change merges, move what lasts and link to it from the record:

| From the record | To |
|---|---|
| A KPI that outlives the change | arc42 section 10, quality requirements (`aa-arc42`) |
| A decision that is hard to reverse | An ADR (`aa-madr`) |
| New behaviour, options or interfaces | A reference page (`aa-diataxis`) |
| A new procedure | A how-to guide (`aa-diataxis`) |
| A new term | The glossary, arc42 section 12 |

Everything else stays in the record and is not repeated in the docs.
