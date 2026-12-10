'use strict';

// The bridge between the desktop windows' IPC and a browser page served over the local network
// (desktop/web-server.js): every handler the app registers is recorded here as it registers, so a
// web client can be handed a faithful event — a window-shaped sender on a file: frame, which is
// what fromApp has always asked for — and the call runs in this process exactly as a window's call
// would. Events the main window would receive are fanned out to web clients too, except the ones
// that belong to one sender (llm:event rides the sender the run was started with, quick:* belongs
// to the quick window): those never broadcast.
const handlers = new Map();
const listeners = new Map();
const clients = new Set();
let counter = 0;

const EXCLUDED = channel => channel === 'llm:event' || channel.startsWith('quick:');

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

// Every window's own sends go to its page and, fanned out, to the web clients — including windows
// made after this ran (the app's browser-window-created listener is attached by web-server.js).
function wrapWindow(win) {
 const wc = win?.webContents;
 if (!wc || wc.__scoriaWebWrapped) return;
 wc.__scoriaWebWrapped = true;
 const send = wc.send.bind(wc);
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
  send: (channel, ...args) => client.sendEvent(channel, ...args),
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

module.exports = { patch, wrapWindow, broadcast, addClient, dropClient, fakeEvent, invoke, send, registered, handlers, listeners, clients };
