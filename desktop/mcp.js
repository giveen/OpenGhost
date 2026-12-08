'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport, getDefaultEnvironment } = require('@modelcontextprotocol/sdk/client/stdio.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const { SSEClientTransport } = require('@modelcontextprotocol/sdk/client/sse.js');
const {
 ToolListChangedNotificationSchema,
 ResourceListChangedNotificationSchema,
 PromptListChangedNotificationSchema,
 ListRootsRequestSchema,
} = require('@modelcontextprotocol/sdk/types.js');

const STORE_KEY = 'mcp';
const CALL_TIMEOUT = 120000;
const CONNECT_TIMEOUT = 20000;
const STDERR_LINES = 24;

// Sanitize a server or tool segment so the exposed function name `mcp__<server>__<tool>` is valid across all LLM providers.
const slug = text => String(text || '')
 .trim()
 .replace(/[^a-zA-Z0-9_-]+/g, '_')
 .replace(/^_+|_+$/g, '') || 'server';

function parseArgs(raw) {
 if (Array.isArray(raw)) return raw.map(item => String(item)).filter(Boolean);
 const text = String(raw || '').trim();
 if (!text) return [];
 const out = [];
 let cur = '', quote = '';
 for (let i = 0; i < text.length; i++) {
  const ch = text[i];
  if (quote) {
   if (ch === '\\' && quote === '"' && i + 1 < text.length) { cur += text[++i]; continue; }
   if (ch === quote) { quote = ''; continue; }
   cur += ch;
  } else if (ch === '"' || ch === "'") {
   quote = ch;
  } else if (/\s/.test(ch)) {
   if (cur) { out.push(cur); cur = ''; }
  } else {
   cur += ch;
  }
 }
 if (cur) out.push(cur);
 return out;
}

function normalizeMap(raw) {
 if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
 const out = {};
 for (const [k, v] of Object.entries(raw)) {
  const key = String(k || '').trim();
  if (key && v !== undefined && v !== null) out[key] = String(v);
 }
 return out;
}

function normalizeServer(raw, fallbackId = '') {
 const transport = ['stdio', 'http', 'sse', 'auto'].includes(raw?.transport)
  ? raw.transport
  : (raw?.url ? 'auto' : 'stdio');
 const url = String(raw?.url || '').trim();
 const command = String(raw?.command || '').trim();
 const name = String(raw?.name || '').trim() || (url ? (() => { try { return new URL(url).hostname; } catch { return 'MCP Server'; } })() : path.basename(command || 'MCP Server'));
 return {
  id: String(raw?.id || fallbackId || crypto.randomUUID()),
  name,
  enabled: raw?.enabled !== false,
  transport,
  command,
  args: parseArgs(raw?.args),
  env: normalizeMap(raw?.env),
  cwd: String(raw?.cwd || '').trim(),
  url,
  headers: normalizeMap(raw?.headers),
  disabledTools: Array.isArray(raw?.disabledTools) ? [...new Set(raw.disabledTools.map(String).filter(Boolean))] : [],
  source: String(raw?.source || ''),
 };
}

function emptyRuntime() {
 return {
  status: 'disconnected',
  activeTransport: '',
  error: '',
  stderr: [],
  serverInfo: null,
  capabilities: null,
  tools: [],
  resources: [],
  resourceTemplates: [],
  prompts: [],
 };
}

