/**
 * Isomorphic Block 1-4 Industry Document Packs & Zero-Cost 3-Mode Generator
 * Modes: "sync" (code/URL), "upload" (CSV/JSON/MD/notes), "scratch" (custom spec)
 */
import { applyStyleMemory } from './learning-loop.mjs';
import { autoFormatAndFixDoc } from './editorial-rubric.mjs';

export const BLOCK_DOC_PACKS = {
  software: [
    { id: 'adr', title: 'Architecture Decision Record (ADR)', industry: 'saas-api', guideId: '12-architecture-rfc' },
    { id: 'threat-model', title: 'STRIDE Threat Model & Auth Spec', industry: 'saas-api', guideId: '07-security-auth-compliance' },
    { id: 'soc2-evidence', title: 'SOC2 Type II & SSO Setup Guide', industry: 'enterprise-it', guideId: '07-security-auth-compliance' },
    { id: 'pci-dss', title: 'FinTech PCI-DSS & Idempotency Spec', industry: 'fintech', guideId: '02-api-reference' },
    { id: 'hipaa-safeguards', title: 'HealthTech HIPAA & PHI Safeguards', industry: 'healthtech', guideId: '06-privacy-data-policy' },
    { id: 'api-sla-runbook', title: 'API SLA, Rate Limits & Webhook HMAC Runbook', industry: 'saas-api', guideId: '02-api-reference' },
    { id: 'data-retention-migration', title: 'Data Retention & Schema Migration Playbook', industry: 'enterprise-it', guideId: '10-changelog-migration' },
    { id: 'release-readiness-checklist', title: 'Production Release Readiness & Rollback Checklist', industry: 'saas-api', guideId: '03-operations-guide' },
  ],
  hardware: [
    { id: 'fat-sat', title: 'Factory & Site Acceptance Test (FAT/SAT)', industry: 'manufacturing-iot', guideId: '13-hardware-safety-sop' },
    { id: 'maintenance-calibration', title: 'Preventive Maintenance & Calibration Log', industry: 'manufacturing-iot', guideId: '03-operations-guide' },
    { id: 'ce-fcc-dossier', title: 'CE / FCC / UL Regulatory Dossier', industry: 'regulated-sop', guideId: '13-hardware-safety-sop' },
    { id: 'ota-rollback', title: 'Firmware OTA Rollback & RMA Catalog', industry: 'manufacturing-iot', guideId: '05-troubleshooting' },
    { id: 'bom-supply-compliance', title: 'BOM Traceability & RoHS/REACH Compliance', industry: 'regulated-sop', guideId: '13-hardware-safety-sop' },
    { id: 'field-commissioning-sop', title: 'Field Commissioning & QR Quick-Start Guide', industry: 'manufacturing-iot', guideId: '08-product-user-guide' },
  ],
  'catalog-policies': [
    { id: 'full-legal-suite', title: 'Full Legal & Trust Suite (Privacy, Terms, Cookie, DPA, AUP, Refund, SLA, WCAG)', industry: 'ecommerce', guideId: '06-privacy-data-policy' },
    { id: 'sku-catalog', title: 'Multi-SKU Product Catalog & Pricing Matrix', industry: 'ecommerce', guideId: '08-product-user-guide' },
    { id: 'refund-shipping-warranty', title: 'Refund, Shipping, Warranty & Dispute Policy', industry: 'ecommerce', guideId: '14-terms-dpa-aup' },
    { id: 'cookie-consent-matrix', title: 'Cookie Consent & Tracker Retention Matrix', industry: 'ecommerce', guideId: '06-privacy-data-policy' },
  ],
  custom: [
    { id: 'incident-rca', title: 'Incident Post-Mortem (RCA) Report', industry: 'enterprise-it', guideId: '05-troubleshooting' },
    { id: 'vendor-questionnaire', title: 'Vendor Security Questionnaire (SIG / VSAQ)', industry: 'regulated-sop', guideId: '07-security-auth-compliance' },
    { id: 'onboarding-playbook', title: 'Engineering & Team Onboarding Playbook', industry: 'all-purpose', guideId: '08-product-user-guide' },
    { id: 'rfp-appendix', title: 'RFP Technical Appendix & Training Manual', industry: 'all-purpose', guideId: '01-overview' },
    { id: 'sop-standard-procedure', title: 'Standard Operating Procedure (Role-Based SOP)', industry: 'regulated-sop', guideId: '03-operations-guide' },
    { id: 'dpa-subprocessor-register', title: 'DPA & Sub-Processor Register', industry: 'enterprise-it', guideId: '14-terms-dpa-aup' },
  ],
  'legal-compliance': [
    { id: 'jurisdiction-rule-matrix', title: 'Jurisdiction Rule & Fee Schedule Matrix', industry: 'regulated-sop', guideId: '02-api-reference' },
    { id: 'zero-custody-data-flow', title: 'Zero-Custody Data Flow & Deletion Policy', industry: 'regulated-sop', guideId: '06-privacy-data-policy' },
    { id: 'audit-chain-of-custody', title: 'Immutable Audit Chain of Custody Spec', industry: 'enterprise-it', guideId: '07-security-auth-compliance' },
    { id: 'statutory-disclaimer-pack', title: 'Statutory Disclaimer & DPDP Escalation Pack', industry: 'regulated-sop', guideId: '14-terms-dpa-aup' },
  ],
  'fintech-payments': [
    { id: 'idempotency-webhook-spec', title: 'Idempotency & HMAC Webhook Verification Spec', industry: 'fintech', guideId: '02-api-reference' },
    { id: 'ledger-reconciliation-sop', title: 'Double-Entry Ledger & Reconciliation SOP', industry: 'fintech', guideId: '03-operations-guide' },
    { id: 'tax-invoice-compliance', title: 'GSTIN/VAT Tax Invoice & Archival Policy', industry: 'fintech', guideId: '06-privacy-data-policy' },
    { id: 'pci-kyc-boundary-matrix', title: 'PCI-DSS Tokenization & KYC Boundary Matrix', industry: 'fintech', guideId: '07-security-auth-compliance' },
  ],
  'industrial-iot': [
    { id: 'firmware-ota-matrix', title: 'Signed Firmware OTA & Rollback Matrix', industry: 'manufacturing-iot', guideId: '05-troubleshooting' },
    { id: 'bom-regulatory-dossier', title: 'BOM Revision & RoHS/REACH/BIS Dossier', industry: 'manufacturing-iot', guideId: '13-hardware-safety-sop' },
    { id: 'factory-to-field-sop', title: 'Factory-to-Field FAT/SAT & Calibration SOP', industry: 'manufacturing-iot', guideId: '03-operations-guide' },
    { id: 'edge-telemetry-contract', title: 'Edge Telemetry MQTT/HTTP & Certificate Contract', industry: 'manufacturing-iot', guideId: '02-api-reference' },
  ],
};

