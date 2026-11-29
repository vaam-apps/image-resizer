---
name: aa-plain-language
description: Plain-language writing rules for documentation and for any text an agent writes for people, such as docs, READMEs, pull request descriptions, commit bodies, comments and ADRs. The rules follow the Google developer documentation style guide and plain-language practice - lead with the answer, active voice, one idea per sentence, a set vocabulary - and add a cutting pass for the dense text models tend to write. Includes a prose checker script. Load before you write or review prose, and when you add the prose check to CI.
license: Apache-2.0
---

# Plain language

Models write dense text by default: long sentences, stacked clauses, hedges and summaries of
what was just said. Write short, then cut.

Based on the [Google developer documentation style guide](https://developers.google.com/style)
(CC BY 4.0) and plain-language practice. This skill restates the rules that matter most.

## Rules

1. **Lead with the answer.** The first sentence of a page, a section or a paragraph says the
   point. Background comes after, or goes to an explanation page.
2. **Lead with the action.** Put the goal or condition first, then the instruction:
   "To deploy, run `make deploy`."
3. **Active voice, present tense, second person.** "The server rejects the token", not
   "The token will be rejected". Address the reader as "you".
4. **One idea per sentence.** Aim for 20 words; split anything over 25.
5. **Short paragraphs.** Four sentences or fewer. A list when there are three or more
   parallel items.
6. **A set vocabulary.** One term per concept, every time. Define terms in the glossary and
   never switch to a synonym for variety. The [word list](references/word-list.md) holds the
   shared choices; a repository adds its own in `docs/vocabulary.md`, in the same table form.
7. **Concrete over abstract.** A real command, value or example instead of a description of one.
8. **Headings in sentence case** that say what the section holds. Link text that names the
   target, never "here".
9. **Numbers and dates.** Digits for numbers, `YYYY-MM-DD` for dates, units every time.
10. **Code in backticks**: commands, file names, keys, values.

## The cutting pass

Before you finish, delete:

- words that add no meaning: "simply", "just", "basically", "actually", "very";
- hedges: "it's important to note that", "it should be mentioned";
- a closing sentence that repeats the paragraph;
- an introduction that announces what comes next ("This section describes...");
- lists of three when two items carry the point;
- adjectives that sell: "powerful", "seamless", "robust".

## Check it

```sh
node <skill-dir>/scripts/prose-check.mjs --strict docs/how-to/new-page.md
node <skill-dir>/scripts/prose-check.mjs --strict --diff origin/main docs/reference/big-page.md
```

[prose-check.mjs](scripts/prose-check.mjs) reports sentences over 25 words (`--max-words` to
change it), words from the vocabulary's "Not" column, and likely passive voice. Passive
voice is advisory: fix it unless the actor is unknown or irrelevant. Under `--strict`, long
sentences and vocabulary words exit 1, so CI can run it. `--summary` prints one line per
file and the totals. `--no-passive` drops the advisories. `--show-full` prints a long
sentence whole, with its code, so you can find it and replace it.

Evidence lists are exempt from the length rule; prose around them is not. A sentence is
evidence when code spans, `path:line` citations and URLs are at least half of its words.

## What must pass

- **A new page** passes `--strict` whole.
- **An edited page** passes `--strict` on the paragraphs your change touched. Do not rewrite
  the rest to fix one link: a rule that makes a big page costly to touch makes agents avoid
  fixing it. Fix the untouched paragraphs when you are there for another reason, or in a
  change of their own.
- `--diff REF` applies this: it runs `git diff -U0 REF -- FILE`, and checks only the
  paragraphs that overlap the changed lines. A paragraph that matches one of any `.md`
  file at `REF` is skipped, ignoring link targets and whitespace. It moved verbatim, or only
  its links changed. A file new since `REF` gets the same paragraph check, so a page split
  out of another reports only its rewritten text.

In CI, use it as a ratchet that untouched pages never fail:

```sh
node <skill-dir>/scripts/prose-check.mjs --strict --diff origin/main <the changed .md files>
```

A tool cannot judge clarity. Read the page once as its reader would, then fix what stops you.
