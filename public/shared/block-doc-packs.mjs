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
      adr: `## Context & Problem Statement\n\n${cleanClient} requires a documented architectural decision for ${industry} workloads.\n\n## Decision & Consequences\n\n- **Chosen Option:** Local-first deterministic validation paired with edge delivery.\n- **Trade-offs:** Keeps source code off cloud servers while requiring local CLI execution.\n\n## Verification Checkpoints\n\n1. Run \`npm test\` and confirm zero architectural drift.\n`,
      'threat-model': `## STRIDE Threat Matrix\n\n| Category | Mitigation Control | Verification |\n| :--- | :--- | :--- |\n| Spoofing | SSO + RBAC header enforcement | Automated 403 tests |\n| Tampering | SHA-256 release attestation | Release gate check |\n| Information Disclosure | Secret redaction + SSRF allowlist | Live security audit |\n`,
      'soc2-evidence': `## SOC2 Trust Services & SSO Setup\n\n${cleanClient} enforces SAML 2.0 / OIDC SSO, 5-role RBAC, and immutable audit logs.\n\n## Evidence Checklist\n\n1. Verify MFA and SSO enforcement on all Admin seats.\n2. Export signed \`attestation.json\` for auditors.\n`,
      'pci-dss': `## PCI-DSS Scope & Idempotency Controls\n\nAll payment endpoints require \`Idempotency-Key\` headers and tokenized card processing.\n\n## Compliance Checklist\n\n1. Confirm zero raw PAN/CVV storage in logs or MDX.\n2. Verify \`401\`, \`402\`, and \`429\` error responses.\n`,
      'hipaa-safeguards': `## HIPAA Technical Safeguards & PHI Redaction\n\n${cleanClient} scrubs PHI tokens before storage and enforces TLS 1.2+ encryption.\n\n## Access & Audit Controls\n\n1. Restrict clinical workspaces to \`Admin\` and \`Technical Lead\` roles.\n2. Retain immutable access logs for compliance review.\n`,
      'fat-sat': `## Factory & Site Acceptance Test (FAT/SAT)\n\n| Test ID | Subsystem | Pass Criteria | Status |\n| :--- | :--- | :--- | :--- |\n| FAT-01 | Power & E-Stop | Shuts down within 200ms | Pending |\n| FAT-02 | Sensor Calibration | Zero drift beyond +/- 0.5% | Pending |\n\n## Safety & LOTO Sign-Off\n\n1. Lock out primary power before physical inspection.\n2. Record technician sign-off and attach Field QR Badge.\n`,
      'maintenance-calibration': `## Preventive Maintenance & Calibration Schedule\n\n| Interval | Task | Tolerance | Owner |\n| :--- | :--- | :--- | :--- |\n| Weekly | Inspect cabling & E-Stop | Zero fraying | Field Tech |\n| Monthly | Re-calibrate torque sensors | +/- 1.0% | QA Engineer |\n`,
      'ce-fcc-dossier': `## CE / FCC / UL Compliance Summary\n\nThis dossier tracks electromagnetic compatibility, thermal limits, and safety markings for ${cleanClient}.\n\n## Required Artifacts\n\n1. Attach KiCad BOM and schematic revision hash.\n2. Verify enclosure safety labels match \`13-hardware-safety-sop.mdx\`.\n`,
      'ota-rollback': `## Firmware OTA Rollback & RMA Procedure\n\n1. Halt active actuator loops and verify safe idle state.\n2. Flash signed previous firmware image via local USB/JTAG.\n3. Run diagnostic self-test and log serial number for RMA.\n`,
      'full-legal-suite': `## Cookie, Consent & Accessibility Statement\n\n${cleanClient} (${productUrl || 'https://techwrittech.com'}) uses essential session cookies only and targets WCAG 2.1 AA accessibility.\n\n## Acceptable Use (AUP), DPA & Refund Terms\n\n- **AUP:** Prohibits unauthorized scraping, SSRF probing, or abuse.\n- **DPA:** Processes customer data strictly under GDPR, India DPDP, and CCPA.\n- **Refund & SLA:** 99.9% uptime target with transparent billing support.\n`,
      'sku-catalog': `## Product Catalog & Plan Matrix\n\n| SKU | Offering | Tier / Price | Target Audience |\n| :--- | :--- | :--- | :--- |\n| DK-STARTER | Starter Seat | $39 / seat / mo | Solo & Small Teams |\n| DK-PRO | Pro Seat | $99 / seat / mo | Growing Engineering Teams |\n| DK-SCALE | Scale Seat | $249 / seat / mo | Regulated & Multi-Client Orgs |\n`,
      'incident-rca': `## Incident Summary & Timeline\n\n- **Incident ID:** INC-001\n- **Impact:** Brief service degradation resolved via rollback.\n\n## Root Cause & Corrective Actions\n\n1. Identify trigger in deployment or config.\n2. Apply automated regression test before re-deploying.\n`,
      'vendor-questionnaire': `## Vendor Security Questionnaire (SIG / VSAQ)\n\n| Control Domain | Status | Evidence |\n| :--- | :--- | :--- |\n| Encryption in Transit | Implemented | TLS 1.2+ enforced |\n| Access Control | Implemented | 5-Role RBAC + SSO |\n| Data Residency | Local-First | Zero source code custody |\n`,
      'onboarding-playbook': `## Day-1 Onboarding Checklist\n\n1. Sign in via SSO and select your assigned Client Workspace.\n2. Pick your Doc Block (\`Software\`, \`Hardware\`, \`Catalog\`, or \`Custom\`).\n3. Run \`npm test\` and verify \`100/100\` editorial score.\n`,
      'rfp-appendix': `## Executive Technical Overview\n\n${cleanClient} delivers local-first, runtime-verified documentation across 13 standardized guides and 5K visual blueprints.\n\n## Delivery & Training Milestones\n\n1. Week 1: Workspace onboarding and baseline scan.\n2. Week 2: \`100/100\` review sign-off and portal launch.\n`,
    };
    bodySection = packTemplates[pack.id] || packTemplates['onboarding-playbook'];
  }

  const mdx = `---\ntitle: "${title}"\nguideId: "${pack.guideId}"\nversion: "v2.5.0"\nlastUpdated: "${today}"\naudience: "${cleanClient} (${industry})"\npresets: ["${industry}"]\ndocBlock: "${docBlock}"\npackId: "${pack.id}"\n---\n\n## Document Control\n\n| Field | Value |\n| :--- | :--- |\n| Document | ${title} |\n| Client / Org | ${cleanClient} |\n| Doc Block | ${docBlock} |\n| Industry | ${industry} |\n| Input Mode | ${mode} |\n\n${bodySection}\n## Related Navigation\n\n- [Architecture Overview](./01-overview.mdx)\n- [Security & Compliance](./07-security-auth-compliance.mdx)\n`;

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
