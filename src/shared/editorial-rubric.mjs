export const CANONICAL_GUIDE_CATALOG = [
  { id: 'overview', fileName: 'docs/01-overview.mdx', title: 'Architecture Overview', audience: 'Developers, Architects, Leads', presets: ['all'], genre: 'ops-guide', maxFkGrade: 11.5, requiredSections: ['Architecture Overview', 'System Requirements', 'Glossary', 'RACI'] },
  { id: 'api-reference', fileName: 'docs/02-api-reference.mdx', title: 'API Reference', audience: 'Backend & Integration Developers', presets: ['all'], genre: 'tech-spec', maxFkGrade: 12.5, requiredSections: ['Authentication', 'Endpoint', 'Error Code', 'Rate Limit'] },
  { id: 'operations', fileName: 'docs/03-operations-guide.mdx', title: 'Operations & Runbook', audience: 'SRE, DevOps, Operations', presets: ['all'], genre: 'ops-guide', maxFkGrade: 11.5, requiredSections: ['Standard Operating', 'Backup', 'Monitoring', 'On-Call'] },
  { id: 'installation', fileName: 'docs/04-installation-guide.mdx', title: 'Installation Guide', audience: 'Developers, DevOps Engineers', presets: ['all'], genre: 'user-guide', maxFkGrade: 10.5, requiredSections: ['Prerequisites', 'Install', 'Verification', 'Rollback'] },
  { id: 'troubleshooting', fileName: 'docs/05-troubleshooting.mdx', title: 'Troubleshooting Guide', audience: 'Support, SRE, Developers', presets: ['all'], genre: 'ops-guide', maxFkGrade: 11.5, requiredSections: ['Error Code', 'Diagnostic', 'FAQ'] },
  { id: 'privacy', fileName: 'docs/06-privacy-data-policy.mdx', title: 'Privacy & Data Governance Policy', audience: 'Legal, Compliance, DPO', presets: ['all'], genre: 'tech-spec', maxFkGrade: 12.5, requiredSections: ['Data', 'Retention', 'Compliance'] },
  { id: 'security', fileName: 'docs/07-security-auth-compliance.mdx', title: 'Security, Auth & Compliance', audience: 'Security Auditors, Architects', presets: ['all'], genre: 'tech-spec', maxFkGrade: 12.5, requiredSections: ['Authentication', 'Access Control', 'Compliance'] },
  { id: 'product-guide', fileName: 'docs/08-product-user-guide.mdx', title: 'Product & End-User Guide', audience: 'End Users, Clients, Product Managers', presets: ['all'], genre: 'user-guide', maxFkGrade: 10.5, requiredSections: ['Getting Started', 'Capabilities', 'Workflows', 'Limits'] },
  { id: 'quickstart', fileName: 'docs/09-quickstart-sdk-examples.mdx', title: '5-Minute Quickstart & SDKs', audience: 'New Developers', presets: ['all'], genre: 'user-guide', maxFkGrade: 10.5, requiredSections: ['Token', 'Quickstart', 'Verification'] },
  { id: 'changelog', fileName: 'docs/10-changelog-migration.mdx', title: 'Release Notes & Migration', audience: 'All Consumers', presets: ['all'], genre: 'ops-guide', maxFkGrade: 11.5, requiredSections: ['Release', 'Breaking Changes', 'Checklist'] },
  { id: 'editorial-style', fileName: 'docs/11-editorial-style-guide.mdx', title: 'Editorial & Terminology Style Guide', audience: 'Technical Writers, Reviewers', presets: ['all'], genre: 'ops-guide', maxFkGrade: 11.5, requiredSections: ['Voice', 'Terminology', 'Capitalization', 'Accessibility'] },
  { id: 'architecture-rfc', fileName: 'docs/12-architecture-rfc.mdx', title: 'Architecture RFC & Design Spec', audience: 'Staff Engineers, Architects', presets: ['all'], genre: 'tech-spec', maxFkGrade: 12.5, requiredSections: ['Context', 'Decision', 'Requirements', 'Alternatives', 'Rollback'] },
  { id: 'hardware-safety', fileName: 'docs/13-hardware-safety-sop.mdx', aliases: ['docs/11-hardware-safety-sop.mdx', '11-hardware-safety-sop'], title: 'Hardware Safety & Field SOP', audience: 'Field Engineers, Safety Officers', presets: ['manufacturing-iot', 'regulated-sop'], genre: 'ops-guide', maxFkGrade: 11.5, requiredSections: ['Safety Hazard', 'PPE', 'Calibration', 'Firmware Recovery'] },
  { id: 'terms-dpa-aup', fileName: 'docs/14-terms-dpa-aup.mdx', title: 'Terms, DPA, AUP & Accessibility', audience: 'Customers, Legal & Procurement', presets: ['all'], genre: 'tech-spec', maxFkGrade: 12.5, requiredSections: ['Terms', 'Acceptable Use', 'Data Processing', 'Accessibility'] },
];

