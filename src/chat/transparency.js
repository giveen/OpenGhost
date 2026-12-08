(() => {
'use strict';

// Settings → Appearance → Transparency: under each reply, an "Activity" panel that shows what the reply otherwise
// keeps backstage — the model's thinking (kept on the entry as `reasoning` while it streams, chat.js), every tool
// call with what it was given, and what came back. Off by default; the panel is built only while it is on, and a
// reply that thought nothing and called nothing gets none. Everything is set as text: tool output is untrusted.
const KEY = 'openghost.transparency';
const MOST = { reasoning: 100000, result: 4000, arg: 240 };
const ARG_KEYS = ['command', 'path', 'url', 'query', 'file_path', 'name', 'title', 'text'];

const saved = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
let on = saved();
const listeners = new Set();

const text = value => typeof value === 'string' ? value : value == null ? '' : String(value);

function argsOf(call) {
 let args = call?.function?.arguments;
 if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = null; } }
 if (!args || typeof args !== 'object') return '';
 for (const key of ARG_KEYS) if (typeof args[key] === 'string' && args[key].trim()) return args[key].trim();
 return '';
}

// What a reply holds backstage, in order: its thinking, then each call with the result that answered it.
// A harness's own calls (Antigravity's, kept display-only on the entry as agyTools) follow in the order
// they were seen, with their titles and where they ended.
function data(entry) {
 const tools = [];
 for (const step of entry?.steps || []) {
  for (const call of step.tool_calls || []) {
   const result = (entry.steps || []).find(next => next.role === 'tool' && next.tool_call_id === call.id);
   tools.push({ name: call.function?.name || '', arg: argsOf(call), result: text(result?.content) });
  }
 }
 for (const tool of entry?.agyTools || []) {
  const arg = [tool.title, tool.status === 'completed' ? '' : tool.status].filter(Boolean).join(' · ');
  tools.push({ name: tool.name || '', arg, result: '' });
 }
 return { thinking: text(entry?.reasoning), tools };
}

function pre(body, className) {
 const el = document.createElement('pre');
 el.className = className;
 el.textContent = body.length > MOST.result ? `${body.slice(0, MOST.result)}…` : body;
 return el;
}

function build(entry) {
 const { thinking, tools } = data(entry);
 if (!thinking.trim() && !tools.length) return null;
 const panel = document.createElement('details');
 panel.className = 'transparency';
 const head = document.createElement('summary');
 head.className = 'transparency-head';
 head.textContent = tools.length ? `${I18n.t('transparency.activity')} (${tools.length})` : I18n.t('transparency.activity');
 panel.append(head);
 if (thinking.trim()) {
  const section = document.createElement('div');
  section.className = 'transparency-section';
  const label = document.createElement('span');
  label.className = 'transparency-label';
  label.textContent = I18n.t('transparency.thinking');
  section.append(label, pre(thinking.trim(), 'transparency-thinking'));
  panel.append(section);
 }
 for (const tool of tools) {
  const section = document.createElement('div');
  section.className = 'transparency-section';
  const label = document.createElement('span');
  label.className = 'transparency-label';
  label.textContent = tool.arg ? `${tool.name} · ${tool.arg.slice(0, MOST.arg)}` : tool.name;
  section.append(label);
  if (tool.result.trim()) section.append(pre(tool.result.trim(), 'transparency-result'));
  panel.append(section);
 }
 return panel;
}

// The panel under the reply's words, before its toolbar; one already there is replaced, so refreshes never stack.
function attach(el, entry) {
 el.querySelector(':scope > .transparency')?.remove();
 if (!on) return null;
 const panel = build(entry);
 if (!panel) return null;
 const tools = el.querySelector(':scope > .message-tools');
 if (tools) tools.before(panel);
 else el.append(panel);
 return panel;
}

// Every reply on screen takes the new setting at once: panels come off, or go on where the reply has anything to show.
function refresh(root = document) {
 for (const el of root.querySelectorAll('.message.is-assistant')) {
  if (el.__entry) attach(el, el.__entry);
 }
}

window.Transparency = {
 MOST,
 get on() { return on; },
 data,
 build,
 attach,
 refresh,
 set(next) {
  next = !!next;
  if (next === on) return;
  on = next;
  try { localStorage.setItem(KEY, next ? '1' : '0'); } catch {}
  refresh();
  for (const listener of listeners) listener(on);
 },
 onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 },
 sync() {
  const next = saved();
  if (next === on) return;
  on = next;
  refresh();
  for (const listener of listeners) listener(on);
 },
};
})();
