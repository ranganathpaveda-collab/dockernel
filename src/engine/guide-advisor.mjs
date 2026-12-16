import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Analyze a scanned product and intelligently recommend which documentation guides
 * are required based on actual code, schema, UI, env, and SOP signals.
 * @param {object} scan
 */
export async function recommendGuides(scan, preset = 'all-purpose') {
  const files = scan.sourceFiles || [];
  const filePaths = files.map((f) => f.path.toLowerCase());

  const hasApi = (scan.routes || []).length > 0 || (scan.specFiles || []).length > 0;
  const hasUi = filePaths.some((p) => /\.(tsx|jsx|html|vue|svelte)$/.test(p) || p.includes('public/') || p.includes('app/'));
  const hasDb = (scan.tables || []).length > 0;
  const hasEnvOrErrors = (scan.envVars || []).length > 0 || (scan.errorSignals || []).length > 0;
  const hasPiiOrExternal = (scan.piiFields || []).length > 0 || (scan.outboundDomains || []).length > 0;
  const hasSops = (scan.sopFiles || []).length > 0;

  let hasPkg = false;
  let pkgInfo = null;
  try {
    const raw = await fs.readFile(path.join(scan.rootDir, 'package.json'), 'utf8');
    pkgInfo = JSON.parse(raw);
    hasPkg = true;
  } catch {
    hasPkg = false;
  }

  let productType = 'Software Application';
  if (hasApi && hasUi) productType = 'Full-Stack Web App & API';
  else if (hasApi) productType = 'Backend Service / API';
  else if (hasUi) productType = 'Frontend Web Application';
  else if (hasSops) productType = 'Operations / Regulated Product';

  const guides = [
    {
      id: 'overview',
      fileName: 'docs/01-overview.mdx',
      title: 'Architecture & System Overview',
      priority: 'required',
      reason: `Maps ${files.length} source module(s) and system architecture.`,
    },
    {
      id: 'installation',
      fileName: 'docs/04-installation-guide.mdx',
      priority: 'required',
      title: 'Installation & Environment Setup Guide',
      reason: hasPkg
        ? `Detected package.json (${pkgInfo?.name || scan.projectName}) and ${(scan.envVars || []).length} env var(s).`
        : 'Provides setup, runtime prerequisites, and quickstart verification.',
    },
    {
      id: 'troubleshooting',
      fileName: 'docs/05-troubleshooting.mdx',
      title: 'Troubleshooting & Diagnostics Guide',
      priority: hasEnvOrErrors ? 'required' : 'recommended',
      reason: hasEnvOrErrors
        ? `Detected ${(scan.errorSignals || []).length} error signal(s) and ${(scan.envVars || []).length} env variable(s).`
        : 'Provides diagnostic checks and failure recovery steps.',
    },
  ];

  if (hasUi) {
    guides.push({
      id: 'product-guide',
      fileName: 'docs/08-product-user-guide.mdx',
      title: 'Product & End-User Guide',
      priority: 'required',
      reason: 'Detected UI components/pages — guides end users and admins through core workflows.',
    });
  }

  if (hasApi) {
    guides.push({
      id: 'api-reference',
      fileName: 'docs/02-api-reference.mdx',
      title: 'API & Endpoint Reference',
      priority: 'required',
      reason: `Discovered ${scan.routes.length} API endpoint(s) and ${scan.specFiles.length} OpenAPI spec(s).`,
    });
  }

  if (hasDb || hasSops) {
    guides.push({
      id: 'operations',
      fileName: 'docs/03-operations-guide.mdx',
      title: 'Operations, Data & Runbook Guide',
      priority: 'required',
      reason: `Detected ${(scan.tables || []).length} data table(s) and ${(scan.sopFiles || []).length} SOP file(s).`,
    });
  }

  if (hasPiiOrExternal || hasDb || ['fintech', 'healthtech', 'regulated-sop', 'ecommerce'].includes(preset)) {
    guides.push({
      id: 'privacy',
      fileName: 'docs/06-privacy-data-policy.mdx',
      title: preset === 'healthtech' ? 'HIPAA & PHI Data Governance' : preset === 'fintech' ? 'PCI / Financial Data Governance' : 'Privacy & Data Governance Policy',
      priority: 'required',
      reason: `Industry (${preset}) + ${(scan.piiFields || []).length} PII field(s) & ${(scan.outboundDomains || []).length} external host(s).`,
    });
  }

  guides.push({
    id: 'release-notes',
    fileName: 'docs/07-release-notes.mdx',
    title: 'Versioned Release Notes',
    priority: 'recommended',
    reason: 'Auto-updates on every release with added/modified modules and API diffs.',
  });

  return {
    projectName: scan.projectName,
    preset,
    productType,
    totalRecommended: guides.length,
    guides,
  };
}
