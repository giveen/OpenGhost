'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { z } = require('zod');
const { McpManager, parseArgs, formatContent } = require('../desktop/mcp');

let passed = 0;
function ok(name) {
 passed++;
 console.log(`ok  ${name}`);
}

async function main() {
 // 1. Argument parsing & JSON import
 assert.deepStrictEqual(parseArgs('-y @org/pkg "my path"'), ['-y', '@org/pkg', 'my path']);
 ok('parseArgs handles quoted arguments');

 const mem = new Map();
 const store = {
  read: async k => mem.get(k),
  write: async (k, v) => mem.set(k, v),
 };
 const mgr = new McpManager();
 await mgr.setup({ store, version: '1.6.0' });

 const parsed = mgr.parseImportJson(JSON.stringify({
  mcpServers: {
   alpha: { command: ['/usr/bin/decomp', 'mcp'] },
   beta: { url: 'https://example.com/mcp', headers: { Authorization: 'Bearer tok' } },
  },
 }));
 assert.strictEqual(parsed.length, 2);
 assert.strictEqual(parsed[0].command, '/usr/bin/decomp');
 assert.deepStrictEqual(parsed[0].args, ['mcp']);
 assert.strictEqual(parsed[1].transport, 'auto');
 assert.strictEqual(parsed[1].headers.Authorization, 'Bearer tok');
 ok('parseImportJson normalizes array commands and Streamable HTTP configs');

 // 2. formatContent
 assert.strictEqual(formatContent({ isError: true, content: [{ type: 'text', text: 'boom' }] }), 'Error: boom');
 const imgOut = formatContent({ content: [{ type: 'text', text: 'hi' }, { type: 'image', data: 'AQID', mimeType: 'image/png' }] });
 assert.strictEqual(imgOut.text, 'hi');
 assert.strictEqual(imgOut.images[0].url, 'data:image/png;base64,AQID');
 ok('formatContent converts text, image, and error payloads');

 // 3. Streamable HTTP MCP server end-to-end
 function createTestMcpServer() {
  const mcpServer = new McpServer({ name: 'test-http-mcp', version: '1.2.3' });
  mcpServer.registerTool(
   'echo',
   {
    title: 'Echo',
    description: 'Echo back a message',
    inputSchema: { text: z.string() },
    annotations: { readOnlyHint: true },
   },
   async ({ text }) => ({ content: [{ type: 'text', text: `echo:${text}` }] })
  );
  mcpServer.registerTool(
   'danger',
   {
    title: 'Danger',
    description: 'Destructive test tool',
    inputSchema: { target: z.string() },
    annotations: { destructiveHint: true },
   },
   async ({ target }) => ({ isError: true, content: [{ type: 'text', text: `refused:${target}` }] })
  );
  mcpServer.registerResource(
   'readme',
   'test://readme',
   { title: 'Readme', mimeType: 'text/plain' },
   async uri => ({ contents: [{ uri: uri.href, mimeType: 'text/plain', text: 'hello resource' }] })
  );
  mcpServer.registerPrompt(
   'greet',
   { title: 'Greet', description: 'Greeting prompt', argsSchema: { name: z.string() } },
   async ({ name }) => ({ messages: [{ role: 'user', content: { type: 'text', text: `Hi ${name}` } }] })
  );
  return mcpServer;
 }

 const httpServer = http.createServer(async (req, res) => {
  const mcpServer = createTestMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => { transport.close(); mcpServer.close(); });
  await mcpServer.connect(transport);
  await transport.handleRequest(req, res);
 });
 await new Promise(resolve => httpServer.listen(0, '127.0.0.1', resolve));
 const port = httpServer.address().port;

 try {
  const added = await mgr.add({ name: 'local-http', transport: 'auto', url: `http://127.0.0.1:${port}/mcp`, enabled: true });
  const snap = mgr.list();
  const srv = snap.servers.find(s => s.id === added.id);
  assert.strictEqual(srv.status, 'connected');
  assert.strictEqual(srv.activeTransport, 'http');
  assert.strictEqual(srv.serverInfo.name, 'test-http-mcp');
  assert.strictEqual(srv.tools.length, 2);
  assert.strictEqual(srv.resources.length, 1);
  assert.strictEqual(srv.prompts.length, 1);
  assert.strictEqual(snap.resources.length, 1);
  assert.strictEqual(snap.prompts.length, 1);
  ok('Streamable HTTP server connects and lists tools, resources, and prompts');

  const res1 = await mgr.callTool('c1', 'mcp__local-http__echo', { text: 'world' });
  assert.strictEqual(res1, 'echo:world');
  const res2 = await mgr.callTool('c2', 'mcp__local-http__danger', { target: 'x' });
  assert.strictEqual(res2, 'Error: refused:x');
  ok('callTool executes tools and preserves isError');

  await mgr.toggleTool(added.id, 'danger', false);
  assert.strictEqual(mgr.list().tools.length, 1);
  assert.strictEqual(mgr.list().tools[0].fullName, 'mcp__local-http__echo');
  ok('toggleTool disables individual tools');

  const resRead = await mgr.readResource(added.id, 'test://readme');
  assert.strictEqual(resRead.contents[0].text, 'hello resource');
  const promptOut = await mgr.getPrompt(added.id, 'greet', { name: 'Ada' });
  assert.strictEqual(promptOut.messages[0].content.text, 'Hi Ada');
  ok('readResource and getPrompt work over Streamable HTTP');

  await mgr.remove(added.id);
  assert.strictEqual(mgr.list().servers.length, 0);
  ok('remove disconnects and deletes server');

  // 4. Connect to a live local stdio MCP server if installed on this machine
  if (fs.existsSync('/home/jabbatheduck/.local/bin/lean-ctx')) {
   const live = await mgr.add({
    name: 'lean-ctx',
    transport: 'stdio',
    command: '/home/jabbatheduck/.local/bin/lean-ctx',
    args: ['mcp'],
    enabled: true,
   });
   const liveSnap = mgr.list().servers.find(s => s.id === live.id);
   assert.strictEqual(liveSnap.status, 'connected');
   assert.ok(liveSnap.tools.length > 0);
   ok(`Live stdio MCP server (lean-ctx) connected with ${liveSnap.tools.length} tools`);
   await mgr.remove(live.id);
  }
 } finally {
  await mgr.shutdown();
  await new Promise(resolve => httpServer.close(resolve));
 }

 console.log(`\n${passed} mcp checks passed`);
 process.exit(0);
}

main().catch(err => {
 console.error(err);
 process.exit(1);
});