function formatContent(result) {
 const content = Array.isArray(result?.content) ? result.content : [];
 const parts = [];
 const images = [];
 for (const item of content) {
  if (!item || typeof item !== 'object') continue;
  if (item.type === 'text' && typeof item.text === 'string') {
   parts.push(item.text);
  } else if (item.type === 'image' && item.data) {
   const mime = item.mimeType || 'image/png';
   images.push({ label: 'MCP tool image', url: `data:${mime};base64,${item.data}` });
  } else if (item.type === 'audio' && item.data) {
   parts.push(`[Audio (${item.mimeType || 'audio/*'}, ${Math.round(item.data.length * 0.75)} bytes)]`);
  } else if (item.type === 'resource' && item.resource) {
   const res = item.resource;
   const header = res.uri ? `[Resource ${res.uri}${res.mimeType ? ` (${res.mimeType})` : ''}]` : '[Resource]';
   if (typeof res.text === 'string') parts.push(`${header}\n${res.text}`);
   else if (res.blob) parts.push(`${header} (${Math.round(res.blob.length * 0.75)} bytes binary)`);
   else parts.push(header);
  } else if (item.type === 'resource_link') {
   parts.push(`[Resource link: ${item.name || item.uri}${item.description ? ` — ${item.description}` : ''} (${item.uri})]`);
  } else {
   parts.push(JSON.stringify(item));
  }
 }
 if (result?.structuredContent !== undefined && !parts.length) {
  parts.push(JSON.stringify(result.structuredContent, null, 2));
 }
 let text = parts.join('\n\n').trim();
 if (result?.isError) text = text ? `Error: ${text}` : 'Error: MCP tool returned an error.';
 if (!text && !images.length) text = '(empty result)';
 if (images.length) return { text: text || `${images.length} image(s) returned.`, images };
 return text;
}

class McpManager {
 constructor() {
  this.store = null;
  this.version = '1.0.0';
  this.roots = () => [];
  this.onChanged = () => {};
  this.servers = [];
  this.runtimes = new Map();
  this.clients = new Map();
  this.toolIndex = new Map();
  this.activeCalls = new Map();
  this.saveChain = Promise.resolve();
  this.ready = false;
 }

 async setup({ store, version, roots, onChanged }) {
  this.store = store;
  if (version) this.version = version;
  if (typeof roots === 'function') this.roots = roots;
  if (typeof onChanged === 'function') this.onChanged = onChanged;
  const saved = await this.store.read(STORE_KEY).catch(() => null);
  const list = Array.isArray(saved?.servers) ? saved.servers : Array.isArray(saved) ? saved : [];
  this.servers = list.map(item => normalizeServer(item));
  for (const server of this.servers) this.runtimes.set(server.id, emptyRuntime());
  this.ready = true;
  this.rebuildToolIndex();
  // Connect enabled servers in the background so startup never blocks.
  for (const server of this.servers) {
   if (server.enabled) this.connect(server.id).catch(() => {});
  }
 }

 persist() {
  if (!this.store) return Promise.resolve();
  const snapshot = this.servers.map(s => ({ ...s }));
  this.saveChain = this.saveChain.then(() => this.store.write(STORE_KEY, { servers: snapshot })).catch(() => {});
  return this.saveChain;
 }

 emitChanged() {
  this.rebuildToolIndex();
  this.onChanged(this.snapshot());
 }

 rebuildToolIndex() {
  const index = new Map();
  const usedNames = new Set();
  for (const server of this.servers) {
   if (!server.enabled) continue;
   const rt = this.runtimes.get(server.id);
   if (!rt || rt.status !== 'connected') continue;
   const disabled = new Set(server.disabledTools || []);
   const serverSlug = slug(server.name).slice(0, 22);
   for (const tool of rt.tools) {
    if (disabled.has(tool.name)) continue;
    const toolSlug = slug(tool.name).slice(0, 34);
    let fullName = `mcp__${serverSlug}__${toolSlug}`;
    if (usedNames.has(fullName)) {
     let n = 2;
     while (usedNames.has(`${fullName}_${n}`)) n++;
     fullName = `${fullName}_${n}`;
    }
    usedNames.add(fullName);
    index.set(fullName, {
     fullName,
     serverId: server.id,
     serverName: server.name,
     name: tool.name,
     title: tool.title || tool.annotations?.title || '',
     description: tool.description || '',
     inputSchema: tool.inputSchema && typeof tool.inputSchema === 'object'
      ? tool.inputSchema
      : { type: 'object', properties: {} },
     annotations: tool.annotations || null,
    });
   }
  }
  this.toolIndex = index;
 }

