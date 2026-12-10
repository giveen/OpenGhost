'use strict';

// The app, served on the local network: Settings → Web access turns on an HTTP server on 0.0.0.0
// that hands any browser on the LAN this exact page (index.html with the bridge shim in front of
// the app's scripts) and a WebSocket the shim speaks back through (desktop/web-bridge.js), so the
// page in a browser is the page in the window — same files, same UI, same main process behind it.
// Off unless turned on; the choice is kept in the user data folder and restored at start.
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const bridge = require('./web-bridge');

const PORT = 8000;
const WS_PATH = '/__web/ws';
const SHIM_PATH = '/__web/shim.js';
const MAX_MESSAGE = 64 * 1024 * 1024;

// Every method the preload (desktop/preload.js) exposes, by the channel behind it: invoke calls,
// fire-and-forget sends, and the subscriptions (on* methods). The shim builds window.openghost
// from these tables, so a method missing here is a method the web page does not have.
const CHANNELS = {
 'quickChat.get': 'quick:get', 'quickChat.set': 'quick:set', 'quickChat.claim': 'quick:claim',
 'notify.get': 'notify:get', 'notify.set': 'notify:set', 'notify.reply': 'notify:reply',
 'routines.list': 'routines:list', 'routines.add': 'routines:add', 'routines.update': 'routines:update', 'routines.remove': 'routines:remove', 'routines.now': 'routines:now', 'routines.forget': 'routines:forget',
 'routines.awake.get': 'awake:get', 'routines.awake.set': 'awake:set',
 'calendar.get': 'calendar:get', 'calendar.add': 'calendar:add', 'calendar.update': 'calendar:update', 'calendar.remove': 'calendar:remove', 'calendar.restore': 'calendar:restore', 'calendar.tags': 'calendar:tags', 'calendar.snooze': 'calendar:snooze', 'calendar.feed': 'calendar:feed', 'calendar.feedUpdate': 'calendar:feed-update', 'calendar.feedRemove': 'calendar:feed-remove', 'calendar.feedRefresh': 'calendar:feed-refresh', 'calendar.import': 'calendar:import',
 'skills.list': 'skills:list', 'skills.read': 'skills:read', 'skills.prepare': 'skills:prepare', 'skills.commit': 'skills:commit', 'skills.discard': 'skills:discard',
 'rules.read': 'rules:read', 'rules.write': 'rules:write', 'rules.project': 'rules:project', 'rules.writeProject': 'rules:write-project', 'rules.trust': 'rules:trust', 'rules.claude': 'rules:claude', 'rules.run': 'rules:run', 'rules.cancel': 'rules:cancel', 'rules.log': 'rules:log', 'rules.journal': 'rules:journal', 'rules.file': 'rules:file',
 'copyPath': 'path:copy', 'terminalAt': 'path:terminal', 'openPath': 'path:open', 'saveImage': 'image:save', 'readPdf': 'pdf:read',
 'pickFolder': 'folder:pick', 'revealFolder': 'folder:reveal', 'chatsFolder': 'folder:chats', 'releaseFolder': 'folder:release',
 'setTheme': 'theme:set', 'about': 'app:about',
 'update.state': 'update:state', 'update.install': 'update:install',
 'lang.set': 'lang:set', 'lang.hold': 'lang:hold',
 'size.get': 'size:get', 'size.set': 'size:set',
 'access.state': 'access:state', 'access.open': 'access:open', 'access.restart': 'access:restart',
 'store.read': 'store:read', 'store.write': 'store:write', 'store.remove': 'store:remove',
 'pictures.web': 'pictures:web', 'pictures.file': 'pictures:file', 'pictures.unlock': 'pictures:unlock', 'pictures.lock': 'pictures:lock', 'pictures.reseal': 'pictures:reseal', 'pictures.copy': 'pictures:copy',
 'edit': 'edit:do',
 'tools.run': 'tool:run', 'tools.cancel': 'tool:cancel', 'tools.environment': 'tool:environment', 'tools.guide': 'tool:guide', 'tools.mark': 'tool:mark', 'tools.changed': 'tool:changed', 'tools.changes': 'tool:changes', 'tools.ports': 'tool:ports',
 'proof.facts': 'proof:facts', 'proof.project': 'proof:project', 'proof.glimpse': 'proof:glimpse',
 'browser.frame': 'browser:frame', 'browser.create': 'browser:create', 'browser.call': 'browser:call', 'browser.info': 'browser:info',
 'llm.models': 'llm:models', 'llm.account': 'llm:account', 'llm.speed': 'llm:speed', 'llm.steps': 'llm:steps', 'llm.image': 'llm:image',
 'keys.write': 'keys:write',
 'auth.login': 'auth:login', 'auth.cancel': 'auth:cancel', 'auth.logout': 'auth:logout', 'auth.status': 'auth:status', 'auth.limits': 'auth:limits',
 'file.saveText': 'file:saveText', 'file.savePdf': 'file:savePdf',
 'copilot.status': 'copilot:status', 'copilot.disconnect': 'copilot:disconnect',
 'antigravity.status': 'antigravity:status', 'antigravity.login': 'antigravity:login', 'antigravity.disconnect': 'antigravity:disconnect',
 'mcp.list': 'mcp:list', 'mcp.add': 'mcp:add', 'mcp.update': 'mcp:update', 'mcp.remove': 'mcp:remove', 'mcp.connect': 'mcp:connect', 'mcp.disconnect': 'mcp:disconnect', 'mcp.refresh': 'mcp:refresh', 'mcp.toggleTool': 'mcp:toggle-tool', 'mcp.call': 'mcp:call', 'mcp.cancel': 'mcp:cancel', 'mcp.readResource': 'mcp:read-resource', 'mcp.getPrompt': 'mcp:get-prompt', 'mcp.discover': 'mcp:discover', 'mcp.parseJson': 'mcp:parse-json',
 'basalt.status': 'basalt:status', 'basalt.set': 'basalt:set', 'basalt.pickDir': 'basalt:pick-dir', 'basalt.pickConfig': 'basalt:pick-config', 'basalt.launch': 'basalt:launch', 'basalt.stop': 'basalt:stop', 'basalt.metrics': 'basalt:metrics', 'basalt.serverStatus': 'basalt:server-status', 'basalt.loadModel': 'basalt:load-model', 'basalt.unloadModel': 'basalt:unload-model', 'basalt.setVram': 'basalt:set-vram', 'basalt.tokenize': 'basalt:tokenize',
 'web.set': 'web:set', 'web.status': 'web:status',
};

