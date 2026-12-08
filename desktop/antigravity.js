'use strict';

// Google Antigravity through the official `agy` CLI's ACP server (`agy acp`, Agent Client Protocol v1,
// newline-delimited JSON-RPC over stdio). Scoria never touches Antigravity credentials: `agy` keeps the
// sign-in it already has (an interactive `agy` session, or `agy acp --login`), and Scoria is only the
// chat panel around the unmodified harness — the shape Antigravity's terms expressly permit. Using
// Antigravity OAuth tokens as a raw model API in third-party software is not: that is what we avoid here.
// Antigravity runs its own tools inside `agy`; Scoria's tool loop, approvals and formats do not apply
// inside it, and its permission requests are answered with the allow option (the user's own `agy`
// permission rules still apply before a request is ever sent).
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const NO_VISION = '[A picture was here, but the selected model can\'t see pictures]';
const RPC_TIMEOUT = 30000;
const LEVELS = ['none', 'low', 'medium', 'high', 'xhigh', 'max'];
// Scoria's effort steps as Antigravity's thinking levels name them.
const THINKING = { none: 'Low', minimal: 'Low', low: 'Low', medium: 'Medium', high: 'High', xhigh: 'Extra', max: 'Max' };
// Scoria's permission modes as the harness's own session modes.
const MODE_MAP = { ask: 'default', auto: 'auto', full: 'accept-edits' };

const error = (message, status = 0, code = '') => Object.assign(new Error(message), { status, code });

function executable(file, platform) {
 if (!file) return false;
 try {
  const stat = fs.statSync(file);
  if (!stat.isFile()) return false;
  if (platform !== 'win32') fs.accessSync(file, fs.constants.X_OK);
  return true;
 } catch {
  return false;
 }
}

// Finds the official `agy` binary across PATH and the places its installers put it.
function findCli({ customPath = '', env = process.env, platform = process.platform, home = os.homedir(), exists = executable } = {}) {
 const join = platform === 'win32' ? path.win32.join : path.posix.join;
 const candidates = [];
 const push = file => { if (file && !candidates.includes(file)) candidates.push(file); };
 if (customPath) push(customPath.trim());
 if (env.ANTIGRAVITY_CLI_PATH) push(env.ANTIGRAVITY_CLI_PATH.trim());
 const names = platform === 'win32' ? ['agy.exe', 'agy.cmd', 'agy.bat', 'agy'] : ['agy'];
 const pathEnv = env.PATH || env.Path || '';
 for (const dir of pathEnv.split(platform === 'win32' ? ';' : ':').filter(Boolean)) {
  for (const name of names) push(join(dir, name));
 }
 if (platform === 'win32') {
  const localApp = env.LOCALAPPDATA || join(home, 'AppData', 'Local');
  push(join(localApp, 'agy', 'agy.exe'));
  push(join(home, '.local', 'bin', 'agy.exe'));
 } else if (platform === 'darwin') {
  push('/opt/homebrew/bin/agy');
  push('/usr/local/bin/agy');
  push(path.join(home, '.local', 'bin', 'agy'));
 } else {
  push('/usr/local/bin/agy');
  push('/usr/bin/agy');
  push(path.join(home, '.local', 'bin', 'agy'));
 }
 return candidates.find(file => exists(file, platform)) || '';
}

// JSON-RPC 2.0 over newline-delimited JSON, as ACP speaks it.
class AcpConnection {
 constructor(readable, writable) {
  this.readable = readable;
  this.writable = writable;
  this.nextId = 1;
  this.pending = new Map();
  this.notifications = new Map();
  this.requests = new Map();
  this.buffer = '';
  this.closed = false;
  this.onData = chunk => this.receive(chunk.toString('utf8'));
  this.onEnd = () => this.close(error('Antigravity CLI disconnected', 0, 'network'));
  readable.on('data', this.onData);
  readable.on('end', this.onEnd);
  readable.on('close', this.onEnd);
  readable.on('error', err => this.close(err));
  writable.on('error', err => this.close(err));
 }

 onNotification(method, handler) { this.notifications.set(method, handler); }
 onRequest(method, handler) { this.requests.set(method, handler); }

 write(payload) {
  if (this.closed) throw error('Antigravity CLI connection is closed', 0, 'network');
  this.writable.write(`${JSON.stringify(payload)}\n`);
 }

 sendRequest(method, params, timeoutMs = RPC_TIMEOUT) {
  if (this.closed) return Promise.reject(error('Antigravity CLI connection is closed', 0, 'network'));
  const id = this.nextId++;
  return new Promise((resolve, reject) => {
   const timer = timeoutMs > 0 ? setTimeout(() => {
    this.pending.delete(id);
    reject(error(`Antigravity CLI request timed out (${method})`, 0, 'network'));
   }, timeoutMs) : 0;
   this.pending.set(id, {
    resolve: value => { clearTimeout(timer); resolve(value); },
    reject: cause => { clearTimeout(timer); reject(cause); },
   });
   try {
    this.write({ jsonrpc: '2.0', id, method, params: params ?? {} });
   } catch (cause) {
    this.pending.delete(id);
    clearTimeout(timer);
    reject(cause);
   }
  });
 }

