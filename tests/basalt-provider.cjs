'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { BasaltManager } = require('../desktop/basalt');

let passed = 0;
const ok = name => { passed++; console.log(`ok  ${name}`); };

async function main() {
 const mem = new Map();
 const store = { read: async k => mem.get(k), write: async (k, v) => mem.set(k, v) };
 const mgr = new BasaltManager();
 await mgr.setup({ store });

 // 1. If /mnt/storage/Projects/basalt exists on this machine, verify real config & binary discovery.
 const realDir = '/mnt/storage/Projects/basalt';
 if (fs.existsSync(realDir)) {
  const info = await mgr.inspect(realDir);
  assert.strictEqual(info.hasBinary, true);
  assert.ok(info.configs.length >= 1, 'should find at least one config JSON in /mnt/storage/Projects/basalt');
  assert.ok(info.selected.address.startsWith('http://127.0.0.1:'));
  ok(`Discovered real Basalt binary and ${info.configs.length} config(s) in ${realDir}`);
 }

 // 2. Test launch & stop against a mock basalt binary + HTTP health endpoint
 const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'og-basalt-prov-'));
 const binDir = path.join(tmp, 'bin');
 fs.mkdirSync(binDir, { recursive: true });

 const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ data: [{ id: 'Qwen4-35B-A3B' }] }));
 });
 await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
 const port = server.address().port;

 const cfgFile = path.join(tmp, 'test-config.json');
 fs.writeFileSync(cfgFile, JSON.stringify({ version: 2, models: [{ model: 'm.basalt', 'max-context': 262144 }], server: { host: '127.0.0.1', port } }));

 const fakeBin = path.join(binDir, process.platform === 'win32' ? 'basalt.cmd' : 'basalt');
 if (process.platform !== 'win32') {
  fs.writeFileSync(fakeBin, '#!/bin/sh\nsleep 30\n', { mode: 0o755 });
 } else {
  fs.writeFileSync(fakeBin, '@echo off\r\nping -n 30 127.0.0.1 >nul\r\n');
 }

 // Patch probe to use node http when running outside Electron app.whenReady
 mgr.probe = async address => {
  try {
   const res = await fetch(`${address}/v1/models`);
   return res.ok;
  } catch {
   return false;
  }
 };

 try {
  await mgr.setPaths({ dir: tmp, config: cfgFile });
  const st1 = await mgr.status();
  assert.strictEqual(st1.hasBinary, true);
  assert.strictEqual(st1.address, `http://127.0.0.1:${port}`);
  ok('setPaths persists dir/config and extracts server.port');

  await mgr.launch({ dir: tmp, config: cfgFile });
  // Wait for poll to mark running
  for (let i = 0; i < 20; i++) {
   const cur = await mgr.status();
   if (cur.running) break;
   await new Promise(r => setTimeout(r, 150));
  }
  const st2 = await mgr.status();
  assert.strictEqual(st2.state, 'running');
  assert.strictEqual(st2.running, true);
  ok('launch spawns basalt serve --config and transitions to running');

  const st3 = await mgr.stop();
  assert.strictEqual(st3.state, 'stopped');
  assert.strictEqual(st3.running, false);
  ok('stop cleanly terminates the Basalt process');

  const vm = require('node:vm');
  const uCtx = { window: { ChatStore: { read: async () => null, write: async () => {} } }, console, setTimeout, clearTimeout };
  uCtx.window.window = uCtx.window;
  vm.createContext(uCtx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'src/ui/usage.js'), 'utf8'), uCtx);
  const Usage = uCtx.window.Usage;
  await Usage.ready;
  Usage.record({ provider: 'basalt', model: 'qwen', name: 'Qwen' }, { prompt_tokens: 120, completion_tokens: 45 });
  await new Promise(r => setTimeout(r, 10));
  const day = Usage.daily(1)[0];
  assert.strictEqual(day.providers.basalt, 165);
  ok('Usage tracks basalt provider tokens');
 } finally {
  await mgr.shutdown();
  await new Promise(resolve => server.close(resolve));
  fs.rmSync(tmp, { recursive: true, force: true });
 }

 console.log(`\n${passed} basalt provider checks passed`);
}

main().catch(err => {
 console.error(err);
 process.exit(1);
});
