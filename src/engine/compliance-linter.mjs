import fs from 'node:fs/promises';
import path from 'node:path';
import { verifyCodeReferences } from './snippet-verifier.mjs';
import { loadOrgPolicy } from './policy-engine.mjs';
import { auditDocumentHygiene } from '../shared/editorial-rubric.mjs';

const PLACEHOLDER_RE = /\b(TODO|TBD|FIXME|LOREM IPSUM)\b|\[insert\s+[^\]]+\]/gi;

/**
 * Audit generated/local documentation against industry compliance & quality rules.
 * @param {string} rootDir
 * @param {string} [preset]
 */
export async function lintDocumentation(rootDir, preset = 'all-purpose', options = {}) {
  const docsDir = path.join(path.resolve(rootDir), 'docs');
  const policy = await loadOrgPolicy(rootDir);
  const issues = [];
  let filesChecked = 0;

  let entries = [];
  try {
    entries = await fs.readdir(docsDir, { withFileTypes: true });
  } catch {
    return {
      preset,
      filesChecked: 0,
      score: 0,
      passed: false,
      issues: [{ file: 'docs/', severity: 'error', rule: 'missing-docs-dir', message: 'No /docs directory found.' }],
    };
  }

  const mdFiles = entries.filter((e) => e.isFile() && /\.(md|mdx)$/i.test(e.name));
  for (const entry of mdFiles) {
    filesChecked++;
    const relPath = `docs/${entry.name}`;
    const content = await fs.readFile(path.join(docsDir, entry.name), 'utf8');

    // Rule 1: No placeholder text
    const placeholders = content.match(PLACEHOLDER_RE);
    if (placeholders && placeholders.length > 0) {
      issues.push({
        file: relPath,
        severity: 'error',
        rule: 'no-placeholders',
        message: `Found placeholder text: ${placeholders.slice(0, 3).join(', ')}`,
      });
    }

    // Rule 2: Frontmatter title check
    if (!/^---\s*\r?\n[\s\S]*?\btitle:/m.test(content)) {
      issues.push({
        file: relPath,
        severity: 'warning',
        rule: 'frontmatter-title',
        message: 'Missing YAML frontmatter title.',
      });
    }

    // Rule 3: Regulated SOP checks
    if (preset === 'regulated-sop' && entry.name.includes('operations')) {
      if (!/Standard Operating|Checklist|Verification/i.test(content)) {
        issues.push({
          file: relPath,
          severity: 'error',
          rule: 'sop-structure',
          message: 'Regulated SOP docs must include an Operating Procedure / Verification section.',
        });
      }
    }

    // Rule 4: Organization Forbidden Terms Policy
    for (const term of policy.forbiddenTerms || []) {
      const cleanTerm = String(term || '').trim();
      if (!cleanTerm || ['TODO', 'TBD', 'FIXME'].includes(cleanTerm.toUpperCase())) continue;
      if (content.toLowerCase().includes(cleanTerm.toLowerCase())) {
        issues.push({
          file: relPath,
          severity: 'error',
          rule: 'org-forbidden-term',
          message: `Contains organization-forbidden term: "${cleanTerm}"`,
        });
      }
    }

    // Rule 5: Mandatory Control Sections for Regulated Presets
    if (['fintech', 'healthcare', 'legal-gov', 'enterprise'].includes(preset) && entry.name.includes('privacy')) {
      for (const kw of ['Authentication', 'Encryption', 'Audit', 'Retention']) {
        if (!new RegExp(kw, 'i').test(content)) {
          issues.push({
            file: relPath,
            severity: 'error',
            rule: 'missing-compliance-control',
            message: `Regulated preset "${preset}" requires "${kw}" control section in ${relPath}.`,
          });
        }
      }
    }

    // Rule 6: Runtime Proof Gate for API Reference Docs
    if ((options.requireLiveProof || policy.requireRuntimeProof) && entry.name.includes('api-reference')) {
      if (!/\[VERIFIED LIVE\]/i.test(content)) {
        issues.push({
          file: relPath,
          severity: 'error',
          rule: 'missing-runtime-proof',
          message: 'API reference doc requires at least one [VERIFIED LIVE] runtime proof block before release.',
        });
      }
    }

    // Rule 7: Internal File & Image Asset Link Integrity Gate
    const linkMatches = [...content.matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)/g)];
    for (const m of linkMatches) {
      const rawTarget = m[1].split('#')[0].split('?')[0];
      if (!rawTarget || /^(https?:|mailto:|data:|#)/i.test(rawTarget)) continue;
      const fromDoc = path.resolve(docsDir, rawTarget);
      const fromRoot = path.resolve(rootDir, rawTarget.replace(/^\//, ''));
      const existsDoc = await fs.access(fromDoc).then(() => true).catch(() => false);
      const existsRoot = await fs.access(fromRoot).then(() => true).catch(() => false);
      if (!existsDoc && !existsRoot) {
        issues.push({
          file: relPath,
          severity: 'error',
          rule: 'broken-doc-link',
          message: `Broken local link or missing asset: "${m[1]}"`,
        });
      }
    }

    // Rule 8: Formatting, Grammar, Fence, Table & USER_CONTENT Hygiene
    const hygiene = auditDocumentHygiene(content);
    for (const w of hygiene.warnings) {
      issues.push({
        file: relPath,
        severity: 'warning',
        rule: w.rule,
        message: w.message,
      });
    }
  }

  // Rule 4: Swimm-style code reference verification
  const refCheck = await verifyCodeReferences(rootDir);
  for (const broken of refCheck.brokenRefs) {
    issues.push({
      file: broken.doc,
      severity: 'error',
      rule: 'broken-code-ref',
      message: `Referenced source path does not exist: ${broken.missingPath}`,
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warningCount = issues.filter((i) => i.severity === 'warning').length;
  const score = Math.max(0, 100 - errorCount * 25 - warningCount * 5);

  return {
    preset,
    filesChecked,
    score,
    passed: errorCount === 0 && filesChecked > 0,
    issues,
  };
}
