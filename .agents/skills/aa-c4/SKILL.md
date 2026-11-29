---
name: aa-c4
description: Diagrams for architecture docs with the C4 model (system context, container, component and deployment) in Mermaid, plus the rule for processes - a sequence diagram for the interaction and a state diagram for the lifecycle, with failing edges labelled. Load before you draw any diagram in documentation, an ADR, an arc42 section or a pull request description.
license: Apache-2.0
---

# C4 and process diagrams

Structure is drawn with the C4 model. Behaviour is drawn as a pair: a sequence diagram and a
state diagram. Source: [c4model.com](https://c4model.com/), by Simon Brown.

## The C4 levels

| Level | Shows | Audience | Where |
|---|---|---|---|
| 1. System context | The system, its users and the external systems it talks to | Everyone | arc42 section 3 |
| 2. Container | The deployable or runnable parts: apps, services, databases, queues | Developers, operators | arc42 section 5 |
| 3. Component | The parts inside one container | Developers of that container | arc42 section 5, only where it helps |
| 4. Code | Classes and functions | Nobody: the code is the source | Never drawn |
| Deployment | Containers mapped to infrastructure | Operators | arc42 section 7 |

## Rules for a C4 diagram

1. One level per diagram, with a title that names the level and the scope.
2. Every element: a name, its type, its technology, and one line of what it does.
3. Every relationship: a verb, and the protocol where it matters ("Reads orders, SQL").
4. Fifteen elements or fewer. More means another diagram one level down.
5. A legend when shapes or colours carry meaning.

Mermaid has C4 diagram types (`C4Context`, `C4Container`, `C4Component`, `C4Deployment`).
Its documentation marks them experimental (*unverified*), so check the render. When a
renderer lacks them, use a `flowchart` with the same labels:

```mermaid
flowchart LR
  user["Customer<br/>[Person]<br/>Buys products"]
  app["Shop app<br/>[Container: Flutter]<br/>Lets customers order"]
  api["Shop API<br/>[Container: Rust]<br/>Takes and stores orders"]
  db[("Orders DB<br/>[Container: PostgreSQL]<br/>Holds orders")]
  user -->|Uses| app
  app -->|Places orders, HTTPS| api
  api -->|Reads and writes, SQL| db
```

## Rules for a process

Draw every process as a pair:

1. A `sequenceDiagram` for the interaction: who calls whom, in what order, with what.
2. A `stateDiagram-v2` for the lifecycle: the states, and the transitions that cannot happen.

Then prose for what the diagrams cannot say. Keep each diagram tight; two or three small
diagrams beat one large one. Label every failing or blocked edge with its reason, such as
`401 Unauthorized` or `refused: guardrail changed`.

```mermaid
stateDiagram-v2
  [*] --> Pending
  Pending --> Paid: payment confirmed
  Pending --> Expired: no payment in 30 min
  Paid --> Refunded: refund issued
  Expired --> Paid: refused, a late payment needs a new order
```

On a page for agents, a diagram of real code cites the `file:line` behind each participant
and transition. The next reader can then check it.
