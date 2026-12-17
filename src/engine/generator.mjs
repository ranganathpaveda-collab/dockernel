import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadDocosIndex, saveDocosIndex } from './scanner.mjs';
import { loadOrgPolicy } from './policy-engine.mjs';
import { getRegionalComplianceProfile } from './regional-compliance.mjs';
import { CANONICAL_GUIDE_CATALOG, autoFormatAndFixDoc } from '../shared/editorial-rubric.mjs';
import { applyStyleMemory } from '../shared/learning-loop.mjs';
import { classifyAssetIntent, renderAssetMarkerBlock } from './asset-router.mjs';

const INDUSTRY_PRESETS = {
  'all-purpose': {
    label: 'All-Industry Product Docs',
    audience: 'End users, administrators, and technical teams',
    sections: ['Product Overview', 'Core Workflows', 'Technical Reference', 'Troubleshooting'],
  },
  'saas-api': {
    label: 'SaaS & Developer APIs',
    audience: 'External developers, integrators, and AI coding agents',
    sections: ['Architecture Overview', 'API Reference', 'Quickstart', 'Authentication & Errors'],
  },
  fintech: {
    label: 'FinTech, Banking & Payments',
    audience: 'Payment integrators, risk/compliance auditors, and platform engineers',
    sections: ['Ledger & Payment Flows', 'API & Idempotency', 'Audit & PCI Controls', 'Reconciliation Runbook'],
  },
  healthtech: {
    label: 'HealthTech & Clinical Systems',
    audience: 'Clinicians, EHR integrators, and HIPAA compliance officers',
    sections: ['Clinical Workflows', 'PHI Data Governance', 'Access Controls', 'Recovery & Downtime SOP'],
  },
  'manufacturing-iot': {
    label: 'Manufacturing, IoT & Hardware',
    audience: 'Field technicians, plant operators, and firmware/gateway engineers',
    sections: ['Device & Gateway Setup', 'Safety & Lockout SOP', 'CLI Diagnostics', 'Telemetry Policy'],
  },
  ecommerce: {
    label: 'E-Commerce & Retail Platforms',
    audience: 'Store admins, checkout integrators, and operations teams',
    sections: ['Storefront & Checkout', 'Catalog & Order APIs', 'Webhook Recovery', 'Customer Privacy'],
  },
  'enterprise-it': {
    label: 'Enterprise IT & Internal Systems',
    audience: 'Internal engineering, DevOps, and platform teams',
    sections: ['System Architecture', 'Data Model & Schemas', 'Runbooks & Deployment', 'Ownership'],
  },
  'regulated-sop': {
    label: 'Regulated / Legal / GovTech (ISO & SOC2)',
    audience: 'Compliance auditors, QA, operations, and legal teams',
    sections: ['Purpose & Scope', 'Standard Operating Procedure', 'Audit Trail & Controls', 'Verification Evidence'],
  },
};

export function getIndustryPresets() {
  return INDUSTRY_PRESETS;
}

const INDUSTRY_DOMAIN_PROFILES = {
  'all-purpose': {
    overviewBody: '- **Cross-Functional Alignment:** Connects product architecture, developer APIs, end-user workflows, and compliance governance in a single source of truth.\n- **Lifecycle Coverage:** Covers onboarding, daily operations, troubleshooting, and release attestation.',
    operationsBody: '- **Release Readiness:** Verify all 10 guides pass `dockernel lint .` (100/100) before publishing to the Client Portal.\n- **Change Management:** Record peer review and lead sign-off in `.docos/audit-log.jsonl`.',
    securityBody: '- **Baseline Governance:** Enforce role-based access control, TLS 1.3 transport, and automated `.env`/`.pem`/`.key` secret exclusion.',
  },
  'saas-api': {
    overviewBody: '- **Multi-Tenant SaaS Isolation:** Tenant workspaces enforce scoped Bearer JWTs, per-tenant rate limits, and idempotent mutation keys.\n- **Developer & AI Readiness:** Exports OpenAPI-aligned endpoints alongside `llms.txt` and `mcp-manifest.json` for AI coding agents.',
    operationsBody: '- **API Contract Monitoring:** Run `dockernel ci-check` on every pull request to catch route drift before deployment.\n- **Webhook Reliability:** Monitor HMAC-SHA256 webhook delivery queues and dead-letter retries.',
    securityBody: '- **API & Tenant Security:** Enforce scoped OAuth2/JWT claims, `Idempotency-Key` replay protection, and constant-time webhook signature verification.',
  },
  fintech: {
    overviewBody: '- **Ledger & Payment Integrity:** Double-entry ledger states, atomic settlement transitions, and strict idempotency across checkout and payout flows.\n- **Audit & Regulatory Readiness:** Built for PCI-DSS, RBI/NPCI, and statutory GST/tax reconciliation.',
    operationsBody: '- **Daily Reconciliation Runbook:** Reconcile gateway settlement webhooks against internal `Invoice` / `Transaction` ledger records every 24 hours.\n- **Idempotency & Dispute Handling:** Never retry non-idempotent debit calls without a deterministic `Idempotency-Key`.',
    securityBody: '- **PCI-DSS & Financial Controls:** Zero plaintext PAN/CVV storage, HSM-backed key rotation every 90 days, and dual-control (2/2) approval for payout/billing changes.',
  },
  healthtech: {
    overviewBody: '- **Clinical & EHR Interoperability:** Structured patient/encounter workflows aligned with HL7 FHIR / REST integration boundaries.\n- **PHI Boundary Enforcement:** Separates Protected Health Information (PHI) from application telemetry and logs.',
    operationsBody: '- **Downtime & Clinical Continuity SOP:** Maintain read-only clinical fallback procedures and verified backup restoration (**RTO <= 30m**).\n- **PHI Redaction Check:** Audit all diagnostic logs and exported documentation to confirm zero PHI leakage.',
    securityBody: '- **HIPAA & PHI Safeguards:** Enforce Business Associate Agreement (BAA) subprocessor tracking, minimum-necessary RBAC, and AES-256-GCM encryption at rest.',
  },
  'manufacturing-iot': {
    overviewBody: '- **Edge, Gateway & Cloud Topology:** Documents telemetry ingestion from field sensors/PLCs through edge gateways to cloud storage.\n- **Field & Plant Safety:** Combines firmware/CLI diagnostics with physical equipment lockout/tagout (LOTO) procedures.',
    operationsBody: '- **Safety & Lockout SOP:** Always verify hardware de-energization and maintenance mode before flashing gateway firmware.\n- **OTA & Edge Diagnostics:** Validate gateway heartbeat (`/api/health`) and offline buffer replay after network recovery.',
    securityBody: '- **Device Identity & Telemetry Security:** Mutual TLS (mTLS) device certificates, signed firmware manifests, and isolated OT/IT network segmentation.',
  },
  ecommerce: {
    overviewBody: '- **Storefront, Cart & Checkout Flow:** End-to-end catalog indexing, inventory reservation, payment capture, and order fulfillment.\n- **Peak-Traffic Resilience:** Designed for flash-sale concurrency, cart idempotency, and asynchronous order webhooks.',
    operationsBody: '- **Webhook & Order Recovery:** Replay missed payment/shipping webhooks idempotently and reconcile stuck `pending` orders every 15 minutes.\n- **Catalog & Tax Sync:** Verify SKU pricing, inventory locks, and regional tax rules prior to promotional events.',
    securityBody: '- **Customer Privacy & Checkout Security:** Tokenized payment intents, GDPR/CCPA customer erasure workflows, and bot/rate-limit protection on checkout.',
  },
  'enterprise-it': {
    overviewBody: '- **Internal Platform & Service Ownership:** Clear service boundaries, upstream/downstream dependencies, and database schema governance.\n- **SRE & Change Control:** Standardizes deployment runbooks, on-call escalation, and architectural decision records.',
    operationsBody: '- **Runbook & Incident Ownership:** Every service maps to an owning team, P1–P3 escalation SLA, and verified rollback command.\n- **Schema & Dependency Audits:** Review Prisma/SQL migrations and outbound third-party hosts on every release.',
    securityBody: '- **Enterprise IAM & Auditability:** SSO/RBAC enforcement, least-privilege service accounts, and immutable `.docos/audit-log.jsonl` change logs.',
  },
  'regulated-sop': {
    overviewBody: '- **Purpose, Scope & Controlled Vocabulary:** Formal document control with versioned approvals, effective dates, and statutory compliance mapping.\n- **Audit-Ready Evidence:** Pairs every SOP step with cryptographic SHA-256 attestation (`docs/attestation.json`) and live verification proof.',
    operationsBody: '- **2/2 Multi-Signer Verification:** No SOP revision may be published without independent Technical Lead + QA/Reviewer sign-off.\n- **Periodic Compliance Review:** Re-run `dockernel lint .` and archival snapshots on every regulatory audit cycle.',
    securityBody: '- **ISO 27001 / SOC2 / GovTech Controls:** Immutable approval signatures, strict secret exclusion, and traceable evidence retention for 365+ days.',
  },
};

/**
 * Call local Ollama or BYOK LLM if configured; otherwise return null for deterministic fallback.
 */
