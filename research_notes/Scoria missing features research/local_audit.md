# Scoria — Local Codebase Audit: Present Features, Gaps, and Weaknesses

Scope/method: current tree at `/mnt/storage/Projects/Scoria` only (date-free). Every claim below was verified by grepping/reading the cited file; counts were produced by script over `src/` (174 files, ~4.6 MB) and `desktop/` (42 files, ~1.4 MB). No web sources were needed — the repo itself is the primary source. Where the template asks for `[Source](URL)`, the citation given is the equivalent local `file:line`.

## Confirmed present — do NOT re-recommend these

### Takeaway
The feature surface described in the assignment is real and implemented, not aspirational: all named providers, agent tools, browser, diagrams/widgets, chat modes, rules/hooks, economy/compaction, memory/notepad/routines/calendar/skills, MCP client, multi-model compare, and 6-locale i18n exist as working code with tests.

### Cited Findings
- Providers (11 entries in the providers registry): OpenAI/ChatGPT sign-in grouping, Anthropic, DeepSeek, OpenRouter, OpenCode Go, OpenCode, GitHub Copilot, Antigravity, Basalt, Local (Ollama/LM Studio/llama.cpp), Custom OpenAI-compatible — `src/settings/settings.js:45-55`. Dedicated main-process adapters exist per provider: `desktop/chatgpt.js`, `desktop/anthropic.js`, `desktop/openai.js`, `desktop/opencode.js` (Go/Zen usage endpoints at `desktop/opencode.js:224`), `desktop/copilot.js`, `desktop/antigravity.js`, `desktop/basalt.js`, `desktop/local.js`, `desktop/openrouter.js`. Antigravity is driven via `agy acp` (JSON-RPC over stdio, `desktop/antigravity.js:115-159`); Copilot CLI similarly (`desktop/copilot.js:142-178`).
- Agent tool surface in main process: shell/file/git/browser/web/media execution in `desktop/tools.js` (651 lines; caps `desktop/tools.js:13-17`), browser automation in `desktop/browser.js` (1491 lines), PDF study `desktop/pdf.js`, pictures `desktop/pictures.js`, proof/verification of produced docs/pages `desktop/proof.js`.
- Renderer agent layer: `src/agent/` (13 files) incl. plan islands (`plan-island.js`), plan proof (`plan-proof.js`), helpers/subagents (`src/core/helpers.js`), predictions (`predictions.js`), fact-keeper/memory extraction (`fact-keeper.js`).
- Chat modes: quick chat (`src/chat/quick-chat.js`), mini/floating chat (`src/chat/mini-chat.js`), side chat (`src/chat/side-chat.js`), split view (`src/ui/split-view.js`), multi-model compare capped at 4 models (`src/chat/multi-chat.js:8`, `MAX_MODELS = 4`), single-chat core `src/chat/chat.js`.
- Memory/notepad/routines/calendar/skills: cross-chat memory (`src/settings/memory.js`), notepad (`src/ui/notepad.js`), routines (`desktop/routines.js`, `src/settings/routines.js`, `src/settings/routine-panel.js`), calendar with ICS import/export and natural-language parsing (`src/calendar/calendar.js`, `calendar-ics.js`, `calendar-words.js`, `desktop/calendar.js`), skills in Agent Skills format with hub install (`desktop/skills.js`, `src/settings/skills.js`, `src/settings/skill-picker.js`).
- MCP client: stdio/HTTP/SSE multi-transport on `@modelcontextprotocol/sdk` (`desktop/mcp.js`, 601 lines; settings UI `src/settings/settings-mcp.js`), exposes tools/resources/prompts (`desktop/mcp.js:447-464`).
- Diagram/widget engine: `src/blocks/` (18 files: `diagram.js`, `diagram-books.js`, `diagram-stage.js`, `diagram-editors.js`, `blocks.js`, `markdown.js`, etc.) — confirms README's "43+ drawing/chart types" claim area (`README.md:45`).
- Rules/hooks: `src/settings/rules.js` + `desktop/rules.js` (rule engine with matcher/regex validation at `src/settings/rules.js:386-388`, hook log `desktop/rules.js:208-222`).
- Economy/compaction: `src/ui/economy.js`, `economy-button.js`, `economy-arc.js`; compaction logic in `src/chat/chat.js` (retained-turns summaries, `chat.js:2671`).
- Built-in browser: `src/ui/browser-panel.js`, `src/ui/browser-live-card.js`, `desktop/browser.js` with agent cursor/tooling and peek/live cards.
- Custom in-app updater (not electron-updater): GitHub Releases polling, SHA-256 verification, background download, deferred-until-idle install — `desktop/update.js:3-15`, `desktop/update.js:81-102`; UI pill `src/ui/update-pill.js`; covered by `tests/update.cjs`.
- Security posture is deliberate: `contextIsolation: true`, `sandbox: true` (`desktop/main.js:174-175`), strict CSP `default-src 'none'` (`index.html:7`, `quick-photo.html:5`), encrypted key storage (`desktop/keys.js`), per-chat password encryption (PBKDF2/AES-GCM per `tests/README.md`).
- Accessibility basics are strong, not absent: `prefers-reduced-motion` respected in ~83 JS modules plus CSS media queries in 10 stylesheets (e.g. `src/styles/overlays.css` ×18); `:focus-visible` styles ×180 across CSS; `aria-label` ×244, `role=` ×86 (dialog/switch/radio/tablist/listbox/menu present, e.g. `index.html:122-124`).
- Test suite is large: 77 `tests/*.cjs` files; `npm test` chains 47 of them; 23 more have dedicated `test:*-ui` Electron scripts (`package.json:12-35`).

