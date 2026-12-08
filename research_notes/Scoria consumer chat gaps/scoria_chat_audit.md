# Scoria Consumer Chat Audit — Verified Inventory of Own Chat-Mode Surface

Scope/method: repo at `/mnt/storage/Projects/Scoria`, HEAD `076cc6f46ee76f13da5dead79ee6d96e91ca5246` (2026-12-08, "feat: quick-win tier from gap research"). Renderer sources only (`index.html`, `src/chat/*.js`, `src/ui/library.js`, `src/settings/*`, `src/i18n/i18n.js`, plus adjacent `src/ui/*`, `src/agent/predictions.js`). Every claim below cites `file:line`; absences cite the exact grep scope searched. Important framing: Scoria has **two workspaces** — plain **Chat mode** (`kind:'chat'`, no agent tools/browser/folders) and the default **Ghost/agent mode** (folder-bound chats with tools). See `src/chat/chat.js:75-76` (`isPlainChat` ⇔ `record.kind === 'chat'`), `src/chat/chat.js:1081` (plain ⇒ not an agent chat), `src/ui/workspace-mode.js:4` ("Chat (plain conversation with web search, no agent tools or browser, pill composer)"). Findings note where the modes differ.

## Chat Lifecycle: Create, Rename, Delete, Archive, Search, Folders/Projects, Pinning, Unread

### Takeaway
Create/rename/delete/pin/unread/search all exist and are list-native; **archive does not exist** (a legacy `archived` field is actively stripped on load). Folders are real on-disk project folders and exist only in Ghost mode — plain Chat mode is a flat list.

### Cited Findings
- **Create**: a chat record is made *with the first message*, title derived from its first non-quote line (≤60 chars) — `src/ui/library.js:15-20`, `src/ui/library.js:203-215`. Starting place: sidebar "New chat" button `index.html:36`; a draft stand-in row appears in the list before sending — `src/chat/chat-list.js:186-189`. In Chat mode the record gets `kind:'chat'` — `src/chat/chat.js:859-861`.
- **Rename**: inline in the list row (title swaps to a selected input; blur/Enter commits, sets `named/renamed`) — `src/chat/chat-list.js:400-428`; also F2 on a focused row `src/chat/chat-list.js:923-926` and the row "•••" menu `src/chat/chat-list.js:212`. A *locked* chat's title cannot be renamed until opened — `src/chat/chat-list.js:382-383`.
- **Delete**: two-click confirm on the row (`askDelete` → "Click again to delete") — `src/chat/chat-list.js:976-985`, `src/i18n/i18n.js:47`; removal deletes the chat's files (`chats/`, `mini/`, `notes/`, `record/`, `drafts/`, `permissions/`, `helpers/`) — `src/ui/library.js:252-263`, `src/ui/library.js:282-284`. No undo/trash step appears in `remove()` (`src/chat/chat-list.js:995-1013`).
- **Archive — ABSENT**: searched `archiv` across `src/`; the only chat-relevant hit is `delete chat.archived` on index load — `src/ui/library.js:64-66`. Remaining hits are the file-kind label "Archive" for zip/rar/etc. (`src/core/file-kinds.js:44`, `src/core/file-kinds.js:124`) and PowerShell `Expand-Archive` in tool-name tables (`src/agent/agent-tools.js:191`). There is no archive action in the row menu (`src/chat/chat-list.js:211-218` lists rename/split/fork/lock/permissions/delete only).
- **Search**: sidebar filter matches **chat title only** (and, in Ghost mode, folder name); locked chats never match because their title is sealed — `src/chat/chat-list.js:540-541`, `src/chat/chat-list.js:574-576`. The Spotlight-style search (magnifier button / Ctrl+K, `index.html:32-34`) matches the same title+folder fields — `src/ui/spotlight.js:235` — and shows the 6 most recent chats when the field is empty (`src/ui/spotlight.js:15-16`). **No full-text/message-body search exists** in either surface: both matchers above test titles/folder names only.
- **Folders/projects (Ghost mode only)**: folders are real filesystem paths picked via OS dialog or `showDirectoryPicker` — `src/ui/library.js:153-181`; the sidebar groups chats under them with collapse state persisted in the index — `src/chat/chat-list.js:573-586`, `src/ui/library.js:184-189`. A folder's "+" starts a chat inside it — `src/chat/chat-list.js:951-956`. Deleting a folder removes it *and its chats* from the app but leaves files on disk — `src/ui/library.js:265-279`, `src/i18n/i18n.js:76-77`. In **Chat mode there are no folders**: the list is pinned section + flat recency list — `src/chat/chat-list.js:551-568`.
- **Pinning**: pin/unpin button on every row — `src/chat/chat-list.js:304`, `src/chat/chat-list.js:958-965`; capped at **5 pinned per workspace kind** (`PIN_LIMIT = 5`, `src/chat/chat-list.js:73-74`; refusal shakes the pin and explains, `src/chat/chat-list.js:963-973`). Pinned chats render in their own headed section above the rest — `src/chat/chat-list.js:546`, `src/chat/chat-list.js:558`, `src/chat/chat-list.js:583`.
- **Unread**: a row gets `is-unread` when not active and unread — `src/chat/chat-list.js:342`; the flag is set when a reply finishes while the chat isn't being viewed and persisted on the chat record — `src/chat/chat.js:2517-2518`, `src/chat/chat.js:2382`; cleared on open — `src/chat/chat.js:650-653`. `isUnread` reads in-memory or persisted state — `src/chat/chat.js:370-371`.