function escCell(val) {
  return String(val ?? '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function tightenActiveVoice(text) {
  return String(text || '')
    .replace(/\bin order to\b/gi, 'to')
    .replace(/\bdue to the fact that\b/gi, 'because')
    .replace(/\bat this point in time\b/gi, 'now')
    .replace(/\bprior to\b/gi, 'before')
    .replace(/\bis automatically generated\b/gi, 'generates automatically')
    .replace(/\bare preserved\b/gi, 'stay intact')
    .replace(/\bcan be found\b/gi, 'appear');
}

function parseCsvOrJsonCatalog(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : (parsed.items || parsed.products || [parsed]);
      return arr.slice(0, 50).map((item, i) => ({
        sku: item.sku || item.id || `SKU-${i + 1}`,
        name: item.name || item.title || `Product ${i + 1}`,
        price: item.price || item.plan || 'Custom',
        summary: item.description || item.summary || 'Verified catalog item.',
      }));
    } catch {}
  }
  const lines = trimmed.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length >= 2 && lines[0].includes(',')) {
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    return lines.slice(1, 51).map((line, i) => {
      const cols = line.split(',').map((c) => c.trim());
      const row = {};
      headers.forEach((h, idx) => { row[h] = cols[idx] || ''; });
      return {
        sku: row.sku || row.id || `SKU-${i + 1}`,
        name: row.name || row.title || row.product || `Item ${i + 1}`,
        price: row.price || row.plan || 'Custom',
        summary: row.description || row.summary || row.category || 'Catalog entry.',
      };
    });
  }
  return [];
}

/**
 * Deterministic, zero-cost generator for any Block 1-4 pack across all 3 input modes.
 */
const BATCH_GUIDE_ALIASES = [
  { re: /\b01[-_\s]?overview\b/i, guideId: '01-overview', title: 'System Overview & Architecture' },
  { re: /\b02[-_\s]?api(?:[-_\s]?reference)?\b/i, guideId: '02-api-reference', title: 'API Reference & Contracts' },
  { re: /\b03[-_\s]?(?:ops|operations)\b/i, guideId: '03-operations-guide', title: 'Operations & Runbook Guide' },
  { re: /\b04[-_\s]?install(?:ation)?\b/i, guideId: '04-installation-guide', title: 'Installation & Setup Guide' },
  { re: /\b05[-_\s]?troubleshoot(?:ing)?\b/i, guideId: '05-troubleshooting', title: 'Troubleshooting & Diagnostics' },
  { re: /\b06[-_\s]?privacy\b/i, guideId: '06-privacy-data-policy', title: 'Privacy, Cookie & Data Policy' },
  { re: /\b07[-_\s]?security\b/i, guideId: '07-security-auth-compliance', title: 'Security, Auth & Compliance' },
  { re: /\b08[-_\s]?(?:user[-_\s]?guide|product(?:[-_\s]?user[-_\s]?guide)?)\b/i, guideId: '08-product-user-guide', title: 'Product User Guide' },
  { re: /\b09[-_\s]?quickstart\b/i, guideId: '09-quickstart-sdk-examples', title: 'Quickstart & SDK Examples' },
  { re: /\b10[-_\s]?changelog\b/i, guideId: '10-changelog-migration', title: 'Changelog & Migration Guide' },
  { re: /\b11[-_\s]?style\b/i, guideId: '11-editorial-style-guide', title: 'Editorial Style Guide' },
  { re: /\b12[-_\s]?(?:architecture|rfc)\b/i, guideId: '12-architecture-rfc', title: 'Architecture & RFC' },
  { re: /\b13[-_\s]?(?:hardware|safety|sop)\b/i, guideId: '13-hardware-safety-sop', title: 'Hardware Safety & SOP' },
  { re: /\b14[-_\s]?terms\b/i, guideId: '14-terms-dpa-aup', title: 'Terms, DPA, AUP & Accessibility' },
];