async function callAiProvider({ provider, model, apiKey, prompt }) {
  if (provider === 'ollama') {
    const baseUrl = process.env.OLLAMA_HOST || 'http://127.0.0.1:11434';
    const res = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: model || 'qwen2.5-coder:7b',
        prompt,
        stream: false,
      }),
    });
    if (!res.ok) throw new Error(`Ollama error (${res.status})`);
    const data = await res.json();
    return data.response;
  }

  if (provider === 'byok-openai' && apiKey) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: model || 'gpt-4o-mini',
        messages: [
          { role: 'system', content: 'You are DocKernel. Write concise, accurate MDX technical documentation grounded strictly in the provided workspace scan.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
      }),
    });
    if (!res.ok) throw new Error(`OpenAI API error (${res.status})`);
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  }

  if (provider === 'byok-anthropic' && apiKey) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: model || 'claude-3-5-sonnet-latest',
        max_tokens: 2048,
        messages: [{ role: 'user', content: prompt }],
      }),
    });
    if (!res.ok) throw new Error(`Anthropic API error (${res.status})`);
    const data = await res.json();
    return data.content?.[0]?.text || '';
  }

  if (provider === 'byok-gemini' && apiKey) {
    const geminiModel = model || 'gemini-2.5-flash';
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });
    if (!res.ok) throw new Error(`Gemini API error (${res.status})`);
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  }

  return null;
}

/**
 * Build deterministic Mermaid architecture diagram from scan results.
 */
function buildArchitectureMermaid(scan) {
  const lines = ['flowchart LR'];
  lines.push(`  User["User / Client"] --> App["${scan.projectName}"]`);
  if (scan.routes.length > 0) {
    lines.push(`  App --> API["API Layer (${scan.routes.length} routes)"]`);
  }
  if (scan.tables.length > 0) {
    lines.push(`  App --> DB[("Database (${scan.tables.length} tables)")]`);
  }
  if (scan.specFiles.length > 0) {
    lines.push(`  App --> Specs["OpenAPI / Specs (${scan.specFiles.length})"]`);
  }
  return lines.join('\n');
}

/**
 * Build deterministic MDX docs when running offline without an LLM, or as structured base.
 */
function buildDeterministicOverviewMdx(scan, presetKey) {
  const preset = INDUSTRY_PRESETS[presetKey] || INDUSTRY_PRESETS['all-purpose'];
  const mermaid = buildArchitectureMermaid(scan);
  const langList = scan.languages.length ? scan.languages.join(', ') : 'General / Multi-format';
  const routeCount = (scan.routes || []).length;
  const tableCount = (scan.tables || []).length;

  const domainGroups = new Map();
  for (const f of scan.sourceFiles || []) {
    const parts = String(f.path || '').split('/');
    const groupKey = parts.length >= 2 && (parts[0] === 'app' || parts[0] === 'src') ? `${parts[0]}/${parts[1]}` : parts[0];
    if (!domainGroups.has(groupKey)) domainGroups.set(groupKey, { files: 0, routes: 0, exports: 0, sample: f.path });
    const g = domainGroups.get(groupKey);
    g.files += 1;
    g.routes += (f.routes || []).length;
    g.exports += (f.exports || []).length;
  }
  const topModules = Array.from(domainGroups.entries())
    .sort((a, b) => b[1].files - a[1].files)
    .slice(0, 15)
    .map(([grp, g]) => `- **\`${grp}/\`** contains ${g.files} source file(s), ${g.exports} exported symbol(s), and ${g.routes} API route(s), anchored by \`${g.sample}\`.`)
    .join('\n');

  return `---
title: "${scan.projectName} — ${preset.label}"
generatedBy: "DocKernel"
preset: "${presetKey}"
generatedAt: "${new Date().toISOString()}"
---

# ${scan.projectName}

> **Preset:** ${preset.label}  
> **Target Audience:** ${preset.audience}  
> **Detected Stack:** ${langList}

## 1. Architecture Overview

\`\`\`mermaid
${mermaid}
\`\`\`

## 2. Workspace Coverage Summary

| Metric | Count |
| :--- | :--- |
| Source Files Scanned | ${scan.summary.totalSourceFiles} |
| Discovered API Routes | ${routeCount} |
| Database Tables / Models | ${tableCount} |
| Drifted Files | ${scan.summary.driftedCount} |
| Undocumented Files | ${scan.summary.undocumentedCount} |

## 3. Discovered Modules

DocKernel scans each source file to track exports, routes, and documentation coverage.

${topModules || '_No source modules discovered yet._'}

## 4. Glossary & Key Concepts

| Term | Definition |
| :--- | :--- |
| **Tenant / Workspace** | Isolated logical boundary for an organization, its API credentials, and data records. |
| **Idempotency Key** | Client-supplied unique header (\`Idempotency-Key\`) preventing duplicate mutations on retries. |
| **Live Proof (\`[VERIFIED LIVE]\`)** | Cryptographically timestamped HTTP check verifying an endpoint against a running instance. |
| **Webhook Signature** | HMAC-SHA256 digest (\`X-Webhook-Signature\`) used to authenticate inbound event payloads. |

## 5. System Requirements & SLA Targets

- **Availability Target:** Production API endpoints maintain 99.9% monthly uptime.
- **API Latency SLO:** Read endpoints respond in under 250ms (P95). Mutation endpoints respond in under 600ms (P95).
- **Runtime & Storage:** The platform runs on ${langList} with TLS 1.3 transport and encrypted storage.

## 6. Stakeholder RACI Matrix

| Activity | Technical Writer | Engineering Lead | Compliance Reviewer | Client / Ops |
| :--- | :---: | :---: | :---: | :---: |
| **API & Architecture Sync** | **R** | **A** | **C** | **I** |
| **Compliance & PII Sign-Off** | **C** | **C** | **A / R** | **I** |
| **Production Portal Release** | **R** | **A** | **C** | **I** |

## 7. Industry Domain Architecture (${preset.label})

- **Focus Pillars:** Teams organize docs around ${preset.sections.join(', ')}.
${(INDUSTRY_DOMAIN_PROFILES[presetKey] || INDUSTRY_DOMAIN_PROFILES['all-purpose']).overviewBody}
`;
}

function buildDeterministicApiMdx(scan) {
  const routes = scan.routes || [];
  const rows = routes
    .map((r) => `| \`${r.method}\` | \`${r.path}\` | \`${r.source}\` |`)
    .join('\n');

  const exampleBlocks = routes.slice(0, 6).map((r) => {
    const sampleObj = {};
    for (const f of r.requestFields || []) {
      sampleObj[f.name] = f.type === 'integer' || f.type === 'number' ? 100 : f.type === 'boolean' ? true : `<${f.name}>`;
    }
    const bodyJson = Object.keys(sampleObj).length ? JSON.stringify(sampleObj) : '{"sample": true}';
    const bodyFlag = ['POST', 'PUT', 'PATCH'].includes(r.method)
      ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '${bodyJson}'`
      : '';
    const schemaTable = (r.requestFields || []).length
      ? `\n\n| Field | Type | Required | Description |\n| :--- | :--- | :---: | :--- |\n${r.requestFields.map((f) => `| \`${f.name}\` | \`${f.type}\` | ${f.required ? 'Yes' : 'No'} | ${f.description || 'Request field'} |`).join('\n')}`
      : '';
    const respLine = (r.responses || []).length
      ? `\n\n**Responses:** ${r.responses.map((rv) => `\`${rv.status}\` (${rv.description})`).join(' · ')}`
      : '';
    const sumLine = r.summary ? `\n\n${r.summary}` : '';
    return `### \`${r.method} ${r.path}\`${sumLine}${schemaTable}${respLine}\n\n\`\`\`bash\ncurl -X ${r.method} "https://api.example.com${r.path}" \\\n  -H "Authorization: Bearer <ACCESS_TOKEN>"${bodyFlag}\n\`\`\``;
  }).join('\n\n');

  return `---
title: "${scan.projectName} — API & Endpoint Reference"
generatedBy: "DocKernel"
---

# API & Endpoint Reference

Discovered **${routes.length}** endpoints across the local workspace.

## Authentication & Request Headers

All protected endpoints require a scoped Bearer token or API key:

| Header | Required | Example | Purpose |
| :--- | :--- | :--- | :--- |
| \`Authorization\` | Yes | \`Bearer <ACCESS_TOKEN>\` | Tenant-scoped JWT or API token |
| \`Content-Type\` | For POST/PUT | \`application/json\` | JSON request payload encoding |
| \`Idempotency-Key\` | Recommended | \`idem_2026_001\` | Safe retry protection for mutations |

## Endpoint Inventory

| Method | Path | Source File |
| :--- | :--- | :--- |
${rows || '| - | _No routes detected_ | - |'}

## Endpoint Request Examples (cURL)

${exampleBlocks || '_No API routes detected to generate cURL examples._'}

## Pagination, Filtering & Rate Limits

- **Pagination:** List endpoints accept \`?page=1&limit=25\` (max \`100\` per page) and return \`total\`, \`page\`, and \`hasMore\`.
- **Rate Limiting:** Default \`120 requests/min\` per workspace token; bursts return \`HTTP 429\` with a \`Retry-After\` header.

## Standard HTTP Error Code Catalog

| Status | Code | Meaning & Resolution |
| :--- | :--- | :--- |
| \`400\` | \`BAD_REQUEST\` | Validate JSON body fields and required query parameters. |
| \`401\` | \`UNAUTHORIZED\` | Missing, expired, or invalid Bearer token. |
| \`403\` | \`FORBIDDEN\` | Authenticated role lacks permission for this workspace resource. |
| \`404\` | \`NOT_FOUND\` | Target resource ID or route does not exist. |
| \`429\` | \`RATE_LIMITED\` | Back off exponentially using the \`Retry-After\` header. |
| \`500\` | \`INTERNAL_ERROR\` | Inspect server logs and run \`dockernel verify\` on \`/api/health\`. |

## Live Verification

Use the **Live Product Runner** in the right pane (or \`tech-doc-os verify <url>\`) to execute real HTTP checks and attach verified response payloads here.

## Webhook Retry Payload Schema

\`\`\`json
{
  "eventId": "evt_01J9X8K2M",
  "eventType": "invoice.paid",
  "attempt": 1,
  "signatureHeader": "X-Signature-256",
  "backoffSchedule": ["1m", "5m", "30m", "2h"]
}
\`\`\`
`;
}