### Inferences
- Most "missing feature" suggestions against the assignment's context list would be duplicates; the real gaps are in polish areas: CI gating, packaging/signing, i18n completeness for Scoria-added strings, live-region a11y for chat content, and a handful of silent-failure paths (detailed below).

### Gaps
- Not verified at runtime (no app launch): e.g. whether Antigravity/Copilot CLI subprocess flows complete end-to-end against real CLIs. Code presence only was confirmed.

## Q1: TODO/FIXME/stubs/"later" items in src/ and desktop/

### Takeaway
There are effectively zero code TODOs. A precise word-boundary search for `TODO|FIXME|XXX|HACK|not yet implemented|coming soon|unimplemented` across `src/` + `desktop/` returns only false positives (Portuguese "todo" = "every/all" in `src/calendar/calendar-words.js:127-148` and i18n strings, iCalendar `VTODO` in `src/calendar/calendar-ics.js:101,157`). The codebase is unusually clean of stubs — gaps must be found by capability analysis, not marker comments.

### Cited Findings
- Zero genuine `TODO/FIXME/XXX/HACK` markers in `src/` or `desktop/` (script search, word-boundary, all `.js`).
- No "coming soon"/"not implemented" stubs. The only "not yet" comment hits are ordinary prose: `src/ui/browser-panel.js:105`, `src/ui/browser-panel.js:908`, `src/ui/welcome-tour.js:149`, `desktop/skills.js:325`, `desktop/lang-veil.js:49`.
- Real capability limits that function as de-facto "not yet" items (verified in code):
  - Calendar recurrence: RRULE parts `BYWEEKNO`/`BYSECOND` mark the rule unsupported and it is dropped entirely — `src/calendar/calendar-core.js:277-279` (`rule.unsupported = true; … return null`). No user-facing warning path was found at that site.
  - Browser file uploads: directory uploads explicitly unsupported, individual files only — `desktop/browser.js:569`, `desktop/browser.js:1234`.
  - Media/codec support is decoder-bound: "its format or codec is not supported by the built-in decoder (mp4, webm, mov and mkv with H.264, VP8, VP9 or AV1 work)" — `desktop/media.js:17`.
  - Chat (plain) mode restricts tools: only `web_search`/`fetch_url` allowed, everything else returns "Error: that tool is not available in Chat mode." — `src/chat/chat.js:2109`, `src/chat/chat-multi.js:879,895` (by-design mode restriction, listed so it is not mistaken for a bug).
  - Helpers unavailable outside agent mode: `src/core/helpers.js:146`.
  - Updater platform limits are documented in code: macOS app is unsigned and cannot self-replace (DMG opened for manual drag, then quit); Linux has no installer, only the release page is opened — `desktop/update.js:10-12` (see Q5).