function buildBatchGuideBody(guideId, { cleanClient, industry, productUrl, docBlock }) {
  const site = productUrl || 'https://techwrittech.com';
  const bodies = {
    '01-overview': `## Architecture Overview\n\n${cleanClient} delivers a modular ${industry} platform across ${docBlock} workflows.\n\n<!-- USER_CONTENT_START -->\nCustomize architecture notes for **${cleanClient}** here.\n<!-- USER_CONTENT_END -->\n\n## System Requirements\n\n- Node.js 20+ LTS, modern browser, and TLS 1.2+ connectivity.\n\n## Glossary\n\n- **Workspace:** Isolated tenant boundary for ${cleanClient} docs and approvals.\n\n## RACI\n\n| Phase | Responsible | Accountable |\n| :--- | :--- | :--- |\n| Draft | Technical Writer | Technical Lead |\n| Release | Technical Lead | Admin |\n`,
    '02-api-reference': `## Authentication\n\n${cleanClient} authenticates requests using scoped bearer tokens and HMAC-SHA256 webhooks.\n\n## Endpoint\n\n- \`GET /api/health\` returns service status and build metadata.\n- \`POST /api/v1/records\` creates a new ${industry} resource.\n\n## Error Code\n\n| Code | Meaning | Action |\n| :--- | :--- | :--- |\n| \`401\` | Missing token | Provide valid Bearer token |\n| \`429\` | Quota exceeded | Retry after backoff |\n\n## Rate Limit\n\nWorkspaces enforce 120 requests per minute per API key.\n`,
    '03-operations-guide': `## Standard Operating\n\nOperate ${cleanClient} using repeatable runbooks and pre-release smoke checks.\n\n## Backup\n\n1. Export workspace state snapshots before every schema change.\n2. Verify restore integrity in staging.\n\n## Monitoring\n\nTrack HTTP 5xx rates, worker latency, and cron completion daily.\n\n## On-Call\n\nEscalate Sev-1 incidents to the release lead within 15 minutes.\n`,
    '04-installation-guide': `## Prerequisites\n\nInstall Node.js 20 LTS and Git on your workstation, and confirm outbound HTTPS access to ${site}.\n\n## Install\n\n1. Open your local project folder in your terminal and run \`npx dockernel@0.1.70 studio .\`.\n2. Select the **${docBlock}** workspace profile and save your initial settings.\n\n## Verification\n\nRun \`npm test\` in your terminal and confirm that every generated guide passes at 100/100.\n\n## Rollback\n\nSwitch back to your prior release tag in Git and run the verification suite again.\n`,
    '05-troubleshooting': `## Error Code\n\n- \`ERR_AUTH_401\`: Session or API token expired.\n- \`ERR_SYNC_TIMEOUT\`: Upstream endpoint timed out.\n\n## Diagnostic\n\n1. Check workspace status and network reachability.\n2. Inspect recent audit ledger logs in Studio.\n\n## FAQ\n\n**How do I recover a failed sync?** Re-run the scan after verifying credentials.\n`,
    '06-privacy-data-policy': `## Data\n\n${cleanClient} (${site}) collects only essential account, billing, and operational telemetry.\n\n## Retention\n\nUsers can request export, correction, or deletion of personal records at any time.\n\n## Compliance\n\n${cleanClient} aligns with GDPR, India DPDP Act 2023, and CCPA/CPRA cookie consent rules.\n`,
    '07-security-auth-compliance': `## Authentication\n\n${cleanClient} protects accounts with encrypted sessions, MFA, and scoped API keys.\n\n## Access Control\n\n1. Enforce role-based access across Admin, Lead, Writer, Reviewer, and Client seats.\n2. Block unauthorized mutations with HTTP \`403\`.\n\n## Compliance\n\n- **Availability:** 99.9% target uptime SLA.\n- **Billing & Refunds:** Follow published subscription or credit recharge terms.\n`,
    '08-product-user-guide': `## Getting Started\n\nOpen ${site}, sign in to your **${cleanClient}** account, and select your active team workspace.\n\n## Capabilities\n\nCreate structured guides, run live API checks, track review approvals, and export PDF, DOCX, and HTML.\n\n## Workflows\n\n1. Draft or import your documentation inside the **${cleanClient}** Studio workspace.\n2. Complete reviewer sign-off and publish the release directly to your branded Client Portal.\n\n## Limits\n\nWorkspace seat quotas and monthly API rate limits scale with your active subscription tier.\n`,
    '09-quickstart-sdk-examples': `## Token\n\nGenerate a scoped API token inside your **${cleanClient}** workspace settings before running requests.\n\n## Quickstart\n\n1. Send an authenticated \`GET /api/health\` request using your workspace bearer token.\n2. Fetch your current workspace status and run your first automated documentation sync.\n\n## Verification\n\nConfirm that the endpoint returns \`HTTP 200\` and \`ok: true\` in the JSON payload.\n`,
    '10-changelog-migration': `## Release\n\n${cleanClient} ships backward-compatible updates with full release notes.\n\n## Breaking Changes\n\nDeprecated API fields remain supported for 30 days after notice.\n\n## Checklist\n\n1. Back up workspace settings before upgrading.\n2. Run automated tests after migration.\n`,
    '11-editorial-style-guide': `## Voice\n\nWrite in clear, direct active voice with short sentences.\n\n## Terminology\n\nUse consistent product names and avoid undefined acronyms.\n\n## Capitalization\n\nUse title case for headings and sentence case for table cells.\n\n## Accessibility\n\nProvide descriptive alt text for every image and preserve pinch-to-zoom.\n`,
    '12-architecture-rfc': `## Context\n\n${cleanClient} requires a scalable, local-first architecture for ${industry} teams.\n\n## Decision\n\nKeep source scanning local and publish verified artifacts to the edge.\n\n## Requirements\n\n1. Zero secret leakage.\n2. Deterministic 100/100 quality gates.\n\n## Alternatives\n\nCloud-only indexing was rejected to protect source privacy.\n\n## Rollback\n\nRestore the prior edge deployment version if smoke tests fail.\n`,
    '13-hardware-safety-sop': `## Safety Hazard\n\nDisconnect primary power and lock out actuators before servicing ${cleanClient} hardware.\n\n## PPE\n\nWear insulated gloves, safety glasses, and ESD wrist straps.\n\n## Calibration\n\n1. Zero all sensors and log tolerance within +/- 0.5%.\n2. Attach the Field QR Badge after sign-off.\n\n## Firmware Recovery\n\nFlash the signed golden recovery image via USB or JTAG.\n`,
    '14-terms-dpa-aup': `## Terms\n\nUse of ${cleanClient} (${site}) follows applicable law, account eligibility, and published billing terms.\n\n## Acceptable Use\n\nUsers must not run abusive scraping, SSRF probing, or unauthorized access attempts.\n\n## Data Processing\n\n${cleanClient} processes customer data on documented instructions under GDPR, India DPDP, and CCPA.\n\n## Accessibility\n\n${cleanClient} targets WCAG 2.1 AA accessibility across public pages, portals, and mobile views.\n`,
  };
  return bodies[guideId] || `## Overview\n\nPlanned deliverable for **${cleanClient}** (${industry}).\n`;
}

export function buildBatchPlanGuides({
  docBlock = 'custom',
  documentPlan = '',
  industry = 'all-purpose',
  clientName = 'DocKernel Workspace',
  productUrl = '',
  styleRules = [],
} = {}) {
  const planStr = String(documentPlan || '').trim();
  if (!planStr) return [];
  const matched = [];
  const seen = new Set();
  for (const entry of BATCH_GUIDE_ALIASES) {
    if (entry.re.test(planStr) && !seen.has(entry.guideId)) {
      seen.add(entry.guideId);
      matched.push(entry);
    }
  }
  if (matched.length < 2) return [];
  const today = new Date().toISOString().slice(0, 10);
  const cleanClient = String(clientName || 'DocKernel Workspace').trim();
  return matched.map((g) => {
    const sectionContent = buildBatchGuideBody(g.guideId, { cleanClient, industry, productUrl, docBlock });
    const raw = `---\ntitle: "${cleanClient.replace(/"/g, '\\"')} ${g.title}"\nguideId: "${g.guideId}"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "${cleanClient.replace(/"/g, '\\"')} (${industry})"\npresets: ["${industry}"]\ndocBlock: "${docBlock}"\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Guide | ${escCell(g.title)} |\n| Client / Org | ${escCell(cleanClient)} |\n| Doc Block | ${escCell(docBlock)} |\n| Input Mode | plan-batch |\n\n${sectionContent}\n## Related Navigation\n\n- [Architecture Overview](./01-overview.mdx)\n- [Security & Compliance](./07-security-auth-compliance.mdx)\n`;
    const styled = applyStyleMemory(raw, styleRules, { blockType: docBlock });
    const mdx = autoFormatAndFixDoc(styled, { docBlock, clientName: cleanClient, liveUrl: productUrl });
    return { fileName: `docs/${g.guideId}.mdx`, guideId: g.guideId, title: `${cleanClient} ${g.title}`, mdx };
  });
}

