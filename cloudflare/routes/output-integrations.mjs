import { validateHttpsBaseUrl, verifyPublicDnsResolution } from './tickets.mjs';

export const OUTPUT_FORMAT_CATALOG = [
  { id: 'mdx', label: 'MDX Source Guides', category: 'human', ext: '.mdx' },
  { id: 'html', label: 'Interactive HTML Portal', category: 'human', ext: '.html' },
  { id: 'pdf', label: 'Branded A4 Print / PDF', category: 'human', ext: '.pdf' },
  { id: 'docx', label: 'Microsoft Word (.docx)', category: 'human', ext: '.docx' },
  { id: 'llms-txt', label: 'llms.txt (AI Index)', category: 'ai', ext: 'llms.txt' },
  { id: 'llms-full', label: 'llms-full.txt (Full Context)', category: 'ai', ext: 'llms-full.txt' },
  { id: 'mcp-manifest', label: 'mcp-manifest.json (MCP)', category: 'ai', ext: 'mcp-manifest.json' },
  { id: 'retrieval-chunks', label: 'retrieval-chunks.jsonl (RAG)', category: 'ai', ext: 'retrieval-chunks.jsonl' },
  { id: 'attestation', label: 'attestation.json (SHA-256)', category: 'ai', ext: 'attestation.json' },
  { id: 'openapi', label: 'OpenAPI 3.1 (openapi.json)', category: 'spec', ext: 'openapi.json' },
  { id: 'json-schema', label: 'JSON Schema 2020-12', category: 'spec', ext: 'json-schema.json' },
  { id: 'docusaurus', label: 'Docusaurus Sidebars', category: 'framework', ext: 'docusaurus-sidebars.json' },
  { id: 'mintlify', label: 'Mintlify Config (mint.json)', category: 'framework', ext: 'mint.json' },
  { id: 'mkdocs', label: 'MkDocs Config (mkdocs.yml)', category: 'framework', ext: 'mkdocs.yml' },
];

export const OUTPUT_TARGET_CATALOG = [
  { id: 'client-portal', label: 'Client Workspace Portal (/portal)', kind: 'workspace', description: 'Expose selected output formats directly in the branded client portal.' },
  { id: 'github', label: 'Own Codebase — GitHub Repo', kind: 'codebase', description: 'Push MDX, OpenAPI, llms.txt, and framework configs to a GitHub repo path.' },
  { id: 'gitlab', label: 'Own Codebase — GitLab Repo', kind: 'codebase', description: 'Push generated docs and specs to a GitLab project branch.' },
  { id: 'bitbucket', label: 'Own Codebase — Bitbucket Repo', kind: 'codebase', description: 'Sync generated docs and specs to a Bitbucket workspace/repo.' },
  { id: 'notion', label: 'Notion Workspace', kind: 'docs-platform', description: 'Publish rendered guides into a target Notion parent page.' },
  { id: 'confluence', label: 'Confluence Space', kind: 'docs-platform', description: 'Publish rendered guides into a Confluence space/page.' },
  { id: 'custom-domain', label: 'Own Domain / Custom URL', kind: 'domain', description: 'Bind docs.yourdomain.com or custom link to the published bundle.' },
  { id: 'database-webhook', label: 'Own Database / RAG / Signed Webhook', kind: 'database', description: 'POST structured JSON/JSONL chunks, OpenAPI, and attestation to your DB/API endpoint.' },
];

const DEFAULT_ENABLED_FORMATS = OUTPUT_FORMAT_CATALOG.map((f) => f.id);

function maskSecret(val) {
  const s = String(val || '').trim();
  if (!s) return '';
  if (s.length <= 6) return '••••••';
  return `${s.slice(0, 3)}••••${s.slice(-3)}`;
}