### Inferences
- The consumer-chat lifecycle is essentially complete except archive (and trash/undo): a ChatGPT-style user has create/rename/delete/pin/search/unread, but cannot archive-and-hide a chat — deletion is the only way off the list.
- "Projects" in Scoria are not a consumer organization feature: they are the agent's working folders (chat cwd = its folder, `src/ui/library.js:109-115`), and they don't exist at all in Chat mode.

### Gaps
- Whether the desktop main process persists any additional lifecycle state (e.g. trash) was out of scope; the renderer consistently deletes files by store key (`src/ui/library.js:283`).

## Message Actions: Edit, Regenerate/Retry, Copy, Fork-from-Here, Compare-with-Another-Model, Continue

### Takeaway
Copy, fork-from-here, and compare-with-another-model all exist on the message toolbar; **edit-in-place does not exist**, and **regenerate does not exist as a user button** — Retry appears only on error cards (and per-card in multi-model mode). There is no user-facing "Continue" button.

### Cited Findings
- **Toolbar composition**: under a reply: Copy, Fork-from-here, and (Chat mode/multi) Compare-with… — `src/chat/chat.js:3848-3855`. Under a user message: same toolbar with copy conditional on text — `src/chat/chat.js:4148`. i18n keys confirm the full vocabulary: `message.copy`, `message.fork`, `message.expand`, `message.collapse` — `src/i18n/i18n.js:1163-1166`. There is **no `message.edit` key**.
- **Copy**: copies the whole message turn's text (multi-part assistant replies joined) via clipboard API — `src/chat/chat.js:1048-1072`. Code/calc blocks copy their `<pre>` text through the same handler — `src/chat/chat.js:1051`. Selected text (not just whole messages) copies via a floating selection menu — `src/ui/selection-menu.js:30-31`.
- **Fork-from-here — EXISTS**: from an assistant reply, forks through that turn; from a user message, forks from *before* it and places that message's text into the fork's composer to edit/resend — `src/chat/chat.js:3907-3918`, `src/chat/chat.js:3954`. Whole-chat fork from the row menu — `src/chat/chat.js:3920-3938`. The fork copies messages, notes, mini chat, private record, pictures, model/effort/speed, folder, and password — `src/ui/library.js:453-509` — and opens with a "fork from › chat name" notice that links back — `src/chat/chat.js:3879-3896`. Forking is unavailable in the quick window — `src/chat/chat.js:3862-3866`.
- **Compare-with-another-model — EXISTS**: the toolbar's third button ("Compare with… — Ask another model the same question and see both answers side by side", `src/i18n/i18n.js:859-860`) opens the model picker (`src/ui/script.js:248`), then converts the reply into a two-card multi turn with the chosen model answering the same user message beside the original — `src/chat/chat-multi.js:246-295`. In multi-model mode each answer card also has copy/retry/fork/solo controls — `src/chat/multi-chat.js:757-760`.
- **Edit — ABSENT**: searched `edit.*message|message.*edit|promptOf`-shaped patterns across `src/`; hits are only rule-editing (`src/settings/settings-rules.js:835`) and the fork's reuse of `promptOf` (`src/chat/chat.js:3811-3818`, `src/chat/chat.js:3915`). The nearest affordance is fork-from-a-user-message, which drops the original prompt into the new fork's field (`src/chat/chat.js:3915`, `src/chat/chat.js:3954`) — i.e. "edit" is achieved by branching, not by rewriting history in place.
- **Regenerate/retry**: no regenerate button on a completed reply (toolbar has exactly the three buttons above, `src/chat/chat.js:3853-3855`). Retry exists (a) on the error card — `src/chat/chat.js:4079-4102` (`fail()` appends Retry; `retry()` resumes the conversation), (b) auto-reconnect with a bounded retry budget — `src/chat/chat.js:1855-1857`, `src/chat/chat.js:1089`, and (c) per-answer-card in multi mode — `src/chat/multi-chat.js:758`.
- **Continue**: no user "Continue" action was found (grep `continue` in `src/i18n/i18n.js` returns only multi-mode banner text, `src/i18n/i18n.js:849`, `src/i18n/i18n.js:853`). Continuation is implicit: (a) auto-reconnect injects a note telling the model to continue the task without restarting — `src/chat/chat-helpers.js:111`; (b) messages sent while a reply runs are queued and consumed turn-by-turn — `src/chat/chat.js:1152-1164`, `src/chat/chat.js:1530`.