export function validateBlockPackInputs({
  docBlock = 'custom',
  mode = 'scratch',
  productUrl = '',
  uploadedContent = '',
  documentPlan = '',
  scanSignals = null,
} = {}) {
  const hasUpload = Boolean(String(uploadedContent || '').trim());
  const hasPlan = Boolean(String(documentPlan || uploadedContent || '').trim());
  const hasUrl = Boolean(String(productUrl || '').trim());
  const hasScan = Boolean(
    scanSignals &&
      ((Array.isArray(scanSignals.routes) && scanSignals.routes.length > 0) ||
        (Array.isArray(scanSignals.tables) && scanSignals.tables.length > 0) ||
        (Array.isArray(scanSignals.cadAssets) && scanSignals.cadAssets.length > 0))
  );

  if (mode === 'upload' && !hasUpload) {
    return {
      needsInput: true,
      missingFields: ['uploadedContent'],
      politePrompt: 'Please choose a file (.csv, .json, .md, .yaml, .sql, .pdf, or .docx) to import, or pick another generation mode below.',
      suggestedOptions: [
        { id: 'upload-file', label: 'Upload Spec / CSV / Doc', action: 'openFilePicker' },
        { id: 'switch-plan', label: 'Write a Document Plan Instead', mode: 'plan' },
        { id: 'switch-scratch', label: 'Use Built-In Block Template', mode: 'scratch' },
      ],
    };
  }
  if (mode === 'plan' && !hasPlan) {
    const samplePlan =
      docBlock === 'hardware'
        ? '1. Hardware Overview & Specs\n2. Safety & Lockout/Tagout\n3. Commissioning & Calibration'
        : docBlock === 'catalog-policies'
          ? '1. Plans & Catalog Overview\n2. Privacy, Cookies & Data Rights\n3. Terms, Refunds & Support'
          : '1. Overview & Architecture\n2. Setup & Configuration\n3. Workflows, Verification & FAQs';
    return {
      needsInput: true,
      missingFields: ['documentPlan'],
      politePrompt: 'Please share a brief Document Plan or section outline (no code sync needed) so I can build your complete guide.',
      suggestedOptions: [
        { id: 'fill-sample-plan', label: 'Use Recommended Outline', action: 'fillPlan', samplePlan },
        { id: 'switch-scratch', label: 'Generate From Scratch Template', mode: 'scratch' },
        { id: 'switch-upload', label: 'Upload Existing Doc / Spec', mode: 'upload' },
      ],
    };
  }
  if (mode === 'sync' && !hasScan && !hasUrl && !hasUpload) {
    const promptByBlock =
      docBlock === 'catalog-policies'
        ? 'Please enter your live Product / Storefront URL (e.g. https://yourproduct.com) or upload a SKU catalog so I can extract real policies and pricing.'
        : docBlock === 'hardware'
          ? 'Please run a local repo scan for KiCad/CAD files, upload a BOM/schematic, or switch to Document Plan mode with your hardware specs.'
          : 'No local code scan or platform pull was detected yet. You can run Scan Workspace, paste a Document Plan, or generate from our built-in template.';
    return {
      needsInput: true,
      missingFields: docBlock === 'catalog-policies' ? ['productUrl'] : ['scanSignals'],
      politePrompt: promptByBlock,
      suggestedOptions: [
        { id: 'run-scan', label: 'Scan Local Codebase', action: 'runScan' },
        { id: 'switch-plan', label: 'Use Document Plan (No Code Sync)', mode: 'plan' },
        { id: 'switch-scratch', label: 'Generate From Scratch Template', mode: 'scratch' },
      ],
    };
  }
  return { needsInput: false, missingFields: [], politePrompt: '', suggestedOptions: [] };
}

