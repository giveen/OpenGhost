'use strict';
// Chat width (chat-width.js) and transparency (transparency.js): the width lands on <html> and is kept, an
// unknown width is refused, and a reply's backstage (its thinking and its tool calls with what came back) is
// read out of its steps in order. Real source in VMs, DOM stand-ins, no network or model touched.
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const results = [];
const check = (name, actual, expected) => results.push({ name, pass: JSON.stringify(actual) === JSON.stringify(expected), actual, expected });

function store(initial = {}) {
 const kept = new Map(Object.entries(initial));
 return {
  kept,
  localStorage: {
   get length() { return kept.size; },
   getItem: key => kept.has(key) ? kept.get(key) : null,
   setItem: (key, value) => kept.set(key, String(value)),
  },
 };
}

// Chat width.
{
 const { kept, localStorage } = store();
 const context = { window: {}, localStorage, document: { documentElement: { dataset: {} } } };
 vm.createContext(context);
 vm.runInContext(read('src/core/chat-width.js'), context);
 const { ChatWidth } = context.window;
 const seen = [];
 ChatWidth.onChange(choice => seen.push(choice));
 check('The width starts narrow and lands on <html>', [ChatWidth.choice, context.document.documentElement.dataset.chatWidth], ['narrow', 'narrow']);
 ChatWidth.set('wide');
 check('Wide is kept and painted', [ChatWidth.choice, kept.get('openghost.chatWidth'), context.document.documentElement.dataset.chatWidth], ['wide', 'wide', 'wide']);
 ChatWidth.set('bogus');
 check('An unknown width is refused', [ChatWidth.choice, seen], ['wide', ['wide']]);
 ChatWidth.set('full');
 check('Full follows', [ChatWidth.choice, seen], ['full', ['wide', 'full']]);
}

// Transparency.
{
 const { kept, localStorage } = store();
 const context = {
  window: {},
  localStorage,
  I18n: { t: (key, params = {}) => params.count == null ? key : key.replace('{count}', params.count) },
  document: { querySelectorAll: () => [], createElement: () => ({}) },
 };
 context.window.I18n = context.I18n;
 vm.createContext(context);
 vm.runInContext(read('src/chat/transparency.js'), context);
 const { Transparency } = context.window;
 check('Transparency starts off', Transparency.on, false);
 Transparency.set(true);
 check('On is kept', [Transparency.on, kept.get('openghost.transparency')], [true, '1']);
 const entry = {
  reasoning: '  first the files, then the tests  ',
  steps: [
   { role: 'assistant', content: 'Looking first.', tool_calls: [
    { id: 'c1', function: { name: 'run_bash', arguments: JSON.stringify({ command: 'ls -la', description: 'List the folder' }) } },
    { id: 'c2', function: { name: 'read_file', arguments: { path: 'notes.txt' } } },
   ] },
   { role: 'tool', tool_call_id: 'c1', content: 'notes.txt\n  12 bytes' },
   { role: 'tool', tool_call_id: 'c2', content: 'hello' },
   { role: 'assistant', content: 'Done.' },
  ],
 };
 check('Calls pair with the results that answered them, in order', Transparency.data(entry), {
  thinking: '  first the files, then the tests  ',
  tools: [
   { name: 'run_bash', arg: 'ls -la', result: 'notes.txt\n  12 bytes' },
   { name: 'read_file', arg: 'notes.txt', result: 'hello' },
  ],
 });
 check('A reply with neither thinking nor calls has nothing to show', Transparency.data({ steps: [] }), { thinking: '', tools: [] });
 check('Broken arguments are an empty summary, not a thrown error', Transparency.data({ steps: [{ tool_calls: [{ id: 'x', function: { name: 'noop', arguments: '{broken' } }] }] }).tools[0].arg, '');
}

// In the app: the widths are scoped to .main, and chat.js keeps the thinking and attaches the panel.
{
 const tokens = read('src/styles/tokens.css'), chat = read('src/chat/chat.js');
 check('Wide and full widen .main only', [
  tokens.includes('[data-chat-width="wide"] .main'),
  tokens.includes('--composer-max-width: min(100% - 56px, 1320px)'),
  tokens.includes('[data-chat-width="full"] .main'),
 ], [true, true, true]);
 check('The streamed thinking is kept on the entry and the panel goes on restored and live replies', [
  chat.includes('part.entry.reasoning = stream.reasoning'),
  chat.includes('window.Transparency?.attach(el, entry)'),
  chat.includes('window.Transparency?.attach(view.el, entry)'),
 ], [true, true, true]);
}

const failed = results.filter(item => !item.pass);
for (const item of results) console.log(`${item.pass ? 'ok  ' : 'FAIL'} ${item.name}${item.pass ? '' : `\n     got      ${JSON.stringify(item.actual)}\n     expected ${JSON.stringify(item.expected)}`}`);
console.log(`\n${results.length - failed.length} of ${results.length} passed`);
process.exit(failed.length ? 1 : 0);
