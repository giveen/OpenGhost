'use strict';

// The bridge between the desktop windows' IPC and a browser page served over the local network
// (desktop/web-server.js): every handler the app registers is recorded here as it registers, so a
// web client can be handed a faithful event — a window-shaped sender on a file: frame, which is
// what fromApp has always asked for — and the call runs in this process exactly as a window's call
// would. Events a window would receive are fanned out to web clients too, and a web client's own
// stream events go out to the windows and the other web clients: every surface mirrors the same
// run. The one exception is quick:* — the quick window's own traffic stays with it. llm:event is
// fanned out like everything else, but never back to the client that started the run (its sender
// already carries the event straight to it).
const handlers = new Map();
const listeners = new Map();
const clients = new Set();
let counter = 0;

const EXCLUDED = channel => channel.startsWith('quick:');
// Set by web-server.js: where the desktop windows are, so a web client's stream can be mirrored
// onto them (through their unwrapped send, or the fan-out here would loop it back to the sender).
let windowsOf = () => [];
const setWindowsProvider = fn => { if (typeof fn === 'function') windowsOf = fn; };

function patch(ipcMain) {
 if (!ipcMain || ipcMain.__scoriaWebPatched) return;
 const handle = ipcMain.handle.bind(ipcMain), on = ipcMain.on.bind(ipcMain);
 ipcMain.handle = (channel, fn) => { handlers.set(channel, fn); return handle(channel, fn); };
 ipcMain.on = (channel, fn) => {
  const list = listeners.get(channel) || [];
  list.push(fn);
  listeners.set(channel, list);
  return on(channel, fn);
 };
 ipcMain.__scoriaWebPatched = true;
}

function broadcast(channel, ...args) {
 if (EXCLUDED(channel)) return;
 for (const client of clients) client.sendEvent(channel, ...args);
}

function broadcastExcept(channel, except, ...args) {
 if (EXCLUDED(channel)) return;
 for (const client of clients) if (client !== except) client.sendEvent(channel, ...args);
}

// A stream event from a web client reaches its owner first (the sender it already holds), then
// every other surface: the other web clients, and the desktop windows through their original,
// unwrapped send.
function mirrorStream(client, channel, args) {
 broadcastExcept(channel, client, ...args);
 for (const win of windowsOf()) {
  const wc = win?.webContents;
  if (!wc || wc.isDestroyed?.()) continue;
  try { (wc.__scoriaOrigSend || wc.send).call(wc, channel, ...args); } catch {}
 }
}

// Every window's own sends go to its page and, fanned out, to the web clients — including windows
// made after this ran (the app's browser-window-created listener is attached by web-server.js).
function wrapWindow(win) {
 const wc = win?.webContents;
 if (!wc || wc.__scoriaWebWrapped) return;
 wc.__scoriaWebWrapped = true;
 const send = wc.send.bind(wc);
 wc.__scoriaOrigSend = send;
 wc.send = (channel, ...args) => { broadcast(channel, ...args); return send(channel, ...args); };
}

function addClient(sendEvent, frameUrl = '') {
 const client = {
  id: `web-${++counter}`,
  closed: false,
  frameUrl: frameUrl || 'file:///index.html',
  sendEvent: (channel, ...args) => { if (!client.closed) { try { sendEvent(channel, ...args); } catch {} } },
 };
 clients.add(client);
 return client;
}

function dropClient(client) {
 client.closed = true;
 clients.delete(client);
}

// One web client's event: window-shaped, as fromApp checks, whose sends go only to that client.
// Anything else a handler reaches for is a quiet no-op rather than a crash in the main process.
function fakeEvent(client) {
 const sender = new Proxy({
  id: client.id,
  getType: () => 'window',
  isDestroyed: () => client.closed,
  send: (channel, ...args) => {
   client.sendEvent(channel, ...args);
   if (channel === 'llm:event') mirrorStream(client, channel, args);
  },
 }, {
  get(target, prop) {
   if (prop in target) return target[prop];
   return () => undefined;
  },
 });
 return { sender, senderFrame: { url: client.frameUrl }, returnValue: undefined };
}

async function invoke(client, channel, args = []) {
 const fn = handlers.get(channel);
 if (!fn) throw Object.assign(new Error(`No handler for ${channel}`), { code: 'web_no_handler' });
 return fn(fakeEvent(client), ...args);
}

// Fire-and-forget channels (ipcMain.on): the listeners run, their return values (the sendSync
// answers shim reads at startup) come back on the event for the caller to read.
function send(client, channel, args = []) {
 const fns = listeners.get(channel) || [];
 const event = fakeEvent(client);
 for (const fn of fns) {
  try { fn(event, ...args); } catch {}
 }
 return event;
}

const registered = channel => handlers.has(channel) || listeners.has(channel);

module.exports = { patch, wrapWindow, broadcast, broadcastExcept, setWindowsProvider, addClient, dropClient, fakeEvent, invoke, send, registered, handlers, listeners, clients };
