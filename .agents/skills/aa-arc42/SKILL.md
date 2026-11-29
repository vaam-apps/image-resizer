---
name: aa-arc42
description: Architecture documentation with the arc42 template, one file per section, each section in one Diátaxis mode, with C4 diagrams for structure and MADR ADRs for decisions. Load when you write or update architecture docs, describe a system's context, building blocks, runtime or deployment, record quality requirements, risks or the glossary, or when a change alters what the architecture docs describe.
license: Apache-2.0
---

# arc42

arc42 is a template of twelve sections for software architecture. Keep one file per section
under `docs/architecture/`, so each file has one Diátaxis mode (`aa-diataxis`). Source:
[arc42.org](https://arc42.org/) (template version 8.2 at the time of writing, *unverified*).

## The sections

| File | Section | Mode | Holds | Diagram |
|---|---|---|---|---|
| `01-introduction-and-goals.md` | Introduction and goals | Explanation | The purpose, the top three to five quality goals, the stakeholders | None |
| `02-constraints.md` | Architecture constraints | Reference | Technical, organisational and legal constraints, one row each | None |
| `03-context-and-scope.md` | Context and scope | Reference | The system as a black box: users and external systems, and what crosses each boundary | C4 system context |
| `04-solution-strategy.md` | Solution strategy | Explanation | The few fundamental choices and why, each linked to its ADR | None |
| `05-building-block-view.md` | Building block view | Reference | The containers, then the components of the ones that need it | C4 container, component |
| `06-runtime-view.md` | Runtime view | Explanation | The important scenarios: how blocks work together | Sequence and state pair |
| `07-deployment-view.md` | Deployment view | Reference | Where each container runs, environments, infrastructure | C4 deployment |
| `08-crosscutting-concepts.md` | Cross-cutting concepts | Explanation | Concepts that apply everywhere: security, errors, logging, persistence | As needed |
| `09-architecture-decisions.md` | Architecture decisions | Reference | An index of the ADRs in `docs/decisions/`, never their text | None |
| `10-quality-requirements.md` | Quality requirements | Reference | Quality scenarios with measures, the lasting KPIs (`aa-kpis`) | None |
| `11-risks-and-technical-debt.md` | Risks and technical debt | Reference | One row per risk: impact, likelihood, owner, mitigation | None |
| `12-glossary.md` | Glossary | Reference | One definition per term: the set vocabulary (`aa-plain-language`) | None |

Section 2 is reference. A working-agreement checklist inside it is a how-to guide: move it,
or link to it.

Add a `README.md` in `docs/architecture/` that lists the files and says when each was last
checked against the code.

## Rules

1. **Start small.** A new system needs sections 1, 3, 5, 9 and 12. Add the others when there
   is something true to write. Delete an empty section; never leave a placeholder.
2. **Do not copy the code.** Describe what the code cannot tell a reader: boundaries,
   reasons, scenarios. Link to the code for the rest.
3. **Decisions live in ADRs.** Section 4 summarises and section 9 indexes. The reasons are
   in the ADR (`aa-madr`), once.
4. **Quality goals are measurable.** Each one in section 10 has a measure and a source, like
   a KPI.
5. **The glossary is the vocabulary.** Section 12 defines each term the docs use,
   and every page uses it the same way.
6. **Update in the same change.** A change that alters what a section describes updates that
   section in the same pull request. The change record lists it.
7. **Diagrams from `aa-c4`.** Structure is C4. Behaviour is a sequence and state pair.

## When the repository already has its own names

The repository's file names, numbering and anchors win. The skill's mode per section and its
rules still apply. Fill a table like this in the decision or the docs index, then follow it:

| arc42 section | Repository file |
|---|---|
| 1 Introduction and goals | `<path>` |
| 5 Building block view | `<path>` |

A section that is mostly one mode, with a procedure or an option table inside, keeps its
place. Other pages may cite its anchor. Move the foreign part to a how-to or
reference page. Link to it from where it was.

## Section 10, the quality scenario

| ID | Quality | Scenario | Measure | Source |
|---|---|---|---|---|
| Q1 | Performance | A user lists orders at peak load | p95 under 200 ms | Load test in CI |
