'use strict';

const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'og-basalt-'));
app.setPath('userData', dir);
app.on('window-all-closed', () => {});

let finished = false;
function finish(err) {
 if (finished) return;
 finished = true;
 try { fs.rmSync(dir, { recursive: true, force: true }); } catch {}
 if (err) console.error(err);
 app.exit(err ? 1 : 0);
}
setTimeout(() => finish(new Error('Basalt theme test timeout')), 20000);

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
  ipcMain.handle('theme:set', () => true);
  ipcMain.handle('size:get', () => ({ choice: 'auto', zoom: 1, sizes: [0.85, 1, 1.15] }));
  ipcMain.handle('store:read', () => null);
  ipcMain.handle('store:write', () => true);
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
  ipcMain.handle('mcp:list', () => ({ servers: [], tools: [], resources: [], prompts: [] }));
  ipcMain.handle('basalt:status', () => ({ state: 'stopped', running: false, starting: false, dir: '/mnt/storage/Projects/basalt', config: '/mnt/storage/Projects/basalt/qwen4-35b-1m-vision.json', hasBinary: true, configs: [{ file: '/mnt/storage/Projects/basalt/qwen4-35b-1m-vision.json', name: 'qwen4-35b-1m-vision.json', port: 8080 }], address: 'http://127.0.0.1:8080', error: '' }));
  ipcMain.on('keys:read', e => { e.returnValue = {}; });

  await win.loadFile(path.join(root, 'index.html'));
  const state = await win.webContents.executeJavaScript(`(async () => {
   const rootStyle = getComputedStyle(document.documentElement);
   const defaultTheme = document.documentElement.dataset.theme;
   const chatBg = rootStyle.getPropertyValue('--chat-bg').trim();
   const accent = rootStyle.getPropertyValue('--composer-accent-rgb').trim();
   document.querySelector('.settings').showModal();
   document.querySelector('.settings-tab[data-page="appearance"]').click();
   await new Promise(r => setTimeout(r, 100));
   const options = [...document.querySelectorAll('.theme-option')].map(el => ({
    choice: el.dataset.choice,
    checked: el.getAttribute('aria-checked'),
   }));
   document.querySelector('.settings-tab[data-page="providers"]').click();
   await new Promise(r => setTimeout(r, 100));
   const basaltCell = document.querySelector('.provider-cell[data-open="basalt"]');
   basaltCell.click();
   await new Promise(r => setTimeout(r, 100));
   const basaltDir = document.querySelector('.basalt-dir')?.value;
   const basaltLaunchDisabled = document.querySelector('.basalt-launch')?.disabled;
   return { defaultTheme, chatBg, accent, options, basaltDir, basaltLaunchDisabled };
  })()`);

  assert.strictEqual(state.defaultTheme, 'basalt');
  assert.strictEqual(state.chatBg, 'rgb(21, 26, 31)');
  assert.strictEqual(state.accent, '255, 122, 61');
  assert.strictEqual(state.basaltDir, '/mnt/storage/Projects/basalt');
  assert.strictEqual(state.basaltLaunchDisabled, false);
  assert.deepStrictEqual(state.options, [
   { choice: 'basalt', checked: 'true' },
   { choice: 'dark', checked: 'false' },
   { choice: 'light', checked: 'false' },
   { choice: 'system', checked: 'false' },
  ]);
  console.log('ok  Basalt theme is default with volcanic slate + ember tokens and 4 appearance options');
  finish(null);
 } catch (err) {
  finish(err);
 }
});
