import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'site', 'whats-new', 'images', 'brands', 'sounds']);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(js|cjs|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(root);
for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
}

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const refs = [
  ...[...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]),
  ...[...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map(m => m[1]),
];
for (const ref of refs) {
  const target = path.join(root, ref);
  if (!fs.existsSync(target)) {
    throw new Error(`Missing index.html asset reference: ${ref}`);
  }
}

console.log(`check: ${files.length} JS files syntax-checked, ${refs.length} index.html assets verified`);