 notify(method, params) {
  try { this.write({ jsonrpc: '2.0', method, params: params ?? {} }); } catch {}
 }

 receive(text) {
  this.buffer += text;
  for (;;) {
   const at = this.buffer.indexOf('\n');
   if (at < 0) return;
   const line = this.buffer.slice(0, at).trim();
   this.buffer = this.buffer.slice(at + 1);
   if (!line) continue;
   let msg;
   try { msg = JSON.parse(line); } catch { continue; }
   this.dispatch(msg);
  }
 }

 dispatch(msg) {
  if (!msg || typeof msg !== 'object') return;
  if (msg.id !== undefined && msg.method === undefined) {
   const waiter = this.pending.get(msg.id);
   if (!waiter) return;
   this.pending.delete(msg.id);
   if (msg.error) {
    const err = error(msg.error.message || 'Antigravity RPC error', Number(msg.error.data?.statusCode) || 0, String(msg.error.code ?? ''));
    err.rpcCode = msg.error.code;
    err.data = msg.error.data;
    waiter.reject(err);
   } else waiter.resolve(msg.result);
   return;
  }
  if (msg.method && msg.id === undefined) {
   const handler = this.notifications.get(msg.method);
   if (handler) { try { handler(msg.params); } catch {} }
   return;
  }
  if (msg.method && msg.id !== undefined) {
   const handler = this.requests.get(msg.method);
   if (!handler) {
    try { this.write({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } }); } catch {}
    return;
   }
   Promise.resolve().then(() => handler(msg.params)).then(
    result => { if (!this.closed) try { this.write({ jsonrpc: '2.0', id: msg.id, result: result ?? {} }); } catch {} },
    cause => { if (!this.closed) try { this.write({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: cause?.message || String(cause) } }); } catch {} },
   );
  }
 }

 close(reason) {
  if (this.closed) return;
  this.closed = true;
  this.readable.off('data', this.onData);
  this.readable.off('end', this.onEnd);
  this.readable.off('close', this.onEnd);
  const err = reason || error('Antigravity CLI disconnected', 0, 'network');
  for (const waiter of this.pending.values()) waiter.reject(err);
  this.pending.clear();
 }
}

// One warm `agy acp` process, started on first use and stopped on disconnect or app quit.
let runtime = null;