### Inferences
- Absence of TODOs suggests upstream OpenGhost discipline carried over; a roadmap must be derived from capability edges (above) and the other sections, not comment archaeology.

### Gaps
- Git history was not mined for reverted/abandoned work; `git log` may contain "later" intentions not present in the tree.

## Q2: Tests not in the npm test chain; coverage/CI gaps

### Takeaway
30 of 77 test files are outside `npm test`: 23 run only via individual `test:*-ui` Electron scripts, and 7 are orphaned entirely (no script references them). Combined with all-manual GitHub workflows (Q5), regressions in the Electron UI layer can land unnoticed unless a human remembers to run the right script.

### Cited Findings
- `tests/*.cjs` total = 77; in `npm test` chain = 47; only in `test:*-ui` scripts = 23 (`agent-end-button-ui`, `app-controls-ui`, `approval-permissions-ui`, `auto-resume-transient-ui`, `browser-file-transfer-ui`, `browser-peek-tabs-ui`, `chat-effort-ui`, `compact-model-recovery-ui`, `composer-photo-preview-ui`, `message-dates-ui`, `model-fast-ui`, `native-visuals-ui`, `openai-effort-errors-ui`, `post152-*-ui` ×4, `sidebar-scrollbar-ui`, `split-interactions-ui`, `split-isolation-ui`, `split-sidebar-scroll-ui`, `split-view`) — `package.json:12-35`.
- Orphaned (referenced by no npm script at all): `tests/basalt-theme.cjs` (Electron, Basalt theme), `tests/calendar-ics-check.cjs`, `tests/calendar-words-check.cjs` (pure-Node calendar parsers), `tests/lock-card-motion.cjs` (Electron), `tests/mcp-ui.cjs` (Electron MCP UI), `tests/plan-island-motion.cjs` (Electron), `tests/release-site.cjs` (site release selector, `site/index.html`).
- `npm run check` (`package.json:11`) = syntax-check all JS + eslint with `--quiet`; eslint config ignores `tests/**` entirely (`eslint.config.mjs` ignores list) — test code itself is never linted.
- All GitHub workflows are `workflow_dispatch` only — no `push`/`pull_request` trigger exists in any of `.github/workflows/build.yml`, `local-check.yml`, `release-check.yml`, `thinking-probe.yml` (verified per-file). The build workflow does run `npm run check && npm test` when manually dispatched (`build.yml` windows/linux jobs) — but nothing runs automatically on commit.
- No coverage tooling: no `nyc`/`c8`/coverage script or config anywhere in `package.json` scripts; `scripts/check.mjs` verifies syntax + asset-reference integrity + orphan files in `src/` only.
- Node version guidance conflicts: `README.md:61` says Node 22+, `tests/README.md:3` says Node 24+ — a contributor following the README may run tests on an unsupported runtime.
- The orphaned pure-Node suites (`calendar-ics-check`, `calendar-words-check`) are cheap and deterministic; their exclusion looks accidental rather than deliberate (unlike the Electron `*-ui` suites, which plausibly are excluded from default `npm test` because they need a display/Electron binary — see `tests/README.md` descriptions of `test:approvals-ui` etc.).

