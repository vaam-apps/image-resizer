#!/usr/bin/env node
// Page length: no tracked Markdown page over 2,400 words, about a 10-minute read.
// Words are counted like `wc -w`, code blocks included. CHANGELOGs, licence
// texts and vendored skills are not checked. Node standard library only.
//
//   node tools/check-page-length.mjs [--max N]
//
// Exits 1 when a page is over the limit, and names it.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const i = args.indexOf("--max");
const max = i >= 0 ? Number(args[i + 1]) : 2400;
const skip =
  /(^|\/)(CHANGELOG|LICEN[CS]E|THIRD-PARTY)[^/]*$|(^|\/)node_modules\/|(^|\/)\.(claude|agents)\/skills\//i;

const files = execFileSync("git", ["ls-files", "*.md", "*.mdx"], {
  encoding: "utf8",
})
  .split("\n")
  .filter((f) => f && !skip.test(f));

let over = 0;
for (const f of files) {
  const words = readFileSync(f, "utf8").split(/\s+/).filter(Boolean).length;
  if (words > max) {
    over++;
    console.log(`${f}: ${words} words, over ${max}: split it by topic`);
  }
}
console.log(`${files.length} pages checked, ${over} over ${max} words`);
process.exit(over ? 1 : 0);
