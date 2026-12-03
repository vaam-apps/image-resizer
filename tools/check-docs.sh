#!/usr/bin/env bash
# The docs checks CI runs (job `checks` in .github/workflows/docs.yml): the agent guide's word
# budget, no page over 2,400 words, and the prose check on the Markdown pages changed since the base, outside the
# vendored skills and the generated changelogs. Usage: tools/check-docs.sh [base-ref]
set -euo pipefail
cd "$(dirname "$0")/.."
base="${1:-origin/main}"
skills=.agents/skills

node "$skills/aa-context-budget/scripts/context-budget.mjs" --strict
node tools/check-page-length.mjs

mapfile -t pages < <(git diff --name-only --diff-filter=d "$base"...HEAD -- '*.md' \
  | grep -v -e '^\.agents/' -e '^\.claude/' -e '^\.goose/' -e '^\.kiro/' -e '^\.opencode/' \
      -e '^CHANGELOG\.md$' -e '^docs/about/changelog\.md$' || true)
if [ "${#pages[@]}" -eq 0 ]; then
  echo "No changed Markdown pages."
  exit 0
fi
node "$skills/aa-plain-language/scripts/prose-check.mjs" --strict --diff "$base" "${pages[@]}"