export function sanitizeOutputTargetsForResponse(raw = {}, { clientView = false } = {}) {
  const enabledFormats = Array.isArray(raw.enabledFormats) && raw.enabledFormats.length
    ? raw.enabledFormats.filter((id) => OUTPUT_FORMAT_CATALOG.some((f) => f.id === id))
    : DEFAULT_ENABLED_FORMATS;

  const customDomainUrl = String(raw.customDomainUrl || '').trim();
  const targets = {};
  const rawTargets = raw.targets && typeof raw.targets === 'object' ? raw.targets : {};

  if (clientView) {
    return {
      enabledFormats,
      customDomainUrl: customDomainUrl || '',
      clientPortalEnabled: rawTargets['client-portal']?.enabled !== false,
    };
  }

  for (const def of OUTPUT_TARGET_CATALOG) {
    const t = rawTargets[def.id] || {};
    targets[def.id] = {
      id: def.id,
      label: def.label,
      kind: def.kind,
      enabled: def.id === 'client-portal' ? t.enabled !== false : Boolean(t.enabled),
      destination: String(t.destination || '').trim(),
      branch: String(t.branch || 'main').trim(),
      pathPrefix: String(t.pathPrefix || 'docs').trim(),
      hasToken: Boolean(t.token),
      tokenMasked: maskSecret(t.token),
      formats: Array.isArray(t.formats) && t.formats.length ? t.formats : enabledFormats,
    };
  }

  return {
    enabledFormats,
    customDomainUrl,
    targets,
    updatedAt: raw.updatedAt || null,
  };
}

export async function getWorkspaceOutputTargets({ wsSlug = 'default', kvGetJson, env = {}, clientView = false } = {}) {
  const stored = (await kvGetJson(env, `ws:${wsSlug}:output_targets`, null)) || {};
  return {
    status: 200,
    payload: {
      ok: true,
      wsSlug,
      formatsCatalog: OUTPUT_FORMAT_CATALOG,
      targetsCatalog: clientView ? [] : OUTPUT_TARGET_CATALOG,
      ...sanitizeOutputTargetsForResponse(stored, { clientView }),
    },
  };
}

export async function saveWorkspaceOutputTargets({ wsSlug = 'default', body = {}, kvGetJson, kvPutJson, env = {} } = {}) {
  const existing = (await kvGetJson(env, `ws:${wsSlug}:output_targets`, null)) || {};
  const enabledFormats = Array.isArray(body.enabledFormats)
    ? body.enabledFormats.filter((id) => OUTPUT_FORMAT_CATALOG.some((f) => f.id === id))
    : (existing.enabledFormats || DEFAULT_ENABLED_FORMATS);

  let customDomainUrl = String(body.customDomainUrl ?? existing.customDomainUrl ?? '').trim();
  if (customDomainUrl) {
    const check = validateHttpsBaseUrl(customDomainUrl);
    if (!check.ok) {
      return { status: 400, payload: { ok: false, error: `Invalid customDomainUrl: ${check.error}` } };
    }
    const dnsCheck = await verifyPublicDnsResolution(check.hostname);
    if (!dnsCheck.ok) {
      return { status: 400, payload: { ok: false, error: `customDomainUrl blocked: ${dnsCheck.error}` } };
    }
    customDomainUrl = check.baseUrl;
  }

  const incomingTargets = body.targets && typeof body.targets === 'object' ? body.targets : {};
  const nextTargets = { ...(existing.targets || {}) };

  for (const def of OUTPUT_TARGET_CATALOG) {
    const prev = nextTargets[def.id] || {};
    const inc = incomingTargets[def.id];
    if (!inc || typeof inc !== 'object') {
      nextTargets[def.id] = prev;
      continue;
    }
    const dest = String(inc.destination ?? prev.destination ?? '').trim();
    if (inc.enabled && (def.id === 'database-webhook' || def.id === 'custom-domain' || def.id === 'confluence') && dest) {
      const check = validateHttpsBaseUrl(dest);
      if (!check.ok) {
        return { status: 400, payload: { ok: false, error: `Invalid destination for ${def.id}: ${check.error}` } };
      }
      const dnsCheck = await verifyPublicDnsResolution(check.hostname);
      if (!dnsCheck.ok) {
        return { status: 400, payload: { ok: false, error: `Destination for ${def.id} blocked: ${dnsCheck.error}` } };
      }
    }
    nextTargets[def.id] = {
      enabled: Boolean(inc.enabled),
      destination: dest,
      branch: String(inc.branch ?? prev.branch ?? 'main').trim() || 'main',
      pathPrefix: String(inc.pathPrefix ?? prev.pathPrefix ?? 'docs').trim() || 'docs',
      token: inc.token ? String(inc.token).trim() : (prev.token || ''),
      formats: Array.isArray(inc.formats) ? inc.formats : (prev.formats || enabledFormats),
    };
  }

  const nextRecord = {
    enabledFormats,
    customDomainUrl,
    targets: nextTargets,
    updatedAt: new Date().toISOString(),
  };
  await kvPutJson(env, `ws:${wsSlug}:output_targets`, nextRecord);
  return {
    status: 200,
    payload: {
      ok: true,
      wsSlug,
      ...sanitizeOutputTargetsForResponse(nextRecord, { clientView: false }),
    },
  };
}