const SENDS = {
 'quickChat.hide': 'quick:hide', 'quickChat.gone': 'quick:gone', 'quickChat.over': 'quick:over', 'quickChat.drag': 'quick:drag', 'quickChat.size': 'quick:size', 'quickChat.expand': 'quick:expand', 'quickChat.settings': 'quick:settings', 'quickChat.working': 'quick:working', 'quickChat.photo': 'quick:photo', 'quickChat.photoClose': 'quick:photo-close',
 'notify.seen': 'notify:seen',
 'routines.ready': 'routines:ready',
 'calendar.ready': 'calendar:ready',
 'working': 'app:working',
 'setTitleBar': 'window:titlebar',
 'lang.shown': 'lang:shown',
 'browser.shown': 'browser:shown',
 'llm.start': 'llm:start', 'llm.abort': 'llm:abort',
 'size.setSplit': 'size:split',
};

const SUBS = {
 'quickChat.onPhotoTurned': 'quick:photo-turned', 'quickChat.onPhotoClosed': 'quick:photo-closed', 'quickChat.onShown': 'quick:shown', 'quickChat.onAway': 'quick:away', 'quickChat.onClaim': 'quick:claim', 'quickChat.onOpen': 'quick:open', 'quickChat.onSettings': 'quick:settings',
 'notify.onOpen': 'notify:open',
 'routines.onChange': 'routines:changed', 'routines.onRun': 'routines:run',
 'calendar.onChange': 'calendar:changed', 'calendar.onRemind': 'calendar:remind', 'calendar.onOpen': 'calendar:open',
 'skills.onChange': 'skills:changed',
 'rules.onChange': 'rules:changed',
 'update.onState': 'update:state',
 'size.onChange': 'size:changed',
 'store.onChange': 'store:changed',
 'browser.onEvent': 'browser:event',
 'llm.onEvent': 'llm:event',
 'mcp.onChange': 'mcp:changed',
 'basalt.onChange': 'basalt:changed',
};

