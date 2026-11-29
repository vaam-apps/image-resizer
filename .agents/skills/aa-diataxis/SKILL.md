---
name: aa-diataxis
description: Diátaxis, the documentation framework by Daniele Procida, applied to a repository. Every page is exactly one of four modes - tutorial, how-to guide, reference or explanation - and never mixes them. Load before you write, move, split or review any documentation page, including README files, guides, API reference, architecture docs and ADRs, or when you decide where a new piece of text belongs.
license: Apache-2.0
---

# Diátaxis

Readers come with one of four needs, and each need has its own form of page. **Never mix
modes within a single page.** When text of another mode appears, move it to a page of that
mode and link to it.

Source: [diataxis.fr](https://diataxis.fr/), by Daniele Procida. This skill restates its
rules in short form.

## Pick the mode

Ask two questions about the reader:

| | The reader is **doing** something | The reader wants to **know** something |
|---|---|---|
| **Learning** (at study) | [Tutorial](references/tutorial.md) | [Explanation](references/explanation.md) |
| **Working** (at work) | [How-to guide](references/how-to.md) | [Reference](references/reference.md) |

- A tutorial teaches a beginner by having them do something that works, step by step.
- A how-to guide gets a competent reader to a goal they already have.
- A reference page describes the machinery: complete, accurate, neutral.
- An explanation gives context and reasons: why it is like this, what else was possible.

Load the page of the mode you are writing. It holds the rules and a skeleton.

## Where pages go

```text
docs/
  tutorials/      learning by doing
  how-to/         one goal per page
  reference/      one subject per page; generated reference goes here too
  explanation/    one topic per page
  architecture/   arc42, one file per section (aa-arc42)
  decisions/      ADRs (aa-madr), which are explanation
README.md         a landing page: what this is in one paragraph, then links
```

Name each page after what the reader wants: `how-to/rotate-the-signing-key.md`, not
`how-to/keys.md`.

## Signs of a mixed page

| In a… | You find | Move it to |
|---|---|---|
| Tutorial | Options, alternatives, "why" | Reference, explanation |
| How-to guide | Teaching basics, a history of the design | Tutorial, explanation |
| Reference | Steps, opinions, "you should" | How-to guide, explanation |
| Explanation | Numbered steps, a table of every option | How-to guide, reference |

## Review a page

1. Name its mode in one word. If you cannot, it mixes modes: split it.
2. Check it against the rules of that mode.
3. Check every link to another mode: the link replaces the text, it does not repeat it.
4. Run `aa-plain-language` on it: the whole of a new page, the paragraphs you touched on an
   existing one.

## Pages for agents

Agents read reference pages and how-to guides most. Procedures and evidence written only for
agents follow the same modes, kept apart as `aa-context-budget` says.

## Gaps that come up when you restructure

- **A presenter's or meeting script is a how-to guide.** Its goal is "run the session".
- **Never create an empty mode folder or an invented tutorial.** In the docs index, list the
  mode as "none yet".
- **Search for a page's path before you move it.** Other repositories may link to it:
  `gh api -X GET search/code -f q='<filename> org:<owner>'`, where available. Where it is not,
  list the risk in the pull request. Keep a cited path, or leave a redirect page at it.
- **Restructuring moves text and never adds a claim the source does not state.** A new table
  or sentence cites its file and line, or it is left out.
