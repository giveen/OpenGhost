(() => {
'use strict';

// How wide the chat column is (Settings → Appearance → Chat width): narrow is the measure the text has always
// had, wide is the width the drawings already use, full is the whole pane. It lands on <html> before the first
// paint, like the theme, so the column never jumps while the app loads. The widths themselves are in tokens.css,
// scoped to .main: the mini and quick chats keep their narrow column.
const CHOICES = ['narrow', 'wide', 'full'];
const DEFAULT = 'narrow';
const KEY = 'openghost.chatWidth';

const root = document.documentElement;
const listeners = new Set();

function saved() {
 let value = null;
 try { value = localStorage.getItem(KEY); } catch {}
 return CHOICES.includes(value) ? value : DEFAULT;
}

let choice = saved();

function paint() {
 root.dataset.chatWidth = choice;
 for (const listener of listeners) listener(choice);
}

paint();

window.ChatWidth = {
 CHOICES,
 get choice() { return choice; },
 set(next) {
  if (!CHOICES.includes(next) || next === choice) return;
  choice = next;
  try { localStorage.setItem(KEY, next); } catch {}
  paint();
 },
 onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
 },
 // The pick is kept in localStorage, which the window that changed it shares: another window takes it as it stands.
 sync() {
  const next = saved();
  if (next === choice) return;
  choice = next;
  paint();
 },
};
})();
