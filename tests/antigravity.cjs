'use strict';
// Antigravity through the official CLI's ACP server (desktop/antigravity.js): Scoria talks Agent Client
// Protocol to `agy acp` over stdio, models come from the session the server offers, thinking and message
// chunks stream back, and a permission request is answered with its allow option. A fake `agy` speaks the
// protocol here; no network, no Google account, no real binary touched.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const root = path.join(__dirname, '..');
const Ag = require(path.join(root, 'desktop/antigravity.js'));
const results = [];
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); results.push(name); console.log(`ok  ${name}`); };

// A fake `agy`: NDJSON JSON-RPC on stdio. FAKE_AGY_NOAUTH=1 makes session/new fail as a signed-out CLI does.
const FAKE = `'use strict';
const fs = require('node:fs');
let buffer = '', pendingPrompt = null;
const send = msg => process.stdout.write(JSON.stringify(msg) + '\\n');
const notify = (method, params) => send({ jsonrpc: '2.0', method, params });
const update = (sessionId, upd) => notify('session/update', { sessionId, update: upd });
process.stdin.on('data', chunk => {
 buffer += chunk.toString('utf8');
 for (;;) {
  const at = buffer.indexOf('\\n');
  if (at < 0) return;
  const line = buffer.slice(0, at).trim(); buffer = buffer.slice(at + 1);
  if (!line) continue;
  let msg; try { msg = JSON.parse(line); } catch { continue; }
  handle(msg);
 }
});
function handle(msg) {
 const reply = result => send({ jsonrpc: '2.0', id: msg.id, result });
 const fail = (code, message) => send({ jsonrpc: '2.0', id: msg.id, error: { code, message } });
 if (!msg.method && msg.id !== undefined && (msg.result !== undefined || msg.error)) {
  // The client's answer to our permission request.
  if (process.env.FAKE_AGY_LOG) fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify(msg.result) + '\\n');
  if (pendingPrompt) {
   const done = pendingPrompt; pendingPrompt = null;
   if (process.env.FAKE_AGY_DRAW) {
    update(done.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' } });
    update(done.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Here:\\n\\n![A red cube](' + process.env.FAKE_AGY_IMAGE + ')\\n\\n![Outside](' + process.env.FAKE_AGY_OUTSIDE + ')' } });
   } else {
    update(done.sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'lo' } });
   }
   send({ jsonrpc: '2.0', id: done.id, result: { stopReason: 'end_turn' } });
  }
  return;
 }
 switch (msg.method) {
  case 'initialize':
   reply({ protocolVersion: 1, agentCapabilities: {}, _meta: { antigravity: { systemPrompt: { append: true } } }, authMethods: [{ id: 'oauth-personal', name: 'Log in with Google' }] });
   break;
  case 'session/new':
   if (process.env.FAKE_AGY_LOG) fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify({ mcpServers: msg.params.mcpServers || null, meta: msg.params._meta || null, dirs: msg.params.additionalDirectories || null }) + '\\n');
   if (process.env.FAKE_AGY_NOAUTH) { fail(-32000, 'Authentication required'); break; }
   reply({ sessionId: 'fake-session', models: { currentModelId: 'gemini-fake', availableModels: [{ modelId: 'gemini-fake', name: 'Gemini Fake' }] }, configOptions: [{ id: 'thinking-level', name: 'Thinking level', options: [{ value: 'Low', name: 'Low' }, { value: 'High', name: 'High' }] }, { id: 'mode', name: 'Mode', options: [{ value: 'default', name: 'Default' }, { value: 'auto', name: 'Auto' }, { value: 'accept-edits', name: 'Accept edits' }] }], _meta: { antigravity: { tier: { name: 'Fake Pro', id: 'fake-tier' } } } });
   setTimeout(() => update('fake-session', { sessionUpdate: 'usage_update', used: 0, size: 999888 }), 50);
   setTimeout(() => update('fake-session', { sessionUpdate: 'available_commands_update', availableCommands: [{ name: 'plan', description: 'Plan carefully' }] }), 60);

   break;
  case 'session/resume':
   if (process.env.FAKE_AGY_LOG) fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify({ resume: msg.params.sessionId }) + '\\n');
   reply({ sessionId: 'fake-session-resumed', models: { currentModelId: 'gemini-fake', availableModels: [{ modelId: 'gemini-fake', name: 'Gemini Fake' }] }, configOptions: [{ id: 'thinking-level', name: 'Thinking level', options: [{ value: 'Low', name: 'Low' }, { value: 'High', name: 'High' }] }, { id: 'mode', name: 'Mode', options: [{ value: 'default', name: 'Default' }, { value: 'auto', name: 'Auto' }, { value: 'accept-edits', name: 'Accept edits' }] }] });
   break;
  case 'authenticate':
   if (process.env.FAKE_AGY_LOG) fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify({ authenticate: msg.params }) + '\\n');
   reply({});
   break;
  case 'session/set_model': case 'session/set_config_option': case 'session/close':
   if (msg.method === 'session/set_config_option' && process.env.FAKE_AGY_LOG) fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify({ setConfig: msg.params }) + '\\n');
   reply({});
   break;
  case 'session/cancel':
   break;
  case 'session/prompt': {
   const sessionId = msg.params.sessionId;
   if (process.env.FAKE_AGY_LOG) fs.appendFileSync(process.env.FAKE_AGY_LOG, JSON.stringify({ prompt: msg.params.prompt, sessionId }) + '\\n');
   update(sessionId, { sessionUpdate: 'available_commands_update', availableCommands: [{ name: 'plan', description: 'Plan carefully' }] });
   update(sessionId, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'Planning the listing…' } });
   update(sessionId, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'Hel' } });
   update(sessionId, { sessionUpdate: 'usage_update', used: 12345, size: 1048576 });
   update(sessionId, { sessionUpdate: 'tool_call', toolCallId: 't1', name: 'read_file', title: 'List files', kind: 'execute', status: 'pending' });
   pendingPrompt = { sessionId, id: msg.id };
   send({ jsonrpc: '2.0', id: 9001, method: 'session/request_permission', params: { sessionId, toolCall: { toolCallId: 't1', title: 'List files' }, options: [{ optionId: 'allow-once', name: 'Allow once', kind: 'allow_once' }, { optionId: 'deny', name: 'Deny', kind: 'reject_once' }] } });
   break;
  }
  default:
   if (msg.id !== undefined) fail(-32601, 'Method not found: ' + msg.method);
 }
}
`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scoria-fake-agy-'));
const fake = path.join(dir, 'agy-fake.cjs');
const log = path.join(dir, 'permissions.log');
fs.writeFileSync(fake, FAKE);
process.env.FAKE_AGY_LOG = log;

