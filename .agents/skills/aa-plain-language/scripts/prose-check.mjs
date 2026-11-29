#!/usr/bin/env node
// Plain-language checks for Markdown files. Node standard library only.
//
//   node prose-check.mjs [--max-words N] [--vocab FILE]... [--strict]
//                        [--diff REF] [--summary] [--no-passive] [--show-full] FILE...
//
// Text in backticks or double quotes is a mention, not prose, and is skipped.
// Checks: sentences longer than --max-words (default 25), words the vocabulary
// lists under "Not", and likely passive voice (advisory, never fails).
// The vocabulary is the skill's references/word-list.md, plus docs/vocabulary.md
// when the current directory has one, plus every --vocab FILE.
// Exit 1 under --strict when a long sentence or a vocabulary word is found.
// An evidence sentence (code spans, path:line citations and URLs are at least
// half of its words) is exempt from the length rule only.
//
// --diff REF  check only the paragraphs that overlap lines changed since REF
//             (`git diff -U0 REF -- FILE`); a file that is new since REF is
//             checked paragraph by paragraph. A paragraph whose text is a
//             paragraph of any .md file at REF is skipped: it was moved
//             verbatim, or only its link targets changed. A ratchet for CI:
//             untouched pages never fail.
// --summary   print one line per file (to fix, advisory), then the totals,
//             instead of every finding.
// --no-passive  drop the passive-voice advisories.
// --show-full   print the whole sentence of a long-sentence finding, code
//             spans included, instead of its first 60 characters.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let maxWords = 25;
let strict = false;
let diffRef = null;
let summary = false;
let noPassive = false;
let showFull = false;
const vocabFiles = [join(here, '..', 'references', 'word-list.md')];
if (existsSync('docs/vocabulary.md')) vocabFiles.push('docs/vocabulary.md');
const files = [];

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--max-words') maxWords = Number(args[++i]);
  else if (a === '--vocab') vocabFiles.push(args[++i]);
  else if (a === '--strict') strict = true;
  else if (a === '--diff') {
    diffRef = args[++i];
    if (!diffRef) {
      console.error('--diff needs a git ref');
      process.exit(2);
    }
  } else if (a === '--summary') summary = true;
  else if (a === '--no-passive') noPassive = true;
  else if (a === '--show-full') showFull = true;
  else if (a === '--help' || a === '-h') {
    console.log('usage: prose-check.mjs [--max-words N] [--vocab FILE]... [--strict] [--diff REF] [--summary] [--no-passive] [--show-full] FILE...');
    process.exit(0);
  } else files.push(a);
}
if (!Number.isInteger(maxWords) || maxWords < 1) {
  console.error('--max-words needs a positive integer');
  process.exit(2);
}
if (files.length === 0) {
  console.error('no file given');
  process.exit(2);
}

// A vocabulary file is a Markdown table: | Use | Not |, with the "Not" cell a
// comma-separated list. Rows whose "Not" cell is empty or "-" are skipped.
function readVocab(file) {
  const rules = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\|\s*([^|]*?)\s*\|\s*([^|]*?)\s*\|/);
    if (!m || /^-+$/.test(m[1].replace(/[:\s]/g, '')) || m[1].toLowerCase() === 'use') continue;
    const use = m[1].replace(/`/g, '');
    for (const not of m[2].split(',').map((s) => s.trim().replace(/`/g, '')).filter((s) => s && s !== '-')) {
      const escaped = not.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      rules.push({ use, not, re: new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'i') });
    }
  }
  return rules;
}

const vocab = vocabFiles.flatMap(readVocab);
const passive =
  /\b(am|is|are|was|were|be|been|being)\s+(\w+ly\s+)?(\w+ed|built|done|made|given|taken|written|sent|shown|known|seen|held|kept|left|run|set|found|told|paid|chosen|broken)\b/i;

// Paragraphs of prose: no front matter, code fences, tables, HTML or headings.
function paragraphs(text) {
  const out = [];
  let cur = null;
  let fence = false;
  const lines = text.split('\n');
  let i = 0;
  if (lines[0] === '---') {
    i = lines.indexOf('---', 1) + 1;
    if (i === 0) i = lines.length;
  }
  const flush = () => {
    if (cur) out.push(cur);
    cur = null;
  };
  for (; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      flush();
      continue;
    }
    if (fence || /^\s*($|\||<|#|>\s*\[!)/.test(line)) {
      flush();
      continue;
    }
    const item = line.match(/^\s*([-*+]|\d+\.)\s+(.*)$/);
    if (item) flush();
    const body = (item ? item[2] : line).trim();
    if (!cur) cur = { line: i + 1, end: i + 1, text: body };
    else {
      cur.text += ' ' + body;
      cur.end = i + 1;
    }
  }
  flush();
  return out;
}