export function buildBlockPackMdx({
  docBlock = 'custom',
  packId = 'incident-rca',
  mode = 'scratch',
  industry = 'all-purpose',
  clientName = 'DocKernel Workspace',
  productUrl = '',
  uploadedContent = '',
  documentPlan = '',
  customTitle = '',
  scanSignals = null,
  styleRules = [],
} = {}) {
  const inputCheck = validateBlockPackInputs({ docBlock, mode, productUrl, uploadedContent, documentPlan, scanSignals });
  const blockList = BLOCK_DOC_PACKS[docBlock] || BLOCK_DOC_PACKS.custom;
  const pack = blockList.find((p) => p.id === packId) || blockList[0];
  const title = String(customTitle || pack.title).trim();
  const today = new Date().toISOString().slice(0, 10);
  const cleanClient = String(clientName || 'DocKernel Workspace').trim();

  let bodySection = '';

  const planText = String(documentPlan || uploadedContent || '').trim();
  if (mode === 'plan' && planText) {
    const items = planText
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*(?:[-*+]|\d+[.)]|#+)\s*/, '').trim())
      .filter(Boolean)
      .slice(0, 12);
    const sectionBlocks = items.map((item, idx) => {
      const heading = item.split(/[:\-–—]/)[0].trim().slice(0, 72) || `Section ${idx + 1}`;
      return `## ${heading}\n\n<!-- USER_CONTENT_START -->\n${tightenActiveVoice(item)} — prepared for **${cleanClient}** (${industry}) without requiring source code sync.\n<!-- USER_CONTENT_END -->`;
    }).join('\n\n');
    bodySection = `${sectionBlocks}\n\n## Verification Checkpoints\n\n1. Confirm every planned section reflects **${cleanClient}** workflows.\n2. Review and approve in Studio before publishing to the Client Portal.\n`;
  } else if (mode === 'upload' && uploadedContent.trim()) {
    const skus = parseCsvOrJsonCatalog(uploadedContent);
    if (skus.length > 0) {
      const rows = skus.map((s) => `| \`${escCell(s.sku)}\` | ${escCell(s.name)} | ${escCell(s.price)} | ${escCell(s.summary)} |`).join('\n');
      bodySection = `## Imported Product & SKU Catalog\n\n| SKU | Product Name | Price / Tier | Summary |\n| :--- | :--- | :--- | :--- |\n${rows}\n\n## Verification & Checkout Flow\n\n1. Confirm each SKU maps to an active product page.\n2. Verify pricing and compliance disclosures before publishing.\n`;
    } else {
      const normalized = tightenActiveVoice(uploadedContent.trim());
      bodySection = `## Normalized Document Content\n\n<!-- USER_CONTENT_START -->\n${normalized}\n<!-- USER_CONTENT_END -->\n\n## Verification Checkpoints\n\n1. Review active-voice clarity and required headings.\n2. Approve sign-off in Studio before export.\n`;
    }
  } else {
    const packTemplates = {
      adr: `## Context\n\n${cleanClient} requires a clear architectural decision for ${industry} systems.\n\n## Decision\n\nWe run local-first validation with deterministic edge delivery.\n\n## Requirements\n\n1. Keep source code and secrets local.\n2. Score every guide at 100/100 before release.\n\n## Alternatives\n\n- **Cloud-Only Sync:** Rejected due to higher secret exposure risk.\n\n## Rollback\n\n1. Run \`npm test\` and revert the prior release tag if checks fail.\n`,
      'threat-model': `## Authentication\n\n${cleanClient} enforces SSO and signed session tokens on all routes.\n\n## Access Control\n\n1. Apply 5-role RBAC checks on every workspace mutation.\n2. Block unauthenticated writes with HTTP 403.\n\n## Compliance\n\n| Threat | Control | Check |\n| :--- | :--- | :--- |\n| Spoofing | SSO + RBAC headers | Unit 403 tests |\n| Tampering | SHA-256 hash check | Release gate |\n| Disclosure | Secret scrub + SSRF guard | Live security audit |\n`,
      'soc2-evidence': `## Authentication\n\n${cleanClient} enforces SAML 2.0 and OIDC single sign-on across all workspace seats.\n\n## Access Control\n\n1. Assign least-privilege roles across Admin, Technical Lead, Writer, Reviewer, and Client seats.\n2. Record every workspace role update inside immutable audit storage.\n\n## Compliance\n\n1. Verify multi-factor authentication on all Admin and Lead accounts.\n2. Export the signed \`attestation.json\` bundle for SOC2 auditors.\n`,
      'pci-dss': `## Authentication\n\nAll payment API routes require scoped bearer tokens and unique \`Idempotency-Key\` headers.\n\n## Endpoint\n\n- \`POST /v1/payments/tokenize\` accepts tokenized card payloads from your checkout client.\n\n## Error Code\n\n1. Verify that unauthorized or invalid requests return \`401\`, \`402\`, or \`429\` JSON responses.\n2. Confirm that logs and MDX files contain zero raw PAN or CVV numbers.\n\n## Rate Limit\n\nWorkspace payment endpoints enforce a sliding limit of 60 requests per minute.\n`,
      'hipaa-safeguards': `## Data\n\n${cleanClient} scrubs PHI tokens before storage and enforces TLS 1.2+.\n\n## Retention\n\n1. Purge expired clinical logs after the configured retention window.\n2. Export encrypted audit archives on request.\n\n## Compliance\n\n1. Restrict clinical workspaces to \`Admin\` and \`Technical Lead\` roles.\n2. Retain immutable access logs for HIPAA review.\n`,
      'fat-sat': `## Safety Hazard\n\nLock out primary power before physical inspection of ${cleanClient} units.\n\n## PPE\n\nTechnicians wear insulated gloves, safety glasses, and ESD wrist straps.\n\n## Calibration\n\n| Test ID | Subsystem | Pass Criteria | Status |\n| :--- | :--- | :--- | :--- |\n| FAT-01 | Power & E-Stop | Stops within 200ms | Pending |\n| FAT-02 | Sensor Zero | Drift under +/- 0.5% | Pending |\n\n## Firmware Recovery\n\n1. Flash the signed factory image over USB or JTAG.\n2. Record sign-off and attach the Field QR Badge.\n`,
      'maintenance-calibration': `## Standard Operating\n\nRun weekly visual checks and monthly sensor sweeps for ${cleanClient}.\n\n| Interval | Task | Tolerance | Owner |\n| :--- | :--- | :--- | :--- |\n| Weekly | Check cables and E-Stop | Zero wear | Field Tech |\n| Monthly | Tune torque sensors | +/- 1.0% | QA Engineer |\n\n## Backup\n\nExport device config snapshots before every firmware patch.\n\n## Monitoring\n\nTrack thermal drift and bus voltage alerts in real time.\n\n## On-Call\n\nPage the hardware duty lead if sensor error exceeds 1.0%.\n`,
      'ce-fcc-dossier': `## Safety Hazard\n\nVerify thermal limits, isolation barriers, and enclosure markings for ${cleanClient}.\n\n## PPE\n\nTest bench staff wear ESD protection and eye shields during EMC runs.\n\n## Calibration\n\n1. Attach the KiCad BOM and schematic revision hash.\n2. Log EMC chamber readings within +/- 0.5 dB.\n\n## Firmware Recovery\n\n1. Keep a signed golden image on local recovery media.\n2. Match safety labels to \`13-hardware-safety-sop.mdx\`.\n`,
      'ota-rollback': `## Error Code\n\n- \`ERR_OTA_HASH\`: Firmware checksum verification failed during over-the-air staging on the target controller.\n- \`ERR_OTA_BOOT\`: Target hardware unit failed the automated post-flash health check sequence.\n\n## Diagnostic\n\n1. Halt all active actuator control loops and verify a safe idle state.\n2. Flash the signed prior firmware image using your local USB or JTAG adapter.\n3. Run the diagnostic self-test suite and record the hardware serial number.\n\n## FAQ\n\n**Can field units roll back offline?** Field technicians can restore any hardware unit using the signed USB recovery bundle.\n`,
      'full-legal-suite': `## Data\n\n${cleanClient} (${productUrl || 'https://techwrittech.com'}) uses essential session cookies only.\n\n## Retention\n\nWe delete inactive account logs after 90 days and honor export requests.\n\n## Compliance\n\n- **AUP:** Blocks scraping, SSRF probing, and abuse.\n- **DPA:** Follows GDPR, India DPDP, and CCPA rules.\n- **Accessibility:** Targets WCAG 2.1 AA across all pages.\n`,
      'sku-catalog': `## Getting Started\n\nSelect a DocKernel seat plan for ${cleanClient} and invite your workspace team members.\n\n## Capabilities\n\n| SKU | Plan | Price | Audience |\n| :--- | :--- | :--- | :--- |\n| DK-STARTER | Starter | $39 / seat | Small Teams |\n| DK-PRO | Pro | $99 / seat | Engineering Teams |\n| DK-SCALE | Scale | $249 / seat | Enterprise Orgs |\n\n## Workflows\n\n1. Choose a domain Doc Block inside Studio for your client workspace.\n2. Score every guide at 100/100 and export to PDF, HTML, or MCP.\n\n## Limits\n\nAPI rate limits and storage quotas scale with each active workspace seat tier.\n`,
      'incident-rca': `## Error Code\n\n- **Incident ID:** INC-001 tracks edge sync timeouts across regional worker nodes.\n- **Error:** \`ERR_EDGE_TIMEOUT\` occurred during a scheduled workspace release synchronization.\n\n## Diagnostic\n\n1. Inspect Cloudflare Worker execution logs and KV write latency metrics.\n2. Roll back the faulty deployment and run \`npm test\` before re-publishing.\n\n## FAQ\n\n**Did customer source code leak?** Every codebase scan runs locally with zero cloud custody.\n`,
      'vendor-questionnaire': `## Authentication\n\n${cleanClient} enforces SSO, MFA, and scoped API tokens.\n\n## Access Control\n\n| Control Domain | Status | Evidence |\n| :--- | :--- | :--- |\n| Transport TLS | Active | TLS 1.2+ enforced |\n| RBAC Policy | Active | Role-scoped writes |\n\n## Compliance\n\n1. Keep source code local with zero cloud custody.\n2. Export signed \`attestation.json\` for vendor review.\n`,
      'onboarding-playbook': `## Getting Started\n\nSign in to your **${cleanClient}** workspace through SSO and verify your assigned role.\n\n## Capabilities\n\nSelect \`Software\`, \`Hardware\`, \`Catalog\`, or \`Custom\` mode to tailor **${cleanClient}** documentation.\n\n## Workflows\n\n1. Run a codebase scan or inspect your live product URL.\n2. Resolve any missing required headings until your guide reaches a \`100/100\` score.\n3. Publish the verified documentation bundle directly to the Client Portal.\n\n## Limits\n\nOnly Admin and Technical Lead seats can approve and publish live releases.\n`,
      'rfp-appendix': `## Architecture Overview\n\n${cleanClient} delivers runtime-verified technical and user documentation across standardized guides and 4K visual blueprints.\n\n## System Requirements\n\n- Node.js LTS, modern Chromium/Firefox/Safari browsers, and optional Wrangler CLI.\n\n## Glossary\n\n- **Doc Block:** Domain-aware template pack tailored to ${cleanClient} workflows.\n\n## RACI\n\n| Milestone | Responsible | Accountable |\n| :--- | :--- | :--- |\n| Week 1: Baseline Scan | Tech Writer | Tech Lead |\n| Week 2: Portal Launch | Tech Lead | Manager |\n`,
      'api-sla-runbook': `## Authentication\n\n${cleanClient} signs every outbound webhook payload with HMAC-SHA256 and enforces bearer token authentication.\n\n## Endpoint\n\n- \`POST /v1/webhooks/dispatch\` delivers signed event payloads with automatic exponential backoff retries.\n\n## Error Code\n\n1. Return \`401\` for missing or invalid HMAC signatures.\n2. Return \`429\` with a \`Retry-After\` header when clients exceed workspace quotas.\n\n## Rate Limit\n\nWorkspaces maintain 99.9% monthly SLA uptime with 120 requests per minute per API key.\n`,
      'data-retention-migration': `## Release\n\n${cleanClient} ships backward-compatible schema migrations with deterministic backfill verification.\n\n## Breaking Changes\n\n- Deprecated legacy tokens expire 30 days after the target migration release.\n- Exported archives enforce 90-day retention windows for inactive logs.\n\n## Checklist\n\n1. Snapshot production database tables before running migration scripts.\n2. Verify row counts and run automated rollback drills in staging.\n`,
      'release-readiness-checklist': `## Standard Operating\n\nComplete every pre-deploy gate for ${cleanClient} before promoting a release to production.\n\n## Backup\n\nCreate a point-in-time database snapshot and export current workspace configuration state.\n\n## Monitoring\n\nWatch canary error rates, P95 latency, and Worker startup duration for 15 minutes.\n\n## On-Call\n\nTrigger an immediate rollback and page the release lead if error rates exceed 1.0%.\n`,
      'bom-supply-compliance': `## Safety Hazard\n\nVerify voltage ratings and thermal isolation across all ${cleanClient} bill-of-materials revisions.\n\n## PPE\n\nAssembly and inspection staff wear ESD wrist straps and safety glasses on the bench.\n\n## Calibration\n\n1. Confirm RoHS, REACH, and BIS certificates match the active BOM revision.\n2. Log spare-part serial numbers and torque calibration tolerances.\n\n## Firmware Recovery\n\n1. Store the signed factory recovery image alongside each approved hardware revision.\n`,
      'field-commissioning-sop': `## Getting Started\n\nScan the device QR badge and power on your ${cleanClient} unit in a safe workspace.\n\n## Capabilities\n\nProvision local network credentials, verify sensor telemetry, and run automated self-checks.\n\n## Workflows\n\n1. Connect to the commissioning console and run the baseline calibration check.\n2. Record technician sign-off before handing the unit to operations.\n\n## Limits\n\nDo not exceed rated input voltage or bypass emergency shutdown interlocks.\n`,
      'refund-shipping-warranty': `## Terms\n\n${cleanClient} fulfills digital deliverables immediately and ships hardware units within 3 business days.\n\n## Acceptable Use\n\nCustomers must use licensed deliverables within seat limits and must not redistribute keys.\n\n## Data Processing\n\nWe retain order and RMA records strictly for warranty support, tax compliance, and dispute resolution.\n\n## Accessibility\n\nAll digital order portals and support forms target WCAG 2.1 AA accessibility.\n`,
      'cookie-consent-matrix': `## Data\n\n${cleanClient} separates essential session cookies from optional analytics and payment cookies.\n\n## Retention\n\n| Cookie Category | Purpose | Retention Window |\n| :--- | :--- | :--- |\n| Essential | Auth & CSRF guard | Session |\n| Analytics | Aggregate usage stats | 90 days |\n\n## Compliance\n\nUsers can withdraw consent anytime under GDPR, India DPDP, and CCPA rules.\n`,
      'sop-standard-procedure': `## Standard Operating\n\nThis procedure defines purpose, scope, roles, and step-by-step execution for ${cleanClient} operators.\n\n## Backup\n\nArchive configuration state and operational logs before running any maintenance procedure.\n\n## Monitoring\n\nReview execution logs and exception alerts at the end of every shift.\n\n## On-Call\n\nEscalate unresolved exceptions to the duty supervisor within 15 minutes and update the revision log.\n`,
      'dpa-subprocessor-register': `## Terms\n\n${cleanClient} acts as a data processor under documented customer instructions and standard contractual clauses.\n\n## Acceptable Use\n\nSub-processors must implement encryption in transit and notify ${cleanClient} within 24 hours of any incident.\n\n## Data Processing\n\n| Vendor | Purpose | Region | Safeguards |\n| :--- | :--- | :--- | :--- |\n| Cloudflare Workers | Edge runtime & KV/D1 | Global | TLS 1.3 & SOC2 |\n| Stripe / Razorpay | Payment processing | Global / IN | PCI-DSS Level 1 |\n\n## Accessibility\n\nPrivacy notices and data-subject request forms target WCAG 2.1 AA accessibility.\n`,
      'jurisdiction-rule-matrix': `## Authentication\n\n${cleanClient} authenticates statutory rule-engine calls with scoped API keys and tenant role headers.\n\n## Endpoint\n\n- \`POST /v1/rules/evaluate\` returns state fee schedules, stamp thresholds, and validation results.\n\n## Error Code\n\n1. Return \`400\` when a required jurisdiction code or valuation baseline is missing.\n2. Return \`422\` when submitted inputs fail statutory compliance checks.\n\n## Rate Limit\n\nJurisdiction evaluation routes support 120 requests per minute per workspace key.\n`,
      'zero-custody-data-flow': `## Data\n\n${cleanClient} scans local repositories and client documents without uploading raw source files to external servers.\n\n## Retention\n\n1. Keep local scan caches inside the user's workstation.\n2. Purge temporary session metadata within 24 hours of deletion requests.\n\n## Compliance\n\n${cleanClient} enforces TLS 1.3 transport security, secret redaction, and verifiable deletion under GDPR and DPDP.\n`,
      'audit-chain-of-custody': `## Authentication\n\nEvery approval event in ${cleanClient} requires an authenticated workspace session and verified role token.\n\n## Access Control\n\n1. Restrict sign-off and release locks to Admin, Technical Lead, and Reviewer seats.\n2. Record immutable SHA-256 attestation hashes in the audit ledger.\n\n## Compliance\n\nTimestamped approval chains provide end-to-end traceability for external regulatory audits.\n`,
      'statutory-disclaimer-pack': `## Terms\n\n${cleanClient} provides clear workflow tools and does not offer legal advice.\n\n## Acceptable Use\n\nTeams must check local rules before filing any official forms or deeds.\n\n## Data Processing\n\nUser records follow DPDP and GDPR data rules with a dedicated contact desk.\n\n## Accessibility\n\nAll public forms and client portal views follow WCAG 2.1 AA design standards.\n`,
      'idempotency-webhook-spec': `## Authentication\n\n${cleanClient} verifies inbound webhooks using HMAC-SHA256 signatures (\`t=...,v1=...\`) within a 300-second window.\n\n## Endpoint\n\n- \`POST /v1/payments/checkout\` requires a unique \`Idempotency-Key\` header per transaction attempt.\n\n## Error Code\n\n1. Return \`401\` when HMAC webhook signatures fail verification.\n2. Route failed deliveries through exponential backoff into the dead-letter queue.\n\n## Rate Limit\n\nPayment and webhook dispatch endpoints enforce 60 calls per minute per tenant.\n`,
      'ledger-reconciliation-sop': `## Standard Operating\n\n${cleanClient} checks balanced debit and credit entries across all payment and refund records.\n\n## Backup\n\nSave ledger tables and payout receipts daily before end-of-day batch runs.\n\n## Monitoring\n\nAlert finance staff when bank totals do not match captured payment logs.\n\n## On-Call\n\nPage the payments duty lead within 15 minutes if any gap stays open.\n`,
      'tax-invoice-compliance': `## Data\n\n${cleanClient} validates customer GSTIN, VAT, and EIN identifiers before issuing SAC 998314 tax invoices.\n\n## Retention\n\nArchive sequential credit notes, CGST/SGST/IGST breakdowns, and invoice PDFs for 8 years.\n\n## Compliance\n\nTax records enforce strict role access and encrypted storage to satisfy statutory filing audits.\n`,
      'pci-kyc-boundary-matrix': `## Authentication\n\n${cleanClient} tokenizes cardholder data at the gateway so raw PAN values never touch application servers.\n\n## Access Control\n\n1. Enforce KYC/AML verification hooks before activating high-volume payout accounts.\n2. Rotate API secrets every 90 days.\n\n## Compliance\n\nRate limiters return \`429\` on abusive bursts to protect PCI-DSS and fraud boundaries.\n`,
      'firmware-ota-matrix': `## Error Code\n\n- \`ERR_OTA_SIG\`: Firmware signature verification failed in the bootloader.\n- \`ERR_OTA_POWER\`: Power loss interrupted the active slot write.\n\n## Diagnostic\n\n1. Boot from the fallback slot and verify hardware watchdog health.\n2. Flash the signed golden image and confirm ring-canary telemetry.\n\n## FAQ\n\n**How do units recover from a bad flash?** Dual-slot bootloaders roll back automatically on boot failure.\n`,
      'bom-regulatory-dossier': `## Safety Hazard\n\nVerify electrical isolation and thermal ratings across every ${cleanClient} bill-of-materials revision.\n\n## PPE\n\nTechnicians wear ESD wrist straps and safety glasses during component inspection.\n\n## Calibration\n\n1. Confirm RoHS, REACH, CE, FCC, and BIS certificates for all approved alternate parts.\n2. Record lot traceability numbers before assembly.\n\n## Firmware Recovery\n\nArchive the signed factory firmware image alongside each released hardware BOM revision.\n`,
      'factory-to-field-sop': `## Standard Operating\n\nRun Factory Acceptance Tests (FAT) and Site Acceptance Tests (SAT) for every ${cleanClient} unit.\n\n## Backup\n\nExport baseline calibration profiles and device certificates before field deployment.\n\n## Monitoring\n\nTrack sensor drift tolerances and voltage safety lockouts during commissioning.\n\n## On-Call\n\nPage the field engineering lead if calibration error exceeds 0.5% during SAT.\n`,
      'edge-telemetry-contract': `## Authentication\n\n${cleanClient} devices authenticate MQTT, CoAP, and HTTP telemetry streams using mutual TLS certificates.\n\n## Endpoint\n\n- \`POST /v1/telemetry/ingest\` buffers offline ring-buffer batches and validates payload schemas.\n\n## Error Code\n\n1. Return \`401\` for revoked device certificates.\n2. Return \`408\` when device heartbeats miss the watchdog timeout window.\n\n## Rate Limit\n\nEdge gateways accept up to 300 telemetry frames per minute per provisioned device.\n`,
    };
    bodySection = packTemplates[pack.id] || packTemplates['onboarding-playbook'];
    if (mode === 'sync' && scanSignals && typeof scanSignals === 'object') {
      const routes = Array.isArray(scanSignals.routes) ? scanSignals.routes.slice(0, 8) : [];
      const tables = Array.isArray(scanSignals.tables) ? scanSignals.tables.slice(0, 8) : [];
      const pii = Array.isArray(scanSignals.piiFields) ? scanSignals.piiFields.slice(0, 8) : [];
      const hosts = Array.isArray(scanSignals.outboundDomains) ? scanSignals.outboundDomains.slice(0, 8) : [];
      const cad = Array.isArray(scanSignals.cadAssets) ? scanSignals.cadAssets.slice(0, 6) : [];
      const syncBullets = [];
      if (routes.length) syncBullets.push(`- **Synced Routes (${routes.length}):** ${routes.map((r) => `\`${escCell(typeof r === 'string' ? r : `${r.method || 'GET'} ${r.path || '/'}`)}\``).join(', ')}`);
      if (tables.length) syncBullets.push(`- **Synced Data Models (${tables.length}):** ${tables.map((t) => `\`${escCell(t)}\``).join(', ')}`);
      if (pii.length) syncBullets.push(`- **Detected PII Fields (${pii.length}):** ${pii.map((p) => `\`${escCell(p)}\``).join(', ')}`);
      if (hosts.length) syncBullets.push(`- **External Subprocessors (${hosts.length}):** ${hosts.map((h) => `\`${escCell(h)}\``).join(', ')}`);
      if (cad.length) syncBullets.push(`- **Hardware CAD/BOM Assets (${cad.length}):** ${cad.map((c) => `\`${escCell(c.path || c)}\``).join(', ')}`);
      if (productUrl) syncBullets.push(`- **Synced Live URL:** ${escCell(productUrl)}`);
      if (syncBullets.length > 0) {
        bodySection += `\n## Synced Code & Telemetry Summary\n\n${syncBullets.join('\n')}\n`;
      }
    }
  }

  const rawMdx = `---\ntitle: "${title.replace(/"/g, '\\"')}"\nguideId: "${pack.guideId}"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "${cleanClient.replace(/"/g, '\\"')} (${industry})"\npresets: ["${industry}"]\ndocBlock: "${docBlock}"\npackId: "${pack.id}"\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document | ${escCell(title)} |\n| Client / Org | ${escCell(cleanClient)} |\n| Doc Block | ${escCell(docBlock)} |\n| Industry | ${escCell(industry)} |\n| Input Mode | ${escCell(mode)} |\n\n${bodySection}\n## Related Navigation\n\n- [Architecture Overview](./01-overview.mdx)\n- [Security & Compliance](./07-security-auth-compliance.mdx)\n`;
  const styled = applyStyleMemory(rawMdx, styleRules, { blockType: docBlock });
  const mdx = autoFormatAndFixDoc(styled, { docBlock, clientName: cleanClient, liveUrl: productUrl });

  const batchGuides = mode === 'plan'
    ? buildBatchPlanGuides({ docBlock, documentPlan: planText, industry, clientName, productUrl, styleRules })
    : [];

  const sharedSlotCount = blockList.filter((p) => p.guideId === pack.guideId).length;
  const slotPrefix = (pack.guideId.match(/^(\d{2})-/)?.[1]) || '08';
  const recommendedFileName = sharedSlotCount > 1 ? `${slotPrefix}-${pack.id}.mdx` : `${pack.guideId}.mdx`;

  return {
    ok: true,
    docBlock,
    packId: pack.id,
    title,
    guideId: pack.guideId,
    fileName: recommendedFileName,
    mode,
    industry,
    needsInput: inputCheck.needsInput,
    politePrompt: inputCheck.politePrompt,
    missingFields: inputCheck.missingFields,
    suggestedOptions: inputCheck.suggestedOptions,
    batchGuides,
    mdx: batchGuides.length > 0 ? batchGuides[0].mdx : mdx,
  };
}

