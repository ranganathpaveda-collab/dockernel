/**
 * DocKernel AI Technical Writing Copilot
 * Guides users on industry-specific documentation structure, compliance,
 * runtime verification, and drafts ready-to-insert MDX blocks.
 */
export function runDocCopilot({ question = '', scan = null, preset = 'all-purpose', activeDoc = '' }) {
  const q = question.toLowerCase();
  const routesCount = scan?.routes?.length || 0;
  const tablesCount = scan?.tables?.length || 0;
  const envCount = scan?.envVars?.length || 0;
  const driftedCount = scan?.summary?.driftedCount || 0;

  if (q.includes('troubleshoot') || q.includes('error') || q.includes('debug')) {
    return {
      reply: `For **${preset}**, a strong Troubleshooting Guide should map every env prerequisite (${envCount} detected) and HTTP 4xx/5xx failure mode to a verified recovery command.`,
      suggestedMdx: `## Common Failure Modes\n\n| Symptom | Cause | Verified Fix |\n| :--- | :--- | :--- |\n| \`401 Unauthorized\` | Missing or expired token | Re-authenticate and verify \`.env\` keys |\n| \`500 Internal Error\` | Unhandled upstream timeout | Check service logs and run \`dockernel verify <url>\` |\n`,
    };
  }

  if (q.includes('install') || q.includes('setup') || q.includes('start')) {
    return {
      reply: `Include exact prerequisites, environment variable placeholders (${envCount} found in your scan), and a single-command quickstart.`,
      suggestedMdx: `## Quickstart Verification\n\n\`\`\`bash\nnpx dockernel scan .\nnpx dockernel generate .\n\`\`\`\n`,
    };
  }

  if (q.includes('privacy') || q.includes('policy') || q.includes('compliance') || q.includes('hipaa') || q.includes('pci')) {
    return {
      reply: `Under **${preset}**, document all ${tablesCount} database table(s), PII fields, and outbound third-party hosts, and enable **Require Review Before Release** in Policy & Rules.`,
      suggestedMdx: `> **[COMPLIANCE NOTE]** All \`.env\`, \`.pem\`, and secret files are excluded locally. Review PII fields in \`06-privacy-data-policy.mdx\` before release.\n`,
    };
  }

  if (q.includes('release') || q.includes('drift') || q.includes('client')) {
    return {
      reply: `You currently have **${driftedCount} drifted file(s)**. Run **Patch Drift** to preserve manual edits, then click **Release** to snapshot \`docs/releases/<version>/\` and package the Client Portal.`,
      suggestedMdx: `## Release Verification Checklist\n\n- [ ] All guides marked **Reviewed**\n- [ ] Compliance Linter score **100/100**\n- [ ] Client bundle exported to \`docs/client-release/\`\n`,
    };
  }

  return {
    reply: `**DocKernel AI Copilot (${preset}):** Your workspace has **${routesCount} API route(s)**, **${tablesCount} DB table(s)**, and **${driftedCount} drifted file(s)**. Ask me to draft a Troubleshooting table, Installation quickstart, Compliance note, or Release checklist.`,
    suggestedMdx: `## Section Summary\n\n- **API Endpoints Covered:** ${routesCount}\n- **Data Models Documented:** ${tablesCount}\n- **Verification:** Run \`dockernel verify <url>\` to attach live proof.\n`,
  };
}
