/**
 * Phase 2: Code-to-Doc Claim & Drift Verifier, Cross-Guide Contradiction Guard,
 * and Surgical Section Diff Preview (preserving USER_CONTENT blocks).
 */

export function verifyDocClaims(docsMap = {}, scan = {}) {
  const knownRoutes = new Set(
    (Array.isArray(scan?.routes) ? scan.routes : []).map((r) => String(r?.path || r || '').trim().split('?')[0]).filter(Boolean)
  );
  const knownEnv = new Set((Array.isArray(scan?.envVars) ? scan.envVars : []).map((e) => String(e).trim()).filter(Boolean));
  const findings = [];

  for (const [relPath, mdx] of Object.entries(docsMap || {})) {
    const text = String(mdx || '');
    // Check API path claims like `/api/...` or `/v1/...`
    if (knownRoutes.size > 0) {
      const routeMatches = new Set((text.match(/`((?:\/api|\/v\d+)\/[a-zA-Z0-9_{}/:-]+)`/g) || []).map((m) => m.slice(1, -1)));
      for (const claimed of routeMatches) {
        if (!knownRoutes.has(claimed)) {
          findings.push({
            code: 'DRIFT_UNMATCHED_ROUTE',
            severity: 'warn',
            file: relPath,
            claim: claimed,
            message: `Documented endpoint \`${claimed}\` was not found in scanned source routes.`,
          });
        }
      }
    }
    // Check backticked env vars referenced as process.env.X or ALL_CAPS_ENV
    if (knownEnv.size > 0) {
      const envMatches = new Set((text.match(/`([A-Z][A-Z0-9_]{3,40})`/g) || []).map((m) => m.slice(1, -1)));
      for (const envName of envMatches) {
        if (/^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|HTTP|HTTPS|JSON|HTML|DOCX|GDPR|DPDP|CCPA|WCAG|HIPAA|PCI|SOC2|OWASP|AES|TLS|SHA|HMAC|USER_CONTENT_START|USER_CONTENT_END)$/.test(envName)) {
          continue;
        }
        if (envName.includes('_') && !knownEnv.has(envName)) {
          findings.push({
            code: 'DRIFT_MISSING_ENV',
            severity: 'info',
            file: relPath,
            claim: envName,
            message: `Environment key \`${envName}\` is referenced in ${relPath} but absent from scanned .env/config keys.`,
          });
        }
      }
    }
  }
  return {
    ok: findings.filter((f) => f.severity === 'warn').length === 0,
    totalFindings: findings.length,
    findings,
  };
}

export function detectCrossGuideContradictions(docsMap = {}) {
  const rateLimits = new Map();
  const retentionDays = new Map();
  const contradictions = [];

  for (const [relPath, mdx] of Object.entries(docsMap || {})) {
    const text = String(mdx || '');
    for (const m of text.matchAll(/(\d+)\s+(?:requests?\s+per\s+minute|req\/min|rpm)/gi)) {
      const val = m[1];
      if (!rateLimits.has(val)) rateLimits.set(val, []);
      rateLimits.get(val).push(relPath);
    }
    for (const m of text.matchAll(/(?:retain|retention|delete[sd]?)(?:\s+[a-z]+){0,3}\s+(\d+)\s+days/gi)) {
      const val = m[1];
      if (!retentionDays.has(val)) retentionDays.set(val, []);
      retentionDays.get(val).push(relPath);
    }
  }

  if (rateLimits.size > 1) {
    contradictions.push({
      code: 'CONTRADICTION_RATE_LIMIT',
      values: Object.fromEntries(rateLimits),
      message: `Conflicting rate-limit numbers found across guides: ${Array.from(rateLimits.keys()).join(' vs. ')} req/min.`,
    });
  }
  if (retentionDays.size > 1) {
    contradictions.push({
      code: 'CONTRADICTION_RETENTION_DAYS',
      values: Object.fromEntries(retentionDays),
      message: `Conflicting retention windows found across guides: ${Array.from(retentionDays.keys()).join(' vs. ')} days.`,
    });
  }

  return { ok: contradictions.length === 0, contradictions };
}

function splitSections(mdx = '') {
  const lines = String(mdx || '').split(/\r?\n/);
  const sections = [];
  let curTitle = 'Preamble';
  let curLines = [];
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (curLines.join('\n').trim()) sections.push({ section: curTitle, body: curLines.join('\n').trim() });
      curTitle = line.slice(3).trim();
      curLines = [line];
    } else {
      curLines.push(line);
    }
  }
  sections.push({ section: curTitle, body: curLines.join('\n').trim() });
  return sections;
}

export function buildSurgicalDiffPreview(beforeMdx = '', afterMdx = '') {
  const beforeSecs = splitSections(beforeMdx);
  const afterSecs = splitSections(afterMdx);
  const beforeMap = new Map(beforeSecs.map((s) => [s.section, s.body]));
  const diffs = [];

  for (const s of afterSecs) {
    const prev = beforeMap.get(s.section);
    const userContentLocked = /<!--\s*USER_CONTENT_START\s*-->/i.test(prev || s.body);
    if (prev === undefined) {
      diffs.push({ section: s.section, status: 'added', before: '', after: s.body, userContentLocked });
    } else if (prev !== s.body) {
      diffs.push({ section: s.section, status: 'modified', before: prev, after: s.body, userContentLocked });
    } else {
      diffs.push({ section: s.section, status: 'unchanged', before: prev, after: s.body, userContentLocked });
    }
  }
  return {
    changedCount: diffs.filter((d) => d.status !== 'unchanged').length,
    sections: diffs,
  };
}
