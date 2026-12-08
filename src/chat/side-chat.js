(() => {
'use strict';
const { ASK, COMPACT, CONTEXT, Desk, STACK, TOOL_NOTES, UNDONE, assistantStep, blocks, compactRoom, drop, estimate, imageStep, join, parts, sharedKinds, snapshot, spend, splitQuotes, tokens } = window._ChatHelpers;
// What the model of the mini chat is told, in notes from the app between the chat and the mini chat's own messages.
const SIDE = {
 note: [
  'This note comes from the app, not from the user.',
  '# Mini chat',
  'Everything above is the main conversation, as it stands right now. What follows is the mini chat: a small side window the user opened over it for quick questions about it, or about anything else.',
  '- Answer briefly and to the point.',
  '- Nothing from the mini chat goes into the main conversation: the agent working there never sees these questions or your answers.',
  '- The mini chat keeps its messages while the user goes back to the main conversation. Where the main conversation moved on in between, a note says so: answers before such a note may be out of date, so go by the main conversation as it is now.',
 ].join('\n'),
 busy: '- The agent of the main conversation is still working on its latest request, so its last steps may be missing above.',
 moved: 'This note comes from the app, not from the user: here the user went back to the main conversation, and it has moved on since. The main conversation above is as it stands now; the side questions and answers before this note were asked earlier.',
 compacted: 'This note comes from the app, not from the user. It is about the mini chat, not the main conversation.',
 // The mini chat folds its own messages away only once they take this share of the model's window: the chat compacts itself.
 share: 0.05,
};

function movedNotice() {
 const el = document.createElement('div');
 el.className = 'thread-compact thread-moved';
 el.innerHTML = STACK;
 const text = document.createElement('span');
 text.className = 'thread-compact-text';
 text.textContent = I18n.t('mini.moved');
 el.append(text);
 return el;
}

// The mini chat over a chat. It keeps its own messages with that chat, and reads the chat afresh for every request, so a
// question asked after the chat has moved on is answered against the chat as it is now. Its request opens exactly like the
// chat's own, the same system prompt and the same history, so the provider serves that part from the cache the chat has
// already paid for; the mini chat's own words come after it.
class SideChat extends window.Chat {
 constructor({ library, origin, model, effort = '', ...options }) {
  const state = { seen: 0 };
  const record = { id: origin.id, title: '', folder: origin.record.folder, created: 0, updated: 0, pinned: false, named: true, model, economy: origin.record.economy, ghost: origin.record.ghost, effort: effort || origin.record.effort || origin.effort || '', speed: origin.record.speed || origin.speed || 'standard', mode: origin.record.mode || origin.mode || options.settings.mode, memoryOff: origin.record.memoryOff, temporary: origin.record.temporary, preset: origin.record.preset, instructions: origin.record.instructions, label: origin.record.label };
  if (library.isHome(origin.record)) record.space = origin.record.space;
  if (origin.record.session) record.session = origin.record.session;
  super({ ...options, library: {
   folders: [],
   chats: [record],
   chat: id => id === record.id ? record : null,
   update: (id, changes) => id === record.id ? Object.assign(record, changes) : null,
   conversation: id => library.side(id).then(body => { state.seen = body.seen; if (body.effort) record.effort = body.effort; if (body.speed) record.speed = body.speed; if (body.mode) record.mode = body.mode; return body; }),
   saveMessages: (id, messages, tokens) => library.saveSide(id, { messages, tokens, seen: state.seen, effort: record.effort, speed: record.speed, mode: record.mode }),
   clear: id => library.clearSide(id),
   isProtected: () => false,
   // The chat the mini chat is opened over may be protected, and then so is what is said here.
   guarded: () => library.isProtected(origin.id),
   isLocked: () => false,
   relock() {},
   isHome: chat => library.isHome(chat),
   cwdOf: chat => library.cwdOf(chat),
   // The same private record as the chat this mini chat belongs to. Another chat's mini chat has its own origin, so it never reaches this one.
   record: () => library.record(origin.id),
   saveRecord: (_id, text) => library.saveRecord(origin.id, text),
   // The mini chat shares only its own main chat's ASK exceptions.
   permissions: () => library.permissions(origin.id),
   allowPermission: (_id, rule, signal) => library.allowPermission(origin.id, rule, signal),
  } });
  this.warmLimit = Infinity;
  this.state = state;
  this.origin = origin;
  this.waiting = null;
  this.driving = null;
 }

 setMode(value) {
  if (!super.setMode(value)) return false;
  const conv = this.active;
  if (conv?.record) this.library.saveMessages(conv.id, conv.messages, conv.tokens);
  return true;
 }

 setEffort(value) {
  if (!super.setEffort(value)) return false;
  const conv = this.active;
  if (conv?.record) this.library.saveMessages(conv.id, conv.messages, conv.tokens);
  return true;
 }

 get hasMessages() {
  return !!this.active?.record && this.active.messages.some(entry => entry.role === 'user');
 }

 setSpeed(value) {
  if (!super.setSpeed(value)) return false;
  const conv = this.active;
  if (conv?.record) this.library.saveMessages(conv.id, conv.messages, conv.tokens);
  return true;
 }

 // A mini chat is forked along with its chat, not on its own.
 get forkable() {
  return false;
 }

 // A plan is shown at the top of its chat: the mini chat's agent, asked things on the side, keeps none.
 toolSchemas(conv = null) {
  return super.toolSchemas(conv && this.origin).filter(tool => tool.function.name !== 'plan');
 }

 replied(conv, text) {
  window.Notify?.replied(`mini:${this.origin.id}`, `${I18n.t('mini.title')} · ${this.origin.record?.title || ''}`, text);
 }

 // The chat has changed since the latest question asked here.
 get behind() {
  return this.hasMessages && (this.origin.record?.updated || 0) > this.state.seen;
 }

 // Opens the mini chat's own messages, and where the chat has moved on since, a line says the mini chat caught up with it.
 async start() {
  await this.open(this.origin.id);
  if (!this.behind) return;
  this.waiting = movedNotice();
  this.active.list.append(this.waiting);
  this.pin();
 }

 send(text, attachments = []) {
  const conv = this.active;
  if (!conv?.record) return false;
  if (conv.turn) return super.send(text, attachments);
  const mark = this.behind ? { role: 'moved' } : null, seen = this.state.seen;
  if (mark) {
   conv.messages.push(mark);
   if (!this.waiting) conv.list.append(this.waiting = movedNotice());
  }
  this.state.seen = this.origin.record?.updated || 0;
  if (!super.send(text, attachments)) {
   if (mark) drop(conv.messages, mark);
   this.state.seen = seen;
   return false;
  }
  if (mark) this.nodes.set(mark, this.waiting);
  this.waiting = null;
  return true;
 }

 history(conv) {
  const model = this.modelOf(conv);
  const own = conv.messages.map(entry => {
   if (entry.role === 'moved') return { role: 'user', content: SIDE.moved };
   // An answer another model wrote goes back without its signed blocks, which only that model can read.
   if (entry.role === 'assistant' && entry.steps && entry.model && entry.model !== model) return { ...entry, steps: entry.steps.map(({ native, ...step }) => step) };
   return entry;
  });
  const note = [SIDE.note, this.origin.turn ? SIDE.busy : ''].filter(Boolean).join('\n');
  // A summary of the mini chat's own start stays a note after the chat: as a system message it would change the prompt's start.
  const side = super.history({ messages: own }).map(message => message.role === 'system' ? { role: 'user', content: `${SIDE.compacted}\n\n${message.content}` } : message);
  return [...super.history({ messages: snapshot(this.origin.messages) }), { role: 'user', content: note }, ...side];
 }

 // The mini chat's request opens with the chat itself, and the chat has paid for a cache that ends where it ends: the
 // mark goes on the chat's last message, however many of the mini chat's own have come after it.
 seam(conv, messages) {
  return messages.findIndex(message => message.role === 'user' && typeof message.content === 'string' && message.content.startsWith(SIDE.note)) - 1;
 }

 async compactIfNeeded(conv, turn) {
  if (estimate(super.history(conv)) < this.settings.windowOf(turn.config.id) * SIDE.share) return;
  await super.compactIfNeeded(conv, turn);
 }

 entryView(entry, last, later) {
  return entry.role === 'moved' ? movedNotice() : super.entryView(entry, last, later);
 }

 // The mini chat's agent reads the chat's routines in the chat itself; changing them is the chat's own agent's work.
 routinable() {
  return false;
 }

 // The mini chat's agent has a browser tab of its own, so it and the chat's agent can both use the browser at once.
 seat(conv) {
  return conv;
 }

 // The mini chat's model reads the chat too, so the videos and PDFs attached there are the user's to show here as well.
 attachedFiles(conv) {
  const main = super.attachedFiles({ messages: this.origin.messages }), own = super.attachedFiles(conv);
  return { videos: [...main.videos, ...own.videos], pdfs: [...main.pdfs, ...own.pdfs] };
 }

 run(conv, prompt, config, bubble) {
  return this.driving = super.run(conv, prompt, config, bubble);
 }

 resume(conv, config) {
  return this.driving = super.resume(conv, config);
 }

 // Resolves once no reply is being written here and what the last one wrote is on its way to the disk.
 idle() {
  return Promise.resolve(this.driving).catch(() => {});
 }

 // Starts the mini chat over: its messages go, from the screen and from the disk.
 clear() {
  const conv = this.active;
  if (!conv?.record) return Promise.resolve();
  this.abort(conv);
  this.disposeBrowserCard(conv, true);
  window.BrowserPanel?.releaseHeld?.(conv);
  conv.messages = [];
  conv.tokens = 0;
  this.state.seen = 0;
  this.waiting = null;
  conv.list.replaceChildren();
  this.main.classList.add('is-empty');
  this.syncBottom();
  this.onChange();
  return this.library.clear(conv.id);
 }
}

window.SideChat = SideChat;
})();