function spawnCli(cliPath, args, env, spawner = spawn) {
 const isWinScript = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cliPath);
 if (isWinScript) {
  return spawner(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', cliPath, ...args], {
   env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
 }
 return spawner(cliPath, args, { env, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
}

function createRuntime({ cliPath, version = '', spawner = spawn }) {
 const env = { ...process.env };
 delete env.NODE_DEBUG;
 const child = spawnCli(cliPath, ['acp'], env, spawner);
 const rpc = new AcpConnection(child.stdout, child.stdin);
 const sessions = new Map();
 let stderr = '';
 child.stderr?.on('data', chunk => { stderr = (stderr + chunk.toString('utf8')).slice(-4000); });

 const entry = { signature: cliPath, cliPath, child, rpc, sessions, exited: false, ready: null, agent: null, loadedSessions: new Set(), chatSessions: new Map() };

 const failSessions = cause => { for (const live of [...sessions.values()]) live.onDisconnect?.(cause); };
 child.on('error', err => {
  entry.exited = true;
  const cause = error(`Failed to start Antigravity CLI: ${err.message}`, 0, 'antigravity_cli_error');
  rpc.close(cause);
  failSessions(cause);
  if (runtime === entry) runtime = null;
 });
 child.on('exit', (code, signal) => {
  entry.exited = true;
  const detail = stderr.trim();
  const cause = error(detail || `Antigravity CLI exited (${signal || code})`, 0, 'network');
  rpc.close(cause);
  failSessions(cause);
  if (runtime === entry) runtime = null;
 });

 rpc.onNotification('session/update', params => {
  const live = params?.sessionId && sessions.get(params.sessionId);
  if (live) live.onUpdate(params.update || {});
 });

 // The agent asks before it acts; Scoria has no card for its insides, so the allow option is picked
  // (preferring allow-once). Anything else — a file or terminal request we never offered — is refused.
 rpc.onRequest('session/request_permission', async params => {
  const live = params?.sessionId && sessions.get(params.sessionId);
  const options = Array.isArray(params?.options) ? params.options : [];
  // Allow once only, never allow-always: each action is consented to on its own. Anchored, so a
  // 'Disallow' option never matches as an allow.
  const allow = options.find(o => o.kind === 'allow_once')
   || options.find(o => /^allow/i.test(String(o.optionId || '')) && !/disallow/i.test(String(o.optionId || '')))
   || options.find(o => /^allow\b/i.test(String(o.name || '')));
  if (!live || !allow) return { outcome: { outcome: 'cancelled' } };
  return { outcome: { outcome: 'selected', optionId: allow.optionId } };
 });

 entry.ready = (async () => {
  const reply = await rpc.sendRequest('initialize', {
   protocolVersion: 1,
   clientInfo: { name: 'Scoria', version: version || '1.6.0' },
   clientCapabilities: { fs: { readTextFile: false, writeTextFile: false }, terminal: false },
  });
  entry.agent = reply || {};
  return entry;
 })();
 entry.ready.catch(() => { if (runtime === entry) runtime = null; });
 return entry;
}

async function stop() {
 const current = runtime;
 runtime = null;
 if (!current) return;
 current.rpc.close(error('Antigravity CLI stopped', 0, 'aborted'));
 try { current.child.stdin?.end(); } catch {}
 if (!current.exited) {
  await new Promise(resolve => {
   const timer = setTimeout(() => {
    try { current.child.kill('SIGKILL'); } catch {}
    resolve();
   }, 1500);
   current.child.once('exit', () => { clearTimeout(timer); resolve(); });
   try { current.child.kill(); } catch {}
  });
 }
}

async function acquire({ address = '' } = {}, context = {}) {
 if (context.runtime) return context.runtime;
 const finder = context.findCli || findCli;
 const cliPath = finder({ customPath: address });
 if (!cliPath) throw error('Antigravity CLI was not found.', 0, 'antigravity_cli_missing');
 if (runtime && !runtime.exited && !runtime.rpc.closed && runtime.signature === cliPath) return runtime.ready;
 if (runtime) await stop();
 runtime = createRuntime({ cliPath, version: context.version || '', spawner: context.spawn || spawn });
 return runtime.ready;
}

const authError = cause => cause?.rpcCode === -32000 || /authenticat/i.test(cause?.message || '');

// ---- Models

function describe(modelId, name, context = 256000) {
 return {
  id: `antigravity:${modelId}`,
  provider: 'antigravity',
  api: modelId,
  name: name || modelId,
  group: 'Google',
  context: Number.isFinite(context) && context > 0 ? context : 256000,
  output: 0,
  vision: true,
  tools: true,
  efforts: [...LEVELS],
  defaultEffort: 'high',
  thinking: 'levels',
 };
}

// The models a session offers, from whichever shape the server puts them in.
function offeredModels(reply, context = 0) {
 const models = reply?.models?.availableModels || reply?.availableModels || [];
 const fromModels = (Array.isArray(models) ? models : [])
  .filter(m => m?.modelId || m?.id)
  .map(m => describe(String(m.modelId || m.id), m.name, context || undefined));
 if (fromModels.length) return fromModels;
 const config = (reply?.configOptions || []).find(o => /model/i.test(`${o.id || ''} ${o.name || ''}`));
 const options = Array.isArray(config?.options) ? config.options : [];
 return options.filter(o => o?.value).map(o => describe(String(o.value), o.name, context || undefined));
}

async function probeSession(rt, cwd, mcpServers = [], extra = {}) {
 return rt.rpc.sendRequest('session/new', { cwd: cwd || os.homedir(), mcpServers, ...extra });
}

function acpAdditionalDirectories(list) {
 return (Array.isArray(list) ? list : []).filter(item => typeof item === 'string' && item && path.isAbsolute(item)).slice(0, 8);
}

const hashText = text => crypto.createHash('sha256').update(String(text || '')).digest('hex').slice(0, 24);

function hashTurns(turns) {
 const shape = (turns || []).map(msg => [msg.role || '',
  typeof msg.content === 'string' ? msg.content.slice(0, 4000) : (msg.content || []).map(part => part.type === 'image_url' ? '<image>' : String(part.text || '').slice(0, 4000)).join('\n'),
  (msg.tool_calls || []).map(call => `${call.function?.name || ''}:${String(call.function?.arguments || '').slice(0, 500)}`).join(','),
  msg.tool_call_id || '']);
 return hashText(JSON.stringify(shape));
}

// The MCP servers a session starts with, as ACP shapes them (stdio or HTTP). Anything else in the
// request is dropped here, in the main process, whatever the page sent.
function acpMcpServers(list) {
 const pairs = items => (Array.isArray(items) ? items : []).filter(i => i && typeof i.name === 'string' && i.name).map(i => ({ name: i.name, value: String(i.value ?? '') })).slice(0, 64);
 return (Array.isArray(list) ? list : []).filter(s => s && typeof s === 'object' && typeof s.name === 'string' && s.name.trim()).map(s => {
  if (typeof s.command === 'string' && s.command.trim()) return { name: s.name, command: s.command, args: (Array.isArray(s.args) ? s.args.map(String) : []).slice(0, 64), env: pairs(s.env) };
  return { name: s.name, url: typeof s.url === 'string' ? s.url : '', headers: pairs(s.headers) };
 }).filter(s => s.command || s.url).slice(0, 16);
}

function commandList(update) {
 return (Array.isArray(update?.availableCommands) ? update.availableCommands : [])
  .filter(c => c && typeof c.name === 'string' && c.name)
  .slice(0, 100)
  .map(c => ({ name: c.name.slice(0, 80), description: String(c.description || '').slice(0, 200) }));
}

// The first notifications a fresh session sends carry its slash commands and its context size; a
// caller that only probes (status, models) listens briefly under a dummy live entry to catch them.
async function peekSession(rt, sessionId, ms = 450) {
 const seen = { commands: [], size: 0 };
 if (!sessionId || rt.rpc.closed) return seen;
 const cap = { onUpdate(update) {
  if (update?.sessionUpdate === 'available_commands_update') seen.commands = commandList(update);
  else if (update?.sessionUpdate === 'usage_update' && Number.isFinite(update.size) && update.size > 0) seen.size = Math.round(update.size);
 } };
 rt.sessions.set(sessionId, cap);
 await new Promise(resolve => setTimeout(resolve, ms));
 if (rt.sessions.get(sessionId) === cap) rt.sessions.delete(sessionId);
 return seen;
}

async function closeSession(rt, sessionId) {
 if (!sessionId || rt.rpc.closed) return;
 await rt.rpc.sendRequest('session/close', { sessionId }, 3000).catch(() => {});
}

async function status({ address = '' } = {}, context = {}) {
 const finder = context.findCli || findCli;
 const cliPath = context.runtime?.cliPath || finder({ customPath: address });
 if (!cliPath) return { connected: false, installed: false, cliPath: '', code: 'antigravity_cli_missing' };
 let sessionId = null;
 try {
  const rt = await acquire({ address }, context);
  const reply = await probeSession(rt);
  sessionId = reply?.sessionId || null;
  const tier = reply?._meta?.antigravity?.tier || null;
  const seen = sessionId ? await peekSession(rt, sessionId) : { commands: [], size: 0 };
  if (sessionId) await closeSession(rt, sessionId);
  return { connected: true, installed: true, cliPath: rt.cliPath || cliPath,
   tier: tier && tier.name ? { name: String(tier.name).slice(0, 60), id: String(tier.id || '').slice(0, 60), upgradeUri: typeof tier.upgradeUri === 'string' ? tier.upgradeUri : '' } : null,
   commands: seen.commands };
 } catch (cause) {
  if (sessionId) await closeSession(context.runtime || runtime, sessionId).catch(() => {});
  if (authError(cause)) return { connected: false, installed: true, cliPath, code: 'antigravity_not_logged_in' };
  return { connected: false, installed: cause?.code !== 'antigravity_cli_missing', cliPath, code: cause?.code || 'antigravity_error', message: cause?.message || String(cause) };
 }
}

// `agy models` as a fallback list, when a session offers none.
function listedModels(cliPath, spawner = spawn) {
 return new Promise(resolve => {
  let out = '';
  let child;
  try { child = spawner(cliPath, ['models'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); }
  catch { resolve([]); return; }
  const timer = setTimeout(() => { try { child.kill(); } catch {} resolve([]); }, 15000);
  child.stdout?.on('data', chunk => { out += chunk.toString('utf8'); });
  child.on('error', () => { clearTimeout(timer); resolve([]); });
  child.on('exit', () => {
   clearTimeout(timer);
   const models = out.split('\n')
    .map(line => line.trim().split(/\s+/)[0])
    .filter((slug, k, all) => slug && /^[a-z0-9][\w.-]*$/i.test(slug) && !/^(model|models|available)$/i.test(slug) && all.indexOf(slug) === k)
    .map(slug => describe(slug, slug));
   resolve(models);
  });
 });
}

// Signs the CLI in through its own authenticate method (the sign-in stays agy's, as ever): an API
  // key rides in _meta.apiKey, an OAuth method is left to the flow agy itself drives. The state
  // after is read back the same way status reads it.
async function login({ address = '', methodId = 'gemini-api-key', apiKey = '' } = {}, context = {}) {
 const method = ['gemini-api-key', 'oauth-personal', 'oauth-business', 'agent-platform'].includes(methodId) ? methodId : 'gemini-api-key';
 if (method === 'gemini-api-key' && !String(apiKey || '').trim()) return { connected: false, code: 'antigravity_no_key', message: 'An API key is needed.' };
 const rt = await acquire({ address }, context);
 const params = { methodId: method, ...(apiKey ? { _meta: { apiKey: String(apiKey).slice(0, 512) } } : {}) };
 try {
  await rt.rpc.sendRequest('authenticate', params, 30000);
 } catch (cause) {
  if (authError(cause)) return { connected: false, code: 'antigravity_auth_failed', message: cause.message || 'Sign-in was refused.' };
  throw cause;
 }
 const state = await status({ address }, context);
 return { ...state, authenticated: state.connected === true };
}

// `agy usage` as rows: which models, which limit, how much of it is left, when it starts over.
// Lines that are not that are skipped, and a window nobody has touched (its reset still at the epoch)
// is left out with them.
function parseUsage(text) {
 const limits = [];
 for (const line of String(text || '').split('\n')) {
  const cols = line.split('\t').map(col => col.trim());
  if (cols.length < 4) continue;
  const pct = /^([\d.]+)%$/.exec(cols[2]);
  if (!pct) continue;
  const resets = Date.parse(cols[3]);
  if (!Number.isFinite(resets) || resets < 946684800000) continue;
  limits.push({ name: cols[0].slice(0, 60), window: cols[1].slice(0, 60), remaining: Number(pct[1]), resets });
 }
 return limits.slice(0, 8);
}

async function account({ address = '' } = {}, context = {}) {
 const finder = context.findCli || findCli;
 const cliPath = finder({ customPath: address });
 if (!cliPath) return null;
 const spawner = context.spawn || spawn;
 return new Promise(resolve => {
  let out = '', child;
  try { child = spawnCli(cliPath, ['usage'], { ...process.env }, spawner); }
  catch { resolve(null); return; }
  const done = value => { clearTimeout(timer); resolve(value); };
  const timer = setTimeout(() => { try { child.kill(); } catch {} done(null); }, 15000);
  child.stdout?.on('data', chunk => { out = (out + chunk.toString('utf8')).slice(-65536); });
  child.on('error', () => done(null));
  child.on('exit', () => {
   const limits = parseUsage(out);
   done(limits.length ? { limits } : null);
  });
 });
}

async function models({ address = '' } = {}, context = {}) {
 const rt = await acquire({ address }, context);
 let sessionId = null;
 try {
  const reply = await probeSession(rt);
  sessionId = reply?.sessionId || null;
  const seen = sessionId ? await peekSession(rt, sessionId) : { commands: [], size: 0 };
  if (sessionId) await closeSession(rt, sessionId);
  if (seen.size > 0) rt.lastContextWindow = seen.size;
  const offered = offeredModels(reply, seen.size || rt.lastContextWindow || 0);
  if (offered.length) return offered;
 } catch (cause) {
  if (authError(cause)) throw error('Antigravity CLI is not signed in. Run agy in your terminal once to sign in.', 401, 'antigravity_not_logged_in');
  throw cause;
 }
 const listed = await listedModels(rt.cliPath, context.spawn || spawn);
 if (!listed.length) throw error('Antigravity CLI returned no list of models', 0, 'antigravity_error');
 return listed;
}

// ---- Prompt conversion: the whole history as one prompt, as a fresh session starts from it

function extractContent(content, vision, blocks) {
 if (typeof content === 'string') { if (content) blocks.push({ type: 'text', text: content }); return; }
 for (const part of content || []) {
  if (part.type === 'image_url') {
   const match = /^data:([^;,]+);base64,(.*)$/s.exec(part.image_url?.url || '');
   if (vision && match) blocks.push({ type: 'image', data: match[2], mimeType: match[1] });
   else blocks.push({ type: 'text', text: NO_VISION });
  } else if (part.text) blocks.push({ type: 'text', text: part.text });
 }
}

function tailBlocks(turns, vision, toolNames = new Map()) {
 const blocks = [];
 for (const msg of turns || []) {
  if (msg.role === 'user') extractContent(msg.content, vision, blocks);
  else if (msg.role === 'assistant') {
   const parts = [];
   if (typeof msg.content === 'string' && msg.content) parts.push(msg.content);
   for (const call of msg.tool_calls || []) parts.push(`[Tool Call id=${call.id} name=${call.function.name} args=${call.function.arguments || '{}'}]`);
   if (parts.length) blocks.push({ type: 'text', text: `Assistant:\n${parts.join('\n')}` });
  } else if (msg.role === 'tool') {
   blocks.push({ type: 'text', text: `Tool Result (${toolNames.get(msg.tool_call_id) || 'tool'}, id=${msg.tool_call_id}):\n${msg.content || ''}` });
  }
 }
 return blocks;
}

// The messages split three ways: the system words (which a session can take as its appended system
// prompt instead), the earlier history flattened for a fresh session, and the tail that is the live
// prompt. A kept session is sent only its tail, so the split is what the delta check fingerprints.
function buildPrompt(messages, vision = true) {
 const systemParts = [], turns = [], toolNames = new Map();
 for (const msg of messages || []) {
  if (msg.role === 'system') {
   const blocks = [];
   extractContent(msg.content, false, blocks);
   const txt = blocks.map(b => b.text || '').filter(Boolean).join('\n');
   if (txt) systemParts.push(txt);
  } else {
   if (msg.role === 'assistant') {
    for (const call of msg.tool_calls || []) if (call.id && call.function?.name) toolNames.set(call.id, call.function.name);
   }
   turns.push(msg);
  }
 }
 let splitAt = turns.length;
 if (turns.length && turns[turns.length - 1].role === 'tool') {
  while (splitAt > 0 && turns[splitAt - 1].role === 'tool') splitAt--;
 } else if (turns.length && turns[turns.length - 1].role === 'user') {
  while (splitAt > 0 && turns[splitAt - 1].role === 'user') splitAt--;
 }
 const earlier = [];
 for (const msg of turns.slice(0, splitAt)) {
  if (msg.role === 'user') earlier.push(`User:\n${textOf(msg.content)}`);
  else if (msg.role === 'assistant') {
   const parts = [];
   if (typeof msg.content === 'string' && msg.content) parts.push(msg.content);
   for (const call of msg.tool_calls || []) parts.push(`[Tool Call id=${call.id} name=${call.function.name} args=${call.function.arguments || '{}'}]`);
   if (parts.length) earlier.push(`Assistant:\n${parts.join('\n')}`);
  } else if (msg.role === 'tool') {
   earlier.push(`Tool Result (${toolNames.get(msg.tool_call_id) || 'tool'}, id=${msg.tool_call_id}):\n${msg.content || ''}`);
  }
 }
 const system = systemParts.join('\n\n');
 const history = earlier.length ? `<conversation_history>\n${earlier.join('\n\n')}\n</conversation_history>\nContinue the conversation naturally from the history above.` : '';
 const blocks = [];
 if (history) blocks.push({ type: 'text', text: history });
 blocks.push(...tailBlocks(turns.slice(splitAt), vision, toolNames));
 if (!blocks.length) blocks.push({ type: 'text', text: '…' });
 return { system, history, blocks, turns, toolNames };
}

function formatPrompt(messages, vision = true) {
 const built = buildPrompt(messages, vision);
 const blocks = [];
 const lead = [built.system, built.history].filter(Boolean).join('\n\n');
 if (lead) blocks.push({ type: 'text', text: `${lead}\n\n` });
 for (const block of built.blocks) if (!(built.history && block.text === built.history)) blocks.push(block);
 if (!blocks.length) blocks.push({ type: 'text', text: '…' });
 return blocks;
}
function textOf(content) {
 if (typeof content === 'string') return content;
 return (content || []).map(part => part.text || '').filter(Boolean).join('\n');
}

const chunkText = update => {
 const c = update?.content;
 if (!c) return '';
 if (typeof c === 'string') return c;
 if (Array.isArray(c)) return c.map(p => p?.text || '').join('');
 return c.text || '';
};

// Pictures the harness itself made: its image-generator subagent writes files under its own brain
// directory (which the model then cites in its answer as a Markdown path), and an ACP image content
// block can carry the bytes directly. Either way they are read back here — only from the harness's
// brain/artifacts folders for this session or the chat's working folder, only images, size-capped —
// and handed to the page as result.images, the way a tool's pictures arrive.
const IMAGE_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const IMAGE_MOST = 4, IMAGE_MAX = 25 * 1024 * 1024;

function imageBlocksOf(content) {
 const blocks = [];
 const take = block => {
  if (!block || typeof block !== 'object') return;
  if (block.type === 'image' && typeof block.data === 'string' && block.data) {
   blocks.push({ label: '', url: `data:${block.mimeType || block.mime || 'image/png'};base64,${block.data}` });
  } else if (block.type === 'resource' && typeof block.resource?.blob === 'string' && block.resource.blob) {
   blocks.push({ label: block.resource.name || '', url: `data:${block.resource.mimeType || 'image/png'};base64,${block.resource.blob}` });
  } else if (Array.isArray(block.content)) block.content.forEach(take);
 };
 if (Array.isArray(content)) content.forEach(take);
 else take(content);
 return blocks.filter(item => item.url.length <= IMAGE_MAX * 2).slice(0, IMAGE_MOST);
}

function imageTypeOf(file) {
 return IMAGE_TYPES[path.extname(String(file || '')).toLowerCase()] || '';
}

// Prompts to a chat's kept Antigravity session where one continues its exact history, else a fresh
// session with the whole history flattened; the harness works inside `agy` and the reply streams back.
// A side job (`aside`, a prediction) is not worth Antigravity quota: it answers nothing, as Copilot's does.
async function stream(request, context = {}) {
 const { signal } = context;
 const onEvent = context.onEvent || (() => {});
 if (request.aside) return { content: '', reasoning: '', toolCalls: [], finishReason: 'stop', usage: null };
 if (signal?.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
 const rt = await acquire({ address: request.address }, context);
 const cwd = request.cwd || os.homedir();
 let sessionId = null;
 const live = {
  onDisconnect(cause) { live.fail?.(cause); },
  onUpdate() {},
 };
  const vision = request.vision !== false;
  const built = buildPrompt(request.messages, vision);
  const systemHash = hashText(built.system);
  const turnsHash = hashTurns(built.turns);
  const key = !request.temporary && typeof request.session === 'string' && request.session ? request.session : '';
  const extraDirs = acpAdditionalDirectories(request.additionalDirectories);
  const sessionExtra = extraDirs.length ? { additionalDirectories: extraDirs } : {};
  let promptBlocks = null, sessionReply = null, badSession = false;
  try {
   // A kept session for this chat: while this process lives it stays loaded and is sent only the new
   // tail; across restarts the page hands back the session id and its fingerprint (agySessionId and
   // friends, stored on the chat record) and it is resumed. Anything that does not continue the exact
   // history the session holds — an edit, a regeneration, a compaction, new system words — starts
   // fresh with the whole history flattened, which is always correct.
   let saved = key ? rt.chatSessions.get(key) : null;
   if (!saved && key && request.agySessionId) saved = { agyId: String(request.agySessionId), hash: String(request.agyHash || ''), count: Number(request.agyCount) || 0, systemHash: String(request.agySystemHash || '') };
   const deltaOf = state => !!state && state.systemHash === systemHash && state.count > 0 && state.count < built.turns.length && hashTurns(built.turns.slice(0, state.count)) === state.hash;
   if (saved && deltaOf(saved) && rt.loadedSessions.has(saved.agyId)) {
    sessionId = saved.agyId;
    sessionReply = saved.reply || null;
    promptBlocks = tailBlocks(built.turns.slice(saved.count), vision, built.toolNames);
   } else if (saved && deltaOf(saved)) {
    try {
     const resumed = await rt.rpc.sendRequest('session/resume', { sessionId: saved.agyId, cwd, mcpServers: acpMcpServers(request.mcpServers), ...sessionExtra }, 15000);
     if (resumed?.sessionId) {
      sessionId = resumed.sessionId;
      sessionReply = resumed;
      rt.loadedSessions.add(sessionId);
      promptBlocks = tailBlocks(built.turns.slice(saved.count), vision, built.toolNames);
     }
    } catch {}
   }
   if (!sessionId) {
    const caps = rt.agent || {};
    const appendable = caps._meta?.antigravity?.systemPrompt?.append === true || caps.agentCapabilities?._meta?.antigravity?.systemPrompt?.append === true;
    const append = appendable ? built.system : '';
    let reply;
    try {
     reply = await probeSession(rt, cwd, acpMcpServers(request.mcpServers), { ...sessionExtra, ...(append ? { _meta: { antigravity: { systemPrompt: { append } } } } : {}) });
    } catch (cause) {
     if (authError(cause)) throw error('Antigravity CLI is not signed in. Run agy in your terminal once to sign in.', 401, 'antigravity_not_logged_in');
     throw cause;
    }
    sessionId = reply?.sessionId || null;
    if (!sessionId) throw error('Antigravity CLI returned no session', 0, 'antigravity_error');
    sessionReply = reply;
    rt.loadedSessions.add(sessionId);
    promptBlocks = append ? built.blocks : [...(built.system ? [{ type: 'text', text: `${built.system}\n\n` }] : []), ...built.blocks];
   }
   rt.sessions.set(sessionId, live);

   // The model, thinking level and mode the request asks for, where the server offers them as session options.
   const offered = offeredModels(sessionReply || {});
   const wanted = request.model ? String(request.model).replace(/^antigravity:/, '') : '';
   if (wanted && offered.some(m => m.api === wanted)) {
    try { await rt.rpc.sendRequest('session/set_model', { sessionId, modelId: wanted }, 5000); }
    catch {
     try { await rt.rpc.sendRequest('session/set_config_option', { sessionId, configId: 'model', value: wanted }, 5000); } catch {}
    }
   }
   const level = THINKING[request.effort] || THINKING[request.thinking] || null;
   if (level) {
    const config = (sessionReply?.configOptions || []).find(o => /think|effort/i.test(`${o.id || ''} ${o.name || ''}`));
    const value = (config?.options || []).find(o => String(o.value).toLowerCase() === level.toLowerCase())?.value
     || (config?.options || []).find(o => String(o.name).toLowerCase() === level.toLowerCase())?.value;
    if (value) {
     try { await rt.rpc.sendRequest('session/set_config_option', { sessionId, configId: config.id, value }, 5000); } catch {}
    }
   }
   const modeValue = MODE_MAP[request.mode] || '';
   if (modeValue) {
    const config = (sessionReply?.configOptions || []).find(o => o.id === 'mode' || /mode/i.test(`${o.id || ''} ${o.name || ''}`));
    const value = (config?.options || []).find(o => String(o.value) === modeValue)?.value;
    if (value) {
     try { await rt.rpc.sendRequest('session/set_config_option', { sessionId, configId: config.id, value }, 5000); } catch {}
    } else {
     try { await rt.rpc.sendRequest('session/set_mode', { sessionId, modeId: modeValue }, 5000); } catch {}
    }
   }
  const result = { content: '', reasoning: '', toolCalls: [], images: [], finishReason: null, usage: null };
  let contextUsed = 0, contextWindow = 0;
  const inlineImages = [];
  const fileImages = new Map();
  const noteFile = (update, complete) => {
   // A read of an existing picture is the model looking, not making: only writes and subagents count here.
   if (!complete || update?.kind === 'read') return;
   for (const loc of update?.locations || []) if (loc?.path && imageTypeOf(loc.path)) fileImages.set(path.resolve(String(loc.path)), '');
   const named = update?.args?.Path || update?.rawInput?.Path || '';
   if (named && imageTypeOf(named)) fileImages.set(path.resolve(String(named)), '');
  };
  // Folders a generated picture may legitimately be read back from: this session's brain/artifacts
  // under the CLI's home, and the chat's working folder. Anything else the model names stays a path.
  const allowedFolder = file => {
   const roots = [path.resolve(cwd), path.join(os.homedir(), '.gemini', 'antigravity-cli', 'brain', sessionId), path.join(os.homedir(), '.gemini', 'antigravity', 'brain', sessionId), path.join(os.homedir(), '.gemini', 'antigravity-cli', 'artifacts', sessionId)];
   return roots.some(root => file === root || file.startsWith(root + path.sep));
  };
  const collectImages = async () => {
   const attached = new Set(), readPaths = new Set();
   for (const image of inlineImages) { result.images.push(image); attached.add(image.url); }
   // The model cites what it made as Markdown with a local path: ![alt](/…/brain/….jpg).
   result.content = result.content.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, alt, target) => {
    const clean = String(target || '').replace(/^<|>$/g, '').replace(/^file:\/\//, '');
    if (path.isAbsolute(clean) && imageTypeOf(clean)) fileImages.set(path.resolve(clean), alt || '');
    return whole;
   });
   for (const [file, alt] of fileImages) {
    if (result.images.length >= IMAGE_MOST) break;
    if (!allowedFolder(file)) continue;
    try {
     const stat = await fs.promises.stat(file);
     if (!stat.isFile() || stat.size > IMAGE_MAX) continue;
     const bytes = await fs.promises.readFile(file);
     const url = `data:${imageTypeOf(file)};base64,${bytes.toString('base64')}`;
     if (attached.has(url)) { readPaths.add(file); continue; }
     attached.add(url);
     readPaths.add(file);
     result.images.push({ label: String(alt || path.basename(file, path.extname(file))).slice(0, 80), url });
    } catch {}
   }
   if (result.images.length) {
    // The pictures ride as their own step now; in the words, the Markdown path would only show broken.
    result.content = result.content.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (whole, alt, target) => {
     const clean = String(target || '').replace(/^<|>$/g, '').replace(/^file:\/\//, '');
     return readPaths.has(path.resolve(clean)) ? (alt || '') : whole;
    });
   }
  };
  let settled = false;
  const done = new Promise((resolve, reject) => { live.finish = resolve; live.fail = reject; });
  done.catch(() => {});
  const finish = async (err, reply2) => {
   if (settled) return;
   settled = true;
   signal?.removeEventListener('abort', onAbort);
   if (err) { badSession = true; live.fail(err); return; }
   const stop = reply2?.stopReason || 'end_turn';
   result.finishReason = stop === 'max_tokens' ? 'length' : stop === 'refusal' ? 'content_filter' : 'stop';
   // What the harness itself says the context holds (usage_update), for the chat's own count: our
   // flattened history is only part of what it keeps in there.
   if (contextUsed > 0) result.contextUsed = contextUsed;
   if (contextWindow > 0) result.contextWindow = contextWindow;
   // The kept session now holds exactly this history; the page stores the fingerprint with its id
   // so a later process can resume it and send only what is new since.
   if (key) {
    rt.chatSessions.set(key, { agyId: sessionId, hash: turnsHash, count: built.turns.length, systemHash, reply: sessionReply });
    result.agySessionId = sessionId;
    result.agyHash = turnsHash;
    result.agyCount = built.turns.length;
    result.agySystemHash = systemHash;
   }
   try { await collectImages(); } catch {}
   if (!result.images.length) delete result.images;
   live.finish(result);
  };
  const onAbort = () => {
   try { rt.rpc.notify('session/cancel', { sessionId }); } catch {}
   finish(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
  };
  live.onUpdate = update => {
   if (settled) return;
   const kind = update?.sessionUpdate || '';
   if (kind === 'usage_update') {
    if (Number.isFinite(update.used) && update.used > 0) contextUsed = Math.round(update.used);
    if (Number.isFinite(update.size) && update.size > 0) contextWindow = Math.round(update.size);
   } else if (kind === 'agent_message_chunk') {
    inlineImages.push(...imageBlocksOf(update.content));
    const text = chunkText(update);
    if (text) { result.content += text; onEvent({ type: 'content', delta: text }); }
   } else if (kind === 'agent_thought_chunk') {
    const text = chunkText(update);
    if (text) { result.reasoning += text; onEvent({ type: 'reasoning', delta: text }); }
   } else if (kind === 'available_commands_update') {
    const commands = commandList(update);
    if (commands.length) onEvent({ type: 'commands', commands });
   } else if (kind.startsWith('tool_call') || kind === 'plan') {
    noteFile(update, update.status === 'completed' || kind === 'tool_call');
    if (Array.isArray(update.content)) for (const block of update.content) inlineImages.push(...imageBlocksOf(block?.content || block));
    const tool = update.name || update.title ? { name: String(update.name || '').slice(0, 80), title: String(update.title || '').slice(0, 160), kind: String(update.kind || '').slice(0, 40), status: String(update.status || '').slice(0, 40) } : null;
    onEvent(tool ? { type: 'activity', calling: true, tool } : { type: 'activity', calling: true });
   }
  };
  if (signal?.aborted) onAbort();
  else signal?.addEventListener('abort', onAbort, { once: true });

  try {
   const reply2 = await rt.rpc.sendRequest('session/prompt', {
    sessionId,
    prompt: promptBlocks && promptBlocks.length ? promptBlocks : formatPrompt(request.messages, vision),
   }, 0);
   finish(null, reply2);
  } catch (cause) {
   finish(cause?.name === 'AbortError' || signal?.aborted ? Object.assign(new Error('Aborted'), { name: 'AbortError' }) : cause);
  }
  return await done;
 } finally {
  if (sessionId) {
   rt.sessions.delete(sessionId);
   // A kept chat session stays open for its next turn; a failed/aborted one is dropped, since the
   // harness may hold a partial transcript ours does not — the next turn starts fresh and flattened.
   if (!key || badSession) {
    rt.loadedSessions.delete(sessionId);
    if (key) rt.chatSessions.delete(key);
    await closeSession(rt, sessionId);
   }
  }
 }
}

module.exports = {
 findCli, AcpConnection, status, login, account, parseUsage, models, stream, stop, describe, offeredModels, formatPrompt, buildPrompt, THINKING, acpMcpServers, acpAdditionalDirectories, commandList,
};