// Bytes (a saved drawing's PNG, a picked picture) cross the socket as base64 under one key.
const encodeWire = value => {
 if (value instanceof Uint8Array) return { $bytes: Buffer.from(value).toString('base64') };
 if (Array.isArray(value)) return value.map(encodeWire);
 if (value && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = encodeWire(v);
  return out;
 }
 return value;
};

const decodeWire = value => {
 if (Array.isArray(value)) return value.map(decodeWire);
 if (value && typeof value === 'object') {
  const keys = Object.keys(value);
  if (keys.length === 1 && keys[0] === '$bytes' && typeof value.$bytes === 'string') return Buffer.from(value.$bytes, 'base64');
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = decodeWire(v);
  return out;
 }
 return value;
};

// The shim: window.openghost built from the tables above, over one WebSocket. The few preload
// answers that are synchronous (the keys, the plaintext flag, the split state) ride along in the
// config snapshot the server embeds, and the shim keeps its copy current as they are written.
function shimCode(config) {
 return `(() => {
'use strict';
const CONFIG = ${JSON.stringify(config)};
const CHANNELS = ${JSON.stringify(CHANNELS)};
const SENDS = ${JSON.stringify(SENDS)};
const SUBS = ${JSON.stringify(SUBS)};
let ws = null, next = 1;
const pending = new Map(), subs = new Map(), queue = [];
const encode = value => {
 if (value instanceof Uint8Array) {
  let bin = '';
  for (let at = 0; at < value.length; at += 32768) bin += String.fromCharCode.apply(null, value.subarray(at, at + 32768));
  return { $bytes: btoa(bin) };
 }
 if (Array.isArray(value)) return value.map(encode);
 if (value && typeof value === 'object' && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
  const out = {};
  for (const k in value) out[k] = encode(value[k]);
  return out;
 }
 return value;
};
const decode = value => {
 if (Array.isArray(value)) return value.map(decode);
 if (value && typeof value === 'object') {
  const keys = Object.keys(value);
  if (keys.length === 1 && keys[0] === '$bytes') {
   const bin = atob(value.$bytes), out = new Uint8Array(bin.length);
   for (let k = 0; k < bin.length; k++) out[k] = bin.charCodeAt(k);
   return out;
  }
  const out = {};
  for (const k in value) out[k] = decode(value[k]);
  return out;
 }
 return value;
};
const raw = message => { try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(message)); else queue.push(message); } catch {} };
const invoke = (channel, args) => new Promise((resolve, reject) => {
 const id = next++;
 pending.set(id, { resolve, reject });
 raw({ t: 'invoke', id, channel, args: args.map(encode) });
});
const send = (channel, args) => raw({ t: 'send', channel, args: args.map(encode) });
function connect() {
 try { ws = new WebSocket('ws://' + location.host + '${WS_PATH}'); } catch { setTimeout(connect, 1500); return; }
 ws.onopen = () => { while (queue.length) { try { ws.send(JSON.stringify(queue.shift())); } catch { break; } } };
 ws.onmessage = event => {
  let message;
  try { message = JSON.parse(event.data); } catch { return; }
  if (message.t === 'result') {
   const waiter = pending.get(message.id);
   if (!waiter) return;
   pending.delete(message.id);
   if (message.ok) waiter.resolve(decode(message.value));
   else waiter.reject(new Error(message.message || 'The app could not do that'));
  } else if (message.t === 'event') {
   const set = subs.get(message.channel);
   if (set) for (const callback of [...set]) { try { callback(...(message.args || []).map(decode)); } catch {} }
  }
 };
 ws.onclose = () => {
  for (const waiter of pending.values()) waiter.reject(new Error('The connection to the app was lost'));
  pending.clear();
  setTimeout(connect, 1500);
 };
 ws.onerror = () => { try { ws.close(); } catch {} };
}
connect();
const root = { desktop: true, platform: CONFIG.platform, glass: false, languages: CONFIG.languages || [], quick: false, quickRoom: null, webClient: true };
const put = (path, fn) => {
 const parts = path.split('.');
 let node = root;
 for (const part of parts.slice(0, -1)) node = node[part] || (node[part] = {});
 node[parts[parts.length - 1]] = fn;
};
for (const path in CHANNELS) put(path, (...args) => invoke(CHANNELS[path], args));
for (const path in SENDS) put(path, (...args) => send(SENDS[path], args));
for (const path in SUBS) put(path, callback => {
 const channel = SUBS[path];
 if (!subs.has(channel)) subs.set(channel, new Set());
 subs.get(channel).add(callback);
});
put('keys.read', () => CONFIG.keys);
put('keys.plaintext', () => CONFIG.plaintext);
put('keys.write', async (provider, key) => { const reply = await invoke('keys:write', [provider, key]); CONFIG.keys[provider] = key; return reply; });
put('size.setSplit', value => { CONFIG.split = !!value; send('size:split', [!!value]); return CONFIG.split; });
put('pathOf', () => '');
put('webUpload', (name, bytes) => invoke('web:upload', [name, bytes]));
window.openghost = root;
})();
`;
}