async function hmacHex(secret, payload) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function dispatchWorkspaceOutputs({
  wsSlug = 'default',
  body = {},
  kvGetJson,
  kvPutJson,
  env = {},
} = {}) {
  const stored = (await kvGetJson(env, `ws:${wsSlug}:output_targets`, null)) || {};
  const targets = stored.targets || {};
  const requestedIds = Array.isArray(body.targetIds) && body.targetIds.length
    ? body.targetIds
    : OUTPUT_TARGET_CATALOG.map((t) => t.id);

  const bundle = body.bundle && typeof body.bundle === 'object' ? body.bundle : {};
  const results = [];

  for (const id of requestedIds) {
    const cfg = targets[id];
    if (id === 'client-portal') {
      if (cfg?.enabled === false) {
        results.push({ targetId: id, status: 'skipped', reason: 'disabled' });
        continue;
      }
      results.push({
        targetId: id,
        status: 'synced',
        formatsCount: (stored.enabledFormats || DEFAULT_ENABLED_FORMATS).length,
        portalUrl: `/w/${wsSlug}/portal`,
      });
      continue;
    }

    if (!cfg || !cfg.enabled) continue;

    if (id === 'custom-domain') {
      const url = cfg.destination || stored.customDomainUrl;
      if (!url) {
        results.push({ targetId: id, status: 'error', error: 'Custom domain URL not configured.' });
        continue;
      }
      let dnsVerified = false;
      let resolvedRecords = [];
      try {
        const host = new URL(url).hostname;
        const cnameRes = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=CNAME`, {
          headers: { Accept: 'application/dns-json' },
        });
        if (cnameRes.ok) {
          const dnsJson = await cnameRes.json().catch(() => ({}));
          resolvedRecords = (Array.isArray(dnsJson?.Answer) ? dnsJson.Answer : []).map((a) => String(a.data || '')).filter(Boolean);
          dnsVerified = resolvedRecords.length > 0;
        }
      } catch {}
      results.push({ targetId: id, status: 'bound', url, dnsVerified, resolvedRecords, formats: cfg.formats || stored.enabledFormats });
      continue;
    }

    if (id === 'database-webhook') {
      const check = validateHttpsBaseUrl(cfg.destination);
      if (!check.ok) {
        results.push({ targetId: id, status: 'blocked_ssrf', error: check.error });
        continue;
      }
      const dnsCheck = await verifyPublicDnsResolution(check.hostname);
      if (!dnsCheck.ok) {
        results.push({ targetId: id, status: 'blocked_ssrf', error: dnsCheck.error });
        continue;
      }
      const payloadStr = JSON.stringify({
        event: 'dockernel.output.sync',
        wsSlug,
        exportedAt: new Date().toISOString(),
        formats: cfg.formats || stored.enabledFormats,
        bundle,
      });
      const headers = { 'Content-Type': 'application/json', 'X-DocKernel-Event': 'dockernel.output.sync' };
      if (cfg.token) headers['X-DocKernel-Signature'] = `sha256=${await hmacHex(cfg.token, payloadStr)}`;
      try {
        const res = await fetch(check.baseUrl, { method: 'POST', redirect: 'manual', headers, body: payloadStr });
        results.push({ targetId: id, status: res.ok ? 'delivered' : `http_${res.status}`, destination: check.baseUrl });
      } catch {
        results.push({ targetId: id, status: 'network_error', destination: check.baseUrl });
      }
      continue;
    }

    // Codebase & Docs Platform sync (github, gitlab, bitbucket, notion, confluence)
    if (!cfg.destination) {
      results.push({ targetId: id, status: 'error', error: `Destination required for ${id}.` });
      continue;
    }
    if (id === 'github' && cfg.token && /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(cfg.destination)) {
      const targetPath = `${(cfg.pathPrefix || 'docs').replace(/^\/+|\/+$/g, '')}/01-overview.mdx`;
      const contentStr = String(bundle?.overviewMdx || '# DocKernel Sync\n\nAutomated documentation sync.\n');
      const ghRes = await fetch(`https://api.github.com/repos/${cfg.destination}/contents/${targetPath}`, {
        method: 'PUT',
        redirect: 'manual',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'User-Agent': 'DocKernel-Output-Sync/1.0',
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: `docs: sync ${targetPath} via DocKernel`,
          branch: cfg.branch || 'main',
          content: btoa(unescape(encodeURIComponent(contentStr))),
        }),
      }).catch(() => null);
      results.push({
        targetId: id,
        status: ghRes?.ok ? 'pushed_to_github' : (ghRes ? `github_http_${ghRes.status}` : 'queued_sync'),
        destination: cfg.destination,
        branch: cfg.branch || 'main',
        pathPrefix: cfg.pathPrefix || 'docs',
        formats: cfg.formats || stored.enabledFormats,
      });
      continue;
    }
    if (id === 'notion' && cfg.token && /^[a-zA-Z0-9-]{8,64}$/.test(cfg.destination)) {
      const nRes = await fetch(`https://api.notion.com/v1/blocks/${encodeURIComponent(cfg.destination)}/children`, {
        method: 'PATCH',
        redirect: 'manual',
        headers: {
          Authorization: `Bearer ${cfg.token}`,
          'Notion-Version': '2022-06-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          children: [
            {
              object: 'block',
              type: 'paragraph',
              paragraph: { rich_text: [{ type: 'text', text: { content: `DocKernel synced documentation (${new Date().toISOString()})` } }] },
            },
          ],
        }),
      }).catch(() => null);
      results.push({
        targetId: id,
        status: nRes?.ok ? 'published_to_notion' : (nRes ? `notion_http_${nRes.status}` : 'queued_sync'),
        destination: cfg.destination,
        formats: cfg.formats || stored.enabledFormats,
      });
      continue;
    }
    results.push({
      targetId: id,
      status: 'queued_sync',
      destination: cfg.destination,
      branch: cfg.branch || 'main',
      pathPrefix: cfg.pathPrefix || 'docs',
      formats: cfg.formats || stored.enabledFormats,
    });
  }

  const logs = (await kvGetJson(env, `ws:${wsSlug}:output_dispatch_logs`, [])) || [];
  await kvPutJson(env, `ws:${wsSlug}:output_dispatch_logs`, [
    { ts: new Date().toISOString(), results },
    ...logs,
  ].slice(0, 30));

  return { status: 200, payload: { ok: true, wsSlug, dispatched: results.length, results } };
}
