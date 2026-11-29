#!/usr/bin/env node
// Counts the words of ADR files and exits 1 when one is over the hard limit.
// Front matter, tables and code blocks count; Markdown punctuation does not.
// Usage: adr-budget.mjs [--max N] [--soft N] FILE...   (defaults: 350 and 250)
// Node standard library only.

import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
let max = 350;
let soft = 250;
const files = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--max') max = Number(args[++i]);
  else if (args[i] === '--soft') soft = Number(args[++i]);
  else files.push(args[i]);
}
if (!files.length || !Number.isFinite(max) || !Number.isFinite(soft)) {
  console.error('usage: adr-budget.mjs [--max N] [--soft N] FILE...');
  process.exit(2);
}

export function countWords(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
}

let failed = false;
for (const f of files) {
  const n = countWords(readFileSync(f, 'utf8'));
  const state = n > max ? 'OVER' : n > soft ? 'long' : 'ok';
  console.log(`${f}: ${n} words (${state}; target ${soft}, limit ${max})`);
  if (n > max) failed = true;
}
process.exit(failed ? 1 : 0);