### Inferences
- Highest-value test fix: wire the 7 orphans into scripts (the 3 pure-Node ones straight into `npm test`), and add a `push`/`pull_request` CI job running at least `npm run check && npm test`. The 23 Electron UI suites could run headlessly in CI under xvfb (the build workflow already smoke-tests the packaged Linux app under xvfb, `.github/workflows/build.yml` linux job), so "needs a display" is not a hard blocker.

### Gaps
- Could not determine from the tree whether orphans are intentionally parked WIP or simply forgotten; their headers read like finished suites (e.g. `tests/calendar-words-check.cjs` header describes a complete scenario).

## Q3: Performance weak spots visible in code

### Takeaway
No egregious unbounded loops were found — file reads, lists, attachments, and fetches are mostly capped. The real costs are: whole-file buffering before slicing, a few sequential await-chains that could parallelize, and constant-interval polling (one at 500 ms). Tool-call execution is deliberately serial.

### Cited Findings
- Polling intervals (all `setInterval` sites in `src/`+`desktop/`): Basalt telemetry metrics every **500 ms** while the Basalt provider page is active — `src/settings/settings.js:1181` (cleared on view change via `syncTelemetryPolling`, `settings.js:1176-1183`; risk is IPC+HTTP churn, bounded to that page).
- Helper island repaint every 1000 ms while open — `src/agent/helper-island.js:286` (has `clearInterval`, ×2).
- 20–30 s tickers: routines scheduler `TICK = 20000` (`desktop/routines.js:20,137`); chat-list clock 30 s (`src/chat/chat-list.js:22,196`, no `clearInterval` — singleton for app lifetime, minor); calendar renderer minute clock 30 s (`src/calendar/calendar.js:151`, no clear); routine-panel list repaint 30 s while open (`src/settings/routine-panel.js:645`, no clear); settings-usage refresh 60 s (`src/settings/settings-usage.js:16,166`, cleared); usage-peek 60 s (`src/ui/usage-peek.js:30,182`, cleared); calendar feeds every 30 min (`desktop/calendar.js:27,245`, has clear). Updater checks 30 s after start then every 3 h (`desktop/update.js:29`) — reasonable.
- Whole-file buffering before slicing: `read_file` reads the entire file (cap 20 MB, `desktop/tools.js:15`) then returns ≤2000 lines/200 000 chars — `desktop/tools.js:260-281`. Acceptable cap, but a 20 MB read to return 200 KB is wasteful; streaming/offset reads would avoid it.
- `edit_file`/`write_file` existing-file read has no size cap before `readFile` — `desktop/tools.js:289` (writeFile reads old file whole) and `desktop/tools.js:307` (editFile reads whole buffer; only a binary check follows). A huge/binary-adjacent file edit could spike memory. (Contrast `read_file`'s `READ.max` at `tools.js:260`.)
- `desktop/proof.js` verification reads whole documents into memory (`proof.js:120-134`, gated by `LIMIT.bytes` at `proof.js:13`) and walks directory trees sequentially with per-entry awaits (`proof.js:171-172`); screenshot verification loops sizes × light/dark sequentially (`proof.js:248-249`).
- Sequential await-in-loop sites (heuristic count 58 across src+desktop; most are inherently serial — tool calls `src/chat/chat.js:1482`, `src/core/helpers.js:242`, multi-model lanes `src/chat/chat-multi.js:564`). Potentially parallelizable: calendar feed refresh one-by-one (`desktop/calendar.js:189`), browser frame walks via sequential CDP (`desktop/browser.js:792,919,929`), picture folder copy/read (`desktop/pictures.js:93-94,108`), MDN/web-search probe loops (`src/agent/agent-tools.js:877`). These are latency, not correctness, issues.
- `skills.read()` re-scans the entire skill library (`list(cwd, chats)`) to find one skill, then walks its files — `desktop/skills.js:157-165` (list itself uses `Promise.all`, `skills.js:130`, so the scan is parallel but still O(library) per read; library folders are capped at `LIMIT.listed = 80` entries, `skills.js:24`).
- Bounded-by-design counters worth noting as present: attachments ≤20 items (`src/chat/attachments.js:4`), markdown depth ≤24 (`src/blocks/markdown.js:7`), fetch ≤5 MB (`desktop/tools.js:16`), calendar feed ≤8 MB (`desktop/calendar.js:27`), Basalt logs ≤40 lines (`desktop/basalt.js:12,367`), skill body ≤200 KB / install ≤40 MB (`desktop/skills.js:24`).

### Inferences
- Perf work should target: (1) Basalt 500 ms telemetry (raise interval or push-based updates), (2) size-capping `edit_file`/`write_file` reads like `read_file` does, (3) parallelizing feed refresh + browser frame probing. The 20–60 s tickers are proportionate for a desktop agent and not worth churn.

### Gaps
- No profiling was performed; "weak spot" = code-visible cost patterns only. Main-thread jank (e.g. markdown/diagram re-render on stream tokens) was not measured — streaming render paths (`src/chat/stream-view.js`) throttle via animation frames in places, but this audit did not benchmark long-chat scroll/render.

## Q4: Error handling, accessibility, i18n completeness

### Takeaway
Error handling is defensive to a fault in places (140 silent `catch {}` of 706 total catches; only 12 `console.*` calls in src+desktop), a11y is strong on motion/focus/keyboard but thin on live announcements for chat content, and i18n has a concrete, quantified hole: every non-English locale is missing ~100 keys — almost exactly the Scoria-added Basalt/economy strings — silently falling back to English.

### Cited Findings
- Silent catches: 140 `catch {}` (empty) out of 706 catches in `src/`+`desktop/`; `console.error` ×5, `console.warn` ×2, `console.log` ×5 total. Most empty catches guard `localStorage` (e.g. `src/core/theme.js:22,109`) — defensible — but some swallow operational errors: MCP capability listing failures become empty tool/resource/prompt lists with no error recorded (`desktop/mcp.js:454-461`: `catch { rt.tools = []; }` etc., then `emitChanged()` — the settings UI shows a server error only if `server.error` was set on connect, `src/settings/settings-mcp.js:329`); Antigravity/Copilot JSON-RPC handler exceptions swallowed (`desktop/antigravity.js:148`, `desktop/copilot.js:166`); `desktop/mcp.js:526-528` config-file read/parse failures silently `continue`.
- Positive counterweights: provider errors are surfaced with structured codes (`src/settings/providers.js:57` transient-code set; `desktop/openai.js:151-153` deliberately refuses silent effort downgrades — covered by `tests/openai-effort-errors.cjs`); MCP import/editor errors display in settings (`settings-mcp.js:161,184,220,231`).
- Accessibility — live regions: only **3** `aria-live` sites in the whole app: appearance hints (`src/settings/settings-appearance.js:214,308`) and the agent "deed" status drum (`src/agent/agent-line.js:106`). The chat thread itself has no `role="log"`/`aria-live` (0 hits; thread markup at `index.html:54-56` is plain divs), so streamed assistant answers, tool results, approvals, and routine/calendar notifications are not announced to screen readers. Approval cards (`src/agent/approval-card.js`) have no live region.
- Accessibility — present and strong (do not re-recommend): `prefers-reduced-motion` honored per-module (~83 JS sites + CSS in 10 stylesheets), `:focus-visible` ×180, `aria-label` ×244, semantic roles ×86, keyboard handlers ×78 `keydown`, `aria-keyshortcuts` on search (`index.html:32`), roving-tabindex settings tabs (`index.html:122-160`), `role="slider"` effort control with `tabindex="0"` (`index.html:97`). `tabindex` appears only ×11 because most interactive elements are native `<button>`s — correct practice, not a gap.
- i18n completeness (counted keys per locale file): EN 1724 keys (`src/i18n/i18n.js`); RU 1647, IT 1622, FR 1624, PT 1628, ZH 1628. Missing vs EN: RU 105, IT 104, FR 102, PT 98, ZH 98 keys. The missing set is dominated by Scoria-added strings: all `settings.basalt.*` (address/config/context/dir/launch/logs/models/…), plus `economy.breakdown`, `economy.breakdown.plain`, `economy.compactNow`, `approve.always.mcp`, and calendar-feed plural forms (`cal.feeds.copied.one/other`, `cal.feeds.read.one/other`). Extra keys in RU are legitimate plural forms (`*.few`/`*.many`).
- Fallback behavior is graceful but silent: `t()` falls back to English (`src/i18n/i18n.js:1759-1762`, documented at `i18n.js:1735` "A word a language lacks is said in English"), so non-English users see mixed-language Basalt settings and economy UI with no indication. `tests/language.cjs` tests language *selection* only — it never checks key completeness (no `basalt`/`economy.breakdown` references in the test).
- Main-process strings (`desktop/lang.js`, 75 lines, 6 locales × ~18 tray/menu/calendar keys) are complete across locales — the gap is renderer-only.

### Inferences
- Concrete, cheap wins: (1) translate the ~100 missing keys per locale (mostly one feature's strings — Basalt settings) and add a completeness assertion to `tests/language.cjs`; (2) add `role="log"`/polite live region for the thread (or at least for turn completion + approval requests); (3) record MCP capability-refresh failures into `server.error` so the existing settings error line (`settings-mcp.js:329`) can show them.

### Gaps
- Screen-reader behavior was assessed from markup only, not with a real AT pass; focus-trap behavior inside dialogs (`<dialog>` element at `index.html:119` helps) was not exercised.
- Whether the ~100 untranslated keys are *all* user-visible was not fully traced (some may be dead keys); the `settings.basalt.*` subset certainly is (settings page at `src/settings/settings.js`).

## Q5: Packaging/release gaps (signing, notarization, auto-update)

### Takeaway
Releases are fully manual and unsigned: no CI triggers except manual dispatch, no macOS build target at all despite README promising `dist:mac`/DMG, Windows builds explicitly disable identity discovery, and there is no notarization/electron-updater/publish config. The custom updater works, but on macOS/Linux it can only point the user at a download.

### Cited Findings
- Build config has **no `mac` or `dmg` target**: `package.json:48-97` build keys are `appId, productName, icon, directories, files, asar, win, nsis, linux, deb` only. Scripts offer `dist` (win nsis), `dist:linux`, `dist:deb`, `dist:appimage` (`package.json:38-41`) — **no `dist:mac` script exists**, yet the updater expects a `-mac.dmg` asset (`desktop/update.js:30`, `FILES.darwin`) and `README.md:74` documents `npm run dist:mac` producing `dist/OpenGhost-<version>-mac.dmg`. README also names Windows artifact `OpenGhost-<version>-Setup.exe` (`README.md:73`) while config produces `Scoria-${version}-Setup.exe` (`package.json:78`). README drift is confirmed, two ways.
- Signing disabled: Windows job sets `CSC_IDENTITY_AUTO_DISCOVERY: false` (`.github/workflows/build.yml` windows job) — the only `CSC_` reference in the repo. Zero hits for `notar`, `hardenedRuntime`, `entitlements`, `APPLE_ID`, certificate config anywhere in `src/`, `desktop/`, `package.json`, `.github/`. `desktop/update.js:10-11` states plainly: "the app is not signed by a developer Apple knows, and such an app has no way to replace itself".
- No electron-builder publish config: every dist script passes `--publish never` (`package.json:38-41`); zero hits for `electron-updater`/`autoUpdater`/`checkForUpdates`. Updates use the bespoke GitHub-Releases poller (`desktop/update.js:3-15,22-31`): checks 30 s after start then every 3 h, downloads in background, verifies SHA-256 against the release digest (`update.js:52-53,136`), installs deferred while an agent works (`update.js:13`). Limitations by platform (`update.js:10-12`): Windows = runs NSIS installer then quits; macOS = opens DMG for manual drag-to-Applications; Linux = merely opens the release page (no in-app install). Files regex expects `-Setup.exe` / `-mac.dmg` / `-linux.tar.gz` (`update.js:30`).
- All four workflows are manual-only (`workflow_dispatch`): `build.yml` (Linux AppImage+deb, Windows exe; runs check+test, package verification, xvfb smoke test — good when run), `local-check.yml` (real Ollama), `release-check.yml` (real llama.cpp/Ollama against packaged app), `thinking-probe.yml` (probe only). No push/PR/tag automation, no release-publishing workflow was found in `.github/workflows/` (release creation itself appears to be a manual GitHub-release act; the updater consumes `giveen/Scoria` releases, `desktop/update.js:22`).
- Packaging hygiene that *is* present: `asar: true`, explicit `files` allowlist (`package.json:55-65`), artifact verification script in CI (`.github/checks/verify-package.js`), packaged-app smoke test (`.github/checks/release-smoke.js`).

### Inferences
- Priority order for release maturity: (1) fix README vs reality (either add a mac build target+job or stop claiming macOS DMG; correct artifact names), (2) add push/PR CI running check+test (Q2), (3) code-sign Windows and notarize macOS (even a single maintainer identity removes SmartScreen/Gatekeeper friction and enables true mac auto-update), (4) consider electron-builder `publish` feed or keep custom updater but document Linux manual step. Until signing exists, macOS users hit the documented drag-to-install path every update.

### Gaps
- Whether releases are cut from maintainer machines outside CI could not be determined from the tree; `.github/checks/*` show manual-workflow intent, but local signing (outside repo) cannot be ruled out — the in-repo evidence (`CSC_IDENTITY_AUTO_DISCOVERY: false`, unsigned-mac comment) points to unsigned.
- `site/` (marketing site with release selector, tested by orphaned `tests/release-site.cjs`) deployment/hosting pipeline is outside `.github/workflows` visibility.

## Cross-cutting summary for the report writer

- Real, verified gaps (ranked): (1) ~100 missing i18n keys per non-EN locale, concentrated in Scoria's own Basalt/economy strings, silent EN fallback; (2) no automatic CI — all workflows manual, 23 Electron UI suites + 7 orphaned suites outside `npm test`; (3) packaging: no macOS target/signing/notarization despite README claims, unsigned Windows, manual-only releases, README artifact/script drift (`dist:mac`, `OpenGhost-*` names); (4) chat content not in a live region for screen readers (3 `aria-live` sites total); (5) silent-swallow error paths in MCP capability refresh and CLI RPC handlers; (6) calendar RRULE `BYWEEKNO`/`BYSECOND` rules silently dropped; (7) minor perf: 500 ms Basalt telemetry poll, uncapped whole-file reads in `edit_file`/`write_file`, sequential feed/frame loops.
- Confirmed-present (avoid duplicates): 11 providers incl. Basalt + Antigravity-via-`agy acp`, full agent tool/browser/media stack, diagram/widget engine, quick/mini/side/split/multi-model (≤4) chats, rules/hooks, economy/compaction, memory/notepad/routines/calendar/skills, MCP client (3 transports), custom SHA-verified updater, sandbox+contextIsolation+CSP, encrypted secrets, per-chat password encryption, reduced-motion/focus-visible/keyboard a11y baseline, 47-suite default test chain + syntax/asset checker.
- Non-gaps explicitly checked: TODO/FIXME comments (none), stubbed features (none found; capability limits in Q1 are documented/intentional), unbounded reads (mostly capped; exceptions in Q3), electron-updater absence (deliberate custom updater exists).