### Inferences
- Scoria substitutes *branching* (fork) for the edit/regenerate pair competitors expose: to re-ask differently you fork from your own message and tweak the staged prompt; to re-answer comparably you use Compare-with…. A consumer expecting pencil-icon edit or circular-arrow regenerate will not find them.

### Gaps
- Whether retry-on-error replays the identical prompt vs. a trimmed history is internal (`resume`, `src/chat/chat.js:4090-4102`); not a distinct user-facing regenerate.

## Attachments and Input: Files/Images/Video, Paste, Dictation/Voice, Composer Predictions

### Takeaway
Attachments are broad (photos, videos-as-frames, PDF, Office, text, paste-as-card, drag-drop, per-file notes) and there **are** model-generated composer predictions — but **dictation/voice input is entirely absent**; all hits for voice-adjacent terms are false positives.

### Cited Findings
- **Entry points**: composer "+" dock offers Photos and Files only (plus compact/stats in agent chats) — `src/ui/add-menu.js:6-12`, `src/ui/add-menu.js:54-55`; the Photos picker restricts to `image/*,video/*` — `src/chat/attachments.js:111-113`; the generic file input is `multiple` with no `accept` restriction — `index.html:71`. Window-wide drag-and-drop with a drop zone — `src/chat/attachments.js:93-99`, `src/chat/attachments.js:437-444`, `index.html:62-66`.
- **What the model receives**: images are sniffed/resized to ≤2560px — `src/chat/attachment-reader.js:37-55`; a video contributes extracted poster **frames** (not motion/audio understanding) — `src/chat/attachment-reader.js:112-151`, `src/chat/attachment-reader.js:273`; PDFs contribute extracted text plus page pictures — `src/chat/attachment-reader.js:253-264`; Office formats (docx/pptx/xlsx/odt…) are unzipped to text — `src/chat/attachment-reader.js:10`, `src/chat/attachment-reader.js:222-246`; plain text is decoded (UTF-8/16/windows-1251 sniffing) up to 400k chars — `src/chat/attachment-reader.js:153-172`, `src/chat/attachment-reader.js:249-251`, `src/chat/attachment-reader.js:281-282`. Files >20MB read as unreadable-by-content — `src/chat/attachment-reader.js:9`, `src/chat/attachment-reader.js:275`; a video with no on-disk path is likewise "blind" (name only) — `src/chat/attachments.js:26-28`. **Audio: no audio branch exists** in the reader (grep `audio|transcri` in `src/chat/attachment-reader.js`: no matches) — an audio file becomes a named file card the agent may open from disk in Ghost mode.
- **Paste**: pasted files become attachment cards; a pasted *long text* (length/line threshold) becomes a text card instead of filling the bubble, bypassed by Ctrl+Shift+V — `src/chat/attachments.js:347-358`, `src/chat/attachments.js:266-270`; the card can be un-pasted back to inline text — `src/chat/attachments.js:275-276`. Short pastes become link chips in the composer text layer — `src/chat/composer-text.js:67`, `src/chat/composer-text.js:123`.
- **Per-attachment notes**: clicking a draft attachment opens a note panel (title/thumb/textarea, Enter saves) that travels with the attachment into the sent message — `src/chat/attachments.js:361-406`, `index.html:108-118`.
- **Voice/dictation — ABSENT**: grep `voice|dictat|microphone|speech|SpeechRecognition|webkitSpeech|getUserMedia|MediaRecorder` (case-insensitive) across `src/` produced only false positives: the substring "voice" inside **invoice** (`src/blocks/markdown.js:22`, `src/blocks/diagram-books.js:236-238`), "speech bubble" icon comments (`src/chat/chat-list.js:247`, `src/core/glyphs.js:67`), and a `SPEECH` part-of-speech grammar regex for vocabulary diagrams (`src/blocks/diagram-figures.js:1533-1584`). The composer toolbar has no microphone button — add/mode/economy/model/effort/send only (`index.html:79-92`).
- **Composer predictions — EXISTS**: after an answer, the model is asked (app-side prompt, `src/agent/predictions.js:20-27`) for the single most worthwhile next *user* message; it waits in the empty field as grey words; **Tab or → accepts it into the field; nothing is ever sent by itself** — `src/agent/predictions.js:4-7`. Guards: one paragraph, ≤400 chars, "NONE" suppression, throttled after 5 unused (`PACE`, `src/agent/predictions.js:15-19`, `src/agent/predictions.js:45-52`). Toggleable in Settings → Composer — `src/settings/settings-composer.js:18-44`.
- **Capture**: no camera/screenshot composer action (add-menu above is exhaustive for attach entry points); `browser_screenshot` is an agent tool for page capture, not user input capture — `src/agent/agent-tools.js:1045`.