const MIME = {
 '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
 '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
 '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
 '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
};
const SERVE_DIRS = ['src', 'whats-new', 'brands', 'sounds'];
const DESKTOP_FILES = new Set(['icon.png', 'icon.svg', 'icon.ico', 'cursor.png']);

function servePath(root, pathname) {
 let rel;
 try { rel = decodeURIComponent(pathname); } catch { return null; }
 rel = rel.replace(/^\/+/, '');
 if (!rel || rel === 'index.html') rel = 'index.html';
 if (rel === 'favicon.ico') return path.join(root, 'desktop', 'icon.png');
 if (rel === 'index.html' || rel === 'quick-photo.html') return path.join(root, rel);
 if (rel.startsWith('desktop/')) {
  const name = path.basename(rel);
  return DESKTOP_FILES.has(name) ? path.join(root, 'desktop', name) : null;
 }
 if (!SERVE_DIRS.includes(rel.split('/')[0])) return null;
 const full = path.resolve(root, rel);
 return full === root || full.startsWith(root + path.sep) ? full : null;
}

function lanAddress(port) {
 const seen = [];
 for (const list of Object.values(os.networkInterfaces())) {
  for (const item of list || []) {
   if (item.family !== 'IPv4' || item.internal) continue;
   const score = /^192\.168\./.test(item.address) ? 0 : /^10\./.test(item.address) ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(item.address) ? 2 : 3;
   seen.push([score, item.address]);
  }
 }
 seen.sort((a, b) => a[0] - b[0]);
 return seen.length ? `http://${seen[0][1]}:${port}` : null;
}

