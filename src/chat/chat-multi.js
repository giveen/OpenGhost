(() => {
'use strict';
const { COMPACT, CONTEXT, FUSE_NOTE, HOLD, PAD, THINK, TOOL_NOTES, UNDONE, addUp, assistantStep, compactRoom, cut, dropped, estimate, flat, imageStep, join, keptSpan, keptTurns, parts, pieces, reducedMotion, replyText, slim, spend, tokens, transcript, unsigned, withNote, withPictures, nextUseSeq } = window._ChatHelpers;

class ChatMulti {
 slotConfig(conv, slot) {
  const id = this.settings.resolve(slot?.model);
  const cfg = this.settings.configFor(id, slot?.effort || '');
  const wanted = slot?.speed || 'standard';
  return { ...cfg, speed: cfg.fast && wanted === 'fast' ? 'fast' : 'standard' };
 }

 slotStateOf(conv, slotId, config = null) {
  conv.slotState ||= new Map();
  let state = conv.slotState.get(slotId);
  if (!state) {
   state = { tokens: 0, real: 0, ratio: 1, base: 0, sent: 0 };
   conv.slotState.set(slotId, state);
   if (conv.messages?.length) this.seedSlotState(conv, slotId, state, config);
  }
  return state;
 }

 seedSlotState(conv, slotId, state, config = null) {
  const msgs = conv.messages || [];
  let compactAt = -1;
  for (let k = msgs.length - 1; k >= 0; k--) {
   if (msgs[k]?.role === 'compact' && (!msgs[k].slot || msgs[k].slot === slotId)) { compactAt = k; break; }
  }
  // Find the most recent response for this exact slot after its last compaction.
  for (let k = msgs.length - 1; k > compactAt; k--) {
   const item = msgs[k];
   if (item?.role === 'assistant' && item.chosen && item.context > 0 && (!config || item.model === config.id)) {
    const after = msgs.slice(k + 1).filter(m => m.role === 'user');
    state.real = item.context;
    state.tokens = item.context + (after.length ? estimate(after) : 0);
    return;
   }
   if (item?.role === 'multi') {
    const resp = (item.responses || []).find(r => r.slot === slotId && r.context > 0);
    if (resp && (!config || resp.model === config.id)) {
     const after = msgs.slice(k + 1).filter(m => m.role === 'user');
     state.real = resp.context;
     state.tokens = resp.context + (after.length ? estimate(after) : 0);
     return;
    }
   }
  }
  // New slot joined mid-conversation or restored from legacy single-model turns: estimate from its lane history.
  const hist = this.historyForSlot(conv, slotId, config?.id || '');
  state.real = 0;
  state.tokens = hist.length ? estimate(hist) + (state.base || conv.base || 0) : 0;
 }

 hydrateSlotStates(conv) {
  conv.slotState = new Map();
  const slots = this.slotsOf(conv);
  for (const slot of slots) this.slotStateOf(conv, slot.id, this.slotConfig(conv, slot));
 }

 spanForSlot(conv, config, state = null) {
  const size = this.settings.windowOf(config.id), value = this.economyOf(conv);
  const base = state?.base || conv.base || 0;
  const plan = window.Economy?.limit(this.settings.find(config.id), value, size, base) || { limit: Math.floor(size * (1 - CONTEXT.reserve)), window: size, on: false };
  plan.room = plan.on ? Math.floor(plan.limit / (1 - CONTEXT.reserve)) : size;
  return plan;
 }

 aheadForSlot(state, used, plan) {
  if (!plan.on) return used;
  const guessed = Math.max(0, used - (state?.real || 0));
  return Math.ceil(used + guessed * ((state?.ratio || 1) - 1));
 }

 slotContextInfo(conv, slot) {
  if (!conv || !slot) return { used: 0, limit: 0, window: 0, fill: 0, economyOn: false, compacting: false };
  const cfg = this.slotConfig(conv, slot);
  const state = this.slotStateOf(conv, slot.id, cfg);
  const plan = this.spanForSlot(conv, cfg, state);
  const used = state.tokens || 0;
  const denom = plan.on ? plan.limit : (plan.window || this.settings.windowOf(cfg.id));
  const lane = conv.turn?.lanes?.get?.(slot.id);
  return {
   used,
   limit: plan.limit,
   window: plan.window || this.settings.windowOf(cfg.id),
   fill: denom > 0 ? Math.min(1, used / denom) : 0,
   economyOn: !!plan.on,
   compacting: lane?.state === 'compacting',
  };
 }

 saveSlots(conv, slots) {
  if (!conv || !this.isPlainChat(conv)) return false;
  const clean = Array.isArray(slots) ? slots.slice(0, MultiChat.MAX_MODELS).map(s => {
   const cfg = this.slotConfig(conv, s);
   return { id: s.id, model: cfg.id, effort: cfg.effort, speed: cfg.speed };
  }) : [];
  if (clean.length <= 1) {
   const only = clean[0] || null;
   const patch = only ? { model: only.model, effort: only.effort, speed: only.speed, models: undefined } : { models: undefined };
   if (conv.record) {
    delete conv.record.models;
    this.library.update(conv.id, patch);
   } else {
    conv.models = null;
    if (only) { conv.model = only.model; conv.effort = only.effort; conv.speed = only.speed; }
   }
   this.onChange();
   return true;
  }
  const primary = clean[0];
  if (conv.record) {
   this.library.update(conv.id, { models: clean, model: primary.model, effort: primary.effort, speed: primary.speed });
  } else {
   conv.models = clean;
   conv.model = primary.model;
   conv.effort = primary.effort;
   conv.speed = primary.speed;
  }
  for (const slot of clean) this.slotStateOf(conv, slot.id, this.slotConfig(conv, slot));
  this.onChange();
  return true;
 }

 addModel(id) {
  const conv = this.active;
  if (!conv || conv.turn || conv.locked || !this.isPlainChat(conv) || window.openghost?.quick || !window.MultiChat) return false;
  const resolved = this.settings.resolve(id);
  if (!resolved) return false;
  let slots = this.slotsOf(conv);
  if (!slots.length) {
   const cur = this.config(conv);
   slots = [{ id: 's1', model: cur.id, effort: cur.effort, speed: cur.speed }];
   if (conv.tokens > 0) {
    conv.slotState ||= new Map();
    conv.slotState.set('s1', { tokens: conv.tokens, real: conv.real || 0, ratio: conv.ratio || 1, base: conv.base || 0, sent: conv.sent || 0 });
   }
  }
  if (slots.length >= MultiChat.MAX_MODELS) return false;
  const cfg = this.settings.configFor(resolved, '');
  const slotId = MultiChat.makeSlotId(slots);
  slots.push({ id: slotId, model: cfg.id, effort: cfg.effort, speed: 'standard' });
  return this.saveSlots(conv, slots);
 }

 toggleModelInMulti(id) {
  const conv = this.active;
  if (!conv || conv.turn || conv.locked || !this.isPlainChat(conv) || window.openghost?.quick || !window.MultiChat) return false;
  const resolved = this.settings.resolve(id);
  if (!resolved) return false;
  const slots = this.slotsOf(conv);
  if (slots.length >= 2) {
   const hit = slots.findIndex(s => s.model === resolved);
   if (hit >= 0) return this.removeModelSlot(slots[hit].id);
   return this.addModel(resolved);
  }
  if (resolved === this.modelOf(conv)) return false;
  return this.addModel(resolved);
 }

 removeModelSlot(slotId) {
  const conv = this.active;
  if (!conv || conv.turn || conv.locked || !this.isPlainChat(conv)) return false;
  const slots = this.slotsOf(conv);
  if (slots.length < 2) return false;
  const next = slots.filter(s => s.id !== slotId);
  if (next.length === slots.length) return false;
  if (next.length === 1) {
   const kept = conv.slotState?.get(next[0].id);
   if (kept) {
    conv.tokens = kept.tokens || conv.tokens;
    conv.real = kept.real || 0;
    conv.ratio = kept.ratio || 1;
    conv.base = kept.base || conv.base;
    conv.sent = kept.sent || 0;
   }
  }
  return this.saveSlots(conv, next);
 }

 replaceModelSlot(slotId, id) {
  const conv = this.active;
  if (!conv || conv.turn || conv.locked || !this.isPlainChat(conv)) return false;
  const slots = this.slotsOf(conv);
  const idx = slots.findIndex(s => s.id === slotId);
  if (idx < 0) return false;
  const resolved = this.settings.resolve(id);
  if (!resolved || slots[idx].model === resolved) return true;
  const cfg = this.settings.configFor(resolved, slots[idx].effort);
  slots[idx] = { id: slotId, model: cfg.id, effort: cfg.effort, speed: cfg.fast && slots[idx].speed === 'fast' ? 'fast' : 'standard' };
  // Model changed in this slot: invalidate prompt cache seam & re-estimate token count for the new model's window.
  conv.slotState?.delete(slotId);
  return this.saveSlots(conv, slots);
 }

 setSlotEffort(slotId, value) {
  const conv = this.active;
  if (!conv || conv.turn || conv.locked || !this.isPlainChat(conv)) return false;
  const slots = this.slotsOf(conv);
  const slot = slots.find(s => s.id === slotId);
  if (!slot) return false;
  const cfg = this.settings.configFor(slot.model, value);
  if (!cfg.efforts?.includes(value)) return false;
  if (slot.effort === value) return true;
  slot.effort = value;
  return this.saveSlots(conv, slots);
 }

 setSlotSpeed(slotId, value) {
  const conv = this.active;
  if (!conv || conv.turn || conv.locked || !this.isPlainChat(conv) || !['standard', 'fast'].includes(value)) return false;
  const slots = this.slotsOf(conv);
  const slot = slots.find(s => s.id === slotId);
  if (!slot) return false;
  const cfg = this.settings.configFor(slot.model, slot.effort);
  if (value === 'fast' && !cfg.fast) return false;
  if (slot.speed === value) return true;
  slot.speed = value;
  return this.saveSlots(conv, slots);
 }

 continueWithSlot(conv, entry, slotId) {
  if (!conv || conv.locked || !this.isPlainChat(conv)) return false;
  return this.pickSlot(conv, entry, slotId, { solo: true });
 }

 // ---- «Сравнить с…»: a second opinion on the last reply of a one-model chat ----------------------------------------

 // The last reply of a one-model chat (its parts) and the message it answers; null when there is none to compare.
 // Pills the reply left after it (a memory kept, a note made) stay where they are.
 secondTarget(conv = this.active) {
  if (!conv?.record || conv.turn || conv.locked || !this.isPlainChat(conv) || window.openghost?.quick || !window.MultiChat) return null;
  if (this.slotsOf(conv).length >= 2 || this.pendingMulti(conv)) return null;
  const messages = conv.messages || [], parts = [];
  let k = messages.length - 1;
  for (; k >= 0; k--) {
   const role = messages[k]?.role;
   if (role === 'assistant') parts.unshift(messages[k]);
   else if (role === 'user' || role === 'multi' || role === 'compact' || role === 'fork') break;
  }
  if (!parts.length || messages[k]?.role !== 'user' || !parts.some(part => part.content?.trim())) return null;
  return { user: messages[k], parts };
 }

 askSecond(button) {
  const conv = this.active, target = this.secondTarget(conv);
  if (!target || !target.parts.includes(button.closest('.message')?.__entry)) return;
  MultiChat.dealSign(button);
  const from = target.parts.findLast(part => part.model)?.model || this.modelOf(conv);
  this.onSecondOpinion?.(button, id => this.secondOpinion(conv, id), from);
 }

 // The reply becomes the first card of a turn of two; the model picked writes the second beside it, to the same
 // message. Choose keeps one of them, as after any comparison.
 secondOpinion(conv, modelId) {
  const target = this.secondTarget(conv);
  if (!target || this.active !== conv || !modelId) return false;
  const { user: userEntry, parts } = target;
  const own = this.config(conv);
  const slotB = { model: this.settings.resolve(modelId), effort: own.effort, speed: own.speed };
  const cfgB = this.slotConfig(conv, slotB);
  if (!cfgB.ready) { this.settings.open(I18n.t('settings.key.needed'), cfgB.provider); return false; }
  const els = [...conv.list.children].filter(el => parts.includes(el.__entry));
  if (!els.length) return false;
  const idA = MultiChat.makeSlotId([]), idB = MultiChat.makeSlotId([{ id: idA }]);
  Object.assign(slotB, { id: idB, model: cfgB.id, effort: cfgB.effort || '', speed: cfgB.speed || 'standard' });
  const last = parts.at(-1), modelA = parts.findLast(part => part.model)?.model || own.id, mine = modelA === own.id;
  const respA = {
   slot: idA,
   own: true,
   model: modelA,
   name: this.settings.find(modelA)?.name || last.modelName || modelA,
   effort: last.effort ?? (mine ? own.effort : ''),
   speed: last.speed || (mine ? own.speed : 'standard'),
   content: parts.map(part => part.content?.trim()).filter(Boolean).join('\n\n'),
   steps: parts.flatMap(part => part.steps || []),
   at: parts[0].at ?? Date.now(),
   doneAt: 0,
   status: 'done',
   error: '',
   errorCode: '',
   errorStatus: 0,
   finish: '',
   compacted: 0,
   context: last.context || 0,
  };
  for (const part of parts) if (part.usage) addUp(respA.usage ||= tokens(), part.usage);
  const carried = parts.flatMap(part => part.extraUsage || []);
  if (carried.length) respA.extraUsage = carried;
  const respB = {
   slot: idB, model: cfgB.id, name: cfgB.name || modelId, effort: cfgB.effort || '', speed: cfgB.speed || 'standard',
   content: '', steps: [], at: Date.now(), doneAt: 0, status: 'streaming', error: '', errorCode: '', errorStatus: 0, finish: '', compacted: 0, context: 0,
  };
  const multiEntry = { role: 'multi', turn: last.turn || parts[0].turn || '', at: parts[0].at ?? Date.now(), picked: '', second: true, responses: [respA, respB] };

  // Where the reply's words stand now, for them to glide from into the first card.
  const fromRect = els[0].querySelector('.message-content')?.getBoundingClientRect() || null;
  const at = conv.messages.indexOf(parts[0]);
  for (const part of parts) conv.messages.splice(conv.messages.indexOf(part), 1);
  conv.messages.splice(at, 0, multiEntry);
  for (const part of parts) this.nodes.delete(part);
  const multiView = new MultiChat.MultiTurnView({ entry: multiEntry, conv, chat: this, live: false });
  els[0].replaceWith(multiView.el);
  for (const el of els.slice(1)) el.remove();
  this.nodes.set(multiEntry, multiView.el);
  multiView.resetForRetry(idB);
  multiView.animateSecond(fromRect, idB);
  window.MessageDates?.sync(conv.list);

  const turn = this.begin(conv, cfgB);
  turn.multi = true;
  turn.second = true;
  turn.retryingSlot = idB;
  turn.lanes = new Map();
  turn.toolLock = Promise.resolve();
  turn.mutated = new Set();
  turn.multiView = multiView;
  this.save(conv);
  this.onChange();
  return this.runSlotLane(conv, turn, multiEntry, multiView, slotB, respB, userEntry)
   .finally(() => this.endMulti(conv, turn, multiEntry, multiView));
 }

 // ---- «Собрать»: one answer made of the best of the others ----------------------------------------------------------

 // The chat's own model (the first of several) reads the answers, and the passages the user kept from them, and writes
 // the one reply; once it is written it is chosen by itself, and the answers it came from go, as after any choice.
 // Should it come to nothing, its card goes and the answers stand as they were.
 fuseSlots(conv, entry, kept = []) {
  if (!conv || conv.turn || conv.locked || entry?.role !== 'multi' || entry.__resolving || entry.picked) return false;
  const answers = (entry.responses || []).filter(r => r.slot !== MultiChat.FUSE && r.content?.trim() && r.status !== 'streaming');
  if (answers.length < 2 || (entry.responses || []).some(r => r.slot === MultiChat.FUSE)) return false;
  const multiView = this.nodes.get(entry)?.__multiView;
  if (!multiView) return false;
  const idx = conv.messages.indexOf(entry);
  let userEntry = null;
  for (let k = idx - 1; k >= 0; k--) if (conv.messages[k]?.role === 'user') { userEntry = conv.messages[k]; break; }
  const slots = this.slotsOf(conv);
  const config = slots.length >= 2 ? this.slotConfig(conv, slots[0]) : this.config(conv);
  if (!config.ready) { this.settings.open(I18n.t('settings.key.needed'), config.provider); return false; }
  const slot = { id: MultiChat.FUSE, model: config.id, effort: config.effort || '', speed: config.speed || 'standard' };
  const resp = {
   slot: MultiChat.FUSE, model: config.id, name: config.name || config.id, effort: config.effort || '', speed: config.speed || 'standard',
   content: '', steps: [], at: Date.now(), doneAt: 0, status: 'streaming', error: '', errorCode: '', errorStatus: 0, finish: '', compacted: 0, context: 0,
  };
  entry.responses.push(resp);
  multiView.addCard(resp, true);
  multiView.setFusing(true);
  const turn = this.begin(conv, config);
  turn.multi = true;
  turn.fusing = true;
  turn.lanes = new Map();
  turn.toolLock = Promise.resolve();
  turn.mutated = new Set();
  turn.multiView = multiView;
  this.onChange();
  const note = FUSE_NOTE(answers.map(r => r.content.trim()), kept.map(text => String(text).trim()).filter(Boolean));
  return this.runSlotLane(conv, turn, entry, multiView, slot, resp, userEntry, { fuse: note, history: slots[0]?.id || MultiChat.FUSE })
   .then(async () => {
    const made = resp.status === 'done' && !!resp.content?.trim();
    turn.resolvedByPick = true;
    await this.endMulti(conv, turn, entry, multiView);
    if (made) return this.pickSlot(conv, entry, MultiChat.FUSE);
    const at = entry.responses.indexOf(resp);
    if (at >= 0) entry.responses.splice(at, 1);
    multiView.removeCard(MultiChat.FUSE);
    multiView.setFusing(false);
    if (resp.status === 'error') multiView.fuseFailed(resp.error);
    this.save(conv);
    this.onChange();
    return false;
   });
 }

 pendingMulti(conv = this.active) {
  if (!conv?.messages?.length || conv.turn) return null;
  for (let k = conv.messages.length - 1; k >= 0; k--) {
   const item = conv.messages[k];
   if (item?.role === 'multi') {
    if ((item.responses || []).some(r => r.content?.trim())) return item;
    return null;
   }
   if (item?.role === 'user' || item?.role === 'assistant') return null;
  }
  return null;
 }

 // Per-slot history for multi-model Chat mode: starts from the latest summary scoped to `slotId` (or shared),
 // carries every shared user message and chosen assistant reply (other variants were discarded on pick),
 // and gives foreign-authored replies as clean plain assistant text.
 historyForSlot(conv, slotId, readerModelId = '', untilEntry = null, activeResp = null) {
  const all = conv.messages || [];
  const cutAt = untilEntry ? all.indexOf(untilEntry) : -1;
  const slice = cutAt >= 0 ? all.slice(0, cutAt) : all;
  let start = -1;
  for (let k = slice.length - 1; k >= 0; k--) {
   if (slice[k]?.role === 'compact' && (!slice[k].slot || slice[k].slot === slotId)) { start = k; break; }
  }
  const out = [];
  if (start >= 0) {
   const entry = slice[start];
   out.push({ role: 'system', content: `${COMPACT.head}\n\n${entry.summary}` });
   if (entry.turns) {
    const beforeLane = MultiChat.laneEntries(slice.slice(0, start), slotId, { includeCompact: false });
    const kept = keptTurns(beforeLane.slice(-entry.turns), entry.room);
    if (kept.length) out.push({ role: 'user', content: COMPACT.kept }, ...kept);
   }
   const afterLane = MultiChat.laneEntries(slice.slice(start + 1), slotId, { includeCompact: false });
   out.push(...this.flatForReader(afterLane, readerModelId));
  } else {
   const lane = MultiChat.laneEntries(slice, slotId, { includeCompact: false });
   out.push(...this.flatForReader(lane, readerModelId));
  }
  if (activeResp?.steps?.length) out.push(...activeResp.steps);
  return out;
 }

 // ---- Multi-model parallel Chat execution -------------------------------------------------------------------------

 runMulti(conv, prompt, bubble, slots = this.slotsOf(conv)) {
  const primary = this.slotConfig(conv, slots[0]);
  const turn = this.begin(conv, primary);
  turn.multi = true;
  turn.lanes = new Map();
  turn.toolLock = Promise.resolve();
  turn.mutated = new Set();
  const now = prompt.at ?? Date.now();
  const userEntry = { role: 'user', text: prompt.text, attachments: prompt.attachments.map(slim), content: prompt.text, at: now };
  conv.messages.push(userEntry);
  if (bubble) this.nodes.set(userEntry, bubble);

  const multiEntry = {
   role: 'multi',
   turn: turn.id,
   at: Date.now(),
   picked: '',
   responses: slots.map(slot => {
    const cfg = this.slotConfig(conv, slot);
    return {
     slot: slot.id,
     model: cfg.id,
     name: cfg.name || slot.model,
     effort: cfg.effort || '',
     speed: cfg.speed || 'standard',
     content: '',
     steps: [],
     at: Date.now(),
     doneAt: 0,
     status: 'streaming',
     error: '',
     errorCode: '',
     errorStatus: 0,
     finish: '',
     compacted: 0,
     context: 0,
    };
   }),
  };
  conv.messages.push(multiEntry);
  const multiView = new MultiChat.MultiTurnView({ entry: multiEntry, conv, chat: this, live: true });
  conv.list.append(multiView.el);
  this.nodes.set(multiEntry, multiView.el);
  turn.multiView = multiView;
  this.onChange();

  return (async () => {
   try {
    await this.compose(conv, userEntry, prompt);
    const added = estimate([userEntry]);
    for (const slot of slots) {
     const st = this.slotStateOf(conv, slot.id, this.slotConfig(conv, slot));
     st.tokens = (st.tokens || 0) + added;
    }
    conv.tokens = Math.max(conv.tokens || 0, ...slots.map(s => this.slotStateOf(conv, s.id).tokens));
    turn.controller.signal.throwIfAborted();
    await Promise.allSettled(slots.map(slot => {
     const resp = multiEntry.responses.find(r => r.slot === slot.id);
     return this.runSlotLane(conv, turn, multiEntry, multiView, slot, resp, userEntry);
    }));
   } catch (error) {
    if (error?.name === 'AbortError') {
     for (const resp of multiEntry.responses) {
      if (resp.status === 'streaming') {
       resp.status = 'stopped';
       resp.doneAt = Date.now();
       multiView.syncCardState(resp.slot);
      }
     }
    }
   }
   await this.endMulti(conv, turn, multiEntry, multiView);
  })();
 }

 // `extra.fuse`: the message for a lane that makes the other answers into one; `extra.history`: the lane whose
 // view of the chat it reads (a fuse reads the first model's).
 async runSlotLane(conv, turn, multiEntry, multiView, slot, resp, userEntry, extra = {}) {
  const config = this.slotConfig(conv, slot);
  const state = this.slotStateOf(conv, slot.id, config);
  const cardView = multiView.cards.get(slot.id);
  const controller = new AbortController();
  const cascade = () => controller.abort();
  if (turn.controller.signal.aborted) controller.abort();
  else turn.controller.signal.addEventListener('abort', cascade, { once: true });

  const lane = {
   slot,
   config,
   slotState: state,
   resp,
   view: cardView,
   multiView,
   controller,
   tool: '',
   toolName: '',
   state: 'streaming',
   writing: false,
   calling: false,
   deed: null,
   thoughtAt: 0,
   thoughtTimer: 0,
   thinkingNext: null,
   retryBudget: { used: 0 },
   compacts: 0,
   overflowTold: false,
   fuse: extra.fuse || '',
   history: extra.history || slot.id,
  };
  turn.lanes.set(slot.id, lane);
  resp.at = Date.now();
  resp.doneAt = 0;
  resp.status = 'streaming';
  resp.error = '';
  resp.errorCode = '';
  resp.errorStatus = 0;
  resp.finish = '';
  this.onChange();

  if (!config.ready) {
   lane.state = 'error';
   resp.status = 'error';
   resp.error = I18n.t('settings.key.needed');
   resp.errorCode = 'unready';
   resp.doneAt = Date.now();
   multiView.syncCardState(slot.id);
   turn.controller.signal.removeEventListener('abort', cascade);
   this.onChange();
   return;
  }

  let error = null, finish = 'stop';
  try {
   for (;;) {
    controller.signal.throwIfAborted();
    // A fuse, and a second opinion in a one-model chat, only read the chat: its own summaries are the chat's.
    if (!lane.fuse && !turn.second) await this.compactIfNeededForSlot(conv, turn, lane, multiEntry, userEntry);
    controller.signal.throwIfAborted();
    const result = await this.requestSlot(conv, turn, lane, multiEntry);
    if (!result) continue; // Transient mid-stream failure triggered reconnect retry.
    const { calls, finish: stopReason } = result;
    finish = stopReason || 'stop';
    const images = [];
    for (const call of calls) {
     const res = controller.signal.aborted
      ? TOOL_NOTES.cancelled
      : await this.useSlotTool(conv, turn, lane, call);
     const output = typeof res === 'string' ? res : res.text;
     resp.steps.push({ role: 'tool', tool_call_id: call.id, content: output });
     state.tokens += Math.ceil(output.length / CONTEXT.chars);
     if (res?.images?.length) images.push(...res.images);
    }
    if (images.length) {
     const step = imageStep(images);
     resp.steps.push(step);
     state.tokens += estimate([step]);
    }
    this.save(conv);
    this.onChange();
    controller.signal.throwIfAborted();
    if (!calls.length) break;
   }
  } catch (e) {
   error = e;
  } finally {
   clearTimeout(lane.thoughtTimer);
   lane.thoughtTimer = 0;
   lane.thinkingNext = null;
   lane.writing = false;
   lane.calling = false;
   turn.controller.signal.removeEventListener('abort', cascade);
  }

  const aborted = error?.name === 'AbortError' || controller.signal.aborted;
  if (cardView?.stream) await cardView.stream.finish().catch(() => {});
  multiView.dismissCardGhost(slot.id);
  resp.doneAt = Date.now();
  if (error && !aborted) {
   lane.state = 'error';
   resp.status = 'error';
   resp.error = error.message || String(error);
   resp.errorCode = error.code || '';
   resp.errorStatus = Number(error.status) || 0;
  } else if (aborted) {
   lane.state = 'stopped';
   resp.status = 'stopped';
  } else {
   lane.state = 'done';
   resp.status = 'done';
   resp.finish = finish;
   if (resp.content?.trim()) turn.text = true;
  }
  multiView.syncCardState(slot.id);
  this.save(conv);
  this.onChange();
 }

 async compactIfNeededForSlot(conv, turn, lane, multiEntry, userEntry) {
  const { slot, config, slotState: state, resp, multiView } = lane;
  const system = (await this.systemFor(conv, config)).map(content => ({ role: 'system', content }));
  const tools = this.chatToolsFor(conv, config);
  const rawBase = estimate(system) + estimate(this.notes(conv, [])) + Math.ceil(JSON.stringify(tools || []).length / CONTEXT.chars) + UserContext.pictures().length * CONTEXT.image;
  state.base = Math.ceil(rawBase * (state.ratio || 1));
  const plan = this.spanForSlot(conv, config, state);
  if (plan.manual && !plan.on) return;
  const computed = state.tokens || (state.base + estimate(this.historyForSlot(conv, slot.id, config.id, multiEntry, resp)));
  if (this.aheadForSlot(state, computed, plan) < plan.limit) return;

  if (plan.on && lane.compacts >= COMPACT.perTurn) {
   if (!lane.overflowTold) {
    lane.overflowTold = true;
    resp.steps.push({ role: 'user', content: COMPACT.overflow });
   }
   return;
  }
  const beforeIdx = userEntry ? conv.messages.indexOf(userEntry) : conv.messages.indexOf(multiEntry);
  if (beforeIdx <= 0) return;
  const slice = conv.messages.slice(0, beforeIdx);
  let lastCompact = -1;
  for (let k = slice.length - 1; k >= 0; k--) {
   if (slice[k]?.role === 'compact' && (!slice[k].slot || slice[k].slot === slot.id)) { lastCompact = k; break; }
  }
  const deltaEntries = MultiChat.laneEntries(slice.slice(lastCompact + 1), slot.id, { includeCompact: false });
  if (!deltaEntries.length) return;
  if (lastCompact >= 0 && estimate(flat(deltaEntries, config.id)) < plan.room * COMPACT.part) return;

  if (plan.on) lane.compacts++;
  lane.state = 'compacting';
  multiView.setCompacting(slot.id, true);
  this.onChange();

  const source = lastCompact >= 0 ? [slice[lastCompact], ...deltaEntries] : deltaEntries;
  const size = Number(config.window) || this.settings.windowOf(config.id);
  const room = compactRoom(plan.on ? { ...config, window: plan.room } : { ...config, window: size });
  const reach = Math.min(COMPACT.total, Math.floor((plan.on ? plan.limit : size) * 0.8 * CONTEXT.chars));
  const partsList = pieces(source, Math.max(Math.floor(reach / 2), reach - Math.ceil(room * CONTEXT.chars) - 4000));
  const costs = [];
  let summary = '';
  try {
   const ask = content => Providers.complete(config, {
    messages: [{ role: 'system', content: COMPACT.prompt }, { role: 'user', content }],
    maxTokens: room,
    signal: lane.controller.signal,
    waited: true,
    onUsage: usage => { costs.push(usage); },
   });
   for (const part of partsList) {
    const prior = summary || (lastCompact >= 0 ? slice[lastCompact].summary : '');
    const input = summary ? `[Summary of what came before]\n${summary}\n\n${part}` : part;
    let written = await ask(input);
    if (!written) { summary = ''; break; }
    const lost = prior ? dropped(prior, written) : [];
    if (lost.length) {
     const again = await ask(`${input}\n\n${COMPACT.again(written, lost)}`);
     if (again && dropped(prior, again).length < lost.length) written = again;
    }
    summary = written;
   }
  } catch (error) {
   multiView.setCompacting(slot.id, false, 0, false);
   throw error;
  }
  if (!summary) {
   multiView.setCompacting(slot.id, false, 0, false);
   lane.state = 'streaming';
   return;
  }

  const keptRoom = Math.floor((plan.on ? plan.room : size) * COMPACT.keptShare);
  const allLaneBefore = MultiChat.laneEntries(slice, slot.id, { includeCompact: false });
  const turns = keptSpan(allLaneBefore, COMPACT.turns).length;
  const count = deltaEntries.filter(item => item.role === 'user' || item.role === 'assistant').length;
  const compactEntry = {
   role: 'compact',
   slot: slot.id,
   model: config.id,
   summary,
   resume: false,
   count,
   at: Date.now(),
   ...(turns ? { turns, room: keptRoom } : {}),
  };
  for (const cost of costs) spend(compactEntry, cost);

  // Re-read anchor index freshly in case another lane also spliced its own summary concurrently.
  const insertAt = userEntry ? conv.messages.indexOf(userEntry) : conv.messages.indexOf(multiEntry);
  if (insertAt >= 0) conv.messages.splice(insertAt, 0, compactEntry);

  state.sent = 0;
  state.real = 0;
  state.tokens = estimate([...system, ...this.historyForSlot(conv, slot.id, config.id, multiEntry, resp)])
   + (plan.on ? Math.ceil(JSON.stringify(tools || []).length / CONTEXT.chars) : 0);
  resp.compacted = (resp.compacted || 0) + count;
  lane.state = 'streaming';
  multiView.setCompacting(slot.id, false, resp.compacted, true);
  this.save(conv);
  this.onChange();
 }

 sayLane(lane, words) {
  const status = lane.view?.status;
  if (!status || !words || lane.writing) return;
  status.hidden = false;
  status.classList.remove('is-gone');
  lane.deed = words;
  AgentLine.show(status, words);
 }

 thinkLane(lane, text) {
  if (lane.writing || lane.controller.signal.aborted) return;
  const about = AgentLine.thought(text);
  if (!about) return;
  const shown = lane.deed?.thought ? lane.deed.verb : null;
  if (shown === about) return;
  const words = { verb: about, what: '', thought: true };
  const wait = shown === null ? 0 : (lane.thoughtAt || 0) + THINK - Date.now();
  lane.thinkingNext = words;
  if (wait > 0) {
   lane.thoughtTimer ||= setTimeout(() => {
    lane.thoughtTimer = 0;
    const next = lane.thinkingNext;
    if (!next || lane.writing || !lane.deed?.thought) return;
    lane.thinkingNext = null;
    lane.thoughtAt = Date.now();
    this.sayLane(lane, next);
   }, wait);
   return;
  }
  lane.thoughtAt = Date.now();
  this.sayLane(lane, words);
  lane.thinkingNext = null;
 }

 async requestSlot(conv, turn, lane, multiEntry) {
  const { slot, config, slotState: state, resp, view, multiView } = lane;
  const base = resp.content || '';
  const system = (await this.systemFor(conv, config)).map(content => ({ role: 'system', content }));
  const tools = lane.fuse ? [] : this.chatToolsFor(conv, config);
  const history = this.historyForSlot(conv, lane.history || slot.id, config.id, multiEntry, lane.fuse ? null : resp);
  if (lane.fuse) history.push({ role: 'user', content: lane.fuse }, ...resp.steps);
  const messages = [...system, ...withPictures(history, UserContext.pictures())];
  const rawBase = estimate(system) + estimate(this.notes(conv, [])) + Math.ceil(JSON.stringify(tools || []).length / CONTEXT.chars) + UserContext.pictures().length * CONTEXT.image;
  state.base = Math.ceil(rawBase * (state.ratio || 1));
  const notes = this.notes(conv, messages);
  const seamAt = (state.sent || 0) - 1;
  if (seamAt >= 0 && messages[seamAt]) messages[seamAt] = { ...messages[seamAt], cache: true };
  messages.push(...notes);
  const counted = estimate(messages);
  const keep = step => {
   resp.steps.push(...notes, ...(step ? [step] : []));
   state.sent = messages.length;
  };
  let result;
  try {
   result = await Providers.stream({ ...config, mode: this.modeOf(conv), temporary: !!conv.record?.temporary }, {
    messages,
    tools: tools.length ? tools : null,
    signal: lane.controller.signal,
    session: `${this.session(conv)}:${slot.id}`,
    retryBudget: lane.retryBudget,
    onReasoning: (_delta, stream) => this.thinkLane(lane, stream.reasoning),
    onContent: (_delta, stream) => {
     if (!stream.content.trim()) return;
     lane.writing = true;
     turn.text = true;
     resp.content = join(base, stream.content);
     multiView.dismissCardGhost(slot.id);
     view?.stream?.push(resp.content);
    },
    onCalling: () => { lane.calling = true; },
    onActivity: event => {
     const tool = event?.tool;
     if (!tool || (!tool.name && !tool.title)) return;
     const list = resp.agyTools ||= [];
     list.push({ name: String(tool.name || '').slice(0, 80), title: String(tool.title || '').slice(0, 160), status: String(tool.status || '').slice(0, 40) });
     if (list.length > 200) list.splice(0, list.length - 200);
    },
    onRetry: () => this.sayLane(lane, { verb: I18n.t('chat.reconnecting'), what: '' }),
   });
  } catch (error) {
   const partialText = error.partial?.content || '';
   keep(partialText.trim() ? assistantStep({ content: partialText }) : null);
   if (partialText.trim()) {
    turn.text = true;
    resp.content = join(base, partialText);
    view?.stream?.push(resp.content);
   }
   state.tokens = estimate(messages) + estimate(partialText ? [{ role: 'assistant', content: partialText }] : []);
   resp.context = state.tokens;
   lane.writing = false;
   if (await this.reconnectSlot(conv, lane, error)) return null;
   throw error;
  } finally {
   lane.writing = false;
   lane.calling = false;
   clearTimeout(lane.thoughtTimer);
   lane.thoughtTimer = 0;
   lane.thinkingNext = null;
  }
  if (typeof result.content === 'string' && result.content.trim()) {
   turn.text = true;
   const next = join(base, result.content);
   if (next !== resp.content) {
    resp.content = next;
    multiView.dismissCardGhost(slot.id);
    view?.stream?.push(next);
   }
  }
  keep(assistantStep(result));
  spend(resp, result.usage);
  const usage = result.usage;
  state.tokens = result.contextUsed || (usage ? (usage.total_tokens || usage.prompt_tokens + usage.completion_tokens) : estimate(messages) + estimate([resp.steps.at(-1)]));
  state.real = usage ? state.tokens : (result.contextUsed || 0);
  resp.context = state.tokens;
  if (usage?.prompt_tokens > 0 && counted > 0) state.ratio = Math.min(3, Math.max(0.8, usage.prompt_tokens / counted));
  const calls = resp.steps.at(-1).tool_calls || [];
  if (calls.length) {
   view?.stream?.checkpoint?.();
   if (view?.status) { view.status.hidden = false; view.status.classList.remove('is-gone'); }
  }
  // Pictures a harness made itself (see chat.js request): a picture step on the lane's reply.
  if (result.images?.length && !conv.record?.temporary) {
   const step = imageStep(result.images);
   resp.steps.push(step);
   state.tokens += estimate([step]);
   resp.context = state.tokens;
  }
  return { calls, finish: result.finishReason };
 }

 async reconnectSlot(conv, lane, error) {
  const again = await Providers.retry(lane.config, error, {
   signal: lane.controller.signal,
   retryBudget: lane.retryBudget,
   onRetry: () => {
    lane.view?.stream?.checkpoint?.();
    this.save(conv);
    this.sayLane(lane, { verb: I18n.t('chat.reconnecting'), what: '' });
   },
  });
  if (!again) return false;
  lane.controller.signal.throwIfAborted();
  const step = { role: 'user', content: TOOL_NOTES.reconnect };
  lane.resp.steps.push(step);
  lane.slotState.tokens += estimate([step]);
  this.save(conv);
  return true;
 }

 // Executes a Chat-mode tool inside a single parallel lane:
 // - `web_search` and `fetch_url` run concurrently with per-lane abort signals.
 // - Mutating app stores (`memory`, `notepad`, `calendar`, `routine`) serialize through `turn.toolLock`
 //   and deduplicate identical writes in the same turn so 3 models never create 3 duplicate memories/notes.
 async useSlotTool(conv, turn, lane, call) {
  const name = call.function.name, cwd = this.cwd(conv);
  let args;
  try {
   args = JSON.parse(call.function.arguments || '{}') || {};
  } catch {
   return `Error: the arguments are not valid JSON: ${call.function.arguments.slice(0, 300)}. Call the tool again with valid JSON.`;
  }
  if (name === 'web_search' || name === 'fetch_url') {
   if (lane.controller.signal.aborted) return TOOL_NOTES.cancelled;
   this.sayLane(lane, AgentLine.deed(name, args, cwd, null));
   const id = lane.tool = `${conv.id}-${lane.slot.id}-${++this.tools}`;
   lane.toolName = name;
   const stopped = new Promise(resolve => lane.controller.signal.addEventListener('abort', () => resolve(TOOL_NOTES.cancelled), { once: true }));
   try { return await Promise.race([AgentTools.run(name, args, { id, cwd }), stopped]); }
   catch (error) { return `Error: ${error.message}`; }
   finally { lane.tool = ''; lane.toolName = ''; }
  }
  if (!['notepad', 'routine', 'calendar', 'memory'].includes(name)) {
   return 'Error: that tool is not available in Chat mode.';
  }
  const action = String(args.action || '').toLowerCase();
  const isRead = ['list', 'read', 'get', 'search', 'upcoming', 'view', 'find'].includes(action);
  const runSerialized = async () => {
   if (lane.controller.signal.aborted) return TOOL_NOTES.cancelled;
   if (!isRead) {
    const key = `${name}:${action}:${String(args.text || args.title || args.summary || args.content || args.id || '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
    if (turn.mutated.has(key)) return 'Already recorded in this turn by another model.';
    turn.mutated.add(key);
   }
   this.sayLane(lane, AgentLine.deed(name, args, cwd, null));
   if (name === 'notepad') return this.useNotepad(conv, turn, args);
   if (name === 'routine') return this.useRoutine(conv, turn, args);
   if (name === 'calendar') return this.useCalendar(conv, turn, lane.view, args);
   if (name === 'memory') return this.useMemory(conv, turn, args);
   return 'Error: that tool is not available in Chat mode.';
  };
  const ticket = turn.toolLock.then(runSerialized, runSerialized);
  turn.toolLock = ticket.catch(() => {});
  return ticket;
 }

 async endMulti(conv, turn, multiEntry, multiView) {
  if (conv.turn !== turn) return;
  if (turn.resolvedByPick) {
   conv.turn = null;
   multiView?.syncFuse?.();
   this.onChange();
   if (conv.locked) this.seal(conv);
   if (!this.viewOf(conv)) this.scheduleTrim();
   return;
  }
  conv.turn = null;
  multiView?.syncFuse?.();
  const activeTokens = this.slotsOf(conv).map(s => conv.slotState?.get(s.id)?.tokens || 0);
  if (activeTokens.length) conv.tokens = Math.max(...activeTokens);
  if (multiView?.el?.isConnected) this.postPills(conv, turn, multiView.el);

  const queued = turn.queue.splice(0);
  const abortedAll = turn.controller.signal.aborted && !turn.sendQueuedAfter;

  if (conv.record && this.library.chat(conv.id)) {
   this.save(conv);
   if (turn.text && !conv.record.named) {
    const firstDone = multiEntry.responses.find(r => r.content?.trim());
    const namerSlot = firstDone && this.slotsOf(conv).find(s => s.id === firstDone.slot);
    const namerCfg = namerSlot ? this.slotConfig(conv, namerSlot) : turn.config;
    if (namerCfg?.ready) this.name(conv, namerCfg);
   }
  }
  if (!this.viewOf(conv)) {
   conv.unread = true;
   if (conv.record && this.library.chat(conv.id)) this.library.update(conv.id, { unread: true });
  }
  window.MessageDates?.sync(conv.list);
  this.onChange();
  this.viewOf(conv)?.followBottom();

  if (conv.locked && !conv.turn) { this.seal(conv); return; }
  if (!abortedAll && turn.text) {
   const sample = (turn.retryingSlot && multiEntry.responses.find(r => r.slot === turn.retryingSlot)?.content) || MultiChat.pickedResponse(multiEntry)?.content || '';
   if (sample) this.replied(conv, sample);
  }
  if (!this.viewOf(conv)) this.scheduleTrim();

  // If user queued follow-up prompts while models were streaming, run the next one automatically unless End was pressed.
  if (queued.length && !abortedAll) {
   const first = queued.shift();
   QueuedRing.lift(first.bubble);
   const slots = this.slotsOf(conv);
   const nextRun = slots.length >= 2
    ? this.runMulti(conv, first.prompt, first.bubble, slots)
    : this.run(conv, first.prompt, this.config(conv), first.bubble);
   if (conv.turn && queued.length) {
    for (const extra of queued) conv.turn.queue.push(extra);
   }
   return nextRun;
  } else if (queued.length) {
   for (const { prompt, bubble } of queued) {
    const item = { role: 'user', text: prompt.text, attachments: prompt.attachments.map(slim), content: prompt.text, at: prompt.at ?? Date.now() };
    conv.messages.push(item);
    this.nodes.set(item, bubble);
    QueuedRing.lift(bubble);
    await this.compose(conv, item, prompt).catch(() => {});
   }
   this.save(conv);
  }
 }

 stopSlot(conv, slotId) {
  const lane = conv?.turn?.lanes?.get?.(slotId);
  if (!lane) return false;
  lane.controller.abort();
  if (lane.tool) AgentTools.cancel(lane.tool);
  return true;
 }

 retrySlot(conv, entry, slotId) {
  if (!conv || conv.turn || conv.locked || entry?.role !== 'multi') return false;
  const resp = (entry.responses || []).find(r => r.slot === slotId);
  if (!resp) return false;
  const entryIdx = conv.messages.indexOf(entry);
  if (entryIdx < 0) return false;
  let userEntry = null;
  for (let k = entryIdx - 1; k >= 0; k--) {
   if (conv.messages[k]?.role === 'user') { userEntry = conv.messages[k]; break; }
  }
  const activeSlot = this.slotsOf(conv).find(s => s.id === slotId);
  const slot = activeSlot
   ? { ...activeSlot }
   : { id: slotId, model: resp.model, effort: resp.effort || '', speed: resp.speed || 'standard' };
  const cfg = this.slotConfig(conv, slot);
  resp.model = cfg.id;
  resp.name = cfg.name || slot.model;
  resp.effort = cfg.effort || '';
  resp.speed = cfg.speed || 'standard';
  resp.content = '';
  resp.steps = [];
  resp.compacted = 0;
  resp.usage = undefined;
  resp.context = 0;
  // Reset prompt cache seam so retrying recomputes cleanly up to `entry`.
  const st = this.slotStateOf(conv, slot.id, cfg);
  st.sent = 0;
  st.real = 0;
  st.tokens = 0;

  const multiView = this.nodes.get(entry)?.__multiView;
  if (!multiView) return false;
  multiView.resetForRetry(slotId);
  const turn = this.begin(conv, cfg);
  turn.multi = true;
  turn.retryingSlot = slotId;
  turn.lanes = new Map();
  turn.toolLock = Promise.resolve();
  turn.mutated = new Set();
  turn.multiView = multiView;
  this.onChange();

  return this.runSlotLane(conv, turn, entry, multiView, slot, resp, userEntry)
   .finally(() => this.endMulti(conv, turn, entry, multiView));
 }

 // Picks the winning reply of a multi-model turn and permanently discards all other variants from conversation
 // history & memory so no model ever sees rejected answers on subsequent turns. Only numeric token usage is kept
 // in `extraUsage` for StatsCard accuracy.
 async pickSlot(conv, entry, slotId, { solo = false } = {}) {
  if (!conv || !entry || entry.role !== 'multi' || entry.__resolving) return false;
  const chosen = (entry.responses || []).find(r => r.slot === slotId);
  if (!chosen || !chosen.content?.trim()) return false;
  entry.__resolving = true;

  // If the user already loves a finished card while a slower sibling is still streaming, abort slower siblings first.
  const activeTurn = conv.turn?.multi && conv.turn.multiView?.entry === entry ? conv.turn : null;
  if (activeTurn) {
   activeTurn.resolvedByPick = true;
   for (const [id, lane] of activeTurn.lanes || []) {
    if (id !== slotId && (lane.state === 'streaming' || lane.state === 'compacting')) {
     lane.controller.abort();
     if (lane.tool) AgentTools.cancel(lane.tool);
    }
   }
  }

  const oldEl = this.nodes.get(entry);
  const multiView = oldEl?.__multiView || null;
  const fromRect = await multiView?.animateResolve?.(slotId);

  const idx = conv.messages.indexOf(entry);
  if (idx < 0) { entry.__resolving = false; return false; }

  // Retain strictly numeric token accounting for discarded options (zero text, zero steps, zero memory).
  const extraUsage = [...(chosen.extraUsage || [])];
  for (const other of entry.responses || []) {
   if (other === chosen) continue;
   if (other.usage) extraUsage.push({ model: other.model, usage: { ...other.usage } });
   if (other.extraUsage) extraUsage.push(...other.extraUsage);
  }
  const canonical = {
   role: 'assistant',
   content: chosen.content,
   steps: Array.isArray(chosen.steps) ? chosen.steps : [],
   turn: entry.turn,
   model: chosen.model,
   modelName: chosen.name || '',
   effort: chosen.effort || '',
   speed: chosen.speed || 'standard',
   at: chosen.at ?? entry.at,
   chosen: true,
   ...(chosen.slot === MultiChat.FUSE ? { fused: true } : {}),
   ...(chosen.context > 0 ? { context: chosen.context } : {}),
   ...(chosen.usage ? { usage: { ...chosen.usage } } : {}),
   ...(extraUsage.length ? { extraUsage } : {}),
  };

  conv.messages.splice(idx, 1, canonical);
  this.nodes.delete(entry);

  // The reply takes the card's place as it was seen: its headings in the colours the card drew them in (kept off the
  // saved record), and nothing in it rising in again.
  const tones = multiView?.tonesOf?.(slotId);
  if (tones) Object.defineProperty(canonical, '__tones', { value: tones, configurable: true });
  const nextEl = this.restoredMessage(canonical, true, false);
  nextEl.classList.add('is-handed');
  setTimeout(() => nextEl.classList.remove('is-handed'), 1500);
  this.nodes.set(canonical, nextEl);
  if (oldEl?.isConnected) {
   multiView?.dispose?.();
   oldEl.replaceWith(nextEl);
   if (fromRect && !reducedMotion()) {
    const body = nextEl.querySelector('.message-content');
    const toRect = body?.getBoundingClientRect();
    if (toRect && (Math.abs(fromRect.left - toRect.left) > 1 || Math.abs(fromRect.top - toRect.top) > 1)) {
     const dx = fromRect.left - toRect.left, dy = fromRect.top - toRect.top;
     nextEl.animate([
      { opacity: 0.6, transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
      { opacity: 1, transform: 'none' },
     ], { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    } else {
     nextEl.animate([{ opacity: 0.75 }, { opacity: 1 }], { duration: 240, easing: 'ease-out' });
    }
   }
  } else {
   multiView?.dispose?.();
  }

  // Update per-slot context accounting: the winning model keeps its prompt-cache seam & exact token count;
  // every other active slot drops its stale cache seam and re-estimates from the shared chosen history.
  const slots = this.slotsOf(conv);
  for (const s of slots) {
   const cfg = this.slotConfig(conv, s);
   const st = this.slotStateOf(conv, s.id, cfg);
   if (s.id === chosen.slot && cfg.id === chosen.model && chosen.context > 0) {
    st.tokens = chosen.context;
    st.real = chosen.context;
   } else {
    st.sent = 0;
    st.real = 0;
    st.tokens = (st.base || conv.base || 0) + estimate(this.historyForSlot(conv, s.id, cfg.id));
   }
  }
  const activeTokens = slots.map(s => conv.slotState?.get(s.id)?.tokens || 0);
  conv.tokens = activeTokens.length ? Math.max(...activeTokens) : (chosen.context || estimate(this.history(conv)));
  // In a one-model chat the reply now in the record is another than the one the chat's last request ended with,
  // unless the chat's own reply was kept: the cache seam is the chat's own no longer.
  if (!slots.length && !chosen.own) { conv.sent = 0; conv.real = 0; }

  if (solo) {
   const cfg = this.settings.configFor(this.settings.resolve(chosen.model), chosen.effort || '');
   const winState = conv.slotState?.get(chosen.slot);
   if (winState) {
    conv.tokens = winState.tokens || conv.tokens;
    conv.real = winState.real || 0;
    conv.ratio = winState.ratio || 1;
    conv.base = winState.base || conv.base;
    conv.sent = winState.sent || 0;
   }
   this.saveSlots(conv, [{ id: chosen.slot, model: cfg.id, effort: cfg.effort, speed: cfg.fast && chosen.speed === 'fast' ? 'fast' : 'standard' }]);
  }

  window.MessageDates?.sync(conv.list);
  if (conv.record && this.library.chat(conv.id)) {
   this.save(conv);
   if (!conv.record.named) {
    const namerCfg = this.settings.configFor(this.settings.resolve(chosen.model), chosen.effort || '');
    if (namerCfg?.ready) this.name(conv, namerCfg);
   }
  }
  this.onChange();
  return true;
 }

 // Forks the conversation into a clean single-model chat containing history through `slotId`'s lane up to `entry`.
 async forkSlot(conv, entry, slotId) {
  if (this.forking || !conv?.record || !entry || entry.role !== 'multi') return;
  const idx = conv.messages.indexOf(entry);
  if (idx < 0) return;
  const resp = (entry.responses || []).find(r => r.slot === slotId);
  if (!resp) return;
  this.forking = true;
  try {
   const record = conv.record;
   const slice = JSON.parse(JSON.stringify(conv.messages.slice(0, idx + 1)));
   const flatLane = [];
   for (const item of slice) {
    if (item.role === 'compact' && item.slot && item.slot !== slotId) continue;
    if (item.role === 'compact') {
     const copy = { ...item };
     delete copy.slot;
     flatLane.push({ ...copy, forked: true });
     continue;
    }
    if (item.role === 'multi') {
     const picked = item === slice.at(-1)
      ? (item.responses || []).find(r => r.slot === slotId)
      : (item.picked ? (item.responses || []).find(r => r.slot === item.picked) : null)
        || (item.responses || []).find(r => r.slot === slotId && (r.content?.trim() || r.steps?.length))
        || (item.responses || []).find(r => r.content?.trim() || r.steps?.length);
     if (picked) {
      flatLane.push({
       role: 'assistant',
       content: picked.content || '',
       steps: (picked.steps || []).map(step => picked.model !== resp.model ? unsigned(step) : step),
       turn: item.turn,
       model: picked.model,
       at: picked.at ?? item.at,
       forked: true,
      });
     }
     continue;
    }
    if (item.role === 'user' || item.role === 'assistant') flatLane.push({ ...item, forked: true });
   }
   flatLane.push({ role: 'fork', from: record.id, title: this.library.titleOf(record) || '', at: Date.now() });
   const cfg = this.settings.configFor(this.settings.resolve(resp.model), resp.effort || '');
   const tokens = estimate(this.history({ messages: flatLane, model: cfg.id }));
   const made = await this.library.fork(record.id, {
    messages: flatLane,
    tokens,
    override: { model: cfg.id, effort: cfg.effort, speed: cfg.fast && resp.speed === 'fast' ? 'fast' : 'standard', models: null },
   });
   if (!made) return;
   await this.open(made.id);
  } finally {
   this.forking = false;
  }
 }

}

for (const name of Object.getOwnPropertyNames(ChatMulti.prototype)) {
 if (name !== 'constructor') window.Chat.prototype[name] = ChatMulti.prototype[name];
}
})();