function isHardwareContext(scan, presetKey = 'all-purpose') {
  return presetKey === 'manufacturing-iot' || presetKey === 'regulated-sop' || Boolean(scan?.hardwareSignals?.isHardwareRepo);
}

function buildDeterministicSopMdx(scan, presetKey) {
  const preset = INDUSTRY_PRESETS[presetKey] || INDUSTRY_PRESETS['all-purpose'];
  const tableList = scan.tables.length
    ? scan.tables.map((t) => `- \`${t}\``).join('\n')
    : '_No SQL tables or Prisma models detected._';
  const hwMode = isHardwareContext(scan, presetKey);
  const hwOpsBlock = hwMode
    ? `\n### Device Telemetry & OTA Operations\n\n- **Connectivity Checks:** Verify MQTT broker heartbeat, serial port health, and watchdog timer status before field dispatch.\n- **OTA Rollback:** Revert failed firmware images to the signed golden slot and confirm telemetry recovery within 60 seconds.\n`
    : '';

  return `---
title: "${scan.projectName} — Operations & Data Guide"
preset: "${presetKey}"
---

# Operations, Data & Runbook (${preset.label})

## Data Models & Tables

${tableList}

## Standard Operating Checklist

1. **Local Verification:** Run \`tech-doc-os scan .\` before every release to detect documentation drift.
2. **Runtime Proof:** Execute \`tech-doc-os verify <staging-url>\` to validate endpoints and capture live responses.
3. **Export:** Generate \`llms.txt\` and static portals directly into \`/docs\`.

## Backup, Disaster Recovery & Rollback Runbook

- **Automated Backups:** Daily encrypted database snapshots retained for 30 days (**RPO:** <= 1 hour, **RTO:** <= 30 minutes).
- **Release Rollback:** Restore previous verified documentation/deployment snapshot via \`.docos/audit-log.jsonl\` or platform release tag.

## Monitoring & Alert Thresholds

| Signal | Warning Threshold | Critical Action |
| :--- | :--- | :--- |
| \`/api/health\` non-200 | 2 consecutive failures | Trigger P1 on-call alert & auto-rollback |
| HTTP 5xx error rate | > 1% over 5 minutes | Inspect logs & pause rollout |
| P95 API latency | > 800ms | Scale worker/DB pool & profile slow queries |

## On-Call Runbook & Escalation Tree

1. **Level 1 (Primary On-Call):** Verify \`/api/health\`, inspect recent error logs, and confirm database pool connectivity.
2. **Level 2 (Platform Lead):** Execute \`dockernel rollback\` or revert the latest release tag if error rate exceeds 2%.
3. **Level 3 (Security / Compliance Officer):** Engage immediately on suspected PII exposure or unauthorized access.

## Industry-Specific Operations (${preset.label})

${(INDUSTRY_DOMAIN_PROFILES[presetKey] || INDUSTRY_DOMAIN_PROFILES['all-purpose']).operationsBody}${hwOpsBlock}
`;
}

function buildDeterministicTroubleshootingMdx(scan, presetKey = 'all-purpose') {
  const envRows = (scan.envVars || []).map((v) => `- \`${v}\``).join('\n');
  const errRows = (scan.errorSignals || [])
    .slice(0, 25)
    .map((e) => `| \`${e.code}\` | ${e.message} | \`${e.source}\` |`)
    .join('\n');
  const hwMode = isHardwareContext(scan, presetKey);
  const hwDiagBlock = hwMode
    ? `\n### Hardware & Device Fault Diagnostics\n\n- **Watchdog / Brownout Reset:** Check supply rail stability, decoupling capacitors, and serial fault logs.\n- **MQTT / Serial Disconnect:** Verify baud rate, TLS device certificate validity, and broker reachability.\n`
    : '';

  return `---
title: "${scan.projectName} — Troubleshooting Guide"
generatedBy: "DocKernel"
---

# Troubleshooting Guide

## 1. Required Environment Variables

${envRows || '_No `process.env.*` variables detected in scanned files._'}

## 2. Detected Error Codes & Failure Modes

| Code | Message / Trigger | Source File |
| :--- | :--- | :--- |
${errRows || '| - | _No explicit HTTP 4xx/5xx or throw statements detected_ | - |'}

## 3. Diagnostic Commands

1. Run \`dockernel scan .\` to verify source-to-doc drift.
2. Run \`dockernel verify <endpoint-url>\` to test live API health and latency.
3. Run \`dockernel lint .\` to catch broken file references or missing configuration.

## 4. Frequently Asked Questions (FAQ)

- **Why am I receiving \`401 Unauthorized\`?** Confirm the \`Authorization: Bearer <token>\` header is present and not expired.
- **Why are \`.env\` secrets not shown in the generated docs?** DocKernel enforces strict secret exclusion for \`.env\`, \`.pem\`, and \`.key\` files.
- **How do I refresh docs after changing an API route?** Run \`dockernel scan .\` followed by \`dockernel generate .\` or trigger the GitHub PR Drift check.

## 5. Support & Escalation SLA Matrix

| Severity | Impact | First Response SLA | Escalation Path |
| :--- | :--- | :--- | :--- |
| **P1 (Critical)** | Production outage / auth down | 15 minutes | On-Call Engineering Lead |
| **P2 (High)** | Degraded API / webhook delay | 2 hours | Backend Team + Technical Lead |
| **P3 (Normal)** | Non-blocking bug or doc drift | 1 business day | Support Queue |${hwDiagBlock}
`;
}