// A minimal RFC 6455 socket: enough for the shim's text messages, ping/pong and close.
class Socket {
 constructor(socket) {
  this.socket = socket;
  this.buffer = Buffer.alloc(0);
  this.pieces = [];
  this.piecesBytes = 0;
  this.lastSeen = Date.now();
  this.onmessage = null;
  this.onclose = null;
  this.closed = false;
  socket.on('data', chunk => this.receive(chunk));
  socket.on('close', () => this.finish());
  socket.on('error', () => this.finish());
 }
 finish() {
  if (this.closed) return;
  this.closed = true;
  this.onclose?.();
 }
 receive(chunk) {
  this.lastSeen = Date.now();
  this.buffer = Buffer.concat([this.buffer, chunk]);
  for (;;) {
   if (this.buffer.length < 2) return;
   const [b0, b1] = this.buffer;
   const fin = !!(b0 & 0x80), opcode = b0 & 0x0f, masked = !!(b1 & 0x80);
   let length = b1 & 0x7f, at = 2;
   if (length === 126) { if (this.buffer.length < 4) return; length = this.buffer.readUInt16BE(2); at = 4; }
   else if (length === 127) { if (this.buffer.length < 10) return; length = Number(this.buffer.readBigUInt64BE(2)); at = 10; }
   if (length > MAX_MESSAGE) { this.close(); return; }
   if (masked) { if (this.buffer.length < at + 4) return; }
   if (this.buffer.length < at + (masked ? 4 : 0) + length) return;
   let payload = this.buffer.subarray(at + (masked ? 4 : 0), at + (masked ? 4 : 0) + length);
   if (masked) {
    const mask = this.buffer.subarray(at, at + 4);
    payload = Buffer.from(payload);
    for (let k = 0; k < payload.length; k++) payload[k] ^= mask[k & 3];
   }
   this.buffer = this.buffer.subarray(at + (masked ? 4 : 0) + length);
   if (opcode === 9) { this.frame(0x8a, payload); continue; }
   if (opcode === 8) { this.close(); return; }
   if (opcode === 1 || opcode === 0) {
    this.pieces.push(payload);
    this.piecesBytes += payload.length;
    if (this.piecesBytes > MAX_MESSAGE) { this.close(); return; }
    if (fin) {
     const text = Buffer.concat(this.pieces).toString('utf8');
     this.pieces = [];
     this.piecesBytes = 0;
     this.onmessage?.(text);
    }
   }
  }
 }
 frame(first, payload) {
  if (this.closed) return;
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload);
  let head;
  if (body.length < 126) { head = Buffer.from([first, body.length]); }
  else if (body.length < 65536) { head = Buffer.alloc(4); head[0] = first; head[1] = 126; head.writeUInt16BE(body.length, 2); }
  else { head = Buffer.alloc(10); head[0] = first; head[1] = 127; head.writeBigUInt64BE(BigInt(body.length), 2); }
  try { this.socket.write(Buffer.concat([head, body])); } catch {}
 }
 send(text) { this.frame(0x81, String(text)); }
 close() {
  if (this.closed) return;
  this.frame(0x88, Buffer.alloc(0));
  try { this.socket.end(); } catch {}
  this.finish();
 }
}