### Inferences
- Input parity with consumer chat is strong on files/paste/drag-drop and ahead on predictions (a full next-message suggestion, not token autocomplete), but voice is a clean gap: no dictation, no audio understanding, no mic affordance anywhere in the renderer.

### Gaps
- What each provider/model actually accepts (image/video limits per model) is gated by provider code outside this audit's sources.

## Sharing and Export: Share Links, Publish, Export-Chat, Copy-Chat

### Takeaway
**None of share-link, publish, export-chat (Markdown/PDF), or copy-whole-chat exists.** The only "copy" surfaces are per-message, per-code-block, and text-selection copies.

### Cited Findings
- Searched `share|export|publish` (case-insensitive) in `src/chat/` and `src/ui/`: every hit is a false positive — "share" as a fraction (`src/chat/queued-ring.js:8`, `src/chat/chat-helpers.js:49-76`), a local variable named `published` during password writes (`src/ui/library.js:557-578`), and agent-prompt wording about creating export *files* (`src/chat/chat-helpers.js:402`).
- No share/publish/download/export button exists in the message toolbar (exactly Copy/Fork/Compare — `src/chat/chat.js:3853-3855`), the chat-row menu (rename/split/fork/lock/permissions/delete — `src/chat/chat-list.js:211-218`), or `index.html`'s composer/sidebar chrome (`index.html:30-93`).
- Nearest copy surfaces: whole-turn copy `src/chat/chat.js:1066-1072`; code-block copy `src/chat/chat.js:1051`; selection copy `src/ui/selection-menu.js:30-31`. The About page's "copy" copies *app diagnostics* (version/system/engine) for bug reports, not chat content — `src/settings/settings-about.js:80-107`.
- Forking duplicates a chat locally (a copy you own, in your list) — `src/ui/library.js:457-509` — but produces no link, file, or outbound artifact.
- Indirect path only: in Ghost mode the agent can be *asked* to write an export file to the project folder (`src/chat/chat-helpers.js:402`); that is a model-produced artifact, not a chat-export feature, and is unavailable as a one-click action in Chat mode.

### Inferences
- Sharing a conversation with another person is impossible in-app today: the only hand-off is manual copy of individual messages or asking the agent to write a file (Ghost mode). There is no link, no transcript export, and no whole-chat copy.

### Gaps
- Main-process/desktop code was not searched for share intents; within the renderer's chat/ui surface the absence is exhaustive per the greps above.

## Privacy: Locked Chats, Incognito/Temporary Modes, Memory Opt-Out, Training Controls, Delete-All/Data Export

