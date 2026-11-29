---
name: aa-docs-revamp
description: The procedure to revamp the documentation of an existing repository - inventory every page, map each to a Diátaxis mode and a target, record the decision, move and split pages without losing or adding a fact, fix links, trim the agent guide, apply plain language to touched paragraphs, and add CI guardrails. Load when you are asked to restructure, clean up or reorganise a repository's docs, or to bring a repository's docs in line with the aa-* skills.
license: Apache-2.0
---

# Revamp a repository's docs

A revamp moves text to where its reader looks for it. It changes structure and wording, never
the facts. Load the other aa-* skills as each step names them; this page does not repeat them.

## The steps

1. **Check the pull request** before any edit (Step 1).
2. **Change record** (`aa-change-record`). Set the KPIs (`aa-kpis`):
   - `context-budget --strict` exits 0 on the agent guide;
   - `prose-check` finds 0 problems in the paragraphs you touched;
   - the repository's own docs check exits 0;
   - no fact is lost, and the docs site still builds.

   Record the before numbers: agent-guide words, pages by mode, findings.
3. **Inventory** every page that readers or agents load. One table, one row per page.
4. **Target map.** Decide for each page: keep, move, split or merge.
5. **Decision.** Write a `proposed` ADR in the repository's own format (`aa-madr`).
6. **Restructure.** Move with `git mv`, then split.
7. **Agent guide.** Bring it within budget (`aa-context-budget`).
8. **Plain language** on the paragraphs you touched (`aa-plain-language`).
9. **Diagrams**, where a touched page describes a process or a structure (`aa-c4`).
10. **Guardrails** (`aa-guardrails`). Add the checks to the repository's docs script.
11. **The repository's own checks.** Run them all, and report each exit code.
12. **Commits.** One move or split per Conventional Commit, so a reviewer sees text moved.
13. **The pull request body is the change record**, with the numbers after, then the report.

## Step 1: check the pull request

Look at the branch's pull request before you edit. If it is open, push to it.

- **Merged:** bring the branch up to date with `git merge origin/main`. Never rebase or force-push.
  Open a new pull request.
- **Remote branch gone:** start it from `origin/main`. Carry the work over with a merge or
  cherry-pick.

## Step 3: the inventory

Include every Markdown page a reader or an agent opens: root `*.md`, `docs/**`,
`.agents/docs/**`, and the READMEs of crates, services, deploy and dev folders. Exclude
vendored skills, generated files, `CHANGELOG`, test fixtures and licence texts.

| Path | Words | Audience | Mode, or "mixed" | Stale? |
|---|---|---|---|---|
| `docs/setup.md` | 900 | People | Mixed: how-to, reference | Names a removed flag |

Audience is people or agents. Count words with `wc -w`. Mark a page stale when a claim in it
disagrees with the code. Do not fix the claim in this pass: list it.

**Pages by mode** counts rows. A page is one row and has one count. A mixed page counts under
"mixed", never under each of its modes. After a split, each new page counts under its own mode.

## Step 4: the target map

Decide from the content of each page, never from its file name (`aa-diataxis`).

| Verdict | When | Result |
|---|---|---|
| Keep | One mode, in the right place | Stays, links checked |
| Move | One mode, wrong place | `git mv` to the mode's folder |
| Split | Two or more modes | One page per mode, linked both ways |
| Merge | Two pages hold one topic in one mode | One page; the old path is a redirect or removed |

Architecture pages follow `aa-arc42`. A section that is mostly one mode keeps its place, and
its foreign part moves out. Pages written for agents follow `aa-context-budget`.

List each mode that has no page as "none yet". Do not invent a tutorial to fill it.

## Step 5: the decision

Before you number an ADR, list the open pull requests and the remote branches
(`git ls-remote --heads origin`, and the pull request list). Another branch may already hold
the next number. Take one after the highest you see, anywhere.

## Step 6: restructure

1. Move first, edit second. A move commit changes no text, so `git log --follow` works.
2. When you split, every fact lands on exactly one page. Check with a side-by-side diff.
3. **Add no claim the source does not state.** A new table or sentence cites its file and
   line, or it is left out.
4. Fix links in the whole repository: docs, READMEs, code comments, CI files, issue
   templates, the site navigation.
5. **Search other repositories** for the old path before you move a cited page
   (`aa-diataxis`). Keep or redirect a path that others cite.
6. A link in another repository that your move breaks goes in the pull request body, one row
   each, with its repository and path. Fix it in that repository's own revamp, or in a
   one-line follow-up pull request.
7. Update the docs site navigation and its sidebar in the same commit as the move.

## Steps 7 to 9: trim, write, draw

- The agent guide keeps minimal requirements and pointers. Status, evidence and layout
  tables move to pages.
- **Trimming is an extraction, not a move.** Two commits: the first copies each section to its
  new page and leaves the guide whole; the second removes the sections from the guide. A
  reviewer sees in the first that every fact landed, and in the second that nothing else
  changed.
- Run `prose-check.mjs --strict --diff <base>` on the files you touched. Fix findings in
  touched paragraphs only. A paragraph moved verbatim, or changed only in its link targets,
  is not reported. Add `--show-full` to print each long sentence whole.
- Draw a sequence and a state diagram for a process, a C4 diagram for a structure, only on
  a page you touch that describes one.

## Step 10: guardrails

Put these in the repository's docs script, which CI calls, never only in a workflow file:

```sh
node <skills>/aa-context-budget/scripts/context-budget.mjs --strict
node <skills>/aa-plain-language/scripts/prose-check.mjs --strict --diff origin/main <changed .md files>
```

Do not run `prose-check --strict` over every page: it fails on pages nobody touched. Exempt
the repository's own ids (`PEP-8`) with `--allow-prefix`.

In CI:

- `--diff` reads the base, so check out with `fetch-depth: 0` (or fetch the base branch).
- A docs script that lists the changed files from commits sees nothing until you commit.
  Run it after you commit, not before.

## Defer a page when the cost is too high

A page may cost more to fix than it returns. Examples: a 3,000-word mixed page that five
other repositories cite, or a page whose facts nobody can verify. Defer it. Say so in the decision,
with its path, size and reason, so the next pass can pick it up. A deferred page is a
recorded decision, not a failure.

## Step 13: the report

State, before and after: words in the agent guide, pages by mode (see Step 3), findings on
touched paragraphs, exit codes of every check. List the deferred pages and why. List the
paths that other repositories cite, and the links your move broke there. List the stale
claims you found but did not fix.

## Mistakes seen in revamps

- A strict-on-edit rule made big pages untouchable. Use `--diff`.
- Architecture section 2 held a checklist. A presenter's script had no mode: both are how-tos.
- An agent invented a table and a claim while it moved text. Cite or cut.
- A moved page was linked from another repository. Search before you move.
- The branch's pull request was merged, and the work went to a dead branch.
- Two branches took the same ADR number.