function createWebServer({ root, userDataDir = '', port = PORT } = {}) {
 const file = userDataDir ? path.join(userDataDir, 'web-access.json') : null;
 let server = null, enabled = false, sockets = new Set();

 const saved = () => {
  try { return file ? JSON.parse(fs.readFileSync(file, 'utf8')) : {}; } catch { return {}; }
 };
 const persist = () => { try { if (file) fs.writeFileSync(file, JSON.stringify({ enabled, port })); } catch {} };

 const status = () => ({
  enabled,
  running: !!server,
  port: server?.address()?.port || port,
  address: server?.address() ? lanAddress(server.address().port) : null,
 });

 async function shimFor() {
  const probe = bridge.addClient(() => {}, `file://${root}/index.html`);
  let keys = {}, plaintext = false;
  try {
   keys = bridge.send(probe, 'keys:read', []).returnValue || {};
   plaintext = bridge.send(probe, 'keys:plaintext', []).returnValue === true;
  } catch {}
  bridge.dropClient(probe);
  const found = process.argv.find(item => item.startsWith('--openghost-languages='));
  return shimCode({
   platform: process.platform,
   languages: found ? found.slice(found.indexOf('=') + 1).split(',').filter(Boolean) : [],
   keys, plaintext, split: false,
  });
 }

 function handleHttp(req, res) {
  try { handleHttpInner(req, res); } catch { try { res.writeHead(400).end(); } catch {} }
 }

 function handleHttpInner(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === SHIM_PATH) {
   shimFor().then(code => {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(req.method === 'HEAD' ? undefined : code);
   }).catch(() => res.writeHead(500).end());
   return;
  }
  const filePath = servePath(root, url.pathname);
  if (!filePath) { res.writeHead(404).end(); return; }
  const sendFile = (body, type) => {
   res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Length': body.length });
   res.end(req.method === 'HEAD' ? undefined : body);
  };
  // A symlink inside the app tree must not become a door out of it: the real path has to stay inside.
  let realRoot = root;
  try { realRoot = fs.realpathSync(root); } catch {}
  fs.realpath(filePath, (err, real) => {
   if (err || !(real === realRoot || real.startsWith(realRoot + path.sep))) { res.writeHead(404).end(); return; }
   if (path.basename(real) === 'index.html') {
    fs.readFile(real, 'utf8', (err2, text) => {
     if (err2) { res.writeHead(404).end(); return; }
     const tag = `<script src="${SHIM_PATH}"></script>\n  `;
     const at = text.indexOf('<script src="src/');
     sendFile(Buffer.from(at >= 0 ? text.slice(0, at) + tag + text.slice(at) : text, 'utf8'), MIME['.html']);
    });
    return;
   }
   fs.readFile(real, (err2, body) => {
    if (err2) { res.writeHead(404).end(); return; }
    sendFile(body, MIME[path.extname(real).toLowerCase()] || 'application/octet-stream');
   });
  });
 }

 function handleUpgrade(req, socket) {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { socket.destroy(); return; }
  const key = req.headers['sec-websocket-key'];
  const origin = req.headers.origin;
  if (url.pathname !== WS_PATH || !key || (origin && new URL(origin).host !== req.headers.host)) { socket.destroy(); return; }
  const accept = crypto.createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(['HTTP/1.1 101 Switching Protocols', 'Upgrade: websocket', 'Connection: Upgrade', `Sec-WebSocket-Accept: ${accept}`, '', ''].join('\r\n'));
  const wrapped = new Socket(socket);
  sockets.add(wrapped);
  const sendJson = message => wrapped.send(JSON.stringify(message));
  const client = bridge.addClient((channel, ...args) => sendJson({ t: 'event', channel, args: args.map(encodeWire) }), `file://${root}/index.html`);
  wrapped.onmessage = async text => {
   try { await handleMessage(text); } catch {}
  };
  const handleMessage = async text => {
   let message;
   try { message = JSON.parse(text); } catch { return; }
   if (message.t === 'invoke') {
    try {
     const value = await bridge.invoke(client, String(message.channel || ''), (Array.isArray(message.args) ? message.args : []).map(decodeWire));
     sendJson({ t: 'result', id: message.id, ok: true, value: encodeWire(value) });
    } catch (cause) {
     sendJson({ t: 'result', id: message.id, ok: false, message: cause?.message || String(cause) });
    }
   } else if (message.t === 'send') {
    bridge.send(client, String(message.channel || ''), (Array.isArray(message.args) ? message.args : []).map(decodeWire));
   }
  };
  wrapped.onclose = () => { sockets.delete(wrapped); bridge.dropClient(client); };
 }

 let heartbeat = null;

 async function start(listenPort = port) {
  if (server) return status();
  server = http.createServer(handleHttp);
  server.headersTimeout = 10000;
  server.requestTimeout = 30000;
  server.keepAliveTimeout = 5000;
  server.on('upgrade', handleUpgrade);
  heartbeat = setInterval(() => {
   const now = Date.now();
   for (const wrapped of [...sockets]) {
    if (now - wrapped.lastSeen > 75000) wrapped.close();
    else wrapped.frame(0x89, Buffer.alloc(0));
   }
  }, 30000);
  heartbeat.unref?.();
  try {
   await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, '0.0.0.0', resolve);
   });
  } catch (cause) {
   server = null;
   throw cause;
  }
  return status();
 }

 async function stop() {
  if (heartbeat) { clearInterval(heartbeat); heartbeat = null; }
  for (const wrapped of [...sockets]) wrapped.close();
  sockets.clear();
  const current = server;
  server = null;
  if (current) {
   current.closeAllConnections?.();
   await new Promise(resolve => current.close(() => resolve()));
  }
  return status();
 }

 async function setEnabled(on) {
  enabled = !!on;
  persist();
  if (enabled) {
   try { await start(); }
   catch (cause) { enabled = false; persist(); throw cause; }
  } else await stop();
  return status();
 }

 async function startIfEnabled(preferredPort = null) {
  const state = saved();
  if (state.enabled) {
   enabled = true;
   // An explicit choice (the SCORIA_WEB_PORT override at registration) beats the saved port, which
   // beats the default: an old saved port must not silently override a deliberate new one.
   const wanted = Number.isInteger(preferredPort) && preferredPort > 0 ? preferredPort
    : (typeof state.port === 'number' && state.port > 0 ? state.port : port);
   await start(wanted);
  }
  return status();
 }

 return { start, stop, setEnabled, startIfEnabled, status, get server() { return server; } };
}