 // The enabled servers in the shape an ACP agent takes at session/new (Antigravity): stdio and HTTP
 // only, and a server with tools the user turned off stays out entirely, since ACP cannot say which
 // of its tools to hide — passing it would hand those tools back inside the other harness.
 acpServers() {
  const pairs = map => Object.entries(map || {}).map(([name, value]) => ({ name, value: String(value) }));
  const out = [];
  for (const server of this.servers) {
   if (!server.enabled || server.disabledTools?.length) continue;
   if ((server.transport === 'stdio' || !server.url) && server.command) {
    out.push({ name: server.name, command: server.command, args: server.args || [], env: pairs(server.env) });
   } else if (server.url && server.transport !== 'sse') {
    out.push({ name: server.name, url: server.url, headers: pairs(server.headers) });
   }
  }
  return out;
 }

 snapshot() {
  const resources = [];
  const prompts = [];
  const servers = this.servers.map(server => {
   const rt = this.runtimes.get(server.id) || emptyRuntime();
   if (server.enabled && rt.status === 'connected') {
    for (const r of rt.resources || []) resources.push({ serverId: server.id, serverName: server.name, ...r });
    for (const p of rt.prompts || []) prompts.push({ serverId: server.id, serverName: server.name, ...p });
   }
   return { ...server, ...rt };
  });
  return {
   servers,
   tools: [...this.toolIndex.values()],
   resources,
   prompts,
  };
 }

 list() {
  return this.snapshot();
 }

 async add(raw) {
  const server = normalizeServer(raw);
  this.servers.push(server);
  this.runtimes.set(server.id, emptyRuntime());
  await this.persist();
  this.emitChanged();
  if (server.enabled) await this.connect(server.id);
  return server;
 }

 async update(id, changes) {
  const idx = this.servers.findIndex(s => s.id === id);
  if (idx < 0) throw new Error('MCP server not found');
  const prev = this.servers[idx];
  const next = normalizeServer({ ...prev, ...changes, id: prev.id }, prev.id);
  this.servers[idx] = next;
  await this.persist();
  const needsReconnect =
   prev.transport !== next.transport ||
   prev.command !== next.command ||
   JSON.stringify(prev.args) !== JSON.stringify(next.args) ||
   JSON.stringify(prev.env) !== JSON.stringify(next.env) ||
   prev.cwd !== next.cwd ||
   prev.url !== next.url ||
   JSON.stringify(prev.headers) !== JSON.stringify(next.headers);

  if (!next.enabled) {
   await this.disconnect(id);
  } else if (needsReconnect || !this.clients.has(id)) {
   await this.disconnect(id, true);
   await this.connect(id);
  } else {
   this.emitChanged();
  }
  return next;
 }

 async remove(id) {
  await this.disconnect(id, true);
  this.servers = this.servers.filter(s => s.id !== id);
  this.runtimes.delete(id);
  await this.persist();
  this.emitChanged();
  return true;
 }

 async toggleTool(id, toolName, enabled) {
  const server = this.servers.find(s => s.id === id);
  if (!server) return false;
  const set = new Set(server.disabledTools || []);
  if (enabled) set.delete(toolName);
  else set.add(toolName);
  server.disabledTools = [...set];
  await this.persist();
  this.emitChanged();
  return true;
 }

 async disconnect(id, silent = false) {
  const active = this.clients.get(id);
  this.clients.delete(id);
  if (active) {
   try { await active.client.close(); } catch {}
   try { await active.transport?.close?.(); } catch {}
  }
  const rt = this.runtimes.get(id);
  if (rt) {
   rt.status = 'disconnected';
   rt.activeTransport = '';
   rt.error = '';
   rt.tools = [];
   rt.resources = [];
   rt.resourceTemplates = [];
   rt.prompts = [];
  }
  if (!silent) this.emitChanged();
 }

