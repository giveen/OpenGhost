'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { BasaltManager, parsePrometheus } = require('../desktop/basalt');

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
  if (req.url === '/v1/status') {
   res.writeHead(200, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ service: 'basalt', loaded: true, models: [{ id: 'Qwen4-35B-A3B', status: { value: 'loaded' } }] }));
   return;
  }
  if (req.url === '/v1/load' || req.url === '/v1/unload' || req.url === '/v1/vram') {
   res.writeHead(200, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ status: req.url.endsWith('unload') ? 'unloaded' : 'ok' }));
   return;
  }
  if (req.url === '/tokenize') {
   res.writeHead(200, { 'Content-Type': 'application/json' });
   res.end(JSON.stringify({ tokens: [1, 2, 3, 4, 5] }));
   return;
  }
  if (req.url?.startsWith('/metrics')) {
   res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' });
   res.end([
    '# HELP basalt_decode_tokens_per_second Decode speed',
    '# TYPE basalt_decode_tokens_per_second gauge',
    'basalt_decode_tokens_per_second 42.5',
    'basalt_prefill_tokens_per_second 310.2',
    'basalt_requests_running 1',
    'basalt_requests_waiting 0',
    'basalt_prompt_tokens_total 2000',
    'basalt_generation_tokens_total 500',
    'basalt_prefix_cache_hit_tokens_total 1500',
    'basalt_conversation_cache_parked 2',
    'basalt_conversation_cache_bytes 104857600',
    'basalt_gpu_memory_used_bytes{device="0"} 17179869184',
    'basalt_gpu_memory_total_bytes{device="0"} 25769803776',
    'basalt_gpu_utilization_ratio{device="0"} 0.85',
    'basalt_gpu_temperature_celsius{device="0"} 68',
    'basalt_gpu_power_watts{device="0"} 240',
    'basalt_ram_used_bytes 34359738368',
    'basalt_ram_total_bytes 68719476736',
    'basalt_time_to_first_token_seconds_sum 0.24',
    'basalt_time_to_first_token_seconds_count 4',
   ].join('\n'));
   return;
  }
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

  mgr.fetchText = async url => {
   const res = await fetch(url);
   if (!res.ok) throw new Error(`HTTP ${res.status}`);
   return await res.text();
  };
  const met = await mgr.metrics(`http://127.0.0.1:${port}`);
  assert.strictEqual(met.ok, true);
  assert.strictEqual(met.metrics.decodeTps, 42.5);
  assert.strictEqual(met.metrics.prefillTps, 310.2);
  assert.strictEqual(met.metrics.prefixHitTokens, 1500);
  assert.strictEqual(met.metrics.gpuUtilRatio, 0.85);
  assert.ok(Math.abs(met.metrics.ttftAvgMs - 60) < 0.01);
  assert.strictEqual(parsePrometheus('basalt_requests_running 3\n').running, 3);
  ok('metrics fetches and parses Basalt Prometheus exposition');

  const stSrv = await mgr.serverStatus(`http://127.0.0.1:${port}`);
  assert.strictEqual(stSrv.ok, true);
  assert.strictEqual(stSrv.data.models[0].status.value, 'loaded');
  const tok = await mgr.tokenize(`http://127.0.0.1:${port}`, 'hello world');
  assert.strictEqual(tok.ok, true);
  assert.strictEqual(tok.count, 5);
  const unld = await mgr.unloadModel(`http://127.0.0.1:${port}`, 'Qwen4-35B-A3B');
  assert.strictEqual(unld.ok, true);
  const vram = await mgr.setVram(`http://127.0.0.1:${port}`, 1024);
  assert.strictEqual(vram.ok, true);
  ok('serverStatus, tokenize, unloadModel, and setVram work');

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
  try {
   fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {}
 }

 console.log(`\n${passed} basalt provider checks passed`);
}

main().catch(err => {
 console.error(err);
 process.exit(1);
});
