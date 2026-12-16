# DocKernel — Updated Competitive Analysis & Market Position

> **Tagline:** *"Docs that prove they work."*  
> **Domain:** `techwrittech.com` (Cloudflare Registrar active; staging isolated from Avana Nanban)  
> **Pricing:** Starter **\$39/seat/mo** (\$374/yr) · Pro/Team **\$99/seat/mo** (\$950/yr) · Scale & Compliance **\$199/seat/mo** (\$1,910/yr) — **50%+ cheaper than \$399–\$450+/mo cloud portals**

---

## 1. Full Feature-by-Feature Competitive Matrix

| Capability | **DocKernel (Built & Verified)** | **Mintlify** | **ReadMe** | **Swimm** | **Scribe / Guidde** | **Cursor / Claude Code** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **100% Local-First & Air-Gap Ready** | ✅ Local disk + `.env` excluded | ❌ Cloud SaaS | ❌ Cloud SaaS | ⚠️ Cloud + IDE | ❌ Cloud SaaS | ✅ Local IDE |
| **8 Industry Profiles + Guide Advisor** | ✅ Auto-recommends required guides by stack & industry | ❌ Dev-only | ❌ API-only | ❌ Dev-only | ❌ Generic SOP | ❌ Manual prompt |
| **8 Guide Types Generated Automatically** | ✅ Overview, API, Ops, Install, Troubleshooting, Privacy/PII, Release Notes, Product Guide | ⚠️ API + MDX | ⚠️ API + Guides | ⚠️ Code wikis | ⚠️ UI clicks only | ⚠️ Manual |
| **Multi-Language Inspector SDKs** | ✅ Node, Python (FastAPI/WSGI), Go (`/__docos/manifest`) | ❌ None | ❌ None | ❌ None | ❌ None | ❌ None |
| **Live API & CLI Runtime Proof** | ✅ `[VERIFIED LIVE]` & `[VERIFIED CLI]` blocks | ⚠️ Explorer only | ✅ Explorer | ❌ Static | ❌ None | ⚠️ Manual |
| **Multi-Step Playwright UI + Red-Box Highlights** | ✅ Automated step screenshots (`04-ui-walkthrough.mdx`) | ❌ None | ❌ None | ❌ None | ⚠️ Manual click recording | ❌ None |
| **Git Drift + Surgical Patch + Code-Ref Linter** | ✅ SHA-256 + CI gate + `broken-code-ref` lint | ⚠️ PR agent | ⚠️ Linter | ✅ Code-coupled | ❌ None | ❌ Manual |
| **Versioned Releases & Client Portal Bundles** | ✅ `releases/<v>/`, `client-release/<v>/`, Try-It Portal, Branded PDF | ✅ Cloud versioning | ✅ Cloud versioning | ❌ None | ❌ None | ❌ None |
| **Confluence & Notion Auto-Push + `llms.txt` / MCP** | ✅ All-in-one (`llms.txt`, `llms-full.txt`, MCP, Confluence/Notion push) | ✅ `llms.txt` + MCP | ⚠️ Web only | ⚠️ Wiki | ⚠️ Embed/PDF | ❌ Raw `.md` |
| **Pricing** | **\$39 / \$99 / \$199** *(50%+ cheaper, 20% off yearly)* | Free → **\$450+/mo** | Free → **\$399+/mo** | Team/Enterprise | \$23–\$29+/seat/mo | \$20+/mo |

---

## 2. Where DocKernel Clearly Beats Every Category

1. **vs. Mintlify & ReadMe (\$399–\$450+/mo Cloud Portals):**
   * DocKernel is **50%+ cheaper even at the top Scale & Compliance tier (\$199/mo)**, runs **100% local/air-gapped**, supports **8 industries** (not just software APIs), and adds **automated Playwright UI guides, Installation/Troubleshooting/Privacy docs, and Branded PDFs**—while still exporting an **Interactive Try-It Portal** + `llms.txt` + MCP.
2. **vs. Swimm (Code-Coupled Wikis):**
   * DocKernel matches Swimm's code-reference verification (`snippet-verifier.mjs`) and Git drift tracking, then goes further with **live HTTP/CLI proof, Playwright UI capture, and client-facing release bundles**.
3. **vs. Scribe & Guidde (Manual UI Recorders):**
   * Scribe breaks whenever a button moves and requires manual re-recording. DocKernel **reads the code, discovers routes/SDKs, runs Playwright flows automatically**, and ties everything to Git drift.
4. **vs. Cursor & Claude Code (Coding IDEs):**
   * Coding agents write raw `.md` files in a chat window. DocKernel gives teams a **4K 3-pane Studio, Industry Guide Advisor, Compliance Linter, Versioned Release Snapshots, and 1-click Client Portals**.

---

## 3. Remaining Gaps to Become #1 in Market (Next Horizon)

1. **Signed Desktop Installers (`.exe` / `.dmg`):** [electron-main.cjs](file:///c:/avana-family-recovery-v3/staging/technical-documentation-os/desktop/electron-main.cjs) is ready, but needs Electron build/code-signing for zero-terminal enterprise rollout.
2. **Tree-Sitter AST + Local Vector RAG:** Upgrade regex/TF-IDF to Tree-sitter ASTs + local vector embeddings for 10,000+ file monorepos.
3. **Built-in Live MCP Server (`dockernel mcp`):** Let Cursor/Claude Code query DocKernel's verified index directly over stdio/SSE.
4. **Stripe Licensing & `techwrittech.com` Staging Deploy:** Wire Stripe checkout for the **\$19 / \$49 / \$129** tiers when ready to move beyond local staging.