// Replace each mention with a word-like token, CODE, QUOTE or URL, followed by
// an index into `store`, so the sentence can be printed whole later.
function clean(s, store) {
  const token = (kind) => (m) => `${kind}\u0001${store.push(m) - 1}\u0001`;
  return s
    .replace(/`[^`]*`/g, token('CODE'))
    .replace(/"[^"]*"/g, token('QUOTE'))
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, token('URL'))
    .replace(/[*_]{1,2}/g, '');
}

function restore(s, store) {
  let out = s;
  for (let n = 0; n < 5 && /\u0001\d+\u0001/.test(out); n++) {
    out = out.replace(/(?:CODE|QUOTE|URL)\u0001(\d+)\u0001/g, (_, i) => store[Number(i)]);
  }
  return out;
}

// A sentence made mostly of code spans, `path:line` citations and URLs is a
// list of evidence: it is exempt from the length rule.
function isEvidence(sentence) {
  const words = sentence.split(/\s+/).filter((w) => /\w/.test(w));
  const evidence = words.filter((w) => /^(CODE|URL)\u0001|^[\w./-]+:\d+(-\d+)?[,;.)]*$/.test(w.replace(/^[(]/, '')));
  return words.length > 0 && evidence.length * 2 >= words.length;
}

// Paragraphs compare equal when only whitespace and link targets differ.
function normal(text) {
  return text.replace(/\]\([^)]*\)/g, ']').replace(/\s+/g, ' ').trim();
}

// Every paragraph of every .md file at REF, normalised; built on first use.
let atRef = null;
function paragraphsAtRef() {
  if (atRef) return atRef;
  atRef = new Set();
  const names = git(['ls-tree', '-r', '--full-tree', '--name-only', diffRef]).split('\n');
  for (const name of names.filter((n) => n.endsWith('.md'))) {
    const body = execFileSync('git', ['show', `${diffRef}:${name}`], {
      encoding: 'utf8',
      maxBuffer: 1 << 28,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const p of paragraphs(body)) atRef.add(normal(p.text));
  }
  return atRef;
}

function git(argv) {
  return execFileSync('git', argv, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

// The line ranges of FILE changed since REF, or null when the whole file counts
// (it is new since REF). A pure deletion counts as touching the lines around it.
function changedRanges(file) {
  try {
    git(['cat-file', '-e', `${diffRef}:./${file}`]);
  } catch {
    try {
      git(['rev-parse', '--verify', '--quiet', `${diffRef}^{commit}`]);
    } catch {
      console.error(`--diff: ${diffRef} is not a git commit here`);
      process.exit(2);
    }
    return null;
  }
  const ranges = [];
  for (const m of git(['diff', '-U0', diffRef, '--', file]).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(m[1]);
    const count = m[2] === undefined ? 1 : Number(m[2]);
    ranges.push(count === 0 ? [start, start + 1] : [start, start + count - 1]);
  }
  return ranges;
}

let failing = 0;
let advisory = 0;
for (const file of files) {
  const ranges = diffRef ? changedRanges(file) : null;
  const touched = (p) => !ranges || ranges.some(([a, b]) => p.line <= b && p.end >= a);
  let fileFailing = 0;
  let fileAdvisory = 0;
  const say = (msg) => {
    if (!summary) console.log(msg);
  };
  for (const p of paragraphs(readFileSync(file, 'utf8'))) {
    if (!touched(p)) continue;
    if (diffRef && paragraphsAtRef().has(normal(p.text))) continue;
    const store = [];
    const text = clean(p.text, store);
    for (const sentence of text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)) {
      const words = sentence.split(/\s+/).filter((w) => /\w/.test(w)).length;
      if (words > maxWords && !isEvidence(sentence)) {
        fileFailing++;
        const shown = restore(sentence, store);
        say(`${file}:${p.line}: long: ${words} words, split it: "${showFull ? shown : shown.slice(0, 60) + '...'}"`);
      }
      if (!noPassive && passive.test(sentence)) {
        fileAdvisory++;
        say(`${file}:${p.line}: maybe-passive: "${restore(sentence.match(passive)[0], store)}"`);
      }
    }
    for (const r of vocab) {
      if (r.re.test(text)) {
        fileFailing++;
        const fix = r.use.startsWith('(') ? 'delete it' : `use "${r.use}"`;
        say(`${file}:${p.line}: vocabulary: ${fix}, not "${r.not}"`);
      }
    }
  }
  failing += fileFailing;
  advisory += fileAdvisory;
  if (summary) console.log(`${file}: ${fileFailing} to fix, ${fileAdvisory} advisory`);
}
console.log(`prose-check: ${failing} to fix, ${advisory} advisory, ${files.length} file(s)`);
process.exit(strict && failing > 0 ? 1 : 0);
