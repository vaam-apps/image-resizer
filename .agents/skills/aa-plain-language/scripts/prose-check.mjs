#!/usr/bin/env node
// Plain-language checks for Markdown files. Node standard library only.
//
//   node prose-check.mjs [--max-words N] [--vocab FILE]... [--strict] FILE...
//
// Text in backticks or double quotes is a mention, not prose, and is skipped.
// Checks: sentences longer than --max-words (default 25), words the vocabulary
// lists under "Not", and likely passive voice (advisory, never fails).
// The vocabulary is the skill's references/word-list.md, plus docs/vocabulary.md
// when the current directory has one, plus every --vocab FILE.
// Exit 1 under --strict when a long sentence or a vocabulary word is found.

import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let maxWords = 25;
let strict = false;
const vocabFiles = [join(here, '..', 'references', 'word-list.md')];
if (existsSync('docs/vocabulary.md')) vocabFiles.push('docs/vocabulary.md');
const files = [];

for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--max-words') maxWords = Number(args[++i]);
  else if (a === '--vocab') vocabFiles.push(args[++i]);
  else if (a === '--strict') strict = true;
  else if (a === '--help' || a === '-h') {
    console.log('usage: prose-check.mjs [--max-words N] [--vocab FILE]... [--strict] FILE...');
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
    if (!cur) cur = { line: i + 1, text: body };
    else cur.text += ' ' + body;
  }
  flush();
  return out;
}

function clean(s) {
  return s
    .replace(/`[^`]*`/g, 'CODE')
    .replace(/"[^"]*"/g, 'QUOTE')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/https?:\/\/\S+/g, 'URL')
    .replace(/[*_]{1,2}/g, '');
}

let failing = 0;
let advisory = 0;
for (const file of files) {
  for (const p of paragraphs(readFileSync(file, 'utf8'))) {
    const text = clean(p.text);
    for (const sentence of text.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/)) {
      const words = sentence.split(/\s+/).filter((w) => /\w/.test(w)).length;
      if (words > maxWords) {
        failing++;
        console.log(`${file}:${p.line}: long: ${words} words, split it: "${sentence.slice(0, 60)}..."`);
      }
      if (passive.test(sentence)) {
        advisory++;
        console.log(`${file}:${p.line}: maybe-passive: "${sentence.match(passive)[0]}"`);
      }
    }
    for (const r of vocab) {
      if (r.re.test(text)) {
        failing++;
        const fix = r.use.startsWith('(') ? 'delete it' : `use "${r.use}"`;
        console.log(`${file}:${p.line}: vocabulary: ${fix}, not "${r.not}"`);
      }
    }
  }
}
console.log(`prose-check: ${failing} to fix, ${advisory} advisory, ${files.length} file(s)`);
process.exit(strict && failing > 0 ? 1 : 0);
