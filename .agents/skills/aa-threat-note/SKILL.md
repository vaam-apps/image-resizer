---
name: aa-threat-note
description: The threat note of AA-SSDLC, a threat model of fifteen lines or fewer for one change. It covers what the change touches, its trust boundaries, the STRIDE threats that apply, threats specific to AI agents such as prompt injection and invented packages, and the guardrail that answers each threat. It also sets the risk tier. Load when you fill the threat note of a change record or decide its risk tier.
license: Apache-2.0
---

# The threat note

Write the note before the guardrails, because each threat it names becomes a check.
Keep it to fifteen lines or fewer. A low-tier change writes `low tier: none`.

## Slots

1. **Touches.** Data, secrets, money, identities or infrastructure that the change reads or
   writes. "None" ends the note and sets the low tier.
2. **Entry points.** Where input comes in, and which trust boundary it crosses: from the
   internet, from another service, from a user, from an agent.
3. **New parts.** New dependencies, services, permissions or network calls.
4. **Threats.** One line for each STRIDE letter that applies. Skip the ones that do not.
5. **AI threats.** One line each when they apply (see below).
6. **Answers.** For each threat, the guardrail that covers it, or `accepted by <person>`.

## STRIDE

| Letter | Threat | Ask |
|---|---|---|
| S | Spoofing | Can someone act as another user or service? |
| T | Tampering | Can someone change data in transit or at rest? |
| R | Repudiation | Can someone deny an action because nothing recorded it? |
| I | Information disclosure | Can data reach someone who should not see it, including logs? |
| D | Denial of service | Can someone exhaust a resource? |
| E | Elevation of privilege | Can someone gain rights they were not given? |

## AI threats

| Threat | Ask |
|---|---|
| Prompt injection | Does untrusted text reach a model or an agent, such as an issue, a comment, a web page, a file or a tool result? |
| Excess agency | Which credentials and scopes does the agent hold, and could fewer do? |
| Invented packages | Did a model suggest a dependency? Check it with `aa-guardrails`. |
| Leaked context | Can a prompt, a log or a model call carry a secret or personal data out? |
| Unchecked output | Does generated output reach a shell, a query or a page without validation? |

## Risk tier

The note sets the tier in the change record:

- Authentication, money, personal data, secrets, infrastructure or a guardrail: **high**.
- Behaviour of a feature with none of the above: **medium**.
- Neither: **low**.

Only a human lowers a tier.