const context = {
 findCli: () => 'agy',
 spawn: (cmd, args, opts) => spawn(process.execPath, [fake, ...args], opts),
 version: 'test',
};

(async () => {
 // Missing CLI.
 const missing = await Ag.status({}, { findCli: () => '' });
 check('No agy anywhere says so by code', missing.connected === false && missing.code === 'antigravity_cli_missing');

 // Signed in: status, models from the session, then a streamed prompt with a permission round-trip.
 const status = await Ag.status({}, context);
 check('Signed-in agy reports connected', status.connected === true && status.installed === true && status.tier?.name === 'Fake Pro' && status.commands.some(c => c.name === 'plan'), JSON.stringify(status));

 const models = await Ag.models({}, context);
 check('Models come from the session the server offers', models.length === 1 && models[0].id === 'antigravity:gemini-fake' && models[0].api === 'gemini-fake' && models[0].provider === 'antigravity' && models[0].thinking === 'levels' && models[0].context === 999888, JSON.stringify(models));

 const events = [];
 const result = await Ag.stream({
  provider: 'antigravity',
  model: 'antigravity:gemini-fake',
  effort: 'high',
  messages: [
   { role: 'system', content: 'Be brief.' },
   { role: 'user', content: 'List the folder and say hello.' },
  ],
 }, { ...context, onEvent: event => events.push(event) });
 check('The reply streams back as content and thinking', result.content === 'Hello' && result.reasoning.includes('Planning') && result.finishReason === 'stop' && result.toolCalls.length === 0, JSON.stringify(result));
 check('The harness usage report rides on the result as the context count', result.contextUsed === 12345 && result.contextWindow === 1048576, JSON.stringify(result));
 check('Tool calls inside agy surface as activity, not as Scoria tool calls', events.some(e => e.type === 'activity' && e.calling === true) && events.some(e => e.type === 'content' && e.delta === 'Hel'));
 const answers = fs.readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
 check('The permission request is answered with its allow option', answers.some(a => a?.outcome?.outcome === 'selected' && a?.outcome?.optionId === 'allow-once'), JSON.stringify(answers));

 // A side job answers nothing and starts no session: Antigravity quota is not spent on predictions.
 const aside = await Ag.stream({ provider: 'antigravity', aside: true, messages: [{ role: 'user', content: 'Name this chat' }] }, { ...context, onEvent: () => {} });
 check('A side job stays empty', aside.content === '' && aside.finishReason === 'stop');

 // Pictures the harness made itself: an inline image block, and a generated file cited by path in the
 // working folder. A cited path outside the allowed folders is not read, and stays as written.
 const work = fs.mkdtempSync(path.join(os.tmpdir(), 'scoria-agy-work-'));
 const madePng = path.join(work, 'cube.png');
 fs.writeFileSync(madePng, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
 const outsidePng = path.join(dir, 'outside.png');
 fs.writeFileSync(outsidePng, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
 process.env.FAKE_AGY_DRAW = '1';
 process.env.FAKE_AGY_IMAGE = madePng;
 process.env.FAKE_AGY_OUTSIDE = outsidePng;
 await Ag.stop(); // the fake reads its env at spawn; restart it with the new ones
 const drawn = await Ag.stream({ provider: 'antigravity', model: 'antigravity:gemini-fake', cwd: work, messages: [{ role: 'user', content: 'Draw a red cube.' }] }, { ...context, onEvent: () => {} });
 delete process.env.FAKE_AGY_DRAW;
 delete process.env.FAKE_AGY_IMAGE;
 delete process.env.FAKE_AGY_OUTSIDE;
 check('Inline image blocks and cited generated files come back as result images', drawn.images?.length === 2 && drawn.images[0].url === 'data:image/png;base64,aGVsbG8=' && drawn.images[1].label === 'A red cube' && drawn.images[1].url.startsWith('data:image/png;base64,iVBORw'), JSON.stringify(drawn.images));
 check('An attached picture leaves its path out of the words; an outside one stays written', drawn.content.includes('A red cube') && !drawn.content.includes(madePng) && drawn.content.includes(outsidePng), drawn.content);
 // The enabled MCP servers ride into the session Scoria opens (sanitized in the main process);
 // the status/models probes stay serverless.
 await Ag.stream({ provider: 'antigravity', cwd: work, mcpServers: [{ name: 'srv', command: 'srv-bin', args: ['-y'], env: [{ name: 'K', value: 'V' }] }, { junk: true }], messages: [{ role: 'user', content: 'Hi' }] }, { ...context, onEvent: () => {} });
 const logged = fs.readFileSync(log, 'utf8').trim().split('\n').map(line => { try { return JSON.parse(line); } catch { return {}; } });
 check('Session/new carried the sanitized MCP servers', logged.some(l => l.mcpServers?.some(s => s.name === 'srv' && s.command === 'srv-bin' && s.args?.[0] === '-y' && s.env?.[0]?.name === 'K')) && !logged.some(l => l.mcpServers?.some(s => s.junk)), JSON.stringify(logged.filter(l => l.mcpServers)));
 check('ACP MCP shaping drops junk and credential-less entries', Ag.acpMcpServers([null, { name: 'a', url: 'https://x.test', headers: [{ name: 'H', value: 1 }] }, { name: 'b' }]).length === 1);

 // A kept session for a chat: the first turn opens it (system words appended, mode applied), the
 // next turns send only the new tail, an edited history starts fresh, and after a stop the kept
 // session resumes from the fingerprint the page stored.
 const readLog = () => fs.readFileSync(log, 'utf8').trim().split('\n').map(line => { try { return JSON.parse(line); } catch { return {}; } });
 const newSessions = list => list.filter(l => 'mcpServers' in l).length;
 const promptTextOf = list => ([...list].reverse().find(l => l.prompt)?.prompt || []).map(b => b.text || '').filter(Boolean).join('\n');
 const ev1 = [];
 const t1 = await Ag.stream({ provider: 'antigravity', session: 'chat-1', mode: 'auto', messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'firstask' }] }, { ...context, onEvent: e => ev1.push(e) });
 check('First turn opens a kept session and reports its fingerprint', t1.agySessionId === 'fake-session' && t1.agyCount === 1 && !!t1.agyHash, JSON.stringify(t1));
 const after1 = readLog();
 check('The system words ride as the appended system prompt, not in the prompt', after1.some(l => l.meta?.antigravity?.systemPrompt?.append?.includes('Be brief.')) && !after1.some(l => l.prompt?.some(b => b.text?.includes('Be brief.'))), JSON.stringify(after1.filter(l => l.meta || l.prompt).slice(-2)));
 check('The harness mode follows the chat mode', after1.some(l => l.setConfig?.configId === 'mode' && l.setConfig?.value === 'auto'));
 check('Slash commands and the harness tool call ride as events', ev1.some(e => e.type === 'commands' && e.commands.some(c => c.name === 'plan')) && ev1.some(e => e.type === 'activity' && e.tool?.name === 'read_file'), JSON.stringify(ev1));
 const news1 = newSessions(after1);
 const t2 = await Ag.stream({ provider: 'antigravity', session: 'chat-1', messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'firstask' }, { role: 'assistant', content: 'Hello' }, { role: 'user', content: 'secondask' }] }, { ...context, onEvent: () => {} });
 const after2 = readLog();
 check('The next turn sends only the new tail to the kept session', newSessions(after2) === news1 && promptTextOf(after2).includes('secondask') && !promptTextOf(after2).includes('firstask'), promptTextOf(after2).slice(0, 200));
 check('The fingerprint advances with the tail', t2.agyCount === 3 && t2.agyHash !== t1.agyHash);
 const t3 = await Ag.stream({ provider: 'antigravity', session: 'chat-1', messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'editedask' }] }, { ...context, onEvent: () => {} });
 check('An edited history starts a fresh flattened session', newSessions(readLog()) === news1 + 1);
 await Ag.stop();
 const t4 = await Ag.stream({ provider: 'antigravity', session: 'chat-1', agySessionId: t3.agySessionId, agyHash: t3.agyHash, agyCount: t3.agyCount, agySystemHash: t3.agySystemHash, messages: [{ role: 'system', content: 'Be brief.' }, { role: 'user', content: 'editedask' }, { role: 'assistant', content: 'Hello' }, { role: 'user', content: 'thirdask' }] }, { ...context, onEvent: () => {} });
 const after4 = readLog();
 check('After a restart the kept session resumes and only the tail is sent', after4.some(l => l.resume === 'fake-session') && t4.agySessionId === 'fake-session-resumed' && promptTextOf(after4).includes('thirdask') && !promptTextOf(after4).includes('editedask'), promptTextOf(after4).slice(0, 200));
 const loggedIn = await Ag.login({ methodId: 'gemini-api-key', apiKey: 'sk-fake' }, context);
 check('Sign-in hands the key to authenticate and reads the state back', loggedIn.authenticated === true && readLog().some(l => l.authenticate?._meta?.apiKey === 'sk-fake'), JSON.stringify(loggedIn));
 const noKey = await Ag.login({ methodId: 'gemini-api-key', apiKey: '' }, context);
 check('Sign-in without a key refuses before any call', noKey.code === 'antigravity_no_key');
 await Ag.stream({ provider: 'antigravity', session: 'chat-2', additionalDirectories: ['/tmp', 'relative/nope', 42], messages: [{ role: 'user', content: 'hi' }] }, { ...context, onEvent: () => {} });
 check('Additional directories pass sanitized (absolute strings only)', JSON.stringify([...readLog()].reverse().find(l => l.dirs)?.dirs) === '["/tmp"]');
 fs.rmSync(work, { recursive: true, force: true });

 await Ag.stop();

 // Signed out: status and stream both say so by code, the way the settings read them.
 process.env.FAKE_AGY_NOAUTH = '1';
 const signedOut = await Ag.status({}, context);
 check('Signed-out agy reports not signed in', signedOut.connected === false && signedOut.code === 'antigravity_not_logged_in', JSON.stringify(signedOut));
 let refused = '';
 try {
  await Ag.stream({ provider: 'antigravity', messages: [{ role: 'user', content: 'Hello' }] }, { ...context, onEvent: () => {} });
 } catch (err) { refused = err.code || err.message; }
 check('A prompt while signed out is refused by code', refused === 'antigravity_not_logged_in', refused);
 delete process.env.FAKE_AGY_NOAUTH;
 await Ag.stop();

 // Prompt shaping and model description, without a process.
 const blocks = Ag.formatPrompt([
  { role: 'system', content: 'SYS' },
  { role: 'user', content: 'first question' },
  { role: 'assistant', content: 'first answer', tool_calls: [{ id: 'c1', function: { name: 'read_file', arguments: '{"path":"a.txt"}' } }] },
  { role: 'tool', tool_call_id: 'c1', content: 'file text' },
  { role: 'user', content: 'second question' },
 ]);
 const joined = blocks.map(b => b.text || '').join('');
 check('History rides in the prompt and the last ask is the prompt', joined.includes('SYS') && joined.includes('first question') && joined.includes('[Tool Call id=c1') && joined.includes('Tool Result (read_file') && joined.endsWith('second question'), joined.slice(0, 200));
 check('A described model carries the harness levels', Ag.describe('m1', 'M One').efforts.join(',') === 'none,low,medium,high,xhigh,max' && Ag.describe('m1').id === 'antigravity:m1');

 console.log(`\n${results.length} checks passed`);
})().catch(error => { console.error(error); process.exit(1); }).finally(() => {
 delete process.env.FAKE_AGY_LOG;
 fs.rmSync(dir, { recursive: true, force: true });
});
