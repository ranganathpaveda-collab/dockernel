/**
 * Isomorphic Self-Learning, Style Memory, Zero-Result Search & Watcher Helpers.
 * Shared across Node.js CLI/server, Cloudflare Workers, and browser /studio.
 */

export function mergeStyleRule(existingRules = [], incoming = {}) {
  const before = String(incoming.before || '').trim();
  const after = String(incoming.after || '').trim();
  if (!before || !after || before === after || before.length > 200 || after.length > 200) {
    return Array.isArray(existingRules) ? existingRules : [];
  }
  const blockType = String(incoming.blockType || 'all').toLowerCase();
  const now = new Date().toISOString();
  const list = Array.isArray(existingRules) ? [...existingRules] : [];
  const idx = list.findIndex(
    (r) => String(r.before || '').toLowerCase() === before.toLowerCase() && String(r.blockType || 'all').toLowerCase() === blockType
  );
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      before,
      after,
      source: incoming.source || list[idx].source || 'edit',
      guideSlug: incoming.guideSlug || list[idx].guideSlug || '',
      count: (Number(list[idx].count) || 1) + 1,
      updatedAt: now,
    };
  } else {
    list.unshift({
      id: `STY-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
      before,
      after,
      blockType,
      guideSlug: incoming.guideSlug || '',
      source: incoming.source || 'edit',
      count: 1,
      createdAt: now,
      updatedAt: now,
    });
  }
  return list.slice(0, 100);
}

export function applyStyleMemory(markdown, rules = [], { blockType = 'all' } = {}) {
  const text = String(markdown || '');
  const active = (Array.isArray(rules) ? rules : []).filter((r) => {
    if (!r?.before || !r?.after) return false;
    const rb = String(r.blockType || 'all').toLowerCase();
    return rb === 'all' || rb === String(blockType || 'all').toLowerCase();
  });
  if (!active.length || !text) return text;

  const lines = text.split('\n');
  let inFrontmatter = false;
  let inCode = false;
  let fmSeen = false;

  return lines
    .map((line, i) => {
      if (i === 0 && line.trim() === '---') {
        inFrontmatter = true;
        return line;
      }
      if (inFrontmatter) {
        if (line.trim() === '---') {
          inFrontmatter = false;
          fmSeen = true;
        }
        return line;
      }
      if (!fmSeen && i > 0 && line.trim() === '---') fmSeen = true;
      if (line.trim().startsWith('```')) {
        inCode = !inCode;
        return line;
      }
      if (inCode) return line;
      let out = line;
      for (const rule of active) {
        const escaped = String(rule.before).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`(?<![\\w-])${escaped}(?![\\w-])`, 'g');
        out = out.replace(re, String(rule.after));
      }
      return out;
    })
    .join('\n');
}

export function recordZeroSearchQuery(existingGaps = [], incoming = {}) {
  const query = String(incoming.query || '').trim();
  if (!query || query.length < 2) return Array.isArray(existingGaps) ? existingGaps : [];
  const norm = query.toLowerCase();
  const now = new Date().toISOString();
  const list = Array.isArray(existingGaps) ? [...existingGaps] : [];
  const idx = list.findIndex((g) => String(g.query || '').toLowerCase() === norm);
  if (idx >= 0) {
    list[idx] = {
      ...list[idx],
      count: (Number(list[idx].count) || 1) + 1,
      lastSeenAt: now,
      guideSlug: incoming.guideSlug || list[idx].guideSlug || '',
      source: incoming.source || list[idx].source || 'portal',
    };
  } else {
    list.unshift({
      id: `GAP-${Math.random().toString(16).slice(2, 8).toUpperCase()}`,
      query: query.slice(0, 180),
      guideSlug: incoming.guideSlug || '',
      source: incoming.source || 'portal',
      count: 1,
      drafted: false,
      firstSeenAt: now,
      lastSeenAt: now,
    });
  }
  return list.sort((a, b) => (b.count || 0) - (a.count || 0)).slice(0, 50);
}

export function buildFaqDraftFromGaps(gaps = [], { clientName = 'Workspace', docBlock = 'software' } = {}) {
  const items = (Array.isArray(gaps) ? gaps : []).filter((g) => g?.query).slice(0, 6);
  if (!items.length) {
    return [
      '### Frequently Asked Questions (Customer Search Insights)',
      '',
      `- **How do I get started with ${clientName}?** Follow the Getting Started steps in this guide and verify your connection in the portal.`,
    ].join('\n');
  }
  const rows = items.map((g) => {
    const q = String(g.query).replace(/[?|]+$/g, '').trim();
    const ctx = g.guideSlug ? ` (see \`${g.guideSlug}\`)` : '';
    return [
      `#### How do I resolve or configure "${q}"?`,
      '',
      `Users searched for **${q}** ${g.count || 1} time(s) without a direct match${ctx}. Verify your active \`${docBlock}\` configuration, check the endpoint or section parameters, and re-run verification before publishing.`,
      '',
    ].join('\n');
  });
  return ['### Frequently Asked Questions (From Live Search Gaps)', '', ...rows].join('\n');
}

export function updateScaffoldTelemetry(existing = {}, incoming = {}) {
  const guideSlug = String(incoming.guideSlug || '01-overview.mdx').trim();
  const sectionTitle = String(incoming.sectionTitle || 'General').trim();
  const key = `${guideSlug}::${sectionTitle}`;
  const map = existing && typeof existing === 'object' ? { ...existing } : {};
  const prev = map[key] || {
    guideSlug,
    sectionTitle,
    totalUses: 0,
    keptAsIsCount: 0,
    avgEditRatio: 0,
    retentionPct: 100,
    updatedAt: null,
  };
  const nextTotal = prev.totalUses + 1;
  const kept = prev.keptAsIsCount + (incoming.keptAsIs ? 1 : 0);
  const ratio = Math.max(0, Math.min(1, Number(incoming.editRatio ?? (incoming.keptAsIs ? 0 : 0.4))));
  const avgEditRatio = Number((((prev.avgEditRatio * prev.totalUses) + ratio) / nextTotal).toFixed(3));
  map[key] = {
    guideSlug,
    sectionTitle,
    totalUses: nextTotal,
    keptAsIsCount: kept,
    avgEditRatio,
    retentionPct: Math.round((kept / nextTotal) * 100),
    updatedAt: new Date().toISOString(),
  };
  return map;
}

export function summarizeWatcherSignals(rawText = '', url = '') {
  const text = String(rawText || '');
  const clean = text.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const titleMatch = clean.match(/<title[^>]*>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1].trim().slice(0, 140) : '';
  const stripped = clean.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  const paths = Array.from(new Set((text.match(/\/(?:api|v\d+)\/[a-zA-Z0-9_/-]+/g) || []))).slice(0, 25);
  let hash = 2166136261;
  for (let i = 0; i < stripped.length; i++) {
    hash ^= stripped.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return {
    url,
    title,
    wordCount: stripped ? stripped.split(' ').length : 0,
    endpointsCount: paths.length,
    fingerprint: (hash >>> 0).toString(16).padStart(8, '0'),
  };
}
