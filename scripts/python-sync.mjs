#!/usr/bin/env node
/*
 * The Python kit's starter and solutions are generated from the constants the
 * page shows (PYTHON_STARTER, PYTHON_WORKED, PYTHON_CONTROL in
 * src/student-challenge.ts), so the kit and the page can never disagree.
 *   node scripts/python-sync.mjs write   regenerate the three files
 *   node scripts/python-sync.mjs check   fail when any of them is stale
 */
import { readFileSync, writeFileSync } from 'node:fs';

const source = readFileSync('src/student-challenge.ts', 'utf8');
const constant = (name) => {
  const m = new RegExp(`export const ${name} = \`([\\s\\S]*?)\`;`).exec(source);
  if (!m) throw new Error(`${name} not found in src/student-challenge.ts`);
  if (m[1].includes('${')) throw new Error(`${name} interpolates; the kit needs literal text`);
  return m[1];
};
const FILES = {
  'python/starters/find.py': constant('PYTHON_STARTER'),
  'python/solutions/worked.py': constant('PYTHON_WORKED'),
  'python/solutions/control.py': constant('PYTHON_CONTROL'),
};
const mode = process.argv[2];
let stale = 0;
for (const [file, text] of Object.entries(FILES)) {
  if (mode === 'write') writeFileSync(file, text);
  else {
    let current = '';
    try { current = readFileSync(file, 'utf8'); } catch {}
    if (current !== text) { stale++; console.error(`stale: ${file}`); }
  }
}
if (mode !== 'write' && stale) process.exit(1);
console.log(mode === 'write' ? 'wrote the Python starter and solutions' : 'Python starter and solutions match the page');