### Takeaway
Per-chat **password locking is real and thorough** (AES-GCM sealing of messages, title, notes, mini chat, drafts, record, permissions, and pictures). Everything else in this category is absent: no incognito/temporary/ephemeral mode, no per-chat memory opt-out, no training-data controls, no delete-all-chats, and no data export in Settings.

### Cited Findings
- **Locked chats — EXISTS**: password → PBKDF2 (600,000 iterations, SHA-256) → AES-GCM-256 key sealing messages and title — `src/chat/chat-lock.js:4-6`, `src/chat/chat-lock.js:23-32`. UX: two-step set-password card (type twice), then lock-now/remove-password — `src/ui/lock-ui.js:517-521`, `src/ui/lock-ui.js:667-669`; a frosted lock screen with password field gates opening — `src/ui/lock-ui.js:248-276`. Sealing covers `chats/mini/notes/drafts/record/permissions/helpers` files plus a separate picture-key — `src/ui/library.js:522-531`, `src/ui/library.js:548-589`; unprotect reverses it — `src/ui/library.js:616-640`. In the list, a locked chat's title is veiled behind decoy words and it is unsearchable by title — `src/chat/chat-list.js:370-383`, `src/chat/chat-list.js:540-541`. Forgotten password = unrecoverable, stated in UI copy — `src/i18n/i18n.js:61`. A protected chat includes its mini chat and forks inherit the same password — `src/ui/library.js:498-504`.
- **Incognito/temporary/ephemeral — ABSENT**: grep `incognito|temporary|ephemeral|disappear` across `src/` matched only "temporary provider failure" (`src/chat/chat.js:1479`, `src/settings/providers.js:56`) and unrelated tool names. Every conversation is persisted: records are created on first message (`src/ui/library.js:204-215`) and unsent drafts are saved per chat (`src/ui/library.js:441-451`, `src/ui/library.js:512-519`).
- **Per-chat memory opt-out — ABSENT**: memory is a single global store with a global on/off — `src/settings/memory.js:19-36`, `src/settings/memory.js:72-76`; requests include it iff `Memory.on` globally — `src/chat/chat.js:1609-1611`. No per-chat switch was found in `src/settings/settings-memory.js` or `src/settings/memory.js` (the full Memory settings UI is a switch + record list + clear — `src/settings/settings-memory.js:22-45`). Note the distinct per-chat *private record* (agent-written brief, `src/ui/library.js:380-402`) is not a user privacy control and doesn't exist in plain Chat mode (`src/chat/chat.js:487-492`).
- **Training-data controls — ABSENT**: grep `delete.*all|clear.*all|export.*data|download.*data|training|opt.out|privacy` (case-insensitive) in `src/settings/` returned **no matches**. The providers page only states keys stay on the computer — `index.html:178`; there is no training opt-out, retention, or provider-data UI in the renderer.
- **Delete-all / data export in Settings — ABSENT**: same grep, no matches; also grep `deleteAll|clearAll|wipe|erase.*all|reset.*app|factory` in `src/settings/`: no matches. What exists instead: per-chat delete (above); "Delete all memory" (memory records only, with confirm — `src/settings/settings-memory.js:36-45`, `src/settings/settings-memory.js:78-83`); mini-chat clear (`src/ui/library.js:337-339`); and an About page that reveals the chats folder in the OS file manager — `src/settings/settings-about.js:44-62` (manual file-level access, not an export feature).

### Inferences
- Privacy posture is "encrypt a chat behind a password if you want secrecy; otherwise everything is stored locally and indefinitely." There is no lightweight "don't keep this" mode, no per-chat memory exclusion, and no account-level data controls (consistent with a local-first, BYOK desktop app) — but also no in-app bulk erasure of chats.

### Gaps
- Provider-side data retention (what DeepSeek/other providers do with requests) is governed by those providers and is not represented in this tree; main-process storage paths were not audited.

## Notifications and Continuity: Notify Module, Unread Badges, Quick Chat, Mini Chat, Side Chat