function buildDeterministicPrivacyMdx(scan, presetKey = 'all-purpose') {
  const piiFields = scan.piiFields || [];
  const piiRows = piiFields.map((p) => `- \`${p}\``).join('\n');
  const projectToken = String(scan.projectName || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const NON_SUBPROCESSOR_HOSTS = /(?:^|\.)(?:quora\.com|reddit\.com|wa\.me|whatsapp\.com|twitter\.com|x\.com|linkedin\.com|facebook\.com|instagram\.com|youtube\.com|youtu\.be|github\.com|npmjs\.com|consciousdrops\.com|shraddhasaburipath\.com|avanananban\.com)$/i;
  const subprocessorHosts = (scan.outboundDomains || []).filter((d) => {
    const clean = String(d || '').toLowerCase().trim();
    if (!clean || NON_SUBPROCESSOR_HOSTS.test(clean)) return false;
    if (projectToken && projectToken.length >= 5 && clean.includes(projectToken)) return false;
    return true;
  });
  const domainRows = subprocessorHosts.map((d) => `- \`${d}\``).join('\n');
  const hwMode = isHardwareContext(scan, presetKey);
  const inventoryRows = piiFields.length
    ? piiFields
        .map((field) => {
          const lower = field.toLowerCase();
          const purpose = /aadhaar|dob|date_of_birth|address|ssn|passport|pan_number/.test(lower)
            ? 'KYC & Statutory Identity'
            : /email|phone/.test(lower)
              ? 'Account identity & notifications'
              : /card|bank|billing|gst|invoice/.test(lower)
                ? 'Payment & statutory invoicing'
                : /token|key|secret|password/.test(lower)
                  ? 'Authentication (never stored plaintext)'
                  : 'Application telemetry & operations';
          const retention = /token|key|secret/.test(lower) ? 'Session / Rotated 90d' : 'Active account + 365d';
          return `| \`${field}\` | ${purpose} | TLS 1.3 + AES-256-GCM | ${retention} |`;
        })
        .join('\n')
    : '| _None detected_ | N/A | TLS 1.3 + AES-256-GCM | N/A |';

  return `---
title: "${scan.projectName} — Privacy & Data Governance Policy"
generatedBy: "DocKernel"
---

# Privacy & Data Governance (Code-Grounded Draft)

> DocKernel generates this policy draft strictly from detected schemas, PII field identifiers, and outbound API hosts in \`${scan.projectName}\`.

## 1. Detected PII & Sensitive Data Fields

${piiRows || '_No common PII field names (email, phone, address, token, etc.) detected in scanned files._'}

### Verified Data Inventory, Encryption & Retention

| Field / Column | Purpose | Encryption | Retention |
| :--- | :--- | :--- | :--- |
${inventoryRows}

## 2. Detected Outbound Third-Party Hosts (Subprocessors)

${domainRows || '_No external HTTPS API hosts detected in scanned files._'}

## 3. Authentication, Encryption & Audit Controls

- **Authentication & RBAC:** Scoped role permissions (\`Technical Writer\`, \`Reviewer\`, \`Technical Lead\`, \`Manager\`, \`Client\`) with server-side token validation.
- **Encryption in Transit & At Rest:** TLS 1.3 enforced in transit; AES-256-GCM and key rotation every 90 days at rest.
- **Secret Exclusion:** DocKernel excludes \`.env\`, \`.pem\`, and \`.key\` files from documentation indexing.
- **Audit Logging & Rollback:** DocKernel records every review, approval, and release in \`.docos/audit-log.jsonl\` with instant rollback capability.
- **Database Models Audited:** ${(scan.tables || []).length} table(s)/model(s) scanned.

## 4. Data Retention, Deletion & Right-to-Erasure

- **Active Account Data:** DocKernel retains active account data for the subscription term plus a 30-day grace window.
- **Right-to-Erasure (GDPR / DPDP):** Tenant admins request hard deletion; DocKernel purges or cryptographically anonymizes PII columns within 72 hours.
- **Audit Logs:** DocKernel retains immutable compliance logs for 365 days without raw secret payloads.

## 5. Regional Compliance & Regulatory Alignment

DocKernel maps detected PII fields and retention rules to regional data-protection frameworks:

- **India (DPDP Act):** Enforces explicit consent notices and 72-hour erasure workflows for personal identifiers.
- **European Union (GDPR):** Supports data minimization, subprocessor disclosure, and right-to-erasure requests.
- **United States (SOC 2 / CCPA):** Maintains immutable audit logs and blocks unredacted secret indexing.${hwMode ? '\n- **Edge Device Telemetry:** Redacts device serials and operator PII at the local gateway before cloud upload.' : ''}
`;
}

async function resolveGitOriginUrl(rootDir) {
  try {
    const gitCfg = await fs.readFile(path.join(rootDir, '.git', 'config'), 'utf8');
    const originBlock = gitCfg.match(/\[remote\s+"origin"\][\s\S]*?(?=\n\[|$)/i);
    const urlMatch = originBlock?.[0]?.match(/^\s*url\s*=\s*(.+)$/m);
    if (urlMatch?.[1]) return urlMatch[1].trim();
  } catch {}
  return '<your-repo-url>';
}

async function buildDeterministicInstallationMdx(scan) {
  let pkg = null;
  try {
    pkg = JSON.parse(await fs.readFile(path.join(scan.rootDir, 'package.json'), 'utf8'));
  } catch {
    pkg = null;
  }
  const repoUrl = await resolveGitOriginUrl(scan.rootDir);

  const scripts = pkg?.scripts
    ? Object.entries(pkg.scripts).map(([k, v]) => `| \`npm run ${k}\` | \`${v}\` |`).join('\n')
    : '| `npm start` | Start application |';
  const envVars = (scan.envVars || []).map((v) => `${v}=your_value_here`).join('\n') || '# No required env variables detected';
  const nodeEngine = pkg?.engines?.node || '>=20.0.0';

  return `---
title: "${scan.projectName} — Installation & Setup Guide"
generatedBy: "DocKernel"
---

# Installation & Environment Setup

> **Detected Stack:** ${scan.languages.join(', ') || 'General'}  
> **Runtime Requirement:** Node ${nodeEngine}

## 1. Install Dependencies

\`\`\`bash
git clone ${repoUrl}
cd ${scan.projectName}
${pkg ? 'npm install' : '# Install language-specific dependencies'}
\`\`\`

## 2. Environment Configuration

Create a local \`.env\` file with the required keys detected in source code:

\`\`\`env
${envVars}
\`\`\`

## 3. Available Commands & Scripts

| Command | Script |
| :--- | :--- |
${scripts}

## 4. Database Migrations & Production Deployment

\`\`\`bash
# Apply database schema migrations (if Prisma/SQL is used)
npx prisma migrate deploy

# Start production service
NODE_ENV=production npm run start
\`\`\`

## 5. Post-Install Smoke Verification

1. Verify service health returns **HTTP 200**: \`curl -s http://127.0.0.1:4890/api/health\`
2. Confirm environment keys load without exposing \`.env\` secrets in logs.

## 6. Prerequisites Matrix & Rollback

| Component | Minimum Requirement | Recommended |
| :--- | :--- | :--- |
| **Runtime** | Node ${nodeEngine} | Latest LTS |
| **Memory / Disk** | 512 MB RAM · 250 MB free | 2 GB RAM · 1 GB SSD |
| **Network** | HTTPS outbound (443) | TLS 1.3 + Static Egress |

- **Rollback Procedure:** If a deployment fails smoke verification, revert to the prior release tag and run \`npx prisma migrate resolve --rolled-back <migration_name>\`.
`;
}

function buildDeterministicSecurityMdx(scan, presetKey = 'all-purpose') {
  const routesCount = (scan.routes || []).length;
  const preset = INDUSTRY_PRESETS[presetKey] || INDUSTRY_PRESETS['all-purpose'];
  const domainProfile = INDUSTRY_DOMAIN_PROFILES[presetKey] || INDUSTRY_DOMAIN_PROFILES['all-purpose'];
  return `---
title: "${scan.projectName} — Security, Authentication & Compliance"
generatedBy: "DocKernel"
---

# Security, Authentication & Compliance

## 1. Authentication Architecture

- **Token Standard:** Short-lived Bearer JWTs or scoped workspace API tokens (\`Authorization: Bearer <token>\`).
- **Transport Security:** TLS 1.3 enforced for all external API and webhook traffic.

## 2. Role-Based Access Control (RBAC) Matrix

| Role | View Docs | Edit & Generate | Approve & Release | Manage Billing & Secrets |
| :--- | :---: | :---: | :---: | :---: |
| **Client** | Yes | No (Review/Request only) | Accept Deliverable | No |
| **Technical Writer** | Yes | Yes | Submit for Review | No |
| **Reviewer / QA** | Yes | Inline Comments | Verify Fixes | No |
| **Technical Lead / Manager** | Yes | Yes | **2/2 Final Sign-Off** | Yes |

## 3. Webhook Signature Verification (HMAC-SHA256)

1. Read the raw request body bytes before JSON parsing.
2. Compute \`HMAC-SHA256(rawBody, WEBHOOK_SECRET)\` and compare in constant time against \`X-Webhook-Signature\`.
3. Reject timestamps older than 5 minutes to prevent replay attacks.

## 4. Compliance Control Mapping

- **SOC2 / ISO 27001:** Change-control audit trail (\`.docos/audit-log.jsonl\`) and SHA-256 release attestation (\`docs/attestation.json\`).
- **Secret Exclusion:** Automated scanner ignores \`.env\`, \`.pem\`, and \`.key\` across **${routesCount}** discovered routes.

## 5. Industry Compliance & Governance (${preset.label})

${domainProfile.securityBody}${isHardwareContext(scan, presetKey) ? '\n\n### Device Identity & Secure Boot\n\n- **Signed Firmware:** Verify cryptographic signatures before flashing field devices.\n- **Hardware Root of Trust:** Bind per-device MQTT/API credentials to hardware-backed keys.' : ''}
`;
}

function buildDeterministicQuickstartMdx(scan) {
  const firstRoute = (scan.routes || [])[0] || { method: 'GET', path: '/api/health' };
  return `---
title: "${scan.projectName} — 5-Minute Quickstart & SDK Examples"
generatedBy: "DocKernel"
---

# 5-Minute Quickstart & SDK Examples

Get from zero to your first verified API call against **${scan.projectName}** in under 5 minutes.

## Step 1: Obtain Your API Token

Authenticate via \`POST /api/v1/auth/login\` (or generate a workspace token in the Dashboard).

## Step 2: Make Your First Request

### cURL
\`\`\`bash
curl -X ${firstRoute.method} "https://api.example.com${firstRoute.path}" \\
  -H "Authorization: Bearer <ACCESS_TOKEN>"
\`\`\`

### Node.js / TypeScript
\`\`\`javascript
const res = await fetch('https://api.example.com${firstRoute.path}', {
  method: '${firstRoute.method}',
  headers: { Authorization: 'Bearer <ACCESS_TOKEN>' },
});
const data = await res.json();
console.log(res.status, data);
\`\`\`

### Python
\`\`\`python
import requests

resp = requests.request(
    "${firstRoute.method}",
    "https://api.example.com${firstRoute.path}",
    headers={"Authorization": "Bearer <ACCESS_TOKEN>"},
    timeout=10,
)
print(resp.status_code, resp.json())
\`\`\`

### Go (\`net/http\`)
\`\`\`go
req, _ := http.NewRequest("${firstRoute.method}", "https://api.example.com${firstRoute.path}", nil)
req.Header.Set("Authorization", "Bearer <ACCESS_TOKEN>")
resp, err := http.DefaultClient.Do(req)
if err != nil { panic(err) }
defer resp.Body.Close()
\`\`\`

### Expected JSON Response (\`HTTP 200 OK\`)
\`\`\`json
{
  "ok": true,
  "requestId": "req_01J9X8K2M",
  "verified": true
}
\`\`\`

## Step 3: Webhook Retries & Idempotency

- Webhook deliveries use exponential backoff (**1m, 5m, 30m, 2h**) on non-2xx responses.
- Always store processed \`event.id\` values to guarantee idempotent handling.

## Step 4: First-Run Verification

- Confirm \`HTTP 200\` status and \`requestId\` header in response logs before promoting to production.
`;
}

function buildDeterministicChangelogMdx(scan) {
  const today = new Date().toISOString().slice(0, 10);
  return `---
title: "${scan.projectName} — Release Notes & Migration Guide"
generatedBy: "DocKernel"
---

# Release Notes & Migration Guide

## Current Release (${today})

- **API Coverage:** Documented **${(scan.routes || []).length}** active endpoint(s) and **${(scan.tables || []).length}** data model(s).
- **Verification & Compliance:** Enforced secret exclusion (\`.env\`, \`.pem\`, \`.key\`) and SHA-256 attestation ledger.

## Deprecation & Breaking-Change Policy

- **Notice Window:** Deprecated endpoints remain operational for a minimum of **90 days** with \`Deprecation: true\` response headers.
- **Semantic Versioning:** Major version bumps (\`v2\` -> \`v3\`) are required for breaking schema changes.

## Breaking Changes (Before vs. After)

| Area | Previous Behavior | New Behavior (Current) | Migration Action |
| :--- | :--- | :--- | :--- |
| **Auth Header** | Static API key query param | \`Authorization: Bearer <token>\` | Move tokens to request headers |
| **Webhook Signature** | Optional body hash | Required \`X-Signature-256\` HMAC | Verify HMAC before processing |

## Upgrade & Rollback Checklist

1. Run \`dockernel scan .\` to inspect any newly added or drifted routes.
2. Execute \`dockernel verify <url>\` against staging before promoting to production.
3. Export updated \`DocKernel-Manual.pdf\`, \`llms.txt\`, and \`attestation.json\`.
4. **Rollback:** Keep the previous \`docs/releases/<version>/\` snapshot ready for 1-click restore.
`;
}

function buildDeterministicProductGuideMdx(scan) {
  const projectLabel = String(scan.projectName || 'Product Workspace').trim();
  const isDocKernelSelf = /^(dockernel|technical-documentation-os)$/i.test(projectLabel);
  const allUiCandidates = (scan.sourceFiles || []).filter(
    (f) =>
      (/\.(tsx|jsx|html|vue|svelte)$/i.test(f.path) || f.path.includes('public/') || f.path.includes('app/')) &&
      !/layout\.(tsx|jsx|js)$|\.well-known\//i.test(f.path)
  );
  const prioritizedUi = [
    ...allUiCandidates.filter((f) => /(?:workspace|page|studio|portal|wizard|dashboard|home)\./i.test(f.path) || f.path.includes('app/workspace/')),
    ...allUiCandidates.filter((f) => !(/(?:workspace|page|studio|portal|wizard|dashboard|home)\./i.test(f.path) || f.path.includes('app/workspace/'))),
  ];
  const uiFiles = prioritizedUi
    .slice(0, 15)
    .map((f) => `- \`${f.path}\` provides interactive user workflows and workspace views (${f.exports.length} export(s)).`)
    .join('\n');

  const publicRoutes = (scan.routes || []).filter(
    (r) => !String(r.path || '').includes('.well-known') && !String(r.path || '').startsWith('/api/admin/')
  );
  const routeFlows = (publicRoutes.length ? publicRoutes : scan.routes || [])
    .slice(0, 15)
    .map((r) => `1. **${r.method} \`${r.path}\`** executes verified operations implemented in \`${r.source}\`.`)
    .join('\n');

  const gettingStartedBlock = isDocKernelSelf
    ? `1. Open DocKernel Studio (\`npx dockernel studio .\`) or sign in at \`https://studio.techwrittech.com\`.\n2. Select your starting mode (**Start from Scratch**, **Import Existing Docs**, or **Code-Grounded Sync**).`
    : `1. Open the **${projectLabel}** web workspace and sign in with your assigned role.\n2. Select your active module or workflow from the workspace navigation to begin.`;

  const rolesBlock = isDocKernelSelf
    ? `1. **Workspace Owner / Lead:** Connects repository, locks industry preset, reviews **2/2** sign-offs, and publishes to the Branded Client Portal.\n2. **Developer / Technical Writer:** Syncs OpenAPI/Prisma changes, attaches \`[VERIFIED LIVE]\` API proofs, and resolves lint warnings.\n3. **Client Stakeholder:** Inspects published guides in the portal, tests endpoints in the Try-It console, and submits **Accept** or **Request Revision** feedback.`
    : `1. **Workspace Admin / Lead:** Configures organization settings, role permissions, and compliance policies for **${projectLabel}**.\n2. **Operator / Practitioner:** Executes core domain workflows across ${(scan.tables || []).length} data model(s) and ${(scan.routes || []).length} API route(s).\n3. **Reviewer / Client:** Audits generated outputs, verifies statutory or operational records, and signs off.`;

  return `---
title: "${projectLabel} — Product & End-User Guide"
generatedBy: "DocKernel"
---

# ${projectLabel} — Product & End-User Guide

## Getting Started

${gettingStartedBlock}

## 1. Product Capabilities & Screens

**${projectLabel}** organizes user-facing screens, client components, and backend APIs across ${(scan.sourceFiles || []).length} source file(s):

${uiFiles || '_No UI screen files detected; run Playwright UI Crawler to capture live app flows._'}

## 2. Core User & API Workflows

Each workflow connects interactive user actions to verified backend endpoints and static-analysis modules.

${routeFlows || '_Run DocKernel Scan or Inspector SDK probe to map interactive workflows._'}

## 3. Visual Walkthrough

Use **UI Crawler** in DocKernel Studio to capture annotated 4K screenshots into \`docs/assets/4k/\` and link them in your end-user guide.

## 4. Role-Based User Journeys

${rolesBlock}

## 5. Limits & Operational Quotas

| Metric | Current Scope | Governance Control |
| :--- | :---: | :--- |
| **API Endpoints Mapped** | ${(scan.routes || []).length} | Verified route inventory & RBAC checks |
| **Data Models / Tables** | ${(scan.tables || []).length} | Encrypted storage & PII audit rules |
| **Source Languages** | ${(scan.languages || []).join(', ') || 'Multi-language'} | Automated editorial & compliance gates |
`;
}

export function buildDeterministicEditorialStyleMdx(scan) {
  return `---
title: "${scan.projectName} — Editorial & Terminology Style Guide"
generatedBy: "DocKernel"
---

# Editorial & Terminology Style Guide

## 1. Voice, Tone & Grammar

- Write in **active voice** (*"DocKernel scans routes"* instead of *"Routes are scanned"*).
- Use **imperative mood** for procedural steps (*"Run \`npx dockernel scan .\`"*).
- Address readers directly in **second-person** (\`you\`) for actionable workflows.

## 2. Terminology & Approved Glossary

- Define acronyms on first use (e.g., **Role-Based Access Control (RBAC)**, **Digital Personal Data Protection (DPDP)**).
- Use consistent product naming (**${scan.projectName}**).

## 3. Capitalization & Mechanics

| Element | Standard Rule | Example |
| :--- | :--- | :--- |
| **Headings** | Title Case for \`#\` / \`##\` headings | \`## API Sequence Architecture\` |
| **UI Labels** | **Bold** matching exact button text | Click **Approve Plan** |
| **Code / Paths** | Inline backticks for paths & flags | \`docs/01-overview.mdx\`, \`--dry-run\` |

## 4. Formatting & UI Element Rules

- Keep procedural lists numbered (\`1.\`, \`2.\`, \`3.\`) and feature inventories bulleted.

## 5. Visual, Diagram & Accessibility Standards

- Render architecture flows as **Mermaid** diagrams alongside annotated \`docs/assets/\` screenshots.
- Provide descriptive \`alt\` text for every image and preserve \`H1 -> H2 -> H3\` heading hierarchy.
`;
}

export function buildDeterministicArchitectureRfcMdx(scan, presetKey = 'all-purpose') {
  const preset = INDUSTRY_PRESETS[presetKey] || INDUSTRY_PRESETS['all-purpose'];
  const todayStamp = new Date().toISOString().slice(0, 10);
  return `---
title: "${scan.projectName} — Architecture RFC & Design Spec"
guideId: "12-architecture-rfc"
version: "v2.5.0"
lastUpdated: "${todayStamp}"
generatedBy: "DocKernel"
---

# Architecture RFC & Design Spec

## 1. Context & Problem Statement

Define the technical scope for **${scan.projectName}** (${preset.label}) covering **${(scan.routes || []).length}** endpoint(s) and **${(scan.tables || []).length}** data model(s).

## 2. Proposed Decision & System Design

- Separate local static analysis from edge delivery so proprietary source code stays on disk.
- Enforce compliance linting and review gates before every production release.

## 3. Functional & Non-Functional Requirements

- **Functional:** Generate all 13 industry guides, API proofs, and export artifacts deterministically.
- **Non-Functional:** P95 scan latency < 2s via incremental SHA-256 caching; zero raw secret persistence.

## 4. Alternatives Considered & Trade-Offs

| Option | Pros | Cons | Decision |
| :--- | :--- | :--- | :--- |
| **Local-First + Edge Portal** | Zero raw code stored on server; air-gap ready | Requires CLI/IDE sync step | **Selected** |
| **Full Cloud Repo Clone** | Zero local install | Exposes source code & secrets | Rejected |

## 5. Security & Data-Flow Impact

- Exclude \`.env*\`, \`*.pem\`, and \`*.key\` files before AST/regex extraction; redact PII before portal export.

## 6. Rollout, Testing & Rollback Plan

1. Run \`npm test\` and \`dockernel lint .\` before tagging a release.
2. Snapshot artifacts in \`docs/releases/<version>/\` for 1-click rollback.
`;
}

export function buildDeterministicHardwareSafetyMdx(scan, presetKey = 'manufacturing-iot') {
  const todayStamp = new Date().toISOString().slice(0, 10);
  const hw = scan?.hardwareSignals || {};
  const pinRows = Array.isArray(hw.pinouts) && hw.pinouts.length
    ? hw.pinouts.slice(0, 15).map((p) => `| \`${p.name}\` | \`${p.value}\` | \`${p.source}\` |`).join('\n')
    : '| _Pending Hardware Revision Verification_ | Verify against schematic | `firmware/` |';
  const protoList = Array.isArray(hw.protocols) && hw.protocols.length
    ? hw.protocols.map((p) => `\`${p}\``).join(', ')
    : '`UART`, `I2C`, `MQTT`';
  const voltList = Array.isArray(hw.voltageSpecs) && hw.voltageSpecs.length
    ? hw.voltageSpecs.map((v) => `\`${v}\``).join(', ')
    : 'Verify against power supply datasheet';
  const fwList = Array.isArray(hw.firmwareFiles) && hw.firmwareFiles.length
    ? hw.firmwareFiles.slice(0, 10).map((f) => `\`${f}\``).join(', ')
    : 'No firmware manifests detected';

  return `---
title: "${scan.projectName} — Hardware Safety, Calibration & Field SOP"
guideId: "13-hardware-safety-sop"
version: "v2.5.0"
lastUpdated: "${todayStamp}"
audience: "Field Engineers, Safety Officers"
presets:
  - "${presetKey}"
generatedBy: "DocKernel"
---

# Hardware Safety, Calibration & Field SOP

## 1. Safety Hazard Definitions & LOTO Preconditions

> [!WARNING]
> **DANGER:** High-voltage DC bus present inside power enclosures. **WARNING:** Isolate power before servicing. **CAUTION:** Wear ESD protection when handling boards.

- **Precondition:** De-energize all AC and DC power rails before opening the enclosure.
- **Thermal Hazard:** Allow heatsinks and power regulators to cool below 40 C before contact.

## 2. Required PPE & Lockout/Tagout (LOTO) Procedure

1. Put on ESD wrist straps, insulated gloves, and safety glasses before servicing hardware.
2. Isolate the main power breaker and attach a personal lockout tag.
3. Confirm zero residual voltage across bus terminals with a calibrated multimeter.

## 3. Pinout, Bus & Power Envelope Specifications

- **Detected Protocols:** ${protoList}
- **Power Envelope:** ${voltList}
- **Scanned Firmware Artifacts:** ${fwList}

| Signal / Pin | Assignment | Source File |
| :--- | :--- | :--- |
${pinRows}

## 4. Field Calibration & Bench Verification Procedure

1. Connect the reference meter to the sensor test header and record baseline readings.
2. Run \`dockernel verify\` against the local device telemetry endpoint to log bench output.
3. Confirm zero drift outside tolerance before sealing the unit for field deployment.

## 5. Firmware Recovery & Fail-Safe Rollback

1. Connect via the serial or USB maintenance port and verify checksums before flashing.
2. Flash the signed firmware image; hold the recovery pin for 5 seconds if boot fails.
3. Verify the golden factory image boots cleanly and emits a healthy heartbeat.

## 6. Field Maintenance & RMA Disposal Checklist

1. Inspect connectors, seals, and ground lugs for corrosion or mechanical fatigue.
2. Wipe device credentials before RMA shipment and log disposal per WEEE/RoHS rules.

## 7. Compliance & Audit Sign-Off Log

| Technician | Device ID | LOTO Verified | Calibration Status | Timestamp |
| :--- | :--- | :---: | :---: | :--- |
| _Field Engineer_ | \`gw-01\` | Pass | Calibrated | ${todayStamp} |
`;
}

export const GUIDE_CATALOG = CANONICAL_GUIDE_CATALOG;

export function mergePreservingUserBlocks(existingMdx, nextMdx) {
  if (!existingMdx) return nextMdx;
  const matches = [...String(existingMdx).matchAll(/<!-- USER_CONTENT_START -->[\s\S]*?<!-- USER_CONTENT_END -->/g)];
  if (!matches.length) return nextMdx;
  const preserved = matches.map((m) => m[0]).join('\n\n');
  if (/<!-- USER_CONTENT_START -->/.test(nextMdx)) return nextMdx;
  return `${nextMdx.trimEnd()}\n\n${preserved}\n`;
}

/**
 * Generate documentation files into `<rootDir>/docs/` and update `.docos/index.json`.
 */
export function buildRoutedSectionsForScan(scan) {
  const diagrams = Array.isArray(scan?.diagrams) ? scan.diagrams : [];
  const cadAssets = Array.isArray(scan?.cadAssets) ? scan.cadAssets : [];
  const iacConfigs = Array.isArray(scan?.iacConfigs) ? scan.iacConfigs : [];
  const schemaModels = Array.isArray(scan?.schemaModels) ? scan.schemaModels : [];
  const protocolOperations = Array.isArray(scan?.protocolOperations) ? scan.protocolOperations : [];

  const diagramChunks = [];
  for (const d of diagrams.slice(0, 6)) {
    const intent = classifyAssetIntent(d.path, d);
    const nodesCount = d.nodes?.length || 0;
    const edgesCount = d.edges?.length || 0;
    const edgeRows = (d.edges || []).slice(0, 10).map((e) => `| \`${e.from}\` | \`${e.to}\` | ${e.label || '-'} |`).join('\n');
    const body = d.format === 'mermaid' && d.fencedSource
      ? `\`\`\`mermaid\n${d.fencedSource}\n\`\`\``
      : (edgeRows
        ? `| Source | Target | Flow |\n| :--- | :--- | :--- |\n${edgeRows}`
        : `Nodes: ${(d.nodes || []).slice(0, 10).map((n) => `\`${n.label}\``).join(', ') || 'None'}.`);
    diagramChunks.push(
      renderAssetMarkerBlock({
        path: d.path,
        altText: `${d.format} ${intent} diagram (${nodesCount} nodes, ${edgesCount} edges)`,
        intent,
        body: `Extracted ${nodesCount} node(s) and ${edgesCount} connection(s) locally.\n\n${body}`,
      })
    );
  }
  const diagramBlock = diagramChunks.length ? `\n## Ingested Architecture Diagrams\n\n${diagramChunks.join('\n\n')}\n` : '';

  const cadRows = [];
  const cadNets = new Set();
  for (const c of cadAssets) {
    for (const comp of (c.components || []).slice(0, 15)) {
      cadRows.push(`| \`${comp.ref}\` | ${comp.value} | ${comp.footprint || '-'} | \`${comp.source}\` |`);
    }
    for (const n of c.nets || []) cadNets.add(n);
  }
  const cadBlock = cadRows.length
    ? `\n<!-- DOCKERNEL_SECTION:kicad-bom -->\n## Schematic & BOM Component Reference\n\n- **Detected Power & Signal Nets:** ${Array.from(cadNets).slice(0, 15).map((n) => `\`${n}\``).join(', ') || 'None'}\n\n| Reference | Value | Footprint | Source |\n| :--- | :--- | :--- | :--- |\n${cadRows.slice(0, 20).join('\n')}\n<!-- /DOCKERNEL_SECTION:kicad-bom -->\n`
    : '';

  const iacRows = iacConfigs.map((cfg) => {
    const items = [...(cfg.bindings || []), ...(cfg.services || []), ...(cfg.resources || [])].slice(0, 8);
    const routesOrEnv = [...(cfg.routes || []), ...(cfg.envKeys || [])].slice(0, 6);
    return `| \`${cfg.provider}\` | \`${cfg.path}\` | ${items.map((i) => `\`${i}\``).join(', ') || '-'} | ${routesOrEnv.map((r) => `\`${r}\``).join(', ') || '-'} |`;
  });
  const iacBlock = iacRows.length
    ? `\n<!-- DOCKERNEL_SECTION:iac-topology -->\n## Infrastructure & Cloud Bindings Topology\n\n| Provider | Config File | Bindings / Services / Resources | Routes / Env Keys |\n| :--- | :--- | :--- | :--- |\n${iacRows.join('\n')}\n<!-- /DOCKERNEL_SECTION:iac-topology -->\n`
    : '';

  const schemaRows = schemaModels.slice(0, 20).map((m) =>
    `| \`${m.name}\` | ${(m.fields || []).slice(0, 8).map((f) => `\`${f}\``).join(', ') || '-'} | ${(m.relations || []).map((r) => `\`${r}\``).join(', ') || '-'} | \`${m.source}\` |`
  );
  const schemaBlock = schemaRows.length
    ? `\n<!-- DOCKERNEL_SECTION:schema-models -->\n## Schema Models & Relations\n\n| Model / Table | Fields | Relations | Source |\n| :--- | :--- | :--- | :--- |\n${schemaRows.join('\n')}\n<!-- /DOCKERNEL_SECTION:schema-models -->\n`
    : '';

  const protoRows = protocolOperations.slice(0, 20).map((op) =>
    `| \`${op.protocol}\` | \`${op.kind}\` | \`${op.name}\` | \`${op.returns}\` | \`${op.source}\` |`
  );
  const protocolBlock = protoRows.length
    ? `\n<!-- DOCKERNEL_SECTION:protocol-contracts -->\n## GraphQL & gRPC Protocol Contracts\n\n| Protocol | Scope / Service | Operation / RPC | Signature / Return | Source |\n| :--- | :--- | :--- | :--- | :--- |\n${protoRows.join('\n')}\n<!-- /DOCKERNEL_SECTION:protocol-contracts -->\n`
    : '';

  return { diagramBlock, cadBlock, iacBlock, schemaBlock, protocolBlock };
}

