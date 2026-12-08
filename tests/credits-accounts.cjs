'use strict';
// Cloud accounts telling what is left: OpenAI's credit grants (with the costs read as fallback),
// Anthropic's costs report (admin keys only), Copilot's premium allowance (with a pasted GitHub
// token), Antigravity's `agy usage` rows, OpenCode Go's usage read normalized — plus the rate-limit
// headers OpenAI-compatible streams carry and Usage keeping the last of them. All fetches stubbed.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { PassThrough } = require('node:stream');
const root = path.join(__dirname, '..');
const OpenAI = require(path.join(root, 'desktop/openai.js'));
const Anthropic = require(path.join(root, 'desktop/anthropic.js'));
const Copilot = require(path.join(root, 'desktop/copilot.js'));
const Antigravity = require(path.join(root, 'desktop/antigravity.js'));
const OpenCode = require(path.join(root, 'desktop/opencode.js'));
const results = [];
const check = (name, ok, detail = '') => { assert.ok(ok, `${name}${detail ? ` — ${detail}` : ''}`); results.push(name); console.log(`ok  ${name}`); };
const jsonRes = (body, ok = true, hdrs = {}) => ({ ok, status: ok ? 200 : 403, json: async () => body, headers: { get: name => hdrs[name.toLowerCase()] ?? null } });

