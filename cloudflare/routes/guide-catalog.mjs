export const DEMO_FILES = {
  'docs/01-overview.mdx': `---
title: "Architecture & Product Overview"
version: "v2.5.0"
status: "verified"
---

# Architecture & Product Overview

DocKernel is a **100% Local-First Technical Documentation OS** that scans source code, OpenAPI specs, SQL/Prisma schemas, and legacy SOPs to generate runtime-verified documentation, interactive portals, and branded A4 PDFs.

## Key Capabilities

- **Zero-Upload Local Scanning:** Runs \`npx dockernel studio .\` on your machine while automatically excluding \`.env\`, \`.pem\`, and private keys.
- **Runtime Proof (\`[VERIFIED LIVE]\`):** Executes real HTTP/CLI checks and embeds verified status codes and latency directly into your guides.
- **Gap & Contradiction Auditor:** Compares legacy docs or roadmaps against active routes and environment variables to generate 1-click MDX patches.
- **Multi-Signer Release Control:** Enforces 2/2 distinct role sign-offs (Technical Lead + Reviewer) before publishing to the white-label Client Portal.

> **[VERIFIED LIVE]** \`GET /api/health\` -> **HTTP 200 OK** (12ms) &bull; Compliance Score: **100/100**

\`\`\`mermaid
flowchart LR
  User["Client / Developer"] --> Studio["3-Pane Local Studio"]
  Studio --> Scanner["AST + OpenAPI + SQL Scanner"]
  Studio --> Runner["Live API & Playwright Runner"]
  Runner --> Gate["2/2 Multi-Signer Release Gate"]
  Gate --> Portal["Branded Client Portal + A4 PDF"]
\`\`\`
`,
  'docs/02-api-reference.mdx': `---
title: "API & Webhook Reference"
version: "v2.5.0"
status: "verified"
---

# API & Webhook Reference

All external CLI and CI/CD calls authenticate using a SHA-256-hashed \`dk_live_...\` Workspace API Token in the \`Authorization\` header.

## Authentication

\`\`\`bash
curl -X POST "https://www.techwrittech.com/api/workspace/state?org=acme" \\
  -H "Authorization: Bearer dk_live_xxxxxxxx" \\
  -H "Content-Type: application/json" \\
  -d '{"docs":{"docs/01-overview.mdx":"# Updated"}}'
\`\`\`

## Core Endpoints

| Method | Path | Tier Gate | Purpose |
| :--- | :--- | :--- | :--- |
| \`GET\` | \`/api/health\` | Public | Service health & edge region check |
| \`POST\` | \`/api/workspace/tokens\` | Workspace | Issue SHA-256 \`dk_live_\` sync token |
| \`POST\` | \`/api/workspace/state\` | Starter+ | Push finished \`.mdx\` docs & proofs |
| \`POST\` | \`/api/workspace/plan-from-doc\` | All | Audit legacy docs & build MDX patches |
| \`POST\` | \`/api/integrations/github/webhook\` | Pro / Scale | Post PR drift-check comments |

## Example Response (\`200 OK\`)

\`\`\`json
{
  "ok": true,
  "org": "acme",
  "plan": "scale",
  "docCount": 10,
  "updatedAt": "2026-12-16T12:00:00.000Z"
}
\`\`\`

## Standard Error Responses (\`401\` / \`402\` / \`429\`)

| HTTP Status | Error Code | Sample Payload |
| :--- | :--- | :--- |
| \`401 Unauthorized\` | \`INVALID_TOKEN\` | \`{"ok":false,"code":"INVALID_TOKEN","error":"Invalid or revoked dk_live_ token"}\` |
| \`402 Payment Required\` | \`PAYMENT_REQUIRED\` | \`{"ok":false,"code":"PAYMENT_REQUIRED","requiredPlan":"pro","upgradeUrl":"https://avanananban.com/pricing?product=dockernel&plan=pro"}\` |
| \`429 Too Many Requests\` | \`RATE_LIMITED\` | \`{"ok":false,"code":"RATE_LIMITED","retryAfterSec":60}\` |
`,
  'docs/03-architecture-diagrams.mdx': `---
title: "System Architecture & Data Flow"
version: "v2.5.0"
status: "verified"
---

# System Architecture & Data Flow

DocKernel separates **local source inspection** from **edge portal delivery** so proprietary source code never leaves your engineering environment.

## Hybrid Privacy Flow

\`\`\`mermaid
flowchart TD
  Repo["Local Codebase (.env excluded)"] --> CLI["npx dockernel push"]
  CLI --> Hash["SHA-256 Token Verification"]
  Hash --> KV["Cloudflare Edge KV (Docs + Proofs)"]
  KV --> Portal["White-Label Client Portal (/w/org/portal)"]
  KV --> Agents["llms.txt + MCP + attestation.json"]
\`\`\`

## Security Boundaries

1. **Local Machine / CI Runner:** Reads source AST, SQL schemas, and OpenAPI YAML; strips secrets before any artifact is emitted.
2. **Cloud Edge:** Stores only finished \`.mdx\` guides, 4K SVG diagrams, and signed SHA-256 attestations.
`,
  'docs/04-installation-guide.mdx': `---
title: "Installation & CI/CD Setup Guide"
version: "v2.4.0"
status: "verified"
---

# Installation & CI/CD Setup Guide

Get DocKernel running locally or inside your CI/CD pipeline in under 2 minutes.

## 1. Prerequisites

- **Node.js** \`>= 18.0.0\`
- Optional: **Ollama** for 100% offline local LLM drafting, or a BYOK API key (OpenAI / Anthropic / Gemini).

## 2. Quickstart (Local Studio)

\`\`\`bash
# Launch the 3-Pane Local Studio inside your project
npx dockernel studio .

# Run deterministic lint & compliance checks
npx dockernel lint .

# Push finished docs & proofs to your Cloud Portal
npx dockernel push --dir . --org my-org --token dk_live_xxx
\`\`\`

## 3. Environment Variables

| Variable | Scope | Description |
| :--- | :--- | :--- |
| \`DOCKERNEL_API_TOKEN\` | CI / Terminal | Workspace \`dk_live_\` bearer token |
| \`RAZORPAY_WEBHOOK_SECRET\` | Billing Edge | HMAC-SHA256 signature verification key |
| \`DOCOS_PRESET\` | Local / CI | Industry preset (\`fintech\`, \`healthtech\`, \`saas-api\`) |
`,
  'docs/05-troubleshooting.mdx': `---
title: "Troubleshooting & Runbook"
version: "v2.4.0"
status: "verified"
---

# Troubleshooting & Runbook

Use this verified runbook to diagnose and resolve common CLI, API, and release-gate errors.

## HTTP & CLI Recovery Matrix

| Symptom | Root Cause | Verified Fix |
| :--- | :--- | :--- |
| \`HTTP 401 Invalid Token\` | Missing, mistyped, or revoked \`dk_live_\` token | Regenerate a token in \`/dashboard\` and update \`DOCKERNEL_API_TOKEN\` |
| \`HTTP 402 Payment Required\` | Feature requires Pro/Scale or 15-day trial ended | Upgrade workspace via Razorpay checkout (\`avanananban.com/pricing?product=dockernel\`) |
| \`Lint Failed: TODO found\` | Placeholder \`TODO\` / \`TBD\` text left in MDX | Replace placeholders or run \`Gap Auditor\` 1-click patch |
| \`Release Blocked (1/2)\` | Missing second distinct role sign-off | Have a Reviewer or Technical Lead sign off in \`/dashboard\` |

## Diagnostic Commands

\`\`\`bash
npx dockernel scan .
npx dockernel ci-check .
npx dockernel lint .
\`\`\`
`,
  'docs/06-privacy-data-policy.mdx': `---
title: "Privacy, Security & Compliance Policy"
version: "v2.4.0"
status: "verified"
---

# Privacy, Security & Compliance Policy

DocKernel enforces strict data minimization, regional compliance presets, and cryptographic release governance.

## Core Controls

- **Secret Exclusion:** \`.env\`, \`.pem\`, \`.key\`, and credential files are never read or uploaded.
- **2/2 Multi-Signer Lock:** Security, Privacy, and API Reference documents require two distinct roles (e.g., Technical Lead + Reviewer) before release.
- **Regional Compliance Packs:** Supports India DPDP Act 2023 + GST (SAC 998314), US SOC 2 / HIPAA / CCPA, EU GDPR, UK-GDPR, UAE PDPL, and Singapore PDPA.
- **Signed Agent Attestations:** Every release pairs \`llms.txt\` and \`mcp-manifest.json\` with a verifiable SHA-256 \`attestation.json\`.
`,
  'docs/03-operations-guide.mdx': `---
title: "Operations, Data & Runbook"
version: "v2.4.0"
status: "verified"
---

# Operations, Data & Runbook

## Standard Operating Checklist

1. **Local Verification:** Run \`npx dockernel scan .\` before every release.
2. **Backup & Disaster Recovery:** Daily encrypted snapshots retained for 30 days (**RPO <= 1h**, **RTO <= 30m**).
3. **Monitoring & Alerts:** Escalate P1 on 2 consecutive \`/api/health\` failures or >1% 5xx rate.
`,
  'docs/07-security-auth-compliance.mdx': `---
title: "Security, Authentication & Compliance"
version: "v2.4.0"
status: "verified"
---

# Security, Authentication & Compliance

## 1. Authentication & RBAC Matrix

| Role | View Docs | Edit & Generate | Approve & Release |
| :--- | :---: | :---: | :---: |
| **Client** | Yes | Review/Request only | Accept Deliverable |
| **Technical Writer** | Yes | Yes | Submit for Review |
| **Reviewer / QA** | Yes | Inline Comments | Verify Fixes |
| **Technical Lead / Manager** | Yes | Yes | **2/2 Final Sign-Off** |

## 2. Webhook Signature Verification (HMAC-SHA256)

Verify \`X-Webhook-Signature\` against raw request bytes in constant time and reject timestamps older than 5 minutes.
`,
  'docs/08-product-user-guide.mdx': `---
title: "Product & End-User Guide"
version: "v2.4.0"
status: "verified"
---

# Product & End-User Guide

## Role-Based User Journeys

1. **Workspace Owner / Lead:** Connects repo, locks industry preset, completes **2/2** sign-off, and publishes to the Branded Client Portal.
2. **Developer / Writer:** Syncs OpenAPI/Prisma changes and attaches \`[VERIFIED LIVE]\` API proofs.
3. **Client Stakeholder:** Inspects guides, tests endpoints in Try-It, and submits **Accept** or **Request Revision** feedback.
`,
  'docs/09-quickstart-sdk-examples.mdx': `---
title: "5-Minute Quickstart & SDK Examples"
version: "v2.4.0"
status: "verified"
---

# 5-Minute Quickstart & SDK Examples

\`\`\`bash
curl -X GET "https://api.example.com/api/health" \\
  -H "Authorization: Bearer <ACCESS_TOKEN>"
\`\`\`

- **Webhook Retries:** Exponential backoff (**1m, 5m, 30m, 2h**) with idempotent \`event.id\` deduplication.
`,
  'docs/10-changelog-migration.mdx': `---
title: "Release Notes & Migration Guide"
version: "v2.4.0"
status: "verified"
---

# Release Notes & Migration Guide

- **Notice Window:** Deprecated endpoints remain operational for **90 days** with \`Deprecation: true\` headers.
- **Upgrade Checklist:** Run \`dockernel scan .\`, \`dockernel verify <url>\`, and export updated \`DocKernel-Manual.pdf\`, \`llms.txt\`, and \`attestation.json\`.
`,
};

