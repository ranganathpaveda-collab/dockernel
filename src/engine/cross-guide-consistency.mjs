/**
 * Cross-Guide Consistency & Pre-Release Gate Checker
 * Zero-dependency module compatible with Node.js and Cloudflare Workers.
 */

function normalizeGuidesInput(guidesMapOrList) {
  const entries = [];
  if (Array.isArray(guidesMapOrList)) {
    for (const item of guidesMapOrList) {
      if (!item) continue;
      const name = String(item.fileName || item.path || item.guideId || item.name || 'guide.mdx');
      const content = String(item.content ?? item.mdx ?? '');
      if (content.trim()) entries.push({ name, content });
    }
    return entries;
  }
  if (guidesMapOrList && typeof guidesMapOrList === 'object') {
    for (const [k, v] of Object.entries(guidesMapOrList)) {
      const content = typeof v === 'string' ? v : String(v?.content ?? v?.mdx ?? '');
      if (content.trim()) entries.push({ name: k, content });
    }
  }
  return entries;
}

function stripNonClaimBlocks(raw) {
  return String(raw || '')
    .replace(/<!--\s*USER_CONTENT_START\s*-->[\s\S]*?<!--\s*USER_CONTENT_END\s*-->/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ');
}

function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^v/i, '').toLowerCase();
}