export const REQUIRED_FRONTMATTER_KEYS = ['title', 'guideId', 'version', 'lastUpdated'];

export function stripCodeAndFrontmatter(raw) {
  return String(raw || '')
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ');
}

export function countSyllables(word) {
  const clean = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

export function findCatalogEntry(filePathOrSlug, catalog = CANONICAL_GUIDE_CATALOG, activePreset = '') {
  const baseName = String(filePathOrSlug || '').split(/[\\/]/).pop().replace(/\.(md|mdx)$/i, '');
  const normalizedSlug = baseName.replace(/\.(passing|wordy|missing-sections)$/i, '');
  const matches = (catalog || CANONICAL_GUIDE_CATALOG).filter((g) => {
    const entryBase = String(g.fileName || '').split(/[\\/]/).pop().replace(/\.(md|mdx)$/i, '');
    const aliasMatch = Array.isArray(g.aliases) && g.aliases.some((a) => {
      const aBase = String(a || '').split(/[\\/]/).pop().replace(/\.(md|mdx)$/i, '');
      return aBase === baseName || aBase === normalizedSlug;
    });
    return entryBase === baseName || entryBase === normalizedSlug || g.id === normalizedSlug || aliasMatch;
  });
  if (!matches.length) return null;
  if (activePreset) {
    const presetMatch = matches.find((g) => Array.isArray(g.presets) && g.presets.includes(activePreset));
    if (presetMatch) return presetMatch;
  }
  return matches[0];
}

export function computeStyleAndCompliance(content, valeAlerts = null) {
  let styleScore = 35;
  let valeSummary = { errors: 0, warnings: 0, suggestions: 0 };

  if (Array.isArray(valeAlerts) && valeAlerts.length > 0) {
    for (const a of valeAlerts) {
      const sev = String(a.Severity || '').toLowerCase();
      if (sev === 'error') {
        valeSummary.errors++;
        styleScore -= 10;
      } else if (sev === 'warning') {
        valeSummary.warnings++;
        styleScore -= 3;
      } else {
        valeSummary.suggestions++;
        styleScore -= 1;
      }
    }
  } else {
    const proseOnly = stripCodeAndFrontmatter(content);
    const placeholders = proseOnly.match(/\b(?:TODO|FIXME|TBD)\b|coming soon|lorem ipsum|\{\{[^}]+\}\}/gi) || [];
    const passives = proseOnly.match(/\b(?:is|are|was|were|be|been)\s+(?:automatically\s+)?(?:generated|preserved|configured|stored|enforced|updated|created|validated|deployed)\b|\bcan be found\b/gi) || [];
    const wordy = proseOnly.match(/\b(?:in order to|due to the fact that|at this point in time|prior to|in the event that)\b/gi) || [];
    valeSummary = { errors: placeholders.length, warnings: passives.length, suggestions: wordy.length };
    styleScore -= placeholders.length * 10 + passives.length * 2 + wordy.length * 1;
  }

  styleScore = Math.max(0, styleScore);
  const hasFrontmatter = /^---\s*\r?\n(?:[\s\S]*?\r?\n)?title:/m.test(String(content || ''));
  const complianceScore = valeSummary.errors === 0 && hasFrontmatter ? 10 : valeSummary.errors === 0 ? 5 : 0;

  return { styleScore, complianceScore, valeSummary, hasFrontmatter };
}

