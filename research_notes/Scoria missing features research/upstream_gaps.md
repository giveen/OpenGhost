# Upstream OpenGhost vs Scoria gaps

## Commits Scoria is behind upstream main

### Takeaway
Scoria is behind upstream by exactly 2 commits, both dated 2026-12-08 and both Ukrainian/website work; there is nothing newer. Scoria is simultaneously 53 commits ahead of the shared base (`diverged`, ahead_by/before semantics below), so Ukrainian is the only upstream-only code not yet in Scoria.

### Cited Findings
- GitHub compare `giveen:main...ANDRETRIPOL:main` returns `status: diverged`, `ahead_by: 2` (upstream ahead of Scoria), `behind_by: 53` (Scoria ahead of upstream), `total_commits: 2` — [GitHub compare API](https://api.github.com/repos/ANDRETRIPOL/OpenGhost/compare/giveen:main...ANDRETRIPOL:main); reverse compare returns `{ahead_by:53, behind_by:2}` — [reverse compare API](https://api.github.com/repos/ANDRETRIPOL/OpenGhost/compare/ANDRETRIPOL:main...giveen:main)
- Commit `541c7e9` (2026-12-08T19:54:58Z, Andrew) "Add Ukrainian to the app": full `i18n-uk.js` (1663 added lines, 1658 strings per message), locale registration in `desktop/lang.js`/`i18n.js`, touches widgets/calendar-words/markdown/notepad/diagram plus tests (`calendar-words-check`, `language`, `browser-live-card`, `chat-multi-model`, `copilot`, `opencode`) — [commit 541c7e9](https://github.com/ANDRETRIPOL/OpenGhost/commit/541c7e965e586c039f1a856ef13b72cc0794d6f1)
- Commit `1c74cb0` (2026-12-08T20:31:26Z, Andrew) "Website: Ukrainian, a new intro, a fresh demo per visit": rewrites `site/demo/demo-scenarios.js` (+942/−135), `site/demo/demo.js`, `site/index.html`, adds `site/demo/photos/rtx5090.jpg`; intro plays an RTX 5090 photo-note scenario and every visit reseeds the demo workspace — [commit 1c74cb0](https://github.com/ANDRETRIPOL/OpenGhost/commit/1c74cb0b305afb27bc652bde354c2699149a0f23)
- Scoria has no Ukrainian: `grep uk-UA/i18n-uk/Ukrainian` over Scoria source (excluding node_modules) returns nothing; Scoria locales present are `src/i18n/i18n-{fr,it,pt,ru,zh}.js` plus base `i18n.js` — local files `/mnt/storage/Projects/Scoria/src/i18n/` (directory listing)
- Scoria HEAD is `36c27db` (2026-12-08) "feat: device-language replies, chat width + transparency, Antigravity ACP provider, Scoria rebrand", which does not include the Ukrainian commits — local `git log`

### Inferences
- The only concrete "upstream has it, Scoria lacks it" code gap on main today is Ukrainian localization (app + site demo). Porting commit `541c7e9` is mechanical: add `i18n-uk.js`, register locale, adapt the ~20 one-line i18n touch points Scoria may have diverged on.
- The website commit is lower priority for Scoria, which already diverged its site (pastel redesign, own CI changes in its history) — adopting it means cherry-picking the demo reseeding/intro idea, not the files wholesale.

### Gaps
- None for the compare itself; whether Scoria's unpushed/local state matches `giveen:main` on GitHub was not separately verified beyond the compare API result, which is authoritative for the pushed branch.

## Upstream issues: new/resolved since Dec 2026 and status vs Scoria

### Takeaway
No new upstream issues beyond #42; the newest item (#42, OpenCode Zen/Go) was closed 2026-11-17 and Scoria already ships built-in Zen/Go. Of the older open issues, Scoria has already addressed #38 (Antigravity, via ACP — ahead of upstream), #41 (Chinese), #37, #36, #31, #30, #14 in its 53 ahead-commits, while #15 (remote access) and #40 (OCLP GPU) are unmet in *both* repos.

### Cited Findings
- Full upstream issue list (state all) tops out at #42 "Feature Request: Built-in OpenCode Zen + Go providers" (created 2026-11-02, **closed** 2026-11-17); next newest is open #41 "Chinese (zh-CN) UI language" (2026-11-02) — [issue list](https://github.com/ANDRETRIPOL/OpenGhost/issues)
- #42 closure thread: owner first declined (free models 403 for non-OpenCode clients; Go abuse risk), then reversed: "I released OpenGhost 1.5.9 today, and it adds built-in support for OpenCode Zen and OpenCode Go" — [issue #42](https://github.com/ANDRETRIPOL/OpenGhost/issues/42)
- Scoria already has built-in Zen/Go: `desktop/opencode.js:3-6` handles both OpenCode Go (`/inference/go/...`, requires `x-opencode-session`) and OpenCode API, and `src/settings/settings.js:5,49` registers `opencode-go`/`opencode` providers — `/mnt/storage/Projects/Scoria/desktop/opencode.js:3`, `/mnt/storage/Projects/Scoria/src/settings/settings.js:5`
- #41 Chinese: Scoria ships `src/i18n/i18n-zh.js` whose header reads "Simplified Chinese (简体中文) translation for Scoria" — `/mnt/storage/Projects/Scoria/src/i18n/i18n-zh.js:4`; upstream's Ukrainian commit message also lists ZH as already present upstream ("next to EN, RU, IT, FR, PT and ZH") — [commit 541c7e9](https://github.com/ANDRETRIPOL/OpenGhost/commit/541c7e965e586c039f1a856ef13b72cc0794d6f1). Classification: **both have it** (upstream issue still open only because it was never closed).
- #38 Antigravity (open upstream, by giveen): Scoria has built it — `desktop/antigravity.js:3-8` implements Google Antigravity via the official `agy acp` CLI over ACP/JSON-RPC stdio, deliberately avoiding raw OAuth-token API use; provider registered at `src/settings/settings.js:5,7` (`antigravity` in ORDER) — `/mnt/storage/Projects/Scoria/desktop/antigravity.js:3`. Upstream's only response on #38 is the owner's generic "new providers will be added… when" comment — [issue #38](https://github.com/ANDRETRIPOL/OpenGhost/issues/38). Classification: **Scoria ahead of upstream**.
- #15 remote access (open upstream): owner replied it is "a large piece (authentication, a client, streaming the browser panel and approvals safely), and it is not on the near roadmap", left open — [issue #15](https://github.com/ANDRETRIPOL/OpenGhost/issues/15). Scoria source has no remote-access/tunnel code (`grep remote access/tunnel` over `desktop/,src/` returns nothing). Classification: **neither has it**.
- #40 OCLP GPU (open upstream): owner declined it as an expected limitation of decade-old hardware after two optimization rounds, not an OpenGhost bug — [issue #40](https://github.com/ANDRETRIPOL/OpenGhost/issues/40). No Scoria code/issue addresses Chromium GPU disablement on OpenCore Legacy Patcher Macs. Classification: **neither has it; upstream explicitly wontfix-leaning**.
- #37 stop/cancel generation (open upstream): Scoria has a working abort path — `src/chat/chat.js:893-909` `abort(conv)` aborts the controller, cancels the in-flight tool (`AgentTools.cancel(turn.tool)` at line 900) and settles pending asks — `/mnt/storage/Projects/Scoria/src/chat/chat.js:893`. Classification: **Scoria has it**.
- #36 chat-column width (open upstream): Scoria HEAD commit `36c27db` is explicitly "chat width + transparency" and `src/core/chat-width.js` exists — `/mnt/storage/Projects/Scoria/src/core/chat-width.js`. Classification: **Scoria addressed it ahead of upstream**.
- #30 MCP support (open upstream) and #31 OpenAI-compatible endpoint (open upstream): Scoria has `desktop/mcp.js` (MCP client wiring referenced 16× in `desktop/main.js`) and a `custom` OpenAI-compatible provider (`desktop/local.js:5,264-269`, custom base address/key, default effort set) — `/mnt/storage/Projects/Scoria/desktop/mcp.js`, `/mnt/storage/Projects/Scoria/desktop/local.js:5`. Classification: **Scoria has both**.
- #14 transparency panel (open upstream): Scoria has `src/chat/transparency.js` and the HEAD commit names transparency — `/mnt/storage/Projects/Scoria/src/chat/transparency.js`. Classification: **Scoria has it**.
- #11 reuse existing ChatGPT auth (open upstream): Scoria has a `desktop/chatgpt.js` provider file, but whether it reuses an existing ChatGPT login vs its own OAuth was not verified in this pass — `/mnt/storage/Projects/Scoria/desktop/chatgpt.js` (existence only).

### Inferences
- The upstream open-issue backlog is largely stale relative to Scoria: six of the nine open issues (#30, #31, #36, #37, #38, #41, plus #14/#42-closed) are already satisfied in Scoria, several only because Scoria diverged ahead. The genuinely shared unmet needs are #15 (remote access — large, explicitly off upstream's roadmap) and #40 (OCLP GPU — declined upstream).
- #41 (zh-CN) being still-open upstream while both repos ship Chinese suggests upstream issue hygiene, not a feature gap.

### Gaps
- #11 (ChatGPT auth reuse) and the depth of #30/#31 satisfaction (exact upstream ask vs Scoria implementation) were checked by file/symbol presence only, not by reading the full issue threads against the implementation.

## kodachromez PR #16 — concurrent independent read_file calls

### Takeaway
**Absent in Scoria.** Scoria's tool loop still executes calls strictly sequentially (`for...of` + `await useTool`), with a single `turn.tool` slot — exactly the pre-PR upstream shape PR #16 replaced. All kodachromez PRs (#16, #22–#28) were *closed without merging* upstream (2026-10-03/06), so this is "upstream community proposed, nobody has it", not "upstream has it".

### Cited Findings
- PR #16 "Run independent file reads concurrently" (closed, not merged): groups adjacent approval-free `read_file` calls with `Promise.all`, preserves call order, adds `quietRead()` helper and per-turn `tools: Set` for multi-cancel — [PR #16](https://github.com/ANDRETRIPOL/OpenGhost/pull/16)
- Scoria's loop is sequential: `for (const call of calls) { … await this.useTool(conv, turn, part.view, call); … }` at `/mnt/storage/Projects/Scoria/src/chat/chat.js:1482-1492`; `grep quietRead|turn.tools` over `src/chat/` returns no matches.
- Scoria uses a single tool slot: `if (turn.tool) AgentTools.cancel(turn.tool)` (`src/chat/chat.js:900`) and `const id = turn.tool = …` (`src/chat/chat.js:2112,2221,2257`), reset in `finally` — the exact pattern PR #16's diff replaces with `turn.tools.add(id)`.
- Caveat: Scoria's loop has since gained rule/held-step logic (`heldForMessage`, `ruleAfter`, `proveStep` at lines 1484-1491) that PR #16's upstream-era patch does not account for, so the PR cannot be cherry-picked blind.

### Inferences
- Adopting #16 in Scoria requires re-implementing the grouping around the new rule hooks (decide where `ruleAfter`/`proveStep` sit relative to a concurrent batch) and converting `turn.tool` to a set at all four assignment sites plus both abort paths (lines 900, 910 lane abort).
- Benefit per PR body: faster parallel reads on slow disks / large files (e.g. PDFs); risk is bounded to approval-free adjacent reads.

### Gaps
- Scoria may run reads concurrently elsewhere (e.g. attachment loading uses `Promise.all` at `src/chat/chat.js:487,1560`, but that is conversation loading, not the agent tool loop) — no evidence of concurrent *tool* reads was found.

## kodachromez PR #24 — refuse clicks on covered browser refs

### Takeaway
**Absent in Scoria — the old warn-but-click behavior is intact.** Scoria still clicks the obstruction and appends a note, which is precisely what PR #24 (closed unmerged) set out to fix.

### Cited Findings
- PR #24 "Refuse clicks on covered browser refs" (closed, not merged): throws `element_covered` *before* dispatching mouse input, re-resolves the ref after pointer feedback to catch newly-covered/moved targets (`stale_target`), and refuses coordinate fallback when a ref was given — [PR #24](https://github.com/ANDRETRIPOL/OpenGhost/pull/24)
- Scoria today: `if (spot.covered) note = \`Note: at that spot [${args.ref}] is covered by ${spot.covered}, the click went there.\`` at `/mnt/storage/Projects/Scoria/desktop/browser.js:1295`, then unconditionally `await pointer(...)` / `await mouse(...)` (lines 1301-1303). The `covered` value is produced by hit-testing at `desktop/browser.js:369`.
- `grep element_covered|stale_target` over `desktop/browser.js` returns no matches; there is also no post-pointer re-check `__og.point` call between lines 1300-1303.

### Inferences
- This is a small, self-contained port: pre-click and post-pointer checks in the `browser_click` case only (~10 lines in browser.js), plus surfacing `error.code` in the tool error transport (`desktop/tools.js` catch, per PR diff). Scoria's `browser_type` has an analogous covered-ref click at `desktop/browser.js:1323-1327` that PR #24 did not cover — worth deciding scope.

### Gaps
- Whether Scoria's `onRef('point')` (vs upstream `__og.point`) returns identical `covered` semantics in all cases was not differentially tested.

## kodachromez PR #25 — report capped full-page screenshot coverage

### Takeaway
**Absent in Scoria.** Scoria keeps the same 4-viewport-height cap (`SHOT.tall = 4`) but, like pre-PR upstream, never tells the model the capture was truncated or what fraction of the page it saw.

### Cited Findings
- PR #25 "Report capped full-page screenshot coverage" (closed, not merged): keeps the 4-viewport cap but returns `truncated`, captured rect/dimensions, `contentHeight`, `viewportHeight`, and explains omission in model-visible text; schema description updated — [PR #25](https://github.com/ANDRETRIPOL/OpenGhost/pull/25)
- Scoria cap: `const SHOT = { max: 1280, quality: 82, tall: 4 }` (`/mnt/storage/Projects/Scoria/desktop/browser.js:18`); height computed as `Math.min(content.height, view.clientHeight * SHOT.tall)` (line 1104) with `content` from `Page.getLayoutMetrics` (line 1103) — the inputs PR #25 needs are already measured but discarded.
- Scoria's return at line 1128 is `{image, width, height, scale, origin, saved}` — no `truncated`/coverage fields; the model-visible text at line 1408 says only "Screenshot of the page from the top … WxH; scale…" with no truncation disclosure.
- Propagation seam is also pre-PR: `/mnt/storage/Projects/Scoria/src/agent/agent-tools.js:1043` forwards only `{text, images}` for `result.image`, dropping any extra fields.

### Inferences
- Port cost is low: compute `truncated = content.height > capturedHeight` in `screenshot()`, add fields to the return, extend the line-1408 text, and forward fields at agent-tools.js:1043. Scoria has diverged here (region/ref crops, `save_to` PNG export at lines 1099-1126), so truncation text must account for the crop cases PR #25 didn't have.

### Gaps
- Fractional-height edge cases PR #25 handled (retained fractional CSS heights) were not re-derived for Scoria's `Math.round` at line 1104.

## kodachromez PR #26 — bound browser_read HTML serialization before IPC

### Takeaway
**Absent in Scoria.** Scoria still transfers the *entire* `outerHTML` string across IPC and slices it to 4 MiB in the main process — the late-bound path PR #26 replaced with in-guest incremental serialization.

### Cited Findings
- PR #26 "Bound browser_read HTML serialization before IPC" (closed, not merged): adds an iterative `__og.read(max)` serializer in the guest (ancestor cursors, 4096-char `substringData` chunks, returns at most 4 Mi UTF-16 code units plus a `sourceTruncated` flag), and makes the continuation hint name `browser_read` instead of `fetch_url` — [PR #26](https://github.com/ANDRETRIPOL/OpenGhost/pull/26)
- Scoria today: `const html = await timed(guest.executeJavaScript('document.documentElement ? document.documentElement.outerHTML : ""'), …)` then `return { html: html.slice(0, READ_MAX), … }` at `/mnt/storage/Projects/Scoria/desktop/browser.js:1411-1412`, with `READ_MAX = 4 * 1024 * 1024` (line 21) — same cap value, wrong side of IPC.
- Scoria's guest bridge is `window.__og = { snapshot, typing, point, choose, reveal, quiet, has, image, imageIn, photos, box, document, field, fill, …}` at `desktop/browser.js:594` — no `read` member; `grep sourceTruncated` over Scoria returns nothing.
- Scoria's consumer is pre-PR too: `src/agent/agent-tools.js:1044` calls `page({…, text: result.html}, args.start)` with no `sourceTruncated` warning and the default `fetch_url` continuation wording.

### Inferences
- Memory/IPC risk is real for very large pages (full DOM serialized twice: guest string + IPC copy), though the 4 MiB post-slice bounds what reaches the model. Porting requires adding `read` to Scoria's `install()` guest script (line 594 area) and switching the `browser_read` case to `world(guest, '__og.read(READ_MAX)')` as upstream's `act()` did; Scoria's equivalent is the `case 'browser_read'` in `runTool`/`act` region around line 1410.
- Note the PR author's own caveat: the headless-Ozone e2e run crashed with SIGSEGV undiagnosed — the technique was validated on x11, not headless.

### Gaps
- Parity details (template content, raw-text elements, attribute escaping) come straight from the PR diff; Scoria's guest script has diverged (added `typing`, `image`, `photos`, `fill`), so a blind cherry-pick of the `install()` hunk will conflict.

## kodachromez PR #27 — conservative model capability metadata

### Takeaway
**Absent in Scoria — this one is the broadest and riskiest of the set.** Scoria still invents capabilities when providers don't report them: default effort levels, assumed vision, and a 1,000,000-token fallback window, all of which PR #27 (closed unmerged) removed upstream-side.

### Cited Findings
- PR #27 "Treat missing model capability metadata conservatively" (closed, not merged): preserves explicit vision true/false vs unknown (`null`), returns `[]` efforts instead of invented defaults, validates positive context sizes (cache v4 invalidation), hides empty effort controls, makes `fill` return `null` for unknown windows so compaction doesn't auto-trigger, and sends images only with explicit vision support — [PR #27](https://github.com/ANDRETRIPOL/OpenGhost/pull/27)
- Scoria still invents vision: `vision: model?.vision !== false` in `configFor` (`/mnt/storage/Projects/Scoria/src/settings/settings.js:641`), `vision = true` defaults in `desktop/anthropic.js:172`, `desktop/openai.js:229`, `desktop/openrouter.js:220`, and DeepSeek `vision: … : true` (`src/settings/deepseek.js:56`). Unknown-vs-false is indistinguishable today.
- Scoria still invents efforts: `src/settings/deepseek.js:32-43` keeps `DEFAULT_EFFORTS = ['none','low','high','max']` returned when the API lists nothing, and `src/settings/settings.js:622,671` falls back through `DEFAULT_EFFORT`/`EFFORTS` — identical to the code PR #27's diff deletes.
- Scoria still invents window size: `windowOf(id) { return this.find(id)?.context || DEFAULT_CONTEXT; }` with `DEFAULT_CONTEXT = 1000000` (`src/settings/settings.js:13,654-656`), and `src/core/helpers.js:200` falls back to `128000`. `get fill()` (`src/chat/chat.js:308-317`) divides by `this.span(conv).room` with no unknown-window `null` case; `side-chat.js:165` compaction check multiplies `windowOf(...)` directly.
- Partial counter-signals in Scoria: `desktop/copilot.js:366` uses strict `supports.vision === true`, and `desktop/local.js:351,400` gates images on `request.vision === true` — so parts of the estate already behave conservatively, inconsistently with the settings-layer defaults above.

### Inferences
- PR #27 is not a single hunk: it touches catalogs (DeepSeek/Anthropic/OpenAI/ChatGPT), settings cache versioning, effort UI, `fill`/compaction, and auxiliary request paths. In Scoria the equivalents are scattered across `src/settings/deepseek.js`, `desktop/{anthropic,openai,openrouter,opencode,copilot,local}.js`, `src/settings/settings.js`, `src/chat/chat.js`, `src/chat/side-chat.js` — adopt piecemeal, provider by provider, starting with the two highest-risk inventions: vision-default-true (sends image parts to possibly text-only models) and `DEFAULT_CONTEXT = 1e6` (delays compaction past real limits).
- The `fill === null` semantic needs a Scoria-specific decision: Scoria's multi-model `fill` (chat.js:313-315) and EconomyArc consume the number in several places PR #27's upstream patch didn't have.

### Gaps
- Full per-provider audit of Scoria's vision/effort handling was spot-checked, not exhaustive; e.g. `desktop/opencode.js:269,470` defaults were seen but not traced end-to-end. The PR's cache-version-4 invalidation story has no obvious Scoria equivalent checked here.

## Other kodachromez PRs (#22, #23, #28) and upstream releases/PRs after v1.6.0

### Takeaway
Mixed bag: PR #22 (URL-as-text) **is already in Scoria**; PR #28 (pinned-token estimate label) and PR #23 (browser cancellation/readiness bounds) appear **not adopted**; upstream has had **no release after v1.6.0** (2026-12-03) and no merged PRs since the October website PRs #32/#33 — the Ukrainian commits are post-release main-only work.

### Cited Findings
- PR #22 "Render browser address-bar URLs as text" (closed, not merged) — [PR #22](https://github.com/ANDRETRIPOL/OpenGhost/pull/22). Scoria already has it: `function element(tag, className, text) { … el.textContent = text; }` with comment "`text` is shown as written, never read as markup: parts of a page's address come through here" at `/mnt/storage/Projects/Scoria/src/ui/browser-panel.js:49-54`. Classification: **Scoria already did it** (whether via this PR or independently is undetermined).
- PR #28 "Label pinned-file token counts as estimates" (closed, not merged) — [PR #28](https://github.com/ANDRETRIPOL/OpenGhost/pull/28). Scoria still uses the old key/string: `I18n.t('settings.files.tokens', …)` at `/mnt/storage/Projects/Scoria/src/settings/settings-general.js:314` with `'settings.files.tokens': '≈{count} tokens'` (`src/i18n/i18n.js:620`) — no `tokenEstimate` key anywhere.
- PR #23 "Cancel browser work on Stop/Take Control and bound guest readiness" (closed, not merged) proposed a 15-second readiness bound and cancellation checks at CDP boundaries — [PR #23](https://github.com/ANDRETRIPOL/OpenGhost/pull/23). Scoria's readiness wait is `READY_WAIT = 45000` (`src/ui/browser-panel.js:14,472`) — 45s, not the PR's 15s — suggesting non-adoption (Scoria's value may predate the PR).
- Upstream releases end at **v1.6.0 beta (2026-12-03)**, preceded by v1.5.9 (2026-12-03), v1.5.8 (2026-11-25)… — [releases](https://github.com/ANDRETRIPOL/OpenGhost/releases). Nothing after v1.6.0; the 2026-12-08 Ukrainian commits are unreleased. Scoria cut its own **Scoria v1.6.0 (2026-12-07)** — [Scoria releases](https://github.com/giveen/Scoria/releases).
- Upstream PR state since October: the only merged PRs are the website pair #32 (2026-10-10, scadaviDE55 "Feat/website") and #33 (2026-10-12, owner "The website: try the real app in the browser…") — [PR #32](https://github.com/ANDRETRIPOL/OpenGhost/pull/32), [PR #33](https://github.com/ANDRETRIPOL/OpenGhost/pull/33); every later PR (#34, #35, #39, and kodachromez #16/#22–#28) is closed-unmerged, and #39 (giveen's Linux .deb/AppImage PR) was closed unmerged upstream while Scoria shipped Linux packaging in its own CI (`bac3cc6` "build Linux .deb alongside AppImage…").
- Scoria already carries the website lineage (own `site/` with demo) but has diverged it (pastel redesign, dropped Website workflow in `7d51f29`), so upstream's site commits are not drop-in.

### Inferences
- There is no post-v1.6.0 upstream release to chase; the practical upstream delta is (a) the 2 Ukrainian commits, and (b) the unmerged kodachromez patch set, which remains available as-or-adoptable reference implementations. kodachromez PRs are unusually test-heavy (`npm test` suites + e2e harnesses per PR), making them cheaper to port than most drive-by PRs.
- Priority order by risk reduction if adopting: #26 (IPC/memory bound) ≈ #27-vision-part (wrong-capability image sends) > #24 (wrong-target clicks) > #16 (speed) > #25 (honesty of screenshot metadata) > #28 (cosmetic label). #22 needs nothing; #23 needs a Scoria-specific look (its 15s bound conflicts with Scoria's deliberate 45s).

### Gaps
- PR #23's full Scoria delta (job registration before waits, Take Control shield settlement) was only spot-checked via `READY_WAIT`; a line-by-line diff was not done.
- Whether Scoria's PR #22-equivalent arrived via the kodachromez PR, an upstream commit, or Scoria's own work was not traced through git history.