function extractVersions(content) {
  const found = [];
  const fmMatch = String(content || '').match(/^---\s*\r?\n([\s\S]*?)\r?\n---/m);
  if (fmMatch) {
    const vLine = fmMatch[1].match(/^version:\s*["']?([^"'\r\n]+)["']?/im);
    if (vLine?.[1]) found.push({ source: 'frontmatter', raw: vLine[1].trim(), norm: normalizeVersion(vLine[1]) });
  }
  const dcMatch = String(content || '').match(/\|\s*(?:Document\s+)?Version\s*\|\s*`?([^|\r\n`]+)`?\s*\|/i);
  if (dcMatch?.[1] && /\d+\.\d+/.test(dcMatch[1])) {
    found.push({ source: 'document-control', raw: dcMatch[1].trim(), norm: normalizeVersion(dcMatch[1]) });
  }
  return found;
}

function toDays(num, unit) {
  const n = Number(num);
  const u = String(unit || '').toLowerCase();
  if (u.startsWith('year')) return n * 365;
  if (u.startsWith('month')) return n * 30;
  return n;
}

function extractRetentionClaims(prose) {
  const claims = [];
  const lines = String(prose || '').split(/\r?\n/);
  for (const line of lines) {
    if (!/(?:retention|retain|purge|delete|inactive|archive|audit\s+log|log\s+retention)/i.test(line)) continue;
    const matches = line.matchAll(/\b(\d+)\s*[- ]?(days?|months?|years?)\b/gi);
    for (const m of matches) {
      const cat = /audit/i.test(line)
        ? 'audit'
        : /inactive|account|user/i.test(line)
          ? 'account'
          : /log/i.test(line)
            ? 'logs'
            : 'general';
      claims.push({
        category: cat,
        days: toDays(m[1], m[2]),
        label: `${m[1]} ${m[2].toLowerCase()}`,
      });
    }
  }
  return claims;
}

function extractSlaClaims(prose) {
  const claims = [];
  const text = String(prose || '');
  const uptimeRe = /(?:(\d{2}(?:\.\d+)?)\s*%\s*(?:monthly\s+)?(?:uptime|availability|sla)|(?:uptime|availability|sla)[^\n]{0,30}?(\d{2}(?:\.\d+)?)\s*%)/gi;
  for (const m of text.matchAll(uptimeRe)) {
    const pct = m[1] || m[2];
    if (pct) claims.push({ kind: 'uptime', value: `${pct}%`, norm: pct });
  }
  const rateRe = /(\d+)\s+requests?\s+per\s+(second|minute|hour)/gi;
  for (const m of text.matchAll(rateRe)) {
    claims.push({ kind: 'rate-limit', value: `${m[1]} req/${m[2].toLowerCase()}`, norm: `${m[1]}/${m[2].toLowerCase()}` });
  }
  const rtoRe = /\b(rto|rpo)\s*[:=]?\s*(\d+)\s*(seconds?|minutes?|hours?)/gi;
  for (const m of text.matchAll(rtoRe)) {
    claims.push({ kind: m[1].toLowerCase(), value: `${m[2]} ${m[3].toLowerCase()}`, norm: `${m[2]}:${m[3].toLowerCase().replace(/s$/, '')}` });
  }
  return claims;
}

/**
 * Audit consistency across a map or list of 01-14 guides.
 */
export function auditCrossGuideConsistency(guidesMapOrList, options = {}) {
  const entries = normalizeGuidesInput(guidesMapOrList);
  const issues = [];

  if (entries.length === 0) {
    return {
      passed: true,
      gatePassed: true,
      checkedGuides: 0,
      errorCount: 0,
      warnCount: 0,
      issues: [],
      summary: 'No guides supplied for cross-guide consistency check.',
    };
  }

  // 1. Version mismatch across frontmatter / Document Control
  const versionMap = new Map();
  for (const { name, content } of entries) {
    const vers = extractVersions(content);
    for (const v of vers) {
      if (!v.norm) continue;
      if (!versionMap.has(v.norm)) versionMap.set(v.norm, new Set());
      versionMap.get(v.norm).add(name);
    }
  }
  if (versionMap.size > 1) {
    const allGuides = Array.from(new Set(Array.from(versionMap.values()).flatMap((s) => Array.from(s))));
    const summaryList = Array.from(versionMap.entries()).map(([ver, gSet]) => `v${ver} (${Array.from(gSet).join(', ')})`);
    issues.push({
      code: 'version-mismatch',
      severity: 'error',
      guides: allGuides,
      message: `Conflicting version strings across guides: ${summaryList.join(' vs ')}.`,
      remediation: 'Align frontmatter `version:` and Document Control version fields across all release guides.',
    });
  }

  // 2. Retention window mismatch
  const retentionByCat = new Map();
  for (const { name, content } of entries) {
    const prose = stripNonClaimBlocks(content);
    for (const c of extractRetentionClaims(prose)) {
      if (!retentionByCat.has(c.category)) retentionByCat.set(c.category, new Map());
      const byDays = retentionByCat.get(c.category);
      if (!byDays.has(c.days)) byDays.set(c.days, { label: c.label, guides: new Set() });
      byDays.get(c.days).guides.add(name);
    }
  }
  for (const [cat, byDays] of retentionByCat.entries()) {
    if (byDays.size > 1) {
      const guides = Array.from(new Set(Array.from(byDays.values()).flatMap((v) => Array.from(v.guides))));
      if (guides.length > 1) {
        const vals = Array.from(byDays.values()).map((v) => `${v.label} (${Array.from(v.guides).join(', ')})`);
        issues.push({
          code: 'retention-window-mismatch',
          severity: 'error',
          guides,
          message: `Conflicting ${cat} retention windows: ${vals.join(' vs ')}.`,
          remediation: `Standardize ${cat} retention duration across Privacy, Operations, and Terms guides.`,
        });
      }
    }
  }

  // 3. SLA / uptime / rate-limit / RTO-RPO mismatch
  const slaByKind = new Map();
  for (const { name, content } of entries) {
    const prose = stripNonClaimBlocks(content);
    for (const c of extractSlaClaims(prose)) {
      if (!slaByKind.has(c.kind)) slaByKind.set(c.kind, new Map());
      const byVal = slaByKind.get(c.kind);
      if (!byVal.has(c.norm)) byVal.set(c.norm, { value: c.value, guides: new Set() });
      byVal.get(c.norm).guides.add(name);
    }
  }
  for (const [kind, byVal] of slaByKind.entries()) {
    if (byVal.size > 1) {
      const guides = Array.from(new Set(Array.from(byVal.values()).flatMap((v) => Array.from(v.guides))));
      if (guides.length > 1) {
        const vals = Array.from(byVal.values()).map((v) => `${v.value} (${Array.from(v.guides).join(', ')})`);
        issues.push({
          code: 'sla-claim-mismatch',
          severity: 'error',
          guides,
          message: `Conflicting ${kind} SLA claims: ${vals.join(' vs ')}.`,
          remediation: `Align ${kind} figures across API, Operations, Security, and Terms guides.`,
        });
      }
    }
  }

  // 4. [VERIFIED LIVE] proof mismatch
  const verifiedGuides = [];
  const unverifiedGuides = [];
  for (const { name, content } of entries) {
    const prose = stripNonClaimBlocks(content);
    const claimsLive = /\[VERIFIED LIVE\]|verified in production/i.test(prose);
    const marksUnverified = /\b(?:unverified|not verified live|draft only|pending verification)\b/i.test(prose);
    if (claimsLive) verifiedGuides.push(name);
    if (marksUnverified) unverifiedGuides.push(name);
  }
  if (verifiedGuides.length > 0 && options.verifiedLive === false) {
    issues.push({
      code: 'live-proof-mismatch',
      severity: 'error',
      guides: verifiedGuides,
      message: `Guides claim [VERIFIED LIVE] (${verifiedGuides.join(', ')}) while runtime proof verification is false/failed.`,
      remediation: 'Re-run live verification probes or remove [VERIFIED LIVE] badges until endpoints pass.',
    });
  } else if (verifiedGuides.length > 0 && unverifiedGuides.length > 0) {
    issues.push({
      code: 'live-proof-mismatch',
      severity: 'warn',
      guides: Array.from(new Set([...verifiedGuides, ...unverifiedGuides])),
      message: `Conflicting verification states: [VERIFIED LIVE] in (${verifiedGuides.join(', ')}) vs draft/unverified notes in (${unverifiedGuides.join(', ')}).`,
      remediation: 'Run live endpoint verification across all guides or update draft status notes before release.',
    });
  }

  const errorCount = issues.filter((i) => i.severity === 'error').length;
  const warnCount = issues.filter((i) => i.severity === 'warn').length;
  const passed = errorCount === 0 && (!options.strictConsistency || warnCount === 0);
  const canOverride = ['Admin', 'Technical Lead'].includes(String(options.overrideRole || ''));
  const gatePassed = passed || (Boolean(options.override) && canOverride);

  return {
    passed,
    gatePassed,
    checkedGuides: entries.length,
    errorCount,
    warnCount,
    issues,
    summary: passed
      ? `All ${entries.length} guide(s) passed cross-guide consistency checks with 0 errors.`
      : `Detected ${errorCount} error(s) and ${warnCount} warning(s) across ${entries.length} guide(s).`,
  };
}
