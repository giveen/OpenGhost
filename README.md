# Scoria

**An open desktop AI agent for Windows, macOS, and Linux — built as a fork of [OpenGhost](https://github.com/ANDRETRIPOL/OpenGhost) with native [Basalt](https://github.com/giveen/basalt) local inference integration, full Model Context Protocol (MCP) support, and a dedicated Basalt theme.**

> **Fork Notice & License:** **Scoria** (`giveen/Scoria`) is a fork of [OpenGhost](https://github.com/ANDRETRIPOL/OpenGhost) by Andrew. It preserves OpenGhost's original [MIT License](LICENSE) (`Copyright (c) 2026 Andrew`). The OpenGhost name, ghost logo, animations, and original visual design remain the property of Andrew.

![Scoria explaining AI training with diagrams in the chat](images/readme-visualization.png)

## What Scoria Adds

### Native Basalt AI Inference Engine Integration
Scoria pairs directly with [**Basalt**](https://github.com/giveen/basalt), a local inference engine for `Qwen3.8-Flash-Next` on NVIDIA Blackwell:

- **Directory & config discovery:** Point Scoria at your Basalt directory (containing `bin/basalt` or `build/bin/basalt`) and it automatically scans root and `configs/` folders for valid `config.json` files.
- **Built-in server launcher:** Start and stop `basalt serve --config <file>` directly from **Settings → Providers → Basalt**, with live state badges (`Stopped`, `Starting…`, `Running`, `Error`), log capture, and clean shutdown on app exit.
- **Automatic port & context detection:** Reads `server.port` and `max-context` from the selected Basalt config, fills in `http://127.0.0.1:<port>`, and uses `max-context` as the fallback context window in the model catalog.
- **Flexible connection:** You can also point Scoria at an already-running Basalt instance or override model names and context window size manually.

![Scoria Basalt provider settings](images/readme-basalt.png)

### Basalt Theme & Volcanic Branding
- **Default Basalt theme:** A dark volcanic palette (`#151A1F` background with warm ember accents) set as the default theme alongside `System`, `Light`, and `Dark`.
- **Scoria visual identity:** Custom volcano/basalt app icon and tray glyph, procedural volcanic splash animation, and a Scoria thinking emblem.

![Scoria Appearance settings with Basalt theme](images/readme-appearance.png)

### Model Context Protocol (MCP) Client
- **Multi-transport support:** Built on `@modelcontextprotocol/sdk` with **Stdio**, **Streamable HTTP**, and **SSE** transports (with `auto` fallback).
- **MCP settings & JSON import:** Manage servers in **Settings → MCP**, import standard `mcpServers` JSON configs, inspect server status/stderr, and toggle individual tools on or off.
- **Tools, resources, and prompts:** Exposes connected MCP tools (`mcp__<server>__<tool>`), readable resources (`mcp_list_resources`, `mcp_read_resource`), and prompts (`mcp_list_prompts`, `mcp_get_prompt`) directly to the agent.

![Scoria MCP settings](images/readme-mcp.png)

### Expanded Model Providers
Connect any combination of local and cloud providers from **Settings → Providers** (keys and sign-ins are stored locally and encrypted by the OS):

- **Local & self-hosted:** [**Basalt**](https://github.com/giveen/basalt), **Local** (Ollama, LM Studio, llama.cpp), and **Custom API** (OpenAI-compatible endpoints)
- **Cloud & CLI:** **ChatGPT** (account sign-in), **OpenAI**, **Anthropic** (Claude), **DeepSeek**, **OpenRouter**, **GitHub Copilot**, **OpenCode**, and **OpenCode Go**

---

## Core Capabilities (Inherited from OpenGhost)

- **Built from scratch:** No UI framework, Markdown library, Mermaid, chart library, or agent framework — plain JavaScript and CSS on Electron, the Anthropic SDK, and the MCP SDK.
- **Visualization engine:** 43+ interactive drawing and chart types (flowcharts, loss curves, timelines, recipes, routes, and more) rendered alongside answers and editable live.
- **Multi-model & Split View:** Compare 2–4 models side by side on the same prompt, fuse the best parts of multiple answers, or work in independent Split View panes.
- **Autonomous planning & verification:** Breaks multi-part goals into tracked steps and verifies code changes (tests, builds, linters), documents, and pages before closing steps.
- **Built-in browser:** Shared browser panel where the agent navigates with its own cursor, clicks, types, and works inside your signed-in sessions, with live in-chat preview when collapsed.
- **Routines, notes, and memory:** Scheduled/recurring background routines (with tray support), contextual notepad reminders, per-chat private records, shared cross-chat memory, `AGENTS.md` project instructions, and rolling conversation compaction.
- **Skills:** Supports the open Agent Skills format, selectable from the sidebar or via `/name`.
- **Quick chat & Mini chat:** Global shortcut (`Alt+Space` by default) for a lightweight floating agent anywhere on your desktop, plus an in-app floating Mini chat that runs in parallel.
- **Multimodal attachments:** Attach images, frame-by-frame videos, and PDFs (text + page images).
- **Three permission modes:** `Ask`, `Auto` (project-scoped), and `Full access`, plus optional per-chat password encryption.

![The agent's plan, with completed, current and remaining steps](images/readme-plan.png)

---

## Build & Run from Source

Requires **Node.js 22** or newer.

```bash
npm ci
npm start
```

### Verification & Packaging

- **Syntax & asset check:** `npm run check`
- **Unit tests:** `npm test`
- **Installers:**
  - Windows: `npm run dist` (`dist/Scoria-<version>-Setup.exe`)
  - Linux: `npm run dist:linux` (`tar.gz`, `AppImage`, and `.deb`, or `npm run dist:deb` / `npm run dist:appimage`); updates on Linux open the release page rather than replacing the app in place
  - macOS: no published build yet (there is no signed DMG); run from source above