(async () => {
 // OpenAI: grants first, costs as fallback, silence where neither answers.
 const grantsFetch = async url => url.includes('credit_grants') ? jsonRes({ total_available: 7.5, total_granted: 10, total_used: 2.5 }) : jsonRes({}, false);
 const grants = await OpenAI.account({ key: 'sk-x' }, { apiUrl: 'https://api.test/v1', fetchImpl: grantsFetch });
 check('OpenAI grants tell what is left of what was granted', grants?.available === 7.5 && grants?.granted === 10 && grants?.used === 2.5, JSON.stringify(grants));
 const costsFetch = async url => url.includes('credit_grants') ? jsonRes({}, false) : jsonRes({ data: [{ amount: { value: 1.25 } }, { amount: { value: 2.75 } }] });
 const costs = await OpenAI.account({ key: 'sk-x' }, { apiUrl: 'https://api.test/v1', fetchImpl: costsFetch });
 check('OpenAI costs fall back to thirty days of spend', costs?.spent30 === 4, JSON.stringify(costs));
 const none = await OpenAI.account({ key: 'sk-x' }, { apiUrl: 'https://api.test/v1', fetchImpl: async () => jsonRes({}, false) });
 check('OpenAI says nothing where neither read answers', none === null);
 check('OpenAI without a key asks nothing', await OpenAI.account({}, { fetchImpl: async () => { throw new Error('called'); } }) === null);

 // Rate-limit headers.
 const hdrs = { get: name => ({ 'x-ratelimit-limit-requests': '500', 'x-ratelimit-remaining-requests': '499', 'x-ratelimit-reset-requests': '1m59s', 'x-ratelimit-limit-tokens': '30000', 'x-ratelimit-remaining-tokens': '29940', 'x-ratelimit-reset-tokens': '2h31m9s' })[name] ?? null };
 const rates = OpenAI.rateLimitsOf(hdrs);
 check('Rate-limit headers read as left, limit and a reset in seconds', rates?.requests.left === 499 && rates?.requests.limit === 500 && rates?.requests.resetAfterSec === 119 && rates?.tokens.resetAfterSec === 2 * 3600 + 31 * 60 + 9, JSON.stringify(rates));
 check('No rate-limit headers, no rate limits', OpenAI.rateLimitsOf({ get: () => null }) === null);

 // Anthropic: the costs report sums its rows; a refused key says nothing.
 const anthroFetch = async () => jsonRes({ data: [{ results: [{ cost_usd: 1.2 }, { cost_usd: 2.3 }] }, { results: [{ cost_usd: 0.5 }] }] });
 const spent = await Anthropic.account({ key: 'sk-ant' }, { baseURL: 'https://api.test', fetchImpl: anthroFetch });
 check('Anthropic costs report sums to thirty days of spend', Math.abs(spent?.spent30 - 4) < 1e-9, JSON.stringify(spent));
 const refused = await Anthropic.account({ key: 'sk-ant' }, { baseURL: 'https://api.test', fetchImpl: async () => jsonRes({}, false) });
 check('Anthropic refuses a non-admin key quietly', refused === null);

 // Copilot: exchange then quota; no pasted token, no call.
 const copilotFetch = async url => url.includes('/v2/token')
  ? jsonRes({ token: 'copilot-tok' })
  : jsonRes({ quota_snapshots: { premium_interactions: { entitlement: 300, remaining: 250, used: 50 } } });
 const premium = await Copilot.account({ key: 'gh-toKEN' }, { fetchImpl: copilotFetch });
 check('Copilot premium allowance reads used, total and left', premium?.premium.used === 50 && premium?.premium.total === 300 && premium?.premium.remaining === 250, JSON.stringify(premium));
 check('Copilot without a pasted token asks nothing', await Copilot.account({ key: '' }, { fetchImpl: async () => { throw new Error('called'); } }) === null);

 // Antigravity: `agy usage` rows parse, untouched windows (epoch reset) drop out.
 const sample = 'Gemini Models\tWeekly Limit Remaining\t3%\t2026-12-13T20:48:34Z\nGemini Models\tFive Hour Limit Remaining\t94%\t2026-12-09T03:49:37Z\nClaude and GPT models\tFive Hour Limit Remaining\t100%\t1970-01-01T00:00:00Z\nnot a usage row\n';
 const parsed = Antigravity.parseUsage(sample);
 check('agy usage rows parse to remaining share and reset, epoch rows dropped', parsed.length === 2 && parsed[0].remaining === 3 && parsed[0].name === 'Gemini Models' && parsed[0].resets === Date.parse('2026-12-13T20:48:34Z'), JSON.stringify(parsed));
 const fakeSpawn = () => {
  const child = new EventEmitter();
  child.stdout = new PassThrough();
  child.kill = () => {};
  process.nextTick(() => { child.stdout.write(sample); child.stdout.end(); child.emit('exit', 0, null); });
  return child;
 };
 const agyAcct = await Antigravity.account({}, { findCli: () => '/fake/agy', spawn: fakeSpawn });
 check('Antigravity account runs agy usage and parses it', agyAcct?.limits?.length === 2 && agyAcct.limits[1].remaining === 94, JSON.stringify(agyAcct));

 // OpenCode Go: the usage read normalized to the numbers it happens to carry.
 const norm = OpenCode.normalizeUsage({ plan: 'go', data: { used: '12', quota: 100, remaining: 88 } });
 check('OpenCode usage normalizes plan and the numbers it carries', norm?.plan === 'go' && norm.used === 12 && norm.limit === 100 && norm.remaining === 88, JSON.stringify(norm));
 check('OpenCode usage with nothing recognizable says nothing', OpenCode.normalizeUsage({ hello: 'world' }) === null && OpenCode.normalizeUsage(null) === null);

 // Usage keeps the last rate limits per provider in the counted store.
 const saved = {};
 const store = { read: async () => saved.usage || null, write: async (k, v) => { saved[k] = v; }, onChange: () => {} };
 const uCtx = { window: { ChatStore: store }, console, setTimeout, clearTimeout };
 uCtx.window.window = uCtx.window;
 vm.createContext(uCtx);
 vm.runInContext(fs.readFileSync(path.join(root, 'src/ui/usage.js'), 'utf8'), uCtx);
 const Usage = uCtx.window.Usage;
 await Usage.ready;
 Usage.rates('openai', { tokens: { left: 29940, limit: 30000, resetAfterSec: 9069 }, requests: { left: 499, limit: 500 } });
 await new Promise(r => setTimeout(r, 20));
 const kept = Usage.rateOf('openai');
 check('Usage keeps the last rate limits per provider', kept?.tokens.left === 29940 && kept?.tokens.limit === 30000 && kept.requests.resetAfterSec === 0 && kept.tokens.at > 0, JSON.stringify(kept));
 await new Promise(r => setTimeout(r, 900));
 check('Rate limits persist in the counted store', !!saved.usage?.rates?.openai?.tokens, JSON.stringify(Object.keys(saved.usage || {})));

 console.log(`\n${results.length} checks passed`);
})().catch(error => { console.error(error); process.exit(1); });