export function auditEmbeddedAssets(content, options = {}) {
  const withoutCode = String(content || '').replace(/```[\s\S]*?```/g, ' ');
  const imgMatches = [...withoutCode.matchAll(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)];
  const missingAlt = [];
  const invalidPaths = [];
  const leakedUrls = [];
  const existingSet = options.existingAssets instanceof Set
    ? options.existingAssets
    : Array.isArray(options.existingAssets)
      ? new Set(options.existingAssets.map((p) => String(p).replace(/^\.?\//, '')))
      : null;

  for (const m of imgMatches) {
    const alt = String(m[1] || '').trim();
    const src = String(m[2] || '').trim();
    if (!alt) missingAlt.push(src);
    if (/^https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0)(?::\d+)?/i.test(src)) {
      leakedUrls.push(src);
    }
    if (existingSet && !/^https?:\/\//i.test(src) && !src.startsWith('data:')) {
      const normalized = src.replace(/^\.?\//, '');
      if (!existingSet.has(normalized)) invalidPaths.push(src);
    }
  }

  return {
    totalImages: imgMatches.length,
    missingAlt,
    invalidPaths,
    leakedUrls,
    passed: missingAlt.length === 0 && invalidPaths.length === 0 && leakedUrls.length === 0,
  };
}

export function evaluateEditorialRubric(filePathOrSlug, rawContent, options = {}) {
  const content = String(rawContent || '');
  const catalog = options.catalog || CANONICAL_GUIDE_CATALOG;
  const activePreset = options.preset || '';
  const catalogEntry = findCatalogEntry(filePathOrSlug, catalog, activePreset);
  const baseName = String(filePathOrSlug || '').split(/[\\/]/).pop().replace(/\.(md|mdx)$/i, '').replace(/\.(passing|wordy|missing-sections)$/i, '');
  const required = (catalogEntry && catalogEntry.requiredSections) || ['Overview', 'Usage'];

  const headings = [...content.matchAll(/^#{1,4}\s+(.+)$/gm)].map((m) => m[1].trim());
  const sectionResults = required.map((req) => ({
    name: req,
    present: headings.some((h) => h.toLowerCase().includes(req.toLowerCase())),
  }));
  const matchedSections = sectionResults.filter((s) => s.present).map((s) => s.name);

  const fmMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---/m);
  const fmBlock = fmMatch ? fmMatch[1] : '';
  const matchedFm = REQUIRED_FRONTMATTER_KEYS.filter((k) => new RegExp(`^${k}:`, 'm').test(fmBlock));
  const sectionPts = Math.round((matchedSections.length / required.length) * 20);
  const fmPts = Math.round((matchedFm.length / REQUIRED_FRONTMATTER_KEYS.length) * 5);
  const sectionScore = sectionPts + fmPts;

  const prose = stripCodeAndFrontmatter(content)
    .replace(/^#+\s+.*$/gm, ' ')
    .replace(/[*_>#-]/g, ' ')
    .trim();

  const sentences = prose.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const words = prose.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  const syllables = words.reduce((acc, w) => acc + countSyllables(w), 0);

  const avgSentenceLen = sentences.length ? words.length / sentences.length : 0;
  const fkGrade =
    sentences.length && words.length
      ? 0.39 * (words.length / sentences.length) + 11.8 * (syllables / words.length) - 15.59
      : 0;

  // Genre-calibrated Flesch-Kincaid readability band
  const maxFkGrade = (catalogEntry && catalogEntry.maxFkGrade) || 11.5;
  let readabilityScore = 30;
  if (avgSentenceLen > 22) readabilityScore -= 8;
  else if (avgSentenceLen > 18) readabilityScore -= 4;
  if (fkGrade > maxFkGrade + 2 || fkGrade < 6) readabilityScore -= 10;
  else if (fkGrade > maxFkGrade) readabilityScore -= 4;
  readabilityScore = Math.max(0, readabilityScore);

  const { styleScore, complianceScore: baseCompliance, valeSummary, hasFrontmatter } = computeStyleAndCompliance(content, options.valeAlerts);
  const assetAudit = auditEmbeddedAssets(content, options);
  const assetPenalty = assetAudit.missingAlt.length * 3 + assetAudit.invalidPaths.length * 5 + assetAudit.leakedUrls.length * 5;
  const complianceScore = Math.max(0, baseCompliance - assetPenalty);
  const totalScore = Math.min(100, styleScore + readabilityScore + sectionScore + complianceScore);
  const minScore = options.minScore ?? 75;
  const status = totalScore >= 90 ? 'PASS' : totalScore >= minScore ? 'WARN' : 'FAIL';

  return {
    file: filePathOrSlug,
    guideId: catalogEntry?.id || baseName,
    title: catalogEntry?.title || baseName,
    genre: catalogEntry?.genre || 'ops-guide',
    maxFkGrade,
    sectionScore,
    sectionResults,
    missingSections: sectionResults.filter((s) => !s.present).map((s) => s.name),
    missingFrontmatter: REQUIRED_FRONTMATTER_KEYS.filter((k) => !matchedFm.includes(k)),
    readabilityScore,
    styleScore,
    complianceScore,
    assetAudit,
    totalScore,
    status,
    valeSummary,
    hasFrontmatter,
    fkGrade: Number(fkGrade.toFixed(1)),
    avgSentenceLen: Number(avgSentenceLen.toFixed(1)),
  };
}

/**
 * Non-breaking formatting, grammar, fence, table, link, and USER_CONTENT hygiene audit.
 */
export function auditDocumentHygiene(mdxContent = '') {
  const raw = String(mdxContent || '');
  const warnings = [];
  const lines = raw.split(/\r?\n/);

  // 1. Code fence balance
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
  }
  if (inFence) {
    warnings.push({ rule: 'unclosed-code-fence', message: 'Unclosed ``` code fence detected.' });
  }

  // 2. USER_CONTENT marker balance
  const startCount = (raw.match(/<!--\s*USER_CONTENT_START\s*-->/g) || []).length;
  const endCount = (raw.match(/<!--\s*USER_CONTENT_END\s*-->/g) || []).length;
  if (startCount !== endCount) {
    warnings.push({
      rule: 'unclosed-user-content',
      message: `Mismatched USER_CONTENT markers (${startCount} START vs ${endCount} END).`,
    });
  }

  // 3. Markdown table column consistency & prose checks (outside fenced code blocks)
  const strippedFences = raw.replace(/```[\s\S]*?```/g, '');
  const proseLines = strippedFences.split(/\r?\n/);
  let expectedTableCols = 0;
  let tableMismatch = false;
  for (const line of proseLines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const cols = trimmed.replace(/\\\|/g, '_').split('|').length - 2;
      if (expectedTableCols === 0) expectedTableCols = cols;
      else if (cols !== expectedTableCols) tableMismatch = true;
    } else {
      expectedTableCols = 0;
    }
  }
  if (tableMismatch) {
    warnings.push({ rule: 'table-column-mismatch', message: 'Markdown table has inconsistent column counts.' });
  }

  // 4. Double spaces in prose (ignore table padding and Markdown hard line-breaks at EOL)
  const hasDoubleSpaces = proseLines.some((l) => {
    const t = l.trim();
    if (!t || t.startsWith('|')) return false;
    const withoutIndent = l.replace(/^\s+/, '').replace(/\s+$/, '');
    return /[^ \s]  +[^ \s]/.test(withoutIndent.replace(/`[^`]*`/g, 'CODE'));
  });
  if (hasDoubleSpaces) {
    warnings.push({ rule: 'double-spaces', message: 'Double spaces found in prose.' });
  }

  // 5. Stray HTML entities outside code spans
  const noInlineCode = strippedFences.replace(/`[^`]*`/g, '');
  if (/&(amp|quot|#39|lt|gt);/i.test(noInlineCode)) {
    warnings.push({ rule: 'stray-html-entity', message: 'Stray HTML entity (&amp;, &quot;, &#39;, etc.) found in prose.' });
  }

  // 6. Placeholder tokens
  if (/\b(?:TODO|FIXME|TBD|coming soon|lorem ipsum)\b/i.test(noInlineCode)) {
    warnings.push({ rule: 'placeholder-token', message: 'Placeholder token (TODO/FIXME/TBD) found in guide.' });
  }

  // 7. Insecure http:// links (excluding localhost / 127.0.0.1)
  for (const m of noInlineCode.matchAll(/http:\/\/([^\s)>\]]+)/gi)) {
    if (!/^(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|[.,;:)]|$)/i.test(m[1])) {
      warnings.push({ rule: 'insecure-http-link', message: `Use https:// instead of http://${m[1].slice(0, 40)}` });
      break;
    }
  }

  return {
    passed: warnings.length === 0,
    warnings,
  };
}