export function getRecommendedGuides(preset, complianceTitle) {
  return [
    { id: 'overview', fileName: 'docs/01-overview.mdx', title: 'Architecture Overview', priority: 'required', reason: 'Core architecture, Glossary & SLA' },
    { id: 'api-reference', fileName: 'docs/02-api-reference.mdx', title: 'API Reference', priority: 'required', reason: 'Endpoints, cURL examples & error catalog' },
    { id: 'operations', fileName: 'docs/03-operations-guide.mdx', title: 'Operations & Runbook', priority: 'required', reason: 'Data models, RPO/RTO & alerts' },
    { id: 'installation', fileName: 'docs/04-installation-guide.mdx', title: 'Installation Guide', priority: 'required', reason: 'Setup, migrations & smoke check' },
    { id: 'troubleshooting', fileName: 'docs/05-troubleshooting.mdx', title: 'Troubleshooting Guide', priority: 'required', reason: 'Error diagnostics, FAQ & SLA matrix' },
    { id: 'privacy', fileName: 'docs/06-privacy-data-policy.mdx', title: complianceTitle, priority: 'required', reason: "Industry preset: ${preset}" },
    { id: 'security', fileName: 'docs/07-security-auth-compliance.mdx', title: 'Security, Auth & Compliance', priority: 'required', reason: 'RBAC matrix & HMAC webhook security' },
    { id: 'product-guide', fileName: 'docs/08-product-user-guide.mdx', title: 'Product & End-User Guide', priority: 'required', reason: 'Role journeys & plan quotas' },
    { id: 'quickstart', fileName: 'docs/09-quickstart-sdk-examples.mdx', title: '5-Minute Quickstart & SDKs', priority: 'required', reason: 'cURL, Node.js & Python examples' },
    { id: 'changelog', fileName: 'docs/10-changelog-migration.mdx', title: 'Release Notes & Migration', priority: 'required', reason: 'Versioning & deprecation policy' },
  ];
}
