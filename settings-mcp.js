(() => {
'use strict';

// Settings → MCP: manage Model Context Protocol servers (Stdio, Streamable HTTP, SSE).
// Servers connect in the main process via @modelcontextprotocol/sdk and expose their tools to the agent.
const esc = text => String(text ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const t = (key, params) => I18n.t(key, params);

function formatMapLines(obj) {
 if (!obj || typeof obj !== 'object') return '';
 return Object.entries(obj).map(([k, v]) => `${k}=${v}`).join('\n');
}

function parseMapLines(text, sep = '=') {
 const out = {};
 for (const line of String(text || '').split(/\r?\n/)) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) continue;
  const idx = trimmed.indexOf(sep);
  if (idx <= 0) continue;
  const key = trimmed.slice(0, idx).trim();
  const val = trimmed.slice(idx + 1).trim();
  if (key) out[key] = val;
 }
 return out;
}

function formatHeaderLines(obj) {
 if (!obj || typeof obj !== 'object') return '';
 return Object.entries(obj).map(([k, v]) => `${k}: ${v}`).join('\n');
}

class McpSettings {
 constructor({ root }) {
  this.root = root;
  this.bridge = window.openghost?.mcp || null;
  this.servers = [];
  this.expanded = new Set();
  this.subtab = new Map();
  this.confirmRemove = '';
  this.editingId = '';
  this.editorOpen = false;
  this.importOpen = false;
  this.discoverOpen = false;
  this.discovered = [];
  this.resourcePreview = new Map();

  if (!this.bridge) {
   root.innerHTML = `<p class="settings-lead">${esc(t('settings.mcp.unavailable'))}</p>`;
   return;
  }

  root.innerHTML = `
   <p class="settings-lead">${esc(t('settings.mcp.lead'))}</p>
   <div class="mcp-toolbar">
    <button type="button" class="settings-button is-primary mcp-btn-add">${esc(t('settings.mcp.add'))}</button>
    <button type="button" class="settings-button mcp-btn-import">${esc(t('settings.mcp.import'))}</button>
    <button type="button" class="settings-button mcp-btn-discover">${esc(t('settings.mcp.discover'))}</button>
   </div>
   <section class="general-block mcp-editor" hidden></section>
   <section class="general-block mcp-import" hidden></section>
   <section class="general-block mcp-discover" hidden></section>
   <div class="mcp-list"></div>
   <p class="memory-empty mcp-empty" hidden>${esc(t('settings.mcp.empty'))}</p>`;

  this.editorEl = root.querySelector('.mcp-editor');
  this.importEl = root.querySelector('.mcp-import');
  this.discoverEl = root.querySelector('.mcp-discover');
  this.listEl = root.querySelector('.mcp-list');
  this.emptyEl = root.querySelector('.mcp-empty');

  root.querySelector('.mcp-btn-add').addEventListener('click', () => {
   this.importOpen = false;
   this.discoverOpen = false;
   this.openEditor(null);
  });
  root.querySelector('.mcp-btn-import').addEventListener('click', () => {
   this.editorOpen = false;
   this.discoverOpen = false;
   this.importOpen = !this.importOpen;
   this.renderPanels();
  });
  root.querySelector('.mcp-btn-discover').addEventListener('click', () => this.openDiscover());

  this.bridge.onChange(snapshot => {
   this.servers = Array.isArray(snapshot?.servers) ? snapshot.servers : [];
   this.renderList();
  });
  this.refresh();
 }

 async refresh() {
  try {
   const snapshot = await this.bridge.list();
   this.servers = Array.isArray(snapshot?.servers) ? snapshot.servers : [];
  } catch {
   this.servers = [];
  }
  this.renderList();
 }

 renderPanels() {
  this.editorEl.hidden = !this.editorOpen;
  this.importEl.hidden = !this.importOpen;
  this.discoverEl.hidden = !this.discoverOpen;
  if (this.importOpen && !this.importEl.innerHTML) this.renderImport();
 }

 openEditor(server) {
  this.editingId = server?.id || '';
  this.editorOpen = true;
  this.renderPanels();
  const transport = server?.transport || 'stdio';
  const isUrl = transport !== 'stdio';
  this.editorEl.innerHTML = `
   <div class="mcp-form-head">
    <span class="settings-label">${esc(server ? t('settings.mcp.editTitle') : t('settings.mcp.addTitle'))}</span>
   </div>
   <div class="mcp-form-grid">
    <label class="mcp-field-label">
     <span>${esc(t('settings.mcp.name'))}</span>
     <input type="text" class="settings-key settings-field mcp-in-name" placeholder="filesystem" value="${esc(server?.name || '')}" autocomplete="off" spellcheck="false">
    </label>
    <div class="mcp-field-label">
     <span>${esc(t('settings.mcp.transport'))}</span>
     <div class="mcp-segmented" role="radiogroup">
      <button type="button" class="mcp-seg-btn${transport === 'stdio' ? ' is-active' : ''}" data-transport="stdio">Stdio</button>
      <button type="button" class="mcp-seg-btn${transport === 'auto' || transport === 'http' ? ' is-active' : ''}" data-transport="auto">Streamable HTTP</button>
      <button type="button" class="mcp-seg-btn${transport === 'sse' ? ' is-active' : ''}" data-transport="sse">SSE</button>
     </div>
    </div>
    <div class="mcp-stdio-fields"${isUrl ? ' hidden' : ''}>
     <label class="mcp-field-label">
      <span>${esc(t('settings.mcp.command'))}</span>
      <input type="text" class="settings-key settings-field mcp-in-command" placeholder="npx" value="${esc(server?.command || '')}" autocomplete="off" spellcheck="false">
     </label>
     <label class="mcp-field-label">
      <span>${esc(t('settings.mcp.args'))}</span>
      <input type="text" class="settings-key settings-field mcp-in-args" placeholder="-y @modelcontextprotocol/server-filesystem /path" value="${esc((server?.args || []).join(' '))}" autocomplete="off" spellcheck="false">
     </label>
     <label class="mcp-field-label">
      <span>${esc(t('settings.mcp.cwd'))}</span>
      <input type="text" class="settings-key settings-field mcp-in-cwd" placeholder="/path/to/project" value="${esc(server?.cwd || '')}" autocomplete="off" spellcheck="false">
     </label>
     <label class="mcp-field-label">
      <span>${esc(t('settings.mcp.env'))}</span>
      <textarea class="settings-key settings-field mcp-textarea mcp-in-env" rows="2" placeholder="API_KEY=..." spellcheck="false">${esc(formatMapLines(server?.env))}</textarea>
     </label>
    </div>
    <div class="mcp-url-fields"${isUrl ? '' : ' hidden'}>
     <label class="mcp-field-label">
      <span>${esc(t('settings.mcp.url'))}</span>
      <input type="text" class="settings-key settings-field mcp-in-url" placeholder="https://example.com/mcp" value="${esc(server?.url || '')}" autocomplete="off" spellcheck="false">
     </label>
     <label class="mcp-field-label">
      <span>${esc(t('settings.mcp.headers'))}</span>
      <textarea class="settings-key settings-field mcp-textarea mcp-in-headers" rows="2" placeholder="Authorization: Bearer ..." spellcheck="false">${esc(formatHeaderLines(server?.headers))}</textarea>
     </label>
    </div>
   </div>
   <p class="settings-status mcp-editor-error" data-tone="error"></p>
   <div class="mcp-form-actions">
    <button type="button" class="settings-button is-primary mcp-save">${esc(t('settings.mcp.save'))}</button>
    <button type="button" class="settings-button mcp-cancel">${esc(t('settings.mcp.cancel'))}</button>
   </div>`;

  let selectedTransport = transport;
  const stdioBox = this.editorEl.querySelector('.mcp-stdio-fields');
  const urlBox = this.editorEl.querySelector('.mcp-url-fields');
  for (const btn of this.editorEl.querySelectorAll('.mcp-seg-btn')) {
   btn.addEventListener('click', () => {
    selectedTransport = btn.dataset.transport;
    for (const b of this.editorEl.querySelectorAll('.mcp-seg-btn')) b.classList.toggle('is-active', b === btn);
    const urlMode = selectedTransport !== 'stdio';
    stdioBox.hidden = urlMode;
    urlBox.hidden = !urlMode;
   });
  }
  this.editorEl.querySelector('.mcp-cancel').addEventListener('click', () => {
   this.editorOpen = false;
   this.renderPanels();
  });
  this.editorEl.querySelector('.mcp-save').addEventListener('click', async () => {
   const errEl = this.editorEl.querySelector('.mcp-editor-error');
   const payload = {
    name: this.editorEl.querySelector('.mcp-in-name').value.trim(),
    transport: selectedTransport,
    command: this.editorEl.querySelector('.mcp-in-command').value.trim(),
    args: this.editorEl.querySelector('.mcp-in-args').value.trim(),
    cwd: this.editorEl.querySelector('.mcp-in-cwd').value.trim(),
    env: parseMapLines(this.editorEl.querySelector('.mcp-in-env').value, '='),
    url: this.editorEl.querySelector('.mcp-in-url').value.trim(),
    headers: parseMapLines(this.editorEl.querySelector('.mcp-in-headers').value, ':'),
    enabled: true,
   };
   if (selectedTransport === 'stdio' && !payload.command) {
    errEl.textContent = t('settings.mcp.needCommand');
    return;
   }
   if (selectedTransport !== 'stdio' && !payload.url) {
    errEl.textContent = t('settings.mcp.needUrl');
    return;
   }
   this.editorOpen = false;
   this.renderPanels();
   if (this.editingId) await this.bridge.update(this.editingId, payload);
   else await this.bridge.add(payload);
   await this.refresh();
  });
  this.editorEl.querySelector('.mcp-in-name').focus();
 }

 renderImport() {
  this.importEl.innerHTML = `
   <div class="mcp-form-head">
    <span class="settings-label">${esc(t('settings.mcp.importTitle'))}</span>
   </div>
   <p class="settings-hint">${esc(t('settings.mcp.importHint'))}</p>
   <textarea class="settings-key settings-field mcp-textarea mcp-import-json" rows="5" placeholder='{"mcpServers": {"my-server": {"command": "npx", "args": ["-y", "..."]}}}' spellcheck="false"></textarea>
   <p class="settings-status mcp-import-error" data-tone="error"></p>
   <div class="mcp-form-actions">
    <button type="button" class="settings-button is-primary mcp-import-go">${esc(t('settings.mcp.importRun'))}</button>
    <button type="button" class="settings-button mcp-import-cancel">${esc(t('settings.mcp.cancel'))}</button>
   </div>`;
  this.importEl.querySelector('.mcp-import-cancel').addEventListener('click', () => {
   this.importOpen = false;
   this.renderPanels();
  });
  this.importEl.querySelector('.mcp-import-go').addEventListener('click', async () => {
   const text = this.importEl.querySelector('.mcp-import-json').value;
   const errEl = this.importEl.querySelector('.mcp-import-error');
   try {
    const entries = await this.bridge.parseJson(text);
    if (!entries?.length) { errEl.textContent = t('settings.mcp.importEmpty'); return; }
    this.importOpen = false;
    this.importEl.querySelector('.mcp-import-json').value = '';
    errEl.textContent = '';
    this.renderPanels();
    for (const entry of entries) await this.bridge.add(entry);
    await this.refresh();
   } catch (err) {
    errEl.textContent = err?.message || t('settings.mcp.importInvalid');
   }
  });
 }

 async openDiscover() {
  this.editorOpen = false;
  this.importOpen = false;
  this.discoverOpen = !this.discoverOpen;
  this.renderPanels();
  if (!this.discoverOpen) return;
  this.discoverEl.innerHTML = `<p class="settings-hint">${esc(t('settings.mcp.discovering'))}</p>`;
  try {
   this.discovered = await this.bridge.discover();
  } catch {
   this.discovered = [];
  }
  if (!this.discovered.length) {
   this.discoverEl.innerHTML = `
    <div class="mcp-form-head">
     <span class="settings-label">${esc(t('settings.mcp.discoverTitle'))}</span>
     <button type="button" class="settings-button mcp-discover-close">${esc(t('settings.mcp.close'))}</button>
    </div>
    <p class="settings-hint">${esc(t('settings.mcp.discoverNone'))}</p>`;
  } else {
   this.discoverEl.innerHTML = `
    <div class="mcp-form-head">
     <span class="settings-label">${esc(t('settings.mcp.discoverTitle'))}</span>
     <button type="button" class="settings-button mcp-discover-close">${esc(t('settings.mcp.close'))}</button>
    </div>
    <div class="mcp-discover-list">
     ${this.discovered.map((item, idx) => `
      <div class="mcp-discover-row">
       <div class="mcp-discover-info">
        <div class="mcp-discover-name">${esc(item.name)} <span class="mcp-pill">${esc(item.source)}</span> <span class="mcp-pill">${esc(item.transport)}</span></div>
        <div class="mcp-server-target">${esc(item.url || [item.command, ...(item.args || [])].join(' '))}</div>
       </div>
       <button type="button" class="settings-button${item.alreadyAdded ? '' : ' is-primary'} mcp-discover-add" data-idx="${idx}"${item.alreadyAdded ? ' disabled' : ''}>${esc(item.alreadyAdded ? t('settings.mcp.added') : t('settings.mcp.addOne'))}</button>
      </div>`).join('')}
    </div>`;
   for (const btn of this.discoverEl.querySelectorAll('.mcp-discover-add')) {
    btn.addEventListener('click', async () => {
     const item = this.discovered[Number(btn.dataset.idx)];
     if (!item) return;
     btn.disabled = true;
     btn.classList.remove('is-primary');
     btn.textContent = t('settings.mcp.added');
     await this.bridge.add(item);
     await this.refresh();
    });
   }
  }
  this.discoverEl.querySelector('.mcp-discover-close')?.addEventListener('click', () => {
   this.discoverOpen = false;
   this.renderPanels();
  });
 }

 renderList() {
  this.emptyEl.hidden = this.servers.length > 0;
  this.listEl.innerHTML = this.servers.map(server => {
   const isOpen = this.expanded.has(server.id);
   const disabled = new Set(server.disabledTools || []);
   const enabledCount = (server.tools || []).filter(tool => !disabled.has(tool.name)).length;
   const totalTools = (server.tools || []).length;
   const totalRes = (server.resources || []).length;
   const totalPrompts = (server.prompts || []).length;
   const target = server.transport === 'stdio'
    ? [server.command, ...(server.args || [])].filter(Boolean).join(' ')
    : server.url;
   const transportLabel = server.activeTransport || (server.transport === 'auto' ? 'http' : server.transport);
   const versionText = server.serverInfo?.version ? `v${server.serverInfo.version}` : '';
   const tab = this.subtab.get(server.id) || 'tools';
   const statusLabel = t(`settings.mcp.status.${server.status}`);
   const confirming = this.confirmRemove === server.id;

   return `
    <section class="general-block mcp-server" data-id="${esc(server.id)}">
     <div class="mcp-server-head">
      <span class="mcp-dot" data-status="${esc(server.status)}" title="${esc(statusLabel)}"></span>
      <span class="settings-label mcp-server-name">${esc(server.name)}</span>
      <span class="mcp-pill">${esc(transportLabel)}</span>
      ${versionText ? `<span class="mcp-pill">${esc(versionText)}</span>` : ''}
      <span class="mcp-status-text">${esc(statusLabel)}</span>
      <button type="button" class="memory-switch mcp-toggle" role="switch" aria-checked="${server.enabled ? 'true' : 'false'}" aria-label="${esc(server.name)}"><span class="memory-switch-knob"></span></button>
     </div>
     <div class="mcp-server-target">${esc(target)}</div>
     ${server.error ? `<p class="settings-status mcp-server-error" data-tone="error">${esc(server.error)}</p>` : ''}
     <div class="mcp-server-actions">
      <button type="button" class="settings-button mcp-act-inspect">${esc(t('settings.mcp.inspect', { tools: `${enabledCount}/${totalTools}` }))}</button>
      <button type="button" class="settings-button mcp-act-refresh">${esc(server.status === 'connected' ? t('settings.mcp.refresh') : t('settings.mcp.connect'))}</button>
      <button type="button" class="settings-button mcp-act-edit">${esc(t('settings.mcp.edit'))}</button>
      ${confirming
       ? `<span class="mcp-confirm-wrap"><button type="button" class="settings-button mcp-act-remove-yes">${esc(t('settings.mcp.removeYes'))}</button><button type="button" class="settings-button mcp-act-remove-no">${esc(t('settings.mcp.cancel'))}</button></span>`
       : `<button type="button" class="settings-button mcp-act-remove">${esc(t('settings.mcp.remove'))}</button>`}
     </div>
     ${isOpen ? this.renderDrawer(server, tab, disabled, totalTools, totalRes, totalPrompts) : ''}
    </section>`;
  }).join('');

  this.bindListEvents();
 }

 renderDrawer(server, tab, disabled, totalTools, totalRes, totalPrompts) {
  const tabs = `
   <div class="mcp-subtabs">
    <button type="button" class="mcp-subtab${tab === 'tools' ? ' is-active' : ''}" data-tab="tools">${esc(t('settings.mcp.tools'))} (${totalTools})</button>
    <button type="button" class="mcp-subtab${tab === 'resources' ? ' is-active' : ''}" data-tab="resources">${esc(t('settings.mcp.resources'))} (${totalRes})</button>
    <button type="button" class="mcp-subtab${tab === 'prompts' ? ' is-active' : ''}" data-tab="prompts">${esc(t('settings.mcp.prompts'))} (${totalPrompts})</button>
   </div>`;

  let body = '';
  if (tab === 'tools') {
   body = totalTools
    ? server.tools.map(tool => {
     const on = !disabled.has(tool.name);
     const ann = tool.annotations || {};
     return `
      <div class="mcp-cap-row">
       <div class="mcp-cap-info">
        <div class="mcp-cap-head">
         <code class="mcp-tool-name">${esc(tool.name)}</code>
         ${ann.readOnlyHint ? `<span class="mcp-pill">read-only</span>` : ''}
         ${ann.destructiveHint ? `<span class="mcp-pill is-warn">destructive</span>` : ''}
        </div>
        ${tool.description ? `<div class="mcp-cap-desc">${esc(tool.description)}</div>` : ''}
       </div>
       <button type="button" class="memory-switch is-compact mcp-tool-toggle" role="switch" data-tool="${esc(tool.name)}" aria-checked="${on ? 'true' : 'false'}" aria-label="${esc(tool.name)}"><span class="memory-switch-knob"></span></button>
      </div>`;
    }).join('')
    : `<p class="settings-hint">${esc(t('settings.mcp.noTools'))}</p>`;
  } else if (tab === 'resources') {
   const preview = this.resourcePreview.get(server.id);
   body = totalRes
    ? server.resources.map(res => `
     <div class="mcp-cap-row">
      <div class="mcp-cap-info">
       <div class="mcp-cap-head">
        <code class="mcp-tool-name">${esc(res.name || res.uri)}</code>
        ${res.mimeType ? `<span class="mcp-pill">${esc(res.mimeType)}</span>` : ''}
       </div>
       <div class="mcp-cap-desc">${esc(res.uri)}</div>
      </div>
      <button type="button" class="settings-button mcp-read-resource" data-uri="${esc(res.uri)}">${esc(t('settings.mcp.read'))}</button>
     </div>`).join('')
    : `<p class="settings-hint">${esc(t('settings.mcp.noResources'))}</p>`;
   if (preview) body += `<pre class="mcp-resource-preview">${esc(preview)}</pre>`;
  } else {
   body = totalPrompts
    ? server.prompts.map(prompt => `
     <div class="mcp-cap-row">
      <div class="mcp-cap-info">
       <div class="mcp-cap-head">
        <code class="mcp-tool-name">${esc(prompt.name)}</code>
        ${(prompt.arguments || []).map(arg => `<span class="mcp-pill">${esc(arg.name)}${arg.required ? '*' : ''}</span>`).join('')}
       </div>
       ${prompt.description ? `<div class="mcp-cap-desc">${esc(prompt.description)}</div>` : ''}
      </div>
     </div>`).join('')
    : `<p class="settings-hint">${esc(t('settings.mcp.noPrompts'))}</p>`;
  }
  return `<div class="mcp-drawer">${tabs}<div class="mcp-cap-list">${body}</div></div>`;
 }

 bindListEvents() {
  for (const card of this.listEl.querySelectorAll('.mcp-server')) {
   const id = card.dataset.id;
   const server = this.servers.find(s => s.id === id);
   if (!server) continue;

   card.querySelector('.mcp-toggle')?.addEventListener('click', () => {
    this.bridge.update(id, { enabled: !server.enabled });
   });
   card.querySelector('.mcp-act-inspect')?.addEventListener('click', () => {
    if (this.expanded.has(id)) this.expanded.delete(id);
    else this.expanded.add(id);
    this.renderList();
   });
   card.querySelector('.mcp-act-refresh')?.addEventListener('click', () => {
    this.bridge.refresh(id);
   });
   card.querySelector('.mcp-act-edit')?.addEventListener('click', () => {
    this.openEditor(server);
   });
   card.querySelector('.mcp-act-remove')?.addEventListener('click', () => {
    this.confirmRemove = id;
    this.renderList();
   });
   card.querySelector('.mcp-act-remove-no')?.addEventListener('click', () => {
    this.confirmRemove = '';
    this.renderList();
   });
   card.querySelector('.mcp-act-remove-yes')?.addEventListener('click', async () => {
    this.confirmRemove = '';
    this.expanded.delete(id);
    await this.bridge.remove(id);
    await this.refresh();
   });

   for (const sub of card.querySelectorAll('.mcp-subtab')) {
    sub.addEventListener('click', () => {
     this.subtab.set(id, sub.dataset.tab);
     this.renderList();
    });
   }
   for (const toggle of card.querySelectorAll('.mcp-tool-toggle')) {
    toggle.addEventListener('click', () => {
     const next = toggle.getAttribute('aria-checked') !== 'true';
     this.bridge.toggleTool(id, toggle.dataset.tool, next);
    });
   }
   for (const btn of card.querySelectorAll('.mcp-read-resource')) {
    btn.addEventListener('click', async () => {
     try {
      const res = await this.bridge.readResource(id, btn.dataset.uri);
      const text = (res?.contents || []).map(c => c.text || `[${c.mimeType || 'binary'} blob]`).join('\n\n');
      this.resourcePreview.set(id, text || '(empty)');
     } catch (err) {
      this.resourcePreview.set(id, `Error: ${err?.message || err}`);
     }
     this.renderList();
    });
   }
  }
 }
}

window.McpSettings = McpSettings;
})();
