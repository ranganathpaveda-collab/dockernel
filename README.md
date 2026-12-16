# DocKernel (`dockernel`)

> **"Docs that prove they work."** — Local-first **Mintlify alternative** & **ReadMe alternative** with **`llms.txt`**, **Playwright UI docs**, **OpenAPI PDF**, and **MCP**.

![DocKernel 10-Step Studio](https://www.techwrittech.com/assets/studio-showcase-3-live-dark.png)

## Key Capabilities
- **100% Local-First & Private:** Runs on `localhost:4321`, excludes `.env*`, `*.pem`, `*.key`, and writes standard `.mdx`, `.json`, and `llms.txt` files directly to disk.
- **Incremental SHA-256 Scanner & Multi-Framework Extraction:** Discovers Express, NestJS, Next.js, FastAPI, Go, Prisma/SQL tables, OpenAPI schemas, env vars, PII fields, and tracks drift in `.docos/index.json`.
- **Hybrid AI + Deterministic Engine:** Offline zero-LLM analyzer, local Ollama, Cloud AI Copilot, or BYOK (OpenAI / Anthropic / Gemini) with Citation RAG.
- **Live Proof & Playwright UI Docs:** Executes real HTTP/CLI checks and multi-step Playwright UI walkthroughs to attach `[VERIFIED LIVE]` proof blocks.
- **Complete Exports:** Branded **OpenAPI PDF** (A4 with clickable index), `.DOCX`, Interactive Try-It Portal, `llms.txt`, `llms-full.txt`, and `mcp-manifest.json`.

## Quick Start (`$0`)

```bash
# Launch the 3-Pane Studio UI
npx dockernel studio .

# Scan repository & check drift
npx dockernel scan .

# Generate all 10 guides & export PDF / DOCX / llms.txt
npx dockernel generate .
npx dockernel lint .
```

![DocKernel Architecture](https://www.techwrittech.com/assets/architecture-overview.jpg)

## IDE Extensions & Links
- **VS Code Marketplace:** https://marketplace.visualstudio.com/items?itemName=techwrittech.dockernel-vscode
- **Cursor / Open VSX:** https://open-vsx.org/extension/techwrittech/dockernel-vscode
- **Web Studio:** https://techwrittech.com