### Takeaway
Notifications are complete for a desktop app (OS toast + sound + taskbar badge, only when you're not looking). Continuity is handled by three distinct surfaces — quick chat (separate window, own chats), mini chat (per-chat side thread that never enters the main transcript), and persistent drafts/unread — with explicit hand-offs between quick window and main window.

### Cited Findings
- **Notify module**: a finished reply (or an approval/question the agent waits on) that arrives while you aren't looking is sent to the main process for an OS notification; a sound plays in-renderer — `src/ui/notify.js:4-8`, `src/ui/notify.js:44-57`. "Looking" = window visible **and** focused, via registered watchers — `src/ui/notify.js:29-42`. The Windows taskbar badge (`mark()`, count capped "9+") is drawn here — `src/ui/notify.js:59-73`. Settings → Notifications has master + sound switches — `src/settings/settings-notify.js:17-87`.
- **Unread badges**: in-list dot (above) plus the OS/taskbar count of unread replies and pending questions/approvals — `src/i18n/i18n.js:585`, `src/ui/notify.js:59-73`. Watchers are registered by each chat surface: main window, mini chat (`src/chat/mini-chat.js:220`), quick window (`src/chat/quick-chat.js:741`).
- **Quick chat**: a small separate window summoned by a global key combination; it is a chat in its own right (own model/effort, saved in the list, marked `quick`) — `src/chat/quick-chat.js:3-10`, `src/ui/library.js:209-210`. Hand-off: opening a quick-owned chat in the main window instead raises the quick window while its agent works — `src/chat/quick-chat.js:17-21`; the "expand" arrows send the chat to the main window, which reloads it from disk — `src/chat/quick-chat.js:8-10`, `src/chat/quick-chat.js:22-29`. Shortcut/startup settings live in General — `src/settings/settings-general.js:190-199`, `src/settings/settings-general.js:27-95`. A quick window revisited within 10 minutes resumes its chat — `src/chat/quick-chat.js:50-51`, `src/chat/quick-chat.js:371`.
- **Mini chat (= side chat)**: `src/chat/side-chat.js` implements the mini chat as `class SideChat extends Chat` (`src/chat/side-chat.js:36`) — there is no separate "side chat" product surface beyond it. It floats over a main chat, keeps its own persisted messages per chat (`src/ui/library.js:318-339`), re-reads the main conversation afresh for every request (`src/chat/side-chat.js:32-35`), and by design **nothing from it enters the main conversation** (`src/chat/side-chat.js:9-12`); a "main chat has moved on" note is inserted when you return (`src/chat/side-chat.js:15`, `src/chat/side-chat.js:21-30`). It can be cleared (trash in its header, `src/chat/mini-chat.js:24-26`) and is carried along when the main chat is forked — `src/ui/library.js:490-496`.
- **Continuity**: unsent drafts persist per chat across restarts — `src/ui/library.js:441-451`; unread state persists on the chat record — `src/chat/chat.js:2517-2518`; quick/mini windows are covered by the same `Notify.watch` looking-state (`src/chat/quick-chat.js:741`, `src/chat/mini-chat.js:220-221`).

### Inferences
- Continuity model: one canonical list on disk; quick chat is a capture window whose chats graduate to the main window; mini chat is a scratchpad that deliberately does *not* graduate — the only cross-contamination is a fork carrying the mini thread with it.

### Gaps
- Main-process sides of notify/quick windows (`desktop/notify.js`, `desktop/quick.js`, referenced at `src/ui/notify.js:5` and `src/chat/quick-chat.js:4`) were not audited; claims above cover the renderer contract only.

## Personalization: Custom Instructions, Memory Settings UI, Per-Chat Instructions

### Takeaway
Personalization is **global-only**: one standing-instructions text (8,000 chars) + up to 20 standing files injected into every chat, and one global memory store (≤60 records) with full edit/clear UI. There is **no per-chat instructions/persona UI**.

### Cited Findings
- **Custom instructions (global)**: Settings → General textarea, limit 8,000 chars — `src/settings/settings-general.js:174-181`, `src/settings/user-context.js:9`, `src/settings/user-context.js:68-73`. Injected into the system prompt of every request (survives compaction) — `src/settings/user-context.js:4-6`, `src/settings/user-context.js:12-14`; UI copy: "Every chat gets them" — `src/i18n/i18n.js:576-578`.
- **Standing files (global)**: up to 20 files / 200k chars kept at hand for every chat, managed in the same General block — `src/settings/settings-general.js:182-189`, `src/settings/user-context.js:9-11`, `src/settings/user-context.js:14`.
- **Memory UI**: Settings → Memory lists records parsed from all chats; each can be rewritten inline or removed, new ones added, the whole memory switched off ("nothing is read or saved") or emptied with confirm — `src/settings/settings-memory.js:4-5`, `src/settings/settings-memory.js:22-45`, `src/settings/settings-memory.js:53-83`; copy: "Every chat reads it and adds to it" — `src/i18n/i18n.js:563-565`. Limits: 60 records × 400 chars — `src/settings/memory.js:11`; an automated "tidy" rewrite compacts crowded memory — `src/settings/memory.js:7-15`.
- **Per-chat instructions — ABSENT as a user feature**: searched `src/settings/settings-general.js`, `src/settings/user-context.js`, `src/settings/memory.js`, `src/settings/settings-memory.js` in full; instructions/files/memory are singletons (`context` / `memory` store keys). What a chat record does carry per-chat is model/effort/speed/mode/economy settings — `src/ui/library.js:208`, `src/chat/chat.js:861`. The two per-chat text mechanisms that exist are not user-authored persona: (a) the agent's private per-chat record/brief — `src/ui/library.js:380-402`, excluded in plain Chat mode (`src/chat/chat.js:487-492`); (b) project-folder `AGENTS.md` instructions read in Ghost mode — `src/chat/chat.js:1581-1582`.

### Inferences
- A user cannot give one chat a different voice/instructions without changing behaviour everywhere; "projects" don't carry instructions either (only a folder-level `AGENTS.md` the user must place themselves).

### Gaps
- Skills (`/name` chips injecting skill instructions per message, `src/chat/chat.js:1116`) are a per-message mechanism, not per-chat personalization UI; not audited here.

## Empty State and Onboarding: Welcome Tour/Splash, Suggested Prompts, Home Feed

### Takeaway
There is a polished splash + a one-time 5-card welcome tour + an animated "welcome ghost" on the empty chat. There are **no suggested-prompt chips and no home feed** — the empty state is ghost + composer only.

### Cited Findings
- **Splash**: animated volcanic-emblem opening on launch (mist shader, emblem eruption, name setting, flight into the empty chat) — `src/ui/splash.js:4-15`, `src/ui/splash.js:333-361`; markup at `index.html:189-193`; it dismisses itself (`finish()`, `src/ui/splash.js:48-53`) and clicks/keys do not skip it mid-scene (`src/ui/splash.js:363-365`).
- **Welcome tour (first install only)**: five persona cards (accounts/data/trip/business/skins) with service logos and an animated mini-chat scene doing a task; Next/Skip/arrows/Escape; "Seen once, never again; someone with chats already never sees it" — `src/ui/welcome-tour.js:4-10`, card data `src/ui/welcome-tour.js:11-38`.
- **Empty-chat state**: `.main.is-empty` shows the welcome ghost (eyes follow the pointer, gaze drops to the composer while typing) above the composer — `index.html:47-93` (welcome div `index.html:67`), `src/ui/welcome-ghost.js:36-50`, `src/ui/script.js:464`. On first send the ghost flies into the thread's thinking ghost — `src/ui/welcome-ghost.js:52-86`. No text, chips, or cards accompany it; the composer placeholder is simply "Ask anything" — `index.html:73`.
- **Suggested prompts / home feed — ABSENT**: grep `suggest|starter|feed` across `src/` returned only (a) calendar feeds, (b) the "send suggestion while busy" composer state (`src/ui/script.js:381-385` — a queued message during a running reply, not starters), and (c) the predictions feature audited above. The empty main region markup (`index.html:47-93`) contains tools/composer/welcome only — no prompt list, cards, or feed. The nearest recency surface is Spotlight's empty-query recents (6 chats) — `src/ui/spotlight.js:15-16`, and the list's own empty hint "No chats yet" — `src/i18n/i18n.js:22`, `src/chat/chat-list.js:565-567`.

### Inferences
- First-run experience is cinematic but content-free: onboarding explains the *agent* (tour personas are all tool-use scenarios) while the everyday empty state offers a blank composer with one ghost — no starter prompts to teach Chat-mode usage, and no retention surface (feed/recents) beyond the sidebar list and Spotlight recents.

### Gaps
- The tour/splash are launch-time only; whether returning users ever see contextual empty-state tips was not found in `src/ui/script.js`/`src/ui/welcome-ghost.js` (searched; ghost-only).