export async function generateDocumentation(scan, options = {}) {
  const preset = options.preset || 'all-purpose';
  const provider = options.provider || 'deterministic';
  const model = options.model || '';
  const apiKey = options.apiKey || '';
  const policy = await loadOrgPolicy(scan.rootDir);

  const docsDir = path.join(scan.rootDir, 'docs');
  await fs.mkdir(docsDir, { recursive: true });

  let overviewContent = buildDeterministicOverviewMdx(scan, preset);

  if (provider !== 'deterministic') {
    const prompt = `Generate a crisp, accurate technical overview in MDX for project "${scan.projectName}" (preset: ${preset}).
Languages: ${scan.languages.join(', ')}.
Routes (${scan.routes.length}): ${scan.routes.slice(0, 25).map((r) => `${r.method} ${r.path}`).join(', ')}.
Tables (${scan.tables.length}): ${scan.tables.join(', ')}.
Key files: ${scan.sourceFiles.slice(0, 25).map((f) => f.path).join(', ')}.
Include a Mermaid flowchart diagram and clear setup/usage guidance.`;

    try {
      const aiOutput = await callAiProvider({ provider, model, apiKey, prompt });
      if (aiOutput && aiOutput.trim().length > 50) {
        overviewContent = aiOutput.trim() + '\n';
      }
    } catch (err) {
      overviewContent += `\n> [!NOTE]\n> AI provider (${provider}) unavailable (${err.message}); generated with offline deterministic analyzer.\n`;
    }
  }

  const diagramHash = crypto.createHash('sha256')
    .update(JSON.stringify({ routes: scan.routes?.length || 0, tables: scan.tables?.length || 0, envVars: scan.envVars?.length || 0, pii: scan.piiFields?.length || 0 }))
    .digest('hex').slice(0, 12);

  let apiContent = buildDeterministicApiMdx(scan) +
    `\n## API Sequence Architecture\n\n\`\`\`mermaid\nflowchart LR\n  Client["Client App"] --> Auth["Auth & Rate Guard"]\n  Auth --> Routes["${(scan.routes || []).length || 1} API Endpoint(s)"]\n  Routes --> DB[("Data Store (${(scan.tables || []).length || 1} tables)")]\n\`\`\`\n<!-- diagram-hash: ${diagramHash} -->\n`;
  let sopContent = buildDeterministicSopMdx(scan, preset);
  let installContent = (await buildDeterministicInstallationMdx(scan)) +
    `\n## Deployment & Environment Flow\n\n\`\`\`mermaid\nflowchart TD\n  Env["Configure ${(scan.envVars || []).length} Env Vars"] --> Boot["Start ${scan.projectName || 'Service'}"]\n  Boot --> Probe["Verify /api/health & Routes"]\n\`\`\`\n<!-- diagram-hash: ${diagramHash} -->\n`;
  let troubleshootingContent = buildDeterministicTroubleshootingMdx(scan, preset) +
    `\n## Diagnostic Failure Tree & Live Screenshots\n\n\`\`\`mermaid\nflowchart TD\n  Err["HTTP 4xx / 5xx Signal"] --> EnvChk{"Env & Secrets Valid?"}\n  EnvChk -- No --> FixEnv["Restore .env & Restart"]\n  EnvChk -- Yes --> Crawler["Run UI Crawler for Live Screenshot"]\n\`\`\`\n\n> **Live Visual Troubleshooting:** Run **UI Crawler** in 3-Pane Studio to attach annotated screenshots into \`docs/assets/\`.\n<!-- diagram-hash: ${diagramHash} -->\n`;
  let privacyContent = buildDeterministicPrivacyMdx(scan, preset) +
    `\n## Data-Flow & PII Boundary Diagram\n\n\`\`\`mermaid\nflowchart LR\n  Input["User Payload"] --> Redact["Local PII Redactor (${(scan.piiFields || []).length} fields)"]\n  Redact --> Store[("Encrypted Storage")]\n\`\`\`\n<!-- diagram-hash: ${diagramHash} -->\n`;
  if (options.country) {
    const reg = getRegionalComplianceProfile(options.country);
    privacyContent += `\n## Regional Compliance Profile (${reg.regionName} — ${reg.country})\n\n- **Active Framework:** ${reg.frameworkLabel}\n- **Tax / Billing Regime:** \`${reg.taxSystem}\` (${reg.currency})\n- **Recommended Doc Languages:** ${reg.suggestedLanguages.join(', ')}\n\n### Enforced Regional Controls\n${reg.controls.map((c) => `- ${c}`).join('\n')}\n`;
  }
  const productGuideContent = buildDeterministicProductGuideMdx(scan);
  let securityContent = buildDeterministicSecurityMdx(scan, preset);
  const quickstartContent = buildDeterministicQuickstartMdx(scan);
  const changelogContent = buildDeterministicChangelogMdx(scan);
  const editorialStyleContent = buildDeterministicEditorialStyleMdx(scan);
  let rfcContent = buildDeterministicArchitectureRfcMdx(scan, preset);
  const hwMode = isHardwareContext(scan, preset);
  let hardwareSafetyContent = buildDeterministicHardwareSafetyMdx(scan, preset);

  const routed = buildRoutedSectionsForScan(scan);
  if (routed.diagramBlock) {
    overviewContent += routed.diagramBlock;
    rfcContent += routed.diagramBlock;
  }
  if (routed.cadBlock) {
    hardwareSafetyContent += routed.cadBlock;
    sopContent += routed.cadBlock;
  }
  if (routed.iacBlock) {
    sopContent += routed.iacBlock;
    securityContent += routed.iacBlock;
  }
  if (routed.schemaBlock) {
    apiContent += routed.schemaBlock;
    privacyContent += routed.schemaBlock;
  }
  if (routed.protocolBlock) {
    apiContent += routed.protocolBlock;
    rfcContent += routed.protocolBlock;
  }

  const allDocs = [
    { id: 'overview', relPath: 'docs/01-overview.mdx', content: overviewContent },
    { id: 'api-reference', relPath: 'docs/02-api-reference.mdx', content: apiContent },
    { id: 'operations', relPath: 'docs/03-operations-guide.mdx', content: sopContent },
    { id: 'installation', relPath: 'docs/04-installation-guide.mdx', content: installContent },
    { id: 'troubleshooting', relPath: 'docs/05-troubleshooting.mdx', content: troubleshootingContent },
    { id: 'privacy', relPath: 'docs/06-privacy-data-policy.mdx', content: privacyContent },
    { id: 'security', relPath: 'docs/07-security-auth-compliance.mdx', content: securityContent },
    { id: 'product-guide', relPath: 'docs/08-product-user-guide.mdx', content: productGuideContent },
    { id: 'quickstart', relPath: 'docs/09-quickstart-sdk-examples.mdx', content: quickstartContent },
    { id: 'changelog', relPath: 'docs/10-changelog-migration.mdx', content: changelogContent },
    { id: 'editorial-style', relPath: 'docs/11-editorial-style-guide.mdx', content: editorialStyleContent },
    { id: 'architecture-rfc', relPath: 'docs/12-architecture-rfc.mdx', content: rfcContent },
    ...(hwMode
      ? [{ id: 'hardware-safety', relPath: 'docs/13-hardware-safety-sop.mdx', content: hardwareSafetyContent }]
      : []),
  ];

  const selectedSet = Array.isArray(options.selectedGuides) && options.selectedGuides.length > 0
    ? new Set(options.selectedGuides)
    : null;
  const generatedFiles = selectedSet ? allDocs.filter((d) => selectedSet.has(d.id)) : allDocs;

  // Inject Organization Policy & Product Rules footer if configured
  const policyBlock =
    policy.requiredDisclaimer || (policy.productRules && policy.productRules.length > 0)
      ? `\n\n---\n\n> **Organization Policy (${policy.orgName} · Tone: ${policy.tone}):** ${policy.requiredDisclaimer || 'Follow internal product governance.'}` +
        (policy.productRules?.length ? '\n' + policy.productRules.map((r) => `- ${r}`).join('\n') : '')
      : '';

  if (policyBlock) {
    for (const f of generatedFiles) {
      f.content = f.content.trimEnd() + policyBlock + '\n';
    }
  }

  const todayStamp = new Date().toISOString().slice(0, 10);
  const presetLabel = (INDUSTRY_PRESETS[preset] || INDUSTRY_PRESETS['all-purpose']).label;
  const catalogMap = Object.fromEntries(GUIDE_CATALOG.map((g) => [g.id, g]));
  for (let idx = 0; idx < generatedFiles.length; idx++) {
    const f = generatedFiles[idx];
    const cat = catalogMap[f.id] || {};
    if (/^---\s*\n/.test(f.content)) {
      f.content = f.content.replace(
        /^---\s*\n/,
        `---\nguideId: "${f.id}"\nversion: "v2.5.0"\nlastUpdated: "${todayStamp}"\naudience: "${cat.audience || 'Developers & Operations'}"\npresets: ${JSON.stringify(cat.presets || ['all'])}\n`
      );
    }
    const prevGuide = idx > 0 ? generatedFiles[idx - 1].relPath : null;
    const nextGuide = idx < generatedFiles.length - 1 ? generatedFiles[idx + 1].relPath : null;
    const metaLine = `\n> **Document Control:** Preset: \`${presetLabel}\` · Version: \`v2.5.0\` · Last Verified: \`${todayStamp}\` · Guide ${idx + 1} of ${generatedFiles.length}\n`;
    f.content = f.content.replace(/(^# .+\n)/m, `$1${metaLine}`);
    const navFooter = `\n\n---\n\n**Related Navigation:** ${prevGuide ? `Previous: \`${prevGuide}\` · ` : ''}Index: \`docs/01-overview.mdx\`${nextGuide ? ` · Next: \`${nextGuide}\`` : ''}\n`;
    if (!f.content.includes('**Related Navigation:**')) {
      f.content = f.content.trimEnd() + navFooter;
    }
    f.content = autoFormatAndFixDoc(f.content, {
      docBlock: options.productType || (scan.hardwareSignals?.isHardware ? 'hardware' : 'software'),
      clientName: policy.orgName || projectName,
      siblingLinks: generatedFiles.map((g) => g.relPath),
    });
  }

  let diskStyleRules = [];
  try {
    const rawMem = await fs.readFile(path.join(scan.rootDir, '.docos', 'style-memory.json'), 'utf8');
    const parsedMem = JSON.parse(rawMem);
    if (Array.isArray(parsedMem?.rules)) diskStyleRules = parsedMem.rules;
  } catch {}
  const activeStyleRules = [...(Array.isArray(options.styleRules) ? options.styleRules : []), ...diskStyleRules];

  const includeImages = options.includeImages !== false;
  const imageGuides = options.imageGuides && typeof options.imageGuides === 'object' ? options.imageGuides : null;
  for (const file of generatedFiles) {
    const target = path.join(scan.rootDir, file.relPath);
    const existing = await fs.readFile(target, 'utf8').catch(() => '');
    let nextBody = file.content;
    const guideWantsImages = imageGuides && Object.prototype.hasOwnProperty.call(imageGuides, file.id)
      ? imageGuides[file.id] !== false
      : includeImages;
    if (!guideWantsImages) {
      nextBody = nextBody
        .replace(/!\[[^\]]*\]\([^)]+\)\r?\n?/g, '')
        .replace(/<!--\s*DOCKERNEL_ASSET:[\s\S]*?-->\r?\n?/g, '')
        .replace(/```mermaid[\s\S]*?```\r?\n?/g, '')
        .replace(/\n{3,}/g, '\n\n');
    }
    const styled = activeStyleRules.length ? applyStyleMemory(nextBody, activeStyleRules, { blockType: options.docBlock || 'all' }) : nextBody;
    const merged = mergePreservingUserBlocks(existing, styled);
    await fs.writeFile(target, merged, 'utf8');
  }

  // Write docos.config.json if it doesn't exist
  const configPath = path.join(scan.rootDir, 'docos.config.json');
  try {
    await fs.access(configPath);
  } catch {
    await fs.writeFile(
      configPath,
      JSON.stringify(
        {
          name: scan.projectName,
          preset,
          docsDir: 'docs',
          provider,
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      'utf8'
    );
  }

  // Update .docos/index.json so source files are marked verified against current hash
  const existingIndex = await loadDocosIndex(scan.rootDir);
  const nextFiles = { ...(existingIndex.files || {}) };
  for (const sf of scan.sourceFiles) {
    nextFiles[sf.path] = { hash: sf.hash, documentedAt: new Date().toISOString() };
  }
  const routeKeys = Array.from(new Set((scan.routes || []).map((r) => `${String(r.method || 'GET').toUpperCase()} ${r.path || '/'}`)));
  const tableKeys = Array.from(new Set([...(scan.tables || []), ...(scan.schemaModels || []).map((m) => m.name || m)]));
  await saveDocosIndex(scan.rootDir, {
    version: 1,
    lastGeneratedAt: new Date().toISOString(),
    preset,
    files: nextFiles,
    routeKeys,
    tableKeys,
    verifications: existingIndex.verifications || {},
  });

  return {
    docsDir,
    generatedFiles: generatedFiles.map((f) => f.relPath),
    providerUsed: provider,
  };
}

/**
 * Surgical drift patcher: preserves manual edits in docs/01-overview.mdx and appends/updates
 * only the drifted module & route delta, then updates .docos/index.json hashes.
 */
export async function patchDriftedDocs(scan, options = {}) {
  const existingIndex = await loadDocosIndex(scan.rootDir);
  const driftedFiles = (scan.sourceFiles || []).filter((f) => f.status === 'drifted');

  const prevRouteSet = new Set(existingIndex.routeKeys || []);
  const currentRouteKeys = Array.from(new Set((scan.routes || []).map((r) => `${String(r.method || 'GET').toUpperCase()} ${r.path || '/'}`)));
  const addedRoutes = currentRouteKeys.filter((k) => !prevRouteSet.has(k));

  const prevTableSet = new Set(existingIndex.tableKeys || []);
  const currentTableKeys = Array.from(new Set([...(scan.tables || []), ...(scan.schemaModels || []).map((m) => m.name || m)]));
  const addedTables = currentTableKeys.filter((k) => !prevTableSet.has(k));

  if (driftedFiles.length === 0 && addedRoutes.length === 0 && addedTables.length === 0) {
    return { patchedCount: 0, addedRoutes: [], addedTables: [], updatedFiles: [] };
  }

  const docsDir = path.join(scan.rootDir, 'docs');
  await fs.mkdir(docsDir, { recursive: true });
  const overviewPath = path.join(docsDir, '01-overview.mdx');

  let existingOverview = '';
  try {
    existingOverview = await fs.readFile(overviewPath, 'utf8');
  } catch {
    existingOverview = buildDeterministicOverviewMdx(scan, options.preset || 'all-purpose');
  }

  const deltaLines = [
    ...driftedFiles.map((f) => `- **Patched** \`${f.path}\` (${f.exports.length} exports, ${f.routes.length} routes, hash \`${f.hash}\`)`),
    ...addedRoutes.map((r) => `- **New Route** \`${r}\``),
    ...addedTables.map((t) => `- **New Model/Table** \`${t}\``),
  ];
  const patchSection = `\n\n## Drift Patch (${new Date().toISOString()})\n\n${deltaLines.join('\n')}\n`;

  const nextOverview = mergePreservingUserBlocks(existingOverview, existingOverview.trimEnd() + patchSection);
  await fs.writeFile(overviewPath, nextOverview, 'utf8');

  // If any drifted file has routes or new routes were added, refresh 02-api-reference.mdx preserving USER_CONTENT
  const updatedFiles = ['docs/01-overview.mdx'];
  if (driftedFiles.some((f) => f.routes.length > 0) || addedRoutes.length > 0) {
    const apiPath = path.join(docsDir, '02-api-reference.mdx');
    let existingApi = '';
    try { existingApi = await fs.readFile(apiPath, 'utf8'); } catch {}
    const nextApi = mergePreservingUserBlocks(existingApi, buildDeterministicApiMdx(scan));
    await fs.writeFile(apiPath, nextApi, 'utf8');
    updatedFiles.push('docs/02-api-reference.mdx');
  }

  const nextFiles = { ...(existingIndex.files || {}) };
  for (const sf of scan.sourceFiles || []) {
    nextFiles[sf.path] = { hash: sf.hash, documentedAt: new Date().toISOString() };
  }
  await saveDocosIndex(scan.rootDir, {
    ...existingIndex,
    lastGeneratedAt: new Date().toISOString(),
    files: nextFiles,
    routeKeys: currentRouteKeys,
    tableKeys: currentTableKeys,
  });

  return {
    patchedCount: driftedFiles.length + addedRoutes.length + addedTables.length,
    addedRoutes,
    addedTables,
    updatedFiles,
  };
}
