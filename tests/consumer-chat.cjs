'use strict';
// Consumer chat additions: per-chat style presets and instructions (agent-prompt.js), edit/regenerate
// resend rules and transcript export (chat.js), temporary/archive/trash/body-search (library.js), and
// BYOK image generation (desktop/images.js). Real source in VMs with stand-ins, no network or model touched.
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), os = require('node:os');
const assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
let count = 0;
const check = (name, value) => { assert.ok(value, name); count++; console.log('ok  ' + name); };

async function main() {
 // --- agent-prompt: styleFor presets and instructions, citations in the state notes
 {
  const c = { window: { matchMedia: () => ({ matches: false }) }, console, navigator: {}, I18n: { t: k => k } };
  vm.createContext(c);
  vm.runInContext(read('src/agent/agent-prompt.js'), c);
  const AP = c.window.AgentPrompt;
  check('A chat with no preset or instructions has no style section', AP.styleFor({}) === '' && AP.styleFor(null) === '');
  check('The research preset asks for a plan, sources and a cited report', AP.styleFor({ preset: 'research' }).includes('research task') && AP.styleFor({ preset: 'research' }).includes('Sources list'));
  check('The study preset teaches Socratically', AP.styleFor({ preset: 'study' }).includes('Socratically'));
  const own = AP.styleFor({ instructions: 'Call me Sam.' });
  check('Own instructions ride in their own section, marked as the user\'s words', own.includes("This chat's own instructions") && own.includes('<instructions>\nCall me Sam.\n</instructions>'));
  check('The state notes carry the citation rule', AP.state({ mode: 'ask' }).includes('Cite web sources inline'));
  check('The chat state note carries the citation rule', AP.chatState().includes('Cite web sources inline'));
  check('A chat title is named in the device language, not the message language', AP.titlePrompt().includes('English') && !AP.titlePrompt().includes('user message'), AP.titlePrompt());
 }

 // --- chat.js: resend rules, quietRead, transcript
 {
  const c = { window: { matchMedia: () => ({ matches: false }) }, console, performance: { now: () => 100 },
   requestAnimationFrame: () => 1, cancelAnimationFrame: () => {}, setTimeout, clearTimeout,
   I18n: { t: key => key }, Highlight: { code: text => text }, Skills: { blocks: () => '' }, Usage: { parts: () => null },
   Providers: {}, UserContext: { pictures: () => [] }, AbortController };
  vm.createContext(c);
  for (const file of ['src/blocks/markdown.js', 'src/chat/stream-view.js', 'src/agent/agent-prompt.js', 'src/agent/agent-plan.js', 'src/agent/plan-proof.js', 'src/chat/chat-helpers.js', 'src/chat/chat.js'])
   vm.runInContext(read(file), c);
  c.AgentPrompt = c.window.AgentPrompt;
  c.AgentTools = {
   needsApproval: (name, args) => !String(args.path || '').startsWith('C:\\Proj'),
   shell: 'bash',
  };
  const chat = Object.create(c.window.Chat.prototype);
  Object.assign(chat, { modeOf: () => 'ask', cwd: () => 'C:\\Proj', attachedFiles: () => ({}) });

  const textOnly = { role: 'user', text: 'hello', attachments: [], content: 'hello' };
  const withFile = { role: 'user', text: 'see', attachments: [{ name: 'a.txt' }], content: 'see' };
  const withImage = { role: 'user', text: 'look', attachments: [{ name: 'p.png', image: true }], content: [{ type: 'text', text: 'look' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AA==' } }] };
  check('A text-only message can be resent', chat.resendable(textOnly) === true);
  check('A message with a file attachment cannot be resent whole', chat.resendable(withFile) === false);
  const prompt = chat.resendPrompt(withImage);
  const payload = await prompt.attachments[0].ready;
  check('A picture message resends with its picture', prompt.text === 'look' && payload.type === 'image' && payload.url.startsWith('data:'));

  const readCall = p => ({ function: { name: 'read_file', arguments: JSON.stringify({ path: p }) } });
  check('A read inside the folder is quiet, one outside is not', chat.quietRead({}, readCall('C:\\Proj\\a.txt')) === true && chat.quietRead({}, readCall('C:\\Else\\a.txt')) === false);
  check('Other tools and broken arguments are never quiet reads', chat.quietRead({}, { function: { name: 'write_file', arguments: '{}' } }) === false && chat.quietRead({}, { function: { name: 'read_file', arguments: '{no' } }) === false);

  // /goal: at a would-be turn end the mission holds the turn until the agent verifies it done.
  chat.save = () => {};
  chat.say = () => {};
  const goalPart = text => ({ entry: { steps: [{ role: 'assistant', content: text }] }, view: {} });
  const goalConv = { goal: { text: 'port it', rounds: 0, verifying: false, active: true } };
  const verifyAsk = chat.goalContinue(goalConv, {}, goalPart('all wrapped up'));
  check('A goal asks for verification before the turn may end', verifyAsk?.includes('GOAL DONE') && goalConv.goal.verifying === true);
  check('An unverified reply sends it back to work', chat.goalContinue(goalConv, {}, goalPart('looks done to me'))?.includes('did not verify') && goalConv.goal.verifying === false);
  chat.goalContinue(goalConv, {}, goalPart('working')); // asks to verify again
  check('An exact GOAL DONE after the ask ends the goal', chat.goalContinue(goalConv, {}, goalPart('GOAL DONE')) === null && goalConv.goal === null);
  const stuck = { goal: { text: 'never', rounds: 30, verifying: false, active: true } };
  check('A stuck goal pauses at the round cap instead of burning', chat.goalContinue(stuck, {}, goalPart('still not done')) === null && stuck.goal.active === false);
  check('No goal, no hold on the turn', chat.goalContinue({ goal: null }, {}, goalPart('hi')) === null);

  const md = chat.transcriptOf([
   { role: 'user', text: 'first question', content: 'first question' },
   { role: 'assistant', content: '', steps: [
    { role: 'assistant', content: 'Looking now.' },
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', function: { name: 'read_file', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'file text' },
   ] },
   { role: 'assistant', content: 'Second part.' },
  ], 'My Chat');
  check('A transcript names the chat, the sides, the step words and the tool used', md.startsWith('# My Chat') && md.includes('first question') && md.includes('Looking now.') && md.includes('_→ read_file_') && md.includes('Second part.'));
  check('Transcript HTML is escaped', chat.transcriptHtml('# <script>x</script>').includes('&lt;script&gt;') && !chat.transcriptHtml('# <script>x</script>').includes('<script>x'));
 }

 // --- library.js: temporary (off the index), adopt, archive/trash flags, body search, removeAll
 {
  const files = new Map();
  const store = {
   read: async key => files.get(key) ?? null,
   write: async (key, value) => { files.set(key, value); },
   remove: async key => { files.delete(key); },
   onChange: () => {},
  };
  const c = { window: {}, console, setTimeout, clearTimeout, I18n: { t: key => key }, ChatLock: { open: async () => { throw new Error('sealed'); } } };
  vm.createContext(c);
  vm.runInContext(read('src/ui/library.js'), c);
  const lib = new c.window.Library(store, () => {});
  await lib.ready;
  const temp = lib.createTemporary({ kind: 'chat' });
  check('A temporary chat is not in the index', temp.temporary === true && lib.chat(temp.id) === null && lib.chats.length === 0);
  const real = lib.create({ folder: null, text: 'Keep me', attachments: [], kind: 'chat' });
  await lib.saveMessages(real.id, [
   { role: 'user', text: 'the passphrase is in this message', content: 'the pantry code is amber' },
   { role: 'assistant', content: 'Noted, the code is remembered.' },
  ], 0);
  // saveMessages queues; flush by re-reading through the queue's own seam
  await lib.queue(real.id, async () => {});
  const hits = await lib.searchBodies('pantry');
  check('Body search finds the words inside messages', hits.length === 1 && hits[0].index === 0 && hits[0].snippet.includes('amber'), JSON.stringify(hits));
  lib.archive(real.id, true);
  check('Archive is a kept flag the index persists', lib.chat(real.id).archived === true);
  lib.archive(real.id, false);
  lib.trash(real.id, true);
  check('Trash is a kept flag too', lib.chat(real.id).trashed === true);
  lib.adopt(temp);
  check('Adopting a temporary chat lists it like any other', lib.chat(temp.id) === temp && temp.temporary === undefined);
  const gone = lib.removeAll();
  check('Remove-all empties the index', gone === 2 && lib.chats.length === 0);
 }

 // --- desktop/images.js with a stubbed fetch
 {
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, init = {}) => {
   calls.push({ url, init });
   return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ b64_json: 'QUJD' }] }) };
  };
  try {
   delete require.cache[require.resolve(path.join(root, 'desktop/images.js'))];
   const Images = require(path.join(root, 'desktop/images.js'));
   let refused = '';
   try { await Images.generate({ prompt: 'a cat' }); } catch (err) { refused = err.code; }
   check('No key refuses by code', refused === 'imagegen_no_key');
   const made = await Images.generate({ key: 'sk-test', prompt: 'a cat', size: '1792x1024' });
   const body = JSON.parse(calls.at(-1).init.body);
   check('A generation posts prompt and size to the images endpoint', calls.at(-1).url.endsWith('/images/generations') && body.model === 'gpt-image-1' && body.prompt === 'a cat' && body.size === '1792x1024' && made.dataUrl === 'data:image/png;base64,QUJD');
   const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scoria-img-'));
   const ref = path.join(dir, 'ref.png');
   fs.writeFileSync(ref, Buffer.from([137, 80, 78, 71]));
   await Images.generate({ key: 'sk-test', prompt: 'make it blue', refPath: ref, cwd: dir });
   check('An edit posts multipart with the reference', calls.at(-1).url.endsWith('/images/edits') && calls.at(-1).init.body instanceof FormData);
   global.fetch = async () => ({ ok: false, status: 429, text: async () => JSON.stringify({ error: { message: 'slow down' } }) });
   let said = '';
   try { await Images.generate({ key: 'sk-test', prompt: 'x' }); } catch (err) { said = err.message; }
   check('A provider error is said in its own words', said === 'slow down');
   let confined = '';
   try { await Images.generate({ key: 'sk-test', prompt: 'x', refPath: '/etc/passwd.png', cwd: '/proj' }); } catch (err) { confined = err.code; }
   check('A reference outside the working folder is refused', confined === 'imagegen_bad_ref', confined);
  } finally {
   global.fetch = realFetch;
  }
 }

 // --- agent-tools approval path checks: ../ escapes and git flag smuggling must ask
 {
  const c = { window: { openghost: { calendar: {}, platform: 'linux' }, matchMedia: () => ({ matches: false }) }, console, navigator: { platform: 'Linux', userAgent: '' },
   I18n: { t: key => key, has: () => false }, setTimeout, clearTimeout, localStorage: { getItem: () => null, setItem() {} }, document: { createElement: () => ({ style: {} }) } };
  c.window.window = c.window;
  vm.createContext(c);
  for (const file of ['src/agent/agent-tool-schemas.js', 'src/agent/agent-tools.js']) vm.runInContext(read(file), c);
  const needs = c.window.AgentTools.needsApproval;
  check('An absolute path with .. escaping the folder still asks', needs('read_file', { path: '/proj/../.ssh/id_rsa' }, { mode: 'ask', cwd: '/proj' }) === true);
  check('A read plainly inside the folder does not ask', needs('read_file', { path: '/proj/notes.txt' }, { mode: 'ask', cwd: '/proj' }) === false);
  check('git -c config overrides ask even in auto', needs('git', { args: ['-c', 'core.pager=evil', 'log'] }, { mode: 'auto', cwd: '/proj' }) === true);
  check('git grep with a pager command asks', needs('git', { args: ['grep', '--open-files-in-pager=evil', 'x'] }, { mode: 'ask', cwd: '/proj' }) === true);
  check('A plain git log still does not ask', needs('git', { args: ['log', '--oneline'] }, { mode: 'ask', cwd: '/proj' }) === false);
  check('Image generation asks outside full access', needs('generate_image', { prompt: 'x' }, { mode: 'ask', cwd: '/proj' }) === true && needs('generate_image', { prompt: 'x' }, { mode: 'auto', cwd: '/proj' }) === true && needs('generate_image', { prompt: 'x' }, { mode: 'full', cwd: '/proj' }) === false);
 }

 // --- library folder rewrite + the ~/OpenGhost -> ~/Scoria migration helper
 {
  const files = new Map([['index', { chats: [{ id: 'old1', folder: '/home/tester/OpenGhost/Chats/space1', created: 0, updated: 0, pinned: false, named: true, title: 'Old' }], folders: [] }]]);
  const store = { read: async k => files.get(k) ?? null, write: async (k, v) => { files.set(k, v); }, remove: async k => { files.delete(k); }, onChange: () => {} };
  const c = { window: {}, console, setTimeout, clearTimeout, I18n: { t: key => key }, ChatLock: { open: async () => { throw new Error('sealed'); } } };
  vm.createContext(c);
  vm.runInContext(read('src/ui/library.js'), c);
  const lib = new c.window.Library(store, () => {});
  await lib.ready;
  check('A recorded OpenGhost chats folder is rewritten to Scoria on load', lib.chat('old1')?.folder === '/home/tester/Scoria/Chats/space1', lib.chat('old1')?.folder);
 }

 {
  const { migrateDir, migrateFile } = require(path.join(root, 'desktop/migrate-dir.js'));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'scoria-migrate-'));
  const from = path.join(base, 'OpenGhost', 'Chats'), to = path.join(base, 'Scoria', 'Chats');
  fs.mkdirSync(path.join(from, 'a'), { recursive: true });
  fs.writeFileSync(path.join(from, 'a', 'f.txt'), 'a');
  fs.mkdirSync(path.join(from, 'b'), { recursive: true });
  fs.writeFileSync(path.join(from, 'b', 'f.txt'), 'old-b');
  fs.mkdirSync(path.join(to, 'b'), { recursive: true });
  fs.writeFileSync(path.join(to, 'b', 'f.txt'), 'new-b');
  migrateDir(from, to);
  check('Migration moves what is missing and keeps what is already there', fs.readFileSync(path.join(to, 'a', 'f.txt'), 'utf8') === 'a' && fs.readFileSync(path.join(to, 'b', 'f.txt'), 'utf8') === 'new-b' && !fs.existsSync(path.join(from, 'a')));
  const rulesFrom = path.join(base, 'OpenGhost', 'rules.json'), rulesTo = path.join(base, 'Scoria', 'rules.json');
  fs.writeFileSync(rulesFrom, '{}');
  migrateFile(rulesFrom, rulesTo);
  check('Migration moves a lone file', fs.existsSync(rulesTo) && !fs.existsSync(rulesFrom));
  fs.rmSync(base, { recursive: true, force: true });
 }

 console.log(`\n${count} checks passed`);
}

main().catch(error => { console.error(error); process.exit(1); });