export const BLOCK_PLATFORM_MATRIX = {
  software: [
    { id: 'github', label: 'GitHub Repo (Code & Routes)', action: 'pull', recommendedGuides: ['overview', 'api-reference', 'installation', 'changelog'] },
    { id: 'gitlab', label: 'GitLab Repo (Code & Routes)', action: 'pull', recommendedGuides: ['overview', 'api-reference', 'installation', 'changelog'] },
    { id: 'bitbucket', label: 'Bitbucket Repo (Code & Routes)', action: 'pull', recommendedGuides: ['overview', 'api-reference', 'installation', 'changelog'] },
    { id: 'postman', label: 'Postman Cloud Collection', action: 'pull', recommendedGuides: ['api-reference', 'quickstart'] },
    { id: 'upload-spec', label: 'OpenAPI / SQL / Mermaid Upload', action: 'upload', recommendedGuides: ['api-reference', 'architecture-rfc', 'privacy'] },
    { id: 'figma', label: 'Figma Design & Frames', action: 'pull', recommendedGuides: ['product-guide', 'architecture-rfc'] },
    { id: 'notion', label: 'Notion Workspace Page', action: 'pull', recommendedGuides: ['overview', 'troubleshooting'] },
    { id: 'confluence', label: 'Confluence Space Page', action: 'pull', recommendedGuides: ['architecture-rfc', 'operations'] },
  ],
  hardware: [
    { id: 'upload-cad', label: 'KiCad / BOM / OpenSCAD Upload', action: 'upload', recommendedGuides: ['hardware-safety', 'installation', 'operations'] },
    { id: 'onshape', label: 'Onshape Cloud CAD & BOM', action: 'pull', recommendedGuides: ['hardware-safety', 'installation', 'operations'] },
    { id: 'altium', label: 'Altium 365 / Nexar ECAD', action: 'pull', recommendedGuides: ['hardware-safety', 'operations', 'troubleshooting'] },
    { id: 'github', label: 'GitHub Firmware Repo', action: 'pull', recommendedGuides: ['operations', 'troubleshooting', 'hardware-safety'] },
    { id: 'gitlab', label: 'GitLab Firmware Repo', action: 'pull', recommendedGuides: ['operations', 'troubleshooting', 'hardware-safety'] },
    { id: 'figma', label: 'Figma HMI / Device Screens', action: 'pull', recommendedGuides: ['product-guide', 'hardware-safety'] },
  ],
  'catalog-policies': [
    { id: 'url-scan', label: 'Live Website URL Scan', action: 'url-scan', recommendedGuides: ['privacy', 'security', 'product-guide'] },
    { id: 'upload-sku', label: 'SKU CSV / JSON Upload', action: 'upload', recommendedGuides: ['product-guide', 'privacy'] },
    { id: 'url-watcher', label: 'URL & Policy Watcher', action: 'watcher', recommendedGuides: ['privacy', 'security'] },
  ],
  custom: [
    { id: 'notion', label: 'Notion Page Sync', action: 'pull', recommendedGuides: ['overview', 'product-guide'] },
    { id: 'confluence', label: 'Confluence Page Sync', action: 'pull', recommendedGuides: ['overview', 'operations'] },
    { id: 'upload-doc', label: 'PDF / DOCX / Diagram Upload', action: 'upload', recommendedGuides: ['overview', 'architecture-rfc'] },
    { id: 'faq-cluster', label: 'Support & Zero-Search FAQ Draft', action: 'faq-cluster', recommendedGuides: ['troubleshooting', 'product-guide'] },
  ],
  'legal-compliance': [
    { id: 'url-scan', label: 'Live Website URL Scan (GDPR/DPDP)', action: 'url-scan', recommendedGuides: ['privacy', 'security', 'product-guide'] },
    { id: 'notion', label: 'Notion Legal / Policy Spec', action: 'pull', recommendedGuides: ['privacy', 'security'] },
    { id: 'upload-doc', label: 'Upload Contract / Policy (.docx/.md)', action: 'upload', recommendedGuides: ['privacy', 'security'] },
  ],
  'fintech-payments': [
    { id: 'github', label: 'GitHub Payment API Repo', action: 'pull', recommendedGuides: ['api-reference', 'security', 'operations'] },
    { id: 'url-scan', label: 'Live Checkout / Policy URL Scan', action: 'url-scan', recommendedGuides: ['privacy', 'security'] },
    { id: 'upload-spec', label: 'OpenAPI / Ledger Schema Upload', action: 'upload', recommendedGuides: ['api-reference', 'changelog'] },
  ],
  'industrial-iot': [
    { id: 'upload-cad', label: 'KiCad / BOM / Sensor Spec Upload', action: 'upload', recommendedGuides: ['hardware-safety', 'operations', 'installation'] },
    { id: 'github', label: 'GitHub Edge / Telemetry Repo', action: 'pull', recommendedGuides: ['operations', 'troubleshooting', 'hardware-safety'] },
    { id: 'figma', label: 'Figma Field HMI Screens', action: 'pull', recommendedGuides: ['product-guide', 'hardware-safety'] },
  ],
};

export function getBlockPlatforms(docBlock = 'software') {
  const key = String(docBlock || 'software').toLowerCase();
  return BLOCK_PLATFORM_MATRIX[key] || BLOCK_PLATFORM_MATRIX.software;
}
