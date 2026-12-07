import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'site', 'whats-new', 'images', 'brands', 'sounds']);

function walk(dir, extRe = /\.(js|cjs|mjs)$/, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, extRe, out);
    else if (extRe.test(entry.name)) out.push(full);
  }
  return out;
}

const files = walk(root);
for (const file of files) {
  execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
}

const referenced = new Set();
let assetCount = 0;

for (const htmlName of ['index.html', 'quick-photo.html']) {
  const html = fs.readFileSync(path.join(root, htmlName), 'utf8');
  const refs = [
    ...[...html.matchAll(/<script\s+src="([^"]+)"/g)].map(m => m[1]),
    ...[...html.matchAll(/<link\s+rel="stylesheet"\s+href="([^"]+)"/g)].map(m => m[1]),
  ];
  for (const ref of refs) {
    const target = path.join(root, ref);
    if (!fs.existsSync(target)) {
      throw new Error(`Missing ${htmlName} asset reference: ${ref}`);
    }
    referenced.add(path.relative(root, target));
    assetCount++;
  }
}

const stylesDir = path.join(root, 'src', 'styles');
for (const cssFile of fs.readdirSync(stylesDir)) {
  if (!cssFile.endsWith('.css')) continue;
  const full = path.join(stylesDir, cssFile);
  const css = fs.readFileSync(full, 'utf8');
  for (const m of css.matchAll(/@import\s+["']([^"']+)["']/g)) {
    const target = path.resolve(stylesDir, m[1]);
    if (!fs.existsSync(target)) {
      throw new Error(`Missing @import in src/styles/${cssFile}: ${m[1]}`);
    }
    referenced.add(path.relative(root, target));
    assetCount++;
  }
}

const srcFiles = walk(path.join(root, 'src'), /\.(js|css)$/).map(f => path.relative(root, f));
const orphans = srcFiles.filter(f => !referenced.has(f));
if (orphans.length) {
  throw new Error(`Orphaned files in src/ not referenced by HTML or CSS @import:\n  ${orphans.join('\n  ')}`);
}

console.log(`check: ${files.length} JS files syntax-checked, ${assetCount} asset refs verified, ${srcFiles.length} src/ files accounted for`);
