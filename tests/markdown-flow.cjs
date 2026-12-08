'use strict';
// A line of steps with arrows (markdown.js, flowParts) is drawn as chips; bold written across an arrow is closed in
// each chip, never left as a lone ** (seen on DeepSeek 2026-11-27: «**scanf stores → give an address (`&`)**»).
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const root = path.join(__dirname, '..');
let passed = 0, failed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail && !ok ? ` — ${detail}` : ''}`); };
const window = { I18n: { lang: 'ru', t: key => key }, matchMedia: () => ({ matches: false }) };
const sandbox = { window, console, I18n: window.I18n, document: { createElement: () => ({}) } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'src/blocks/highlight.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(root, 'src/blocks/markdown.js'), 'utf8'), sandbox);
const html = window.Markdown.blocks('In short: **scanf stores → give an address (`&`)**. **printf takes → give a value (without `&`)**.').join('');
check('a line with arrows is drawn as chips', /md-flow/.test(html) && (html.match(/md-chip/g) || []).length === 3);
check('bold across an arrow leaves no ** in any chip', !html.includes('**'), html);
check('...and stays bold on both sides of the arrow', /<strong>scanf stores<\/strong>/.test(html) && /<strong>give an address/.test(html) && /<strong>printf takes<\/strong>/.test(html) && /<strong>give a value/.test(html), html);
const plain = window.Markdown.blocks('Input → **check** → output').join('');
check('bold inside one chip is untouched', /<strong>check<\/strong>/.test(plain) && !plain.includes('**'), plain);
// A drawing's label with quotes escaped as in code (DeepSeek: -->|"scanf(\"%d\", &a)"|) shows the quotes, no slashes.
const src = fs.readFileSync(path.join(root, 'src/blocks/diagram.js'), 'utf8'), from = src.indexOf('function cleanLabel(text) {');
const cleanLabel = vm.runInNewContext(`(${src.slice(from, from + src.slice(from).match(/^[\s\S]*?\r?\n\}/)[0].length)})`);
const label = cleanLabel('"scanf(\\"%d\\", &a)<br/>you gave the number: 42"');
check('a drawing label keeps escaped quotes as quotes, without their slashes', label === 'scanf("%d", &a)\nyou gave the number: 42', JSON.stringify(label));
console.log(`\n${passed} checks passed${failed ? `, ${failed} failed` : ''}`);
process.exit(failed ? 1 : 0);