 async connect(id) {
  const server = this.servers.find(s => s.id === id);
  if (!server) return false;
  await this.disconnect(id, true);
  const rt = emptyRuntime();
  rt.status = 'connecting';
  this.runtimes.set(id, rt);
  this.emitChanged();

  const createClient = () => {
   const client = new Client(
    { name: 'Scoria', version: this.version },
    { capabilities: { roots: { listChanged: true } } }
   );
   client.setRequestHandler(ListRootsRequestSchema, async () => {
    const dirs = [...new Set((this.roots() || []).filter(Boolean))];
    if (!dirs.length) dirs.push(os.homedir());
    return {
     roots: dirs.map(dir => ({ uri: pathToFileURL(dir).href, name: path.basename(dir) || dir })),
    };
   });
   client.setNotificationHandler(ToolListChangedNotificationSchema, () => { this.refreshCapabilities(id, 'tools').catch(() => {}); });
   client.setNotificationHandler(ResourceListChangedNotificationSchema, () => { this.refreshCapabilities(id, 'resources').catch(() => {}); });
   client.setNotificationHandler(PromptListChangedNotificationSchema, () => { this.refreshCapabilities(id, 'prompts').catch(() => {}); });
   return client;
  };

  try {
   let client = null;
   let transport = null;
   let usedTransport = server.transport;

   if (server.transport === 'stdio') {
    if (!server.command) throw new Error('Command is required for stdio MCP servers.');
    client = createClient();
    const env = { ...getDefaultEnvironment(), ...server.env };
    transport = new StdioClientTransport({
     command: server.command,
     args: server.args,
     env,
     cwd: server.cwd || undefined,
     stderr: 'pipe',
    });
    if (transport.stderr) {
     transport.stderr.on('data', chunk => {
      const lines = String(chunk).split(/\r?\n/).filter(Boolean);
      if (lines.length) rt.stderr = [...rt.stderr, ...lines].slice(-STDERR_LINES);
     });
    }
    await client.connect(transport, { timeout: CONNECT_TIMEOUT });
   } else {
    if (!server.url) throw new Error('Server URL is required.');
    const targetUrl = new URL(server.url);
    const requestInit = Object.keys(server.headers).length ? { headers: server.headers } : undefined;
    if (server.transport === 'sse') {
     client = createClient();
     transport = new SSEClientTransport(targetUrl, requestInit ? { requestInit } : undefined);
     usedTransport = 'sse';
     await client.connect(transport, { timeout: CONNECT_TIMEOUT });
    } else {
     // Streamable HTTP first (latest MCP spec); fall back to legacy SSE when transport is 'auto'.
     try {
      client = createClient();
      transport = new StreamableHTTPClientTransport(targetUrl, requestInit ? { requestInit } : undefined);
      usedTransport = 'http';
      await client.connect(transport, { timeout: CONNECT_TIMEOUT });
     } catch (httpErr) {
      if (server.transport === 'http') throw httpErr;
      try { await transport?.close?.(); } catch {}
      client = createClient();
      transport = new SSEClientTransport(targetUrl, requestInit ? { requestInit } : undefined);
      usedTransport = 'sse';
      await client.connect(transport, { timeout: CONNECT_TIMEOUT });
     }
    }
   }

   // Guard if user disconnected or deleted while connecting.
   if (!this.servers.some(s => s.id === id && s.enabled)) {
    try { await client.close(); } catch {}
    return false;
   }

   this.clients.set(id, { client, transport });
   transport.onclose = () => {
    const current = this.clients.get(id);
    if (current?.transport !== transport) return;
    this.clients.delete(id);
    const curRt = this.runtimes.get(id);
    if (curRt && curRt.status === 'connected') {
     curRt.status = 'disconnected';
     curRt.activeTransport = '';
     this.emitChanged();
    }
   };
   transport.onerror = err => {
    const curRt = this.runtimes.get(id);
    if (curRt && err?.message) curRt.error = err.message;
   };

   rt.status = 'connected';
   rt.activeTransport = usedTransport;
   rt.error = '';
   rt.serverInfo = client.getServerVersion() || null;
   rt.capabilities = client.getServerCapabilities() || {};
   await this.refreshCapabilities(id, 'all');
   return true;
  } catch (err) {
   rt.status = 'error';
   rt.activeTransport = '';
   const tail = rt.stderr.length ? `\n${rt.stderr.slice(-4).join('\n')}` : '';
   rt.error = `${err?.message || String(err)}${tail}`;
   this.emitChanged();
   return false;
  }
 }

