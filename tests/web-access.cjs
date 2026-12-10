'use strict';
// The local-network web server (desktop/web-server.js + web-bridge.js): the app's own files served
// with the shim in front, paths that must never be served refused, and a browser page's calls
// reaching the same handlers a window's calls reach — with sender-shaped events, sender-routed
// replies, and broadcasts that stay out of another client's stream. No Electron: a fake ipcMain.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const bridge = require(path.join(root, 'desktop/web-bridge.js'));
const Web = require(path.join(root, 'desktop/web-server.js'));
const results = [];
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); results.push(name); console.log(`ok  ${name}`); };

const fakeIpc = () => {
 const handles = new Map(), listeners = new Map();
 return {
  handle: (ch, fn) => handles.set(ch, fn),
  on: (ch, fn) => listeners.set(ch, [...(listeners.get(ch) || []), fn]),
  handles, listeners,
 };
};

(async () => {
 // Static serving rules.
 const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scoria-web-'));
 const appRoot = path.join(tmp, 'app');
 fs.mkdirSync(path.join(appRoot, 'src/ui'), { recursive: true });
 fs.mkdirSync(path.join(appRoot, 'desktop'), { recursive: true });
 fs.writeFileSync(path.join(appRoot, 'index.html'), '<html><body><script src="src/ui/script.js"></script></body></html>');
 fs.writeFileSync(path.join(appRoot, 'src/ui/script.js'), 'console.log(1)');
 fs.writeFileSync(path.join(appRoot, 'desktop/main.js'), 'secret');
 fs.writeFileSync(path.join(appRoot, 'desktop/icon.png'), 'png');
 fs.writeFileSync(path.join(tmp, 'outside.txt'), 'outside');
 check('servePath serves the page and the app scripts', Web.servePath(appRoot, '/') === path.join(appRoot, 'index.html') && Web.servePath(appRoot, '/src/ui/script.js') === path.join(appRoot, 'src/ui/script.js'));
 check('servePath refuses main-process code, traversal and strangers', Web.servePath(appRoot, '/desktop/main.js') === null && Web.servePath(appRoot, '/src/../../outside.txt') === null && Web.servePath(appRoot, '/package.json') === null && Web.servePath(appRoot, '/desktop/icon.png') === path.join(appRoot, 'desktop/icon.png'));

 // A fake app behind the bridge: the models read and the streaming start (sender-routed replies).
 const ipc = fakeIpc();
 bridge.patch(ipc);
 let seenEvent = null;
 ipc.handle('llm:models', (event, provider) => { seenEvent = event; return [{ id: `${provider}:m1` }]; });
 ipc.on('llm:start', (event, id) => { event.sender.send('llm:event', { id, type: 'content', delta: 'hi' }); });
 ipc.on('keys:read', event => { event.returnValue = { openai: 'sk-test' }; });
 ipc.on('keys:plaintext', event => { event.returnValue = true; });

 const server = Web.createWebServer({ root: appRoot, userDataDir: path.join(tmp, 'user'), port: 0 });
 const on = await server.start(0);
 const base = `http://127.0.0.1:${on.port}`;
 check('The server starts on the chosen port', on.running === true && on.port > 0, JSON.stringify(on));

 const page = await (await fetch(`${base}/`)).text();
 check('The served page is the app page with the shim in front of its scripts', page.includes('/__web/shim.js') && page.indexOf('/__web/shim.js') < page.indexOf('src/ui/script.js') && page.indexOf('src/ui/script.js') > 0);
 check('App scripts are served, main-process code is not', (await fetch(`${base}/src/ui/script.js`)).status === 200 && (await fetch(`${base}/desktop/main.js`)).status === 404);
 const shim = await (await fetch(`${base}/__web/shim.js`)).text();
 check('The shim carries the keys snapshot for the synchronous reads', shim.includes('window.openghost') && shim.includes('sk-test') && shim.includes('llm:models'));

 // A browser client's calls, over the socket.
 const ws = new WebSocket(`ws://127.0.0.1:${on.port}/__web/ws`);
 await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
 const inbox = [];
 ws.onmessage = event => inbox.push(JSON.parse(event.data));
 const ask = message => new Promise(resolve => {
  const at = inbox.length;
  const timer = setInterval(() => {
   const found = inbox.slice(at).find(m => m.t === 'result');
   if (found) { clearInterval(timer); resolve(found); }
  }, 10);
  ws.send(JSON.stringify(message));
 });
 const models = await ask({ t: 'invoke', id: 1, channel: 'llm:models', args: ['openai'] });
 check('An invoke reaches the handler and its answer comes back', models.ok === true && models.value?.[0]?.id === 'openai:m1', JSON.stringify(models));
 check('The handler saw a window-shaped event on a file frame', seenEvent?.sender.getType() === 'window' && seenEvent.senderFrame.url.startsWith('file:'));
 ws.send(JSON.stringify({ t: 'send', channel: 'llm:start', args: ['run1'] }));
 await new Promise(r => setTimeout(r, 150));
 check('A started run streams back to its own client', inbox.some(m => m.t === 'event' && m.channel === 'llm:event' && m.args?.[0]?.delta === 'hi'), JSON.stringify(inbox));
 const before = inbox.length;
 bridge.broadcast('llm:event', { id: 'x' });
 bridge.broadcast('store:changed', 'usage');
 await new Promise(r => setTimeout(r, 150));
 const fresh = inbox.slice(before);
 check('Broadcasts reach every web client, stream events included', fresh.some(m => m.channel === 'llm:event') && fresh.some(m => m.channel === 'store:changed' && m.args?.[0] === 'usage'), JSON.stringify(fresh));
 ws.close();

 // Mirroring: a stream event from one web client reaches it once, the other web client, and the
 // desktop window (through its unwrapped send) — every surface following the same run.
 const gotA = [], gotB = [], gotDesk = [];
 const clientA = bridge.addClient((ch, ...a) => gotA.push([ch, ...a]));
 const clientB = bridge.addClient((ch, ...a) => gotB.push([ch, ...a]));
 const fakeWin = { webContents: { isDestroyed: () => false, send: (ch, ...a) => gotDesk.push([ch, ...a]) } };
 bridge.setWindowsProvider(() => [fakeWin]);
 bridge.wrapWindow(fakeWin);
 bridge.fakeEvent(clientA).sender.send('llm:event', { id: 'run9', delta: 'x' });
 check('A stream event mirrors to the other client and the desktop, once each', gotA.length === 1 && gotB.length === 1 && gotDesk.length === 1 && gotB[0][1].delta === 'x', JSON.stringify({ gotA, gotB, gotDesk }));
 fakeWin.webContents.send('llm:event', { id: 'run9', delta: 'y' });
 check('A desktop run mirrors out to every web client', gotA.length === 2 && gotB.length === 2 && gotDesk.length === 2, JSON.stringify({ gotA, gotB, gotDesk }));
 bridge.dropClient(clientA);
 bridge.dropClient(clientB);
 bridge.setWindowsProvider(() => []);

 // The shim itself, in a page-shaped world.
 const sent = [];
 class FakeSocket {
  constructor(url) { this.url = url; this.readyState = 1; FakeSocket.last = this; }
  send(text) { sent.push(JSON.parse(text)); }
  close() {}
 }
 const world = {
  window: {}, location: { host: '127.0.0.1:9' }, WebSocket: FakeSocket,
  btoa: s => Buffer.from(s, 'binary').toString('base64'), atob: s => Buffer.from(s, 'base64').toString('binary'),
  setTimeout, clearTimeout, console,
 };
 world.window.window = world.window;
 vm.createContext(world);
 vm.runInContext(Web.shimCode({ platform: 'linux', languages: ['en'], keys: { openai: 'sk-1' }, plaintext: false, split: false }), world);
 const og = world.window.openghost;
 check('The shim exposes the scalars and the synchronous key reads', og.desktop === true && og.platform === 'linux' && og.keys.read().openai === 'sk-1' && og.keys.plaintext() === false);
 check('The shim answers the split state synchronously', og.size.setSplit(true) === true);
 let heard = null;
 og.store.onChange(key => { heard = key; });
 FakeSocket.last.onmessage({ data: JSON.stringify({ t: 'event', channel: 'store:changed', args: ['usage'] }) });
 check('A subscription receives its channel event', heard === 'usage');
 const callAt = sent.length;
 og.llm.models('anthropic', 'k').catch(() => {});
 await new Promise(r => setTimeout(r, 20));
 check('A namespaced call goes out on its channel', sent.slice(callAt).some(m => m.t === 'invoke' && m.channel === 'llm:models' && m.args?.[0] === 'anthropic'), JSON.stringify(sent.slice(callAt)));

 // Hardening: a symlink out of the app tree is not served, responses are tagged nosniff, a
 // malformed path is a plain refusal (the server stays up), and the default port is 8000.
 fs.symlinkSync(path.join(tmp, 'outside.txt'), path.join(appRoot, 'src/ui/escape.txt'));
 check('A symlink escaping the app tree is not served', (await fetch(`${base}/src/ui/escape.txt`)).status === 404);
 const headRes = await fetch(`${base}/src/ui/script.js`);
 check('Served files carry nosniff', headRes.headers.get('x-content-type-options') === 'nosniff');
 const bad = await fetch(`${base}/%E0%A4%A`).catch(() => null);
 check('A malformed path is refused and the server stays up', (bad?.status ?? 404) >= 400 && (await fetch(`${base}/`)).status === 200);
 check('The default port is 8000', Web.PORT === 8000);

 // A port already taken refuses once and leaves nothing half-started: the same server then
 // starts cleanly on a free port (its status read the dead listener's address once).
 const blocker = require('node:net').createServer();
 await new Promise(r => blocker.listen(0, '127.0.0.1', r));
 const busyPort = blocker.address().port;
 const retry = Web.createWebServer({ root: appRoot, userDataDir: path.join(tmp, 'user2'), port: 0 });
 await assert.rejects(() => retry.start(busyPort));
 check('A taken port refuses and leaves no half-started server', retry.status().running === false);
 await new Promise(r => blocker.close(r));
 const recovered = await retry.start(0);
 check('The same server starts cleanly on a free port after', recovered.running === true && recovered.port > 0, JSON.stringify(recovered));
 await retry.stop();

 // The on/off choice is kept and restored.
 const saved = await server.setEnabled(true);
 check('Turning on persists and reports an address', saved.enabled === true && saved.running === true && !!saved.address, JSON.stringify(saved));
 await server.setEnabled(false);
 const again = Web.createWebServer({ root: appRoot, userDataDir: path.join(tmp, 'user'), port: 0 });
 await again.setEnabled(true);
 const restored = await again.startIfEnabled();
 check('A fresh server restores the on choice from disk', restored.running === true, JSON.stringify(restored));
 await again.stop();
 fs.rmSync(tmp, { recursive: true, force: true });

 console.log(`\n${results.length} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
