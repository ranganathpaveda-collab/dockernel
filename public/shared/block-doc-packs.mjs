/**
 * Isomorphic Block 1-4 Industry Document Packs & Zero-Cost 3-Mode Generator
 * Modes: "sync" (code/URL), "upload" (CSV/JSON/MD/notes), "scratch" (custom spec)
 */

export const BLOCK_DOC_PACKS = {
  software: [
    { id: 'adr', title: 'Architecture Decision Record (ADR)', industry: 'saas-api', guideId: '12-architecture-rfc' },
    { id: 'threat-model', title: 'STRIDE Threat Model & Auth Spec', industry: 'saas-api', guideId: '07-security-auth-compliance' },
    { id: 'soc2-evidence', title: 'SOC2 Type II & SSO Setup Guide', industry: 'enterprise-it', guideId: '07-security-auth-compliance' },
    { id: 'pci-dss', title: 'FinTech PCI-DSS & Idempotency Spec', industry: 'fintech', guideId: '02-api-reference' },
    { id: 'hipaa-safeguards', title: 'HealthTech HIPAA & PHI Safeguards', industry: 'healthtech', guideId: '06-privacy-data-policy' },
  ],
  hardware: [
    { id: 'fat-sat', title: 'Factory & Site Acceptance Test (FAT/SAT)', industry: 'manufacturing-iot', guideId: '13-hardware-safety-sop' },
    { id: 'maintenance-calibration', title: 'Preventive Maintenance & Calibration Log', industry: 'manufacturing-iot', guideId: '03-operations-guide' },
    { id: 'ce-fcc-dossier', title: 'CE / FCC / UL Regulatory Dossier', industry: 'regulated-sop', guideId: '13-hardware-safety-sop' },
    { id: 'ota-rollback', title: 'Firmware OTA Rollback & RMA Catalog', industry: 'manufacturing-iot', guideId: '05-troubleshooting' },
  ],
  'catalog-policies': [
    { id: 'full-legal-suite', title: 'Full Legal & Trust Suite (Privacy, Terms, Cookie, DPA, AUP, Refund, SLA, WCAG)', industry: 'ecommerce', guideId: '06-privacy-data-policy' },
    { id: 'sku-catalog', title: 'Multi-SKU Product Catalog & Pricing Matrix', industry: 'ecommerce', guideId: '08-product-user-guide' },
  ],
  custom: [
    { id: 'incident-rca', title: 'Incident Post-Mortem (RCA) Report', industry: 'enterprise-it', guideId: '05-troubleshooting' },
    { id: 'vendor-questionnaire', title: 'Vendor Security Questionnaire (SIG / VSAQ)', industry: 'regulated-sop', guideId: '07-security-auth-compliance' },
    { id: 'onboarding-playbook', title: 'Engineering & Team Onboarding Playbook', industry: 'all-purpose', guideId: '08-product-user-guide' },
    { id: 'rfp-appendix', title: 'RFP Technical Appendix & Training Manual', industry: 'all-purpose', guideId: '01-overview' },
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
export function buildBlockPackMdx({
  docBlock = 'custom',
  packId = 'incident-rca',
  mode = 'scratch',
  industry = 'all-purpose',
  clientName = 'DocKernel Workspace',
  productUrl = '',
  uploadedContent = '',
  customTitle = '',
} = {}) {
  const blockList = BLOCK_DOC_PACKS[docBlock] || BLOCK_DOC_PACKS.custom;
  const pack = blockList.find((p) => p.id === packId) || blockList[0];
  const title = String(customTitle || pack.title).trim();
  const today = new Date().toISOString().slice(0, 10);
  const cleanClient = String(clientName || 'DocKernel Workspace').trim();

  let bodySection = '';

  if (mode === 'upload' && uploadedContent.trim()) {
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
    };
    bodySection = packTemplates[pack.id] || packTemplates['onboarding-playbook'];
  }

  const mdx = `---\ntitle: "${title.replace(/"/g, '\\"')}"\nguideId: "${pack.guideId}"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "${cleanClient.replace(/"/g, '\\"')} (${industry})"\npresets: ["${industry}"]\ndocBlock: "${docBlock}"\npackId: "${pack.id}"\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document | ${escCell(title)} |\n| Client / Org | ${escCell(cleanClient)} |\n| Doc Block | ${escCell(docBlock)} |\n| Industry | ${escCell(industry)} |\n| Input Mode | ${escCell(mode)} |\n\n${bodySection}\n## Related Navigation\n\n- [Architecture Overview](./01-overview.mdx)\n- [Security & Compliance](./07-security-auth-compliance.mdx)\n`;

  return {
    ok: true,
    docBlock,
    packId: pack.id,
    title,
    guideId: pack.guideId,
    mode,
    industry,
    mdx,
  };
}