let shared = null;

function register(ipcMain, { root, app, BrowserWindow, fromApp } = {}) {
 bridge.patch(ipcMain);
 const envPort = Number(process.env.SCORIA_WEB_PORT);
  const server = shared = createWebServer({ root, userDataDir: app?.getPath?.('userData') || '', port: Number.isInteger(envPort) && envPort > 0 ? envPort : PORT });
 const gate = event => !fromApp || fromApp(event);
 ipcMain.handle('web:set', async (event, next) => gate(event) ? server.setEnabled(!!next?.enabled) : { enabled: false, running: false, port: PORT, address: null });
 ipcMain.handle('web:status', event => gate(event) ? server.status() : { enabled: false, running: false, port: PORT, address: null });
 bridge.setWindowsProvider(() => BrowserWindow?.getAllWindows?.() || []);
 // A file picked in a browser has no path on this machine: the shim uploads its bytes here and the
 // attachment gets the host path of the copy, so the agent opens it like any other file.
 ipcMain.handle('web:upload', async (event, name, bytes) => {
  if (!gate(event) || !(bytes instanceof Uint8Array) || !bytes.length || bytes.length > 100 * 1024 * 1024) return '';
  const dir = path.join(app?.getPath?.('userData') || os.tmpdir(), 'web-uploads');
  const safe = path.basename(String(name || 'upload')).replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'upload';
  try {
   await fs.promises.mkdir(dir, { recursive: true });
   const file = path.join(dir, `${Date.now()}-${safe}`);
   await fs.promises.writeFile(file, bytes);
   return file;
  } catch { return ''; }
 });
 if (app?.on) {
  app.on('browser-window-created', (event, win) => bridge.wrapWindow(win));
  for (const win of BrowserWindow?.getAllWindows?.() || []) bridge.wrapWindow(win);
  app.whenReady?.().then(() => server.startIfEnabled(Number.isInteger(envPort) && envPort > 0 ? envPort : null).catch(() => {}));
  app.on('quit', () => { server.stop().catch(() => {}); });
 }
 return server;
}

module.exports = { createWebServer, register, patch: ipcMain => bridge.patch(ipcMain), servePath, shimCode, lanAddress, encodeWire, decodeWire, CHANNELS, SENDS, SUBS, PORT };