 async listAll(client, method, field) {
  const items = [];
  let cursor;
  for (let page = 0; page < 20; page++) {
   const res = await client[method](cursor ? { cursor } : undefined);
   if (Array.isArray(res?.[field])) items.push(...res[field]);
   if (!res?.nextCursor) break;
   cursor = res.nextCursor;
  }
  return items;
 }

 async refreshCapabilities(id, scope = 'all') {
  const active = this.clients.get(id);
  const rt = this.runtimes.get(id);
  if (!active || !rt) return;
  const { client } = active;
  const caps = rt.capabilities || client.getServerCapabilities() || {};
  // A failed listing is said, not shown as an empty server: the first failure becomes the server's error.
  let failure = '';
  const failed = err => { failure ||= err?.message || String(err); };
  if ((scope === 'all' || scope === 'tools') && caps.tools !== undefined) {
   try { rt.tools = await this.listAll(client, 'listTools', 'tools'); } catch (err) { rt.tools = []; failed(err); }
  }
  if ((scope === 'all' || scope === 'resources') && caps.resources !== undefined) {
   try { rt.resources = await this.listAll(client, 'listResources', 'resources'); } catch (err) { rt.resources = []; failed(err); }
   try { rt.resourceTemplates = await this.listAll(client, 'listResourceTemplates', 'resourceTemplates'); } catch (err) { rt.resourceTemplates = []; failed(err); }
  }
  if ((scope === 'all' || scope === 'prompts') && caps.prompts !== undefined) {
   try { rt.prompts = await this.listAll(client, 'listPrompts', 'prompts'); } catch (err) { rt.prompts = []; failed(err); }
  }
  if (failure) rt.error = failure;
  this.emitChanged();
 }

 async refresh(id) {
  const active = this.clients.get(id);
  if (!active) return this.connect(id);
  await this.refreshCapabilities(id, 'all');
  return true;
 }

 async callTool(callId, fullName, args) {
  const entry = this.toolIndex.get(fullName);
  if (!entry) return `Error: MCP tool "${fullName}" is not available or its server is disconnected.`;
  const active = this.clients.get(entry.serverId);
  if (!active) return `Error: MCP server "${entry.serverName}" is not connected.`;
  const controller = new AbortController();
  if (callId) this.activeCalls.set(callId, controller);
  try {
   const result = await active.client.callTool(
    { name: entry.name, arguments: args && typeof args === 'object' ? args : {} },
    undefined,
    { signal: controller.signal, timeout: CALL_TIMEOUT }
   );
   return formatContent(result);
  } catch (err) {
   if (controller.signal.aborted) return 'Error: MCP tool call was cancelled.';
   return `Error: ${err?.message || String(err)}`;
  } finally {
   if (callId) this.activeCalls.delete(callId);
  }
 }

 cancel(callId) {
  const controller = this.activeCalls.get(callId);
  if (controller) controller.abort();
 }

 async readResource(serverId, uri) {
  const active = this.clients.get(serverId);
  if (!active) throw new Error('MCP server is not connected.');
  return active.client.readResource({ uri });
 }

 async getPrompt(serverId, name, args) {
  const active = this.clients.get(serverId);
  if (!active) throw new Error('MCP server is not connected.');
  return active.client.getPrompt({ name, arguments: args || {} });
 }

