'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Mcp = require('../desktop/mcp');

const root = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-mcp-ui-'));
app.setPath('userData', dir);
app.on('window-all-closed', () => {});

const mem = new Map();
const store = { read: async k => mem.get(k), write: async (k, v) => mem.set(k, v) };

let finished = false;
function finish(err) {
 if (finished) return;
 finished = true;
 try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
 if (err) console.error(err);
 app.exit(err ? 1 : 0);
}
setTimeout(() => finish(new Error('MCP UI test timeout')), 30000);

app.whenReady().then(async () => {
 try {
  const win = new BrowserWindow({
   show: false,
   width: 1100,
   height: 760,
   webPreferences: {
    preload: path.join(root, 'desktop/preload.js'),
    contextIsolation: true,
    nodeIntegration: false,
   },
  });

  ipcMain.handle('mcp:list', () => Mcp.list());
  ipcMain.handle('mcp:add', (e, c) => Mcp.add(c));
  ipcMain.handle('mcp:update', (e, id, c) => Mcp.update(id, c));
  ipcMain.handle('mcp:remove', (e, id) => Mcp.remove(id));
  ipcMain.handle('mcp:connect', (e, id) => Mcp.connect(id));
  ipcMain.handle('mcp:disconnect', (e, id) => Mcp.disconnect(id));
  ipcMain.handle('mcp:refresh', (e, id) => Mcp.refresh(id));
  ipcMain.handle('mcp:toggle-tool', (e, id, n, on) => Mcp.toggleTool(id, n, on));
  ipcMain.handle('mcp:discover', () => Mcp.discover());
  ipcMain.handle('mcp:parse-json', (e, t) => Mcp.parseImportJson(t));
  ipcMain.handle('store:read', () => null);
  ipcMain.handle('store:write', () => true);
  ipcMain.handle('size:get', () => ({ choice: 'auto', zoom: 1, sizes: [0.85, 1, 1.15] }));
  ipcMain.handle('app:about', () => ({ version: '1.6.0' }));
  ipcMain.handle('rules:read', () => ({ rules: [] }));
  ipcMain.handle('routines:list', () => []);
  ipcMain.handle('calendar:get', () => ({ items: [], feeds: [], tags: [] }));
  ipcMain.handle('skills:list', () => []);
  ipcMain.handle('notify:get', () => ({}));
  ipcMain.handle('quick:get', () => null);
  ipcMain.handle('awake:get', () => ({}));
  ipcMain.handle('update:state', () => ({ status: 'idle', notes: [] }));
  ipcMain.handle('access:state', () => null);
  ipcMain.handle('auth:status', () => ({ connected: false }));
  ipcMain.handle('copilot:status', () => ({ connected: false }));
  ipcMain.handle('theme:set', () => true);
  ipcMain.handle('lang:set', () => true);
  ipcMain.handle('folder:chats', () => path.join(dir, 'chats'));
  ipcMain.handle('tool:environment', () => ({}));
  ipcMain.handle('tool:ports', () => []);
  ipcMain.handle('llm:steps', () => []);
  ipcMain.on('keys:read', e => { e.returnValue = {}; });

  await Mcp.setup({
   store,
   version: '1.6.0',
   onChanged: s => { if (!win.isDestroyed()) win.webContents.send('mcp:changed', s); },
  });

  const errors = [];
  win.webContents.on('console-message', (e, level, msg, line, source) => {
   if (level >= 3) errors.push(`${msg} (${source}:${line})`);
  });

  await win.loadFile(path.join(root, 'index.html'));
  const result = await win.webContents.executeJavaScript(`(async () => {
   const dlg = document.querySelector('.settings');
   dlg.showModal();
   const tab = document.querySelector('.settings-tab[data-page="mcp"]');
   tab.click();
   await new Promise(r => setTimeout(r, 150));
   const panel = document.querySelector('#settings-mcp');
   const title = document.querySelector('.settings-page-title').textContent;
   document.querySelector('.mcp-btn-discover').click();
   await new Promise(r => setTimeout(r, 300));
   const discoveredCount = panel.querySelectorAll('.mcp-discover-row').length;
   const leanBtn = [...panel.querySelectorAll('.mcp-discover-row')].find(r => r.textContent.includes('lean-ctx'))?.querySelector('.mcp-discover-add');
   if (leanBtn) leanBtn.click();
   await new Promise(r => setTimeout(r, 1500));
   const serverRows = panel.querySelectorAll('.mcp-server').length;
   const connected = !!panel.querySelector('.mcp-dot[data-status="connected"]');
   const agentMcpCount = window.AgentTools.schemas.filter(t => t.function.name.startsWith('mcp__')).length;
   document.querySelector('.mcp-btn-add').click();
   await new Promise(r => setTimeout(r, 100));
   const editorVisible = !panel.querySelector('.mcp-editor').hidden;
   return { hidden: panel.hidden, title, discoveredCount, serverRows, connected, agentMcpCount, editorVisible };
  })()`);

  const appErrors = errors.filter(e => !e.includes('sandbox_bundle'));
  console.log('MCP UI check:', result, 'errors:', appErrors);
  assert.strictEqual(result.hidden, false);
  assert.strictEqual(result.title, 'MCP');
  assert.ok(result.serverRows >= 1, 'should render added server');
  assert.strictEqual(result.connected, true, 'lean-ctx should be connected in UI');
  assert.ok(result.agentMcpCount > 0, 'AgentTools.schemas should include MCP tools');
  assert.strictEqual(result.editorVisible, true);
  assert.strictEqual(appErrors.length, 0);

  await Mcp.shutdown();
  finish(null);
 } catch (err) {
  await Mcp.shutdown().catch(() => {});
  finish(err);
 }
});
