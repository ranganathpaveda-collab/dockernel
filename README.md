# DocKernel (`dockernel`)

> **"The local-first documentation engine that proves your product works."**

A **standalone, local-first documentation engine and 3-pane Studio workspace** built in staging, completely decoupled from Avana Nanban for future integration.

## Key Capabilities

- **100% Local-First & Private:** Runs on `localhost:4321`, reads your local project folder, and writes standard `.mdx`, `.json`, and `llms.txt` files directly to disk.
- **Multi-Source Scanner & Drift Map:** Discovers source modules, API routes (`GET`/`POST`/etc.), OpenAPI/SQL schemas, and tracks SHA-256 drift against generated docs in `.docos/index.json`.
- **Hybrid AI Engine:**
  - `deterministic` (zero-LLM offline structural generator — works out of the box)
  - `ollama` (100% offline local LLM via `http://localhost:11434`)
  - `byok` (OpenAI / Anthropic / Gemini via local API key)
- **Live Product Runner:** Executes real HTTP/API checks against your local or staging server, capturing status, latency, and JSON response snapshots to attach **Verified** proof blocks to docs.
- **3-Pane Studio UI:**
  1. Left: Source Coverage & Drift Map
  2. Center: MDX & Mermaid Diagram Editor (saves directly to disk)
  3. Right: Live Rendered Preview + Live Product Runner Inspector

## Quick Start

```bash
cd staging/technical-documentation-os

# Launch the 3-Pane Studio UI (defaults to current or specified folder)
node ./src/cli.mjs studio C:\path\to\your\project

# CLI commands
node ./src/cli.mjs scan C:\path\to\your\project
node ./src/cli.mjs generate C:\path\to\your\project
node ./src/cli.mjs verify http://localhost:3000/api/health

# Run tests
npm test
```