 async discover() {
  const home = os.homedir();
  const candidates = [
   { label: 'Antigravity', file: path.join(home, '.gemini', 'antigravity', 'mcp_config.json') },
   { label: 'Gemini CLI', file: path.join(home, '.gemini', 'settings.json') },
   { label: 'Claude', file: path.join(home, '.claude.json') },
   { label: 'Cursor', file: path.join(home, '.cursor', 'mcp.json') },
   { label: 'OpenCode', file: path.join(home, '.config', 'opencode', 'opencode.json') },
   { label: 'VS Code', file: path.join(home, '.vscode', 'mcp.json') },
  ];
  const existing = new Set(this.servers.map(s => `${s.name.toLowerCase()}::${s.command || s.url}`));
  const found = [];
  for (const source of candidates) {
   let raw;
   try { raw = await fs.readFile(source.file, 'utf8'); } catch { continue; }
   let data;
   try { data = JSON.parse(raw); } catch { continue; }
   const map = data?.mcpServers || data?.servers || data?.mcp || null;
   if (!map || typeof map !== 'object') continue;
   for (const [name, cfg] of Object.entries(map)) {
    if (!cfg || typeof cfg !== 'object') continue;
    const normalized = this.fromConfigEntry(name, cfg, source.label);
    if (!normalized) continue;
    const key = `${normalized.name.toLowerCase()}::${normalized.command || normalized.url}`;
    found.push({ ...normalized, alreadyAdded: existing.has(key) });
   }
  }
  return found;
 }

 fromConfigEntry(name, cfg, source = 'json') {
  const url = String(cfg.url || cfg.serverUrl || cfg.httpUrl || '').trim();
  const rawCmd = cfg.command;
  const command = Array.isArray(rawCmd) ? String(rawCmd[0] || '').trim() : String(rawCmd || '').trim();
  const cmdArrayArgs = Array.isArray(rawCmd) ? rawCmd.slice(1).map(String).filter(Boolean) : [];
  if (!url && !command) return null;
  let transport = 'auto';
  if (cfg.type === 'stdio' || (!url && command)) transport = 'stdio';
  else if (cfg.type === 'sse') transport = 'sse';
  else if (cfg.type === 'streamable-http' || cfg.type === 'http') transport = 'http';
  return {
   name: String(name || '').trim() || 'MCP Server',
   enabled: cfg.disabled === true || cfg.enabled === false ? false : true,
   transport,
   command,
   args: [...cmdArrayArgs, ...parseArgs(cfg.args)],
   env: normalizeMap(cfg.env || cfg.environment),
   cwd: String(cfg.cwd || '').trim(),
   url,
   headers: normalizeMap(cfg.headers),
   source,
  };
 }

 parseImportJson(text) {
  const data = JSON.parse(String(text || '').trim());
  const entries = [];
  const map = data?.mcpServers || data?.servers || data?.mcp;
  if (map && typeof map === 'object' && !Array.isArray(map)) {
   for (const [name, cfg] of Object.entries(map)) {
    if (cfg && typeof cfg === 'object') {
     const item = this.fromConfigEntry(name, cfg, 'json');
     if (item) entries.push(item);
    }
   }
  } else if (Array.isArray(data)) {
   for (const cfg of data) {
    if (cfg && typeof cfg === 'object') {
     const item = this.fromConfigEntry(cfg.name || 'MCP Server', cfg, 'json');
     if (item) entries.push(item);
    }
   }
  } else if (data && typeof data === 'object') {
   const item = this.fromConfigEntry(data.name || 'MCP Server', data, 'json');
   if (item) entries.push(item);
  }
  return entries;
 }

 async shutdown() {
  for (const controller of this.activeCalls.values()) controller.abort();
  this.activeCalls.clear();
  await Promise.all([...this.clients.keys()].map(id => this.disconnect(id, true)));
 }
}

module.exports = new McpManager();
module.exports.McpManager = McpManager;
module.exports.parseArgs = parseArgs;
module.exports.formatContent = formatContent;
