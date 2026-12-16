/**
 * BYOK Jira Cloud REST API v3, Linear GraphQL, and GitHub issue dispatch.
 */

const PRIVATE_HOST_RE = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d+\.\d+|0\.0\.0\.0|\[::1\]|\[::ffff:.*\]|.*\.local|.*\.internal|metadata\.google\.internal|metadata)$/i;

export function isDisallowedIpAddress(rawIp) {
  const ip = String(rawIp || '').trim().replace(/^\[|\]$/g, '').toLowerCase();
  if (!ip) return true;
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('ff')) {
    return true;
  }
  const v4 = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  // Reject integer/hex/octal obfuscated IPv4 hostnames (e.g. 2130706433, 0x7f000001, 0177.0.0.1)
  if (/^(0x[0-9a-f]+|\d+)$/i.test(v4)) return true;
  const parts = v4.split('.');
  if (parts.length === 4 && parts.every((p) => /^\d{1,3}$/.test(p))) {
    if (parts.some((p) => p.length > 1 && p.startsWith('0'))) return true; // octal
    const [a, b] = parts.map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // Multicast / reserved
  }
  return false;
}

export function validateHttpsBaseUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return { ok: false, error: 'Missing URL' };
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'URL must use https://' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'URL must not include embedded credentials' };
  }
  const host = parsed.hostname.toLowerCase();
  if (PRIVATE_HOST_RE.test(host) || isDisallowedIpAddress(host)) {
    return { ok: false, error: 'URL points to a disallowed private, loopback, or metadata host' };
  }
  return { ok: true, baseUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, ''), hostname: host };
}

export async function verifyPublicDnsResolution(hostname, fetchImpl = globalThis.fetch) {
  const host = String(hostname || '').trim().toLowerCase();
  if (!host || PRIVATE_HOST_RE.test(host) || isDisallowedIpAddress(host)) {
    return { ok: false, error: 'Disallowed host' };
  }
  if (typeof fetchImpl !== 'function') return { ok: true };
  for (const type of ['A', 'AAAA']) {
    try {
      const dnsRes = await fetchImpl(
        `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
        {
          headers: { Accept: 'application/dns-json' },
          signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(2500) : undefined,
        },
      );
      if (dnsRes?.ok) {
        const data = await dnsRes.json().catch(() => null);
        const answers = Array.isArray(data?.Answer) ? data.Answer : [];
        for (const ans of answers) {
          if ((ans?.type === 1 || ans?.type === 28) && isDisallowedIpAddress(ans?.data)) {
            return { ok: false, error: 'DNS resolves to a disallowed private or loopback IP' };
          }
        }
      }
    } catch {
      // If DoH is unreachable in isolated offline/test environments, rely on hostname/IP validation
    }
  }
  return { ok: true };
}

function buildJiraAdfDescription({ description, guide, section, score, reporter, backlink }) {
  const lines = [
    description || 'Created from DocKernel Portal / Studio.',
    guide ? `Guide: ${guide}` : '',
    section ? `Section: ${section}` : '',
    score !== undefined && score !== null && score !== '' ? `Editorial Score: ${score}` : '',
    reporter ? `Reporter: ${reporter}` : '',
    backlink ? `Source Link: ${backlink}` : '',
  ].filter(Boolean);

  return {
    type: 'doc',
    version: 1,
    content: lines.map((line) => ({
      type: 'paragraph',
      content: [{ type: 'text', text: line }],
    })),
  };
}

function buildMarkdownDescription({ description, guide, section, score, reporter, backlink }) {
  const meta = [
    guide ? `- **Guide:** \`${guide}\`` : '',
    section ? `- **Section:** ${section}` : '',
    score !== undefined && score !== null && score !== '' ? `- **Editorial Score:** ${score}` : '',
    reporter ? `- **Reporter:** ${reporter}` : '',
    backlink ? `- **Source:** ${backlink}` : '',
  ].filter(Boolean);

  return [description || 'Created from DocKernel Portal / Studio.', ...meta].join('\n\n');
}

function sanitizeUpstreamMessage(rawText, status) {
  const clean = String(rawText || '')
    .replace(/Basic\s+[A-Za-z0-9+/=]+/gi, '[REDACTED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, '[REDACTED]')
    .replace(/lin_api_[A-Za-z0-9]+/gi, '[REDACTED]')
    .slice(0, 220);
  return clean ? `Upstream rejected request (${status}): ${clean}` : `Upstream rejected request (${status})`;
}

export async function dispatchIntegrationTicket({ body, request, env, wsSlug, kvGetJson, kvPutJson }) {
  const provider = String(body.provider || 'jira').trim().toLowerCase();
  const summary = String(body.summary || 'Client Doc Clarification Request').trim().slice(0, 140);
  const description = String(body.description || 'Created from DocKernel Portal / Studio.').trim();
  const guide = String(body.guide || body.relPath || '').trim();
  const section = String(body.section || '').trim();
  const score = body.score ?? null;
  const reporter = String(body.reporter || body.clientEmail || '').trim();
  const backlink = String(body.backlink || body.portalUrl || '').trim();

  const kvIntegrations = (await kvGetJson(env, `ws_integrations:${wsSlug}`, {})) || {};

  if (provider === 'jira') {
    const jiraCfg = body.jira || {};
    const rawBaseUrl = jiraCfg.baseUrl || request.headers.get('x-jira-base-url') || kvIntegrations?.jira?.baseUrl || env.JIRA_BASE_URL || '';
    const email = String(jiraCfg.email || request.headers.get('x-jira-email') || kvIntegrations?.jira?.email || env.JIRA_EMAIL || '').trim();
    const apiToken = String(jiraCfg.apiToken || request.headers.get('x-jira-api-token') || kvIntegrations?.jira?.apiToken || env.JIRA_API_TOKEN || '').trim();
    const projectKey = String(jiraCfg.projectKey || kvIntegrations?.jira?.projectKey || env.JIRA_PROJECT_KEY || '').trim();
    const issueType = String(jiraCfg.issueType || kvIntegrations?.jira?.issueType || 'Task').trim();

    const urlCheck = validateHttpsBaseUrl(rawBaseUrl);
    if (!urlCheck.ok) return { status: 400, payload: { ok: false, error: urlCheck.error } };
    if (!email || !apiToken || !projectKey) {
      return { status: 400, payload: { ok: false, error: 'Missing required Jira BYOK fields (email, apiToken, projectKey)' } };
    }

    const endpoint = `${urlCheck.baseUrl}/rest/api/3/issue`;
    const authHeader = `Basic ${btoa(`${email}:${apiToken}`)}`;
    const adfDesc = buildJiraAdfDescription({ description, guide, section, score, reporter, backlink });

    let upstreamRes;
    try {
      upstreamRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          fields: {
            project: { key: projectKey },
            summary,
            description: adfDesc,
            issuetype: { name: issueType },
            labels: ['dockernel', 'docs-feedback'],
          },
        }),
      });
    } catch (err) {
      return { status: 502, payload: { ok: false, error: `Jira network error: ${err?.message || 'request failed'}` } };
    }

    const rawBody = await upstreamRes.text();
    let data = {};
    try { data = JSON.parse(rawBody); } catch {}
    if (!upstreamRes.ok || !data?.key) {
      return { status: 502, payload: { ok: false, error: sanitizeUpstreamMessage(rawBody, upstreamRes.status) } };
    }

    const issueUrl = `${urlCheck.baseUrl}/browse/${data.key}`;
    const ticket = {
      id: data.id || data.key,
      ticketId: data.key,
      ticketKey: data.key,
      provider: 'jira',
      summary,
      guide,
      section,
      status: 'created',
      createdAt: new Date().toISOString(),
      issueUrl,
      url: issueUrl,
    };
    const existing = (await kvGetJson(env, `ws_tickets:${wsSlug}`, [])) || [];
    existing.unshift(ticket);
    await kvPutJson(env, `ws_tickets:${wsSlug}`, existing.slice(0, 30));
    return { status: 200, payload: { ok: true, wsSlug, ticket } };
  }

  if (provider === 'linear') {
    const linearCfg = body.linear || {};
    const rawKey = String(linearCfg.apiKey || request.headers.get('x-linear-api-key') || kvIntegrations?.linear?.apiKey || env.LINEAR_API_KEY || '').trim();
    const apiKey = rawKey.replace(/^Bearer\s+/i, '').trim();
    const teamId = String(linearCfg.teamId || kvIntegrations?.linear?.teamId || env.LINEAR_TEAM_ID || '').trim();
    const labelIds = Array.isArray(linearCfg.labelIds)
      ? linearCfg.labelIds
      : Array.isArray(kvIntegrations?.linear?.labelIds)
        ? kvIntegrations.linear.labelIds
        : undefined;

    if (!apiKey || !teamId) {
      return { status: 400, payload: { ok: false, error: 'Missing required Linear BYOK fields (apiKey, teamId)' } };
    }

    const mutation = `mutation IssueCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { id identifier title url state { name } } } }`;
    const mdDesc = buildMarkdownDescription({ description, guide, section, score, reporter, backlink });
    const input = { teamId, title: summary, description: mdDesc };
    if (labelIds && labelIds.length) input.labelIds = labelIds;

    let upstreamRes;
    try {
      upstreamRes = await fetch('https://api.linear.app/graphql', {
        method: 'POST',
        headers: {
          Authorization: apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: mutation, variables: { input } }),
      });
    } catch (err) {
      return { status: 502, payload: { ok: false, error: `Linear network error: ${err?.message || 'request failed'}` } };
    }

    const rawBody = await upstreamRes.text();
    let payload = {};
    try { payload = JSON.parse(rawBody); } catch {}
    const created = payload?.data?.issueCreate;
    if (!upstreamRes.ok || payload?.errors?.length || !created?.success || !created?.issue?.identifier) {
      const errMsg = payload?.errors?.[0]?.message || rawBody;
      return { status: 502, payload: { ok: false, error: sanitizeUpstreamMessage(errMsg, upstreamRes.status) } };
    }

    const ticket = {
      id: created.issue.id,
      ticketId: created.issue.identifier,
      ticketKey: created.issue.identifier,
      provider: 'linear',
      summary: created.issue.title || summary,
      guide,
      section,
      status: 'created',
      state: created.issue.state?.name || 'Open',
      createdAt: new Date().toISOString(),
      issueUrl: created.issue.url,
      url: created.issue.url,
    };
    const existing = (await kvGetJson(env, `ws_tickets:${wsSlug}`, [])) || [];
    existing.unshift(ticket);
    await kvPutJson(env, `ws_tickets:${wsSlug}`, existing.slice(0, 30));
    return { status: 200, payload: { ok: true, wsSlug, ticket } };
  }

  if (provider === 'github') {
    const ghCfg = body.github || {};
    const repo = String(ghCfg.repo || kvIntegrations?.github?.repo || env.GITHUB_REPO || '').trim();
    const token = String(ghCfg.token || request.headers.get('x-github-token') || kvIntegrations?.github?.token || env.GITHUB_TOKEN || '').trim();
    if (!repo || !/^[^/\s]+\/[^/\s]+$/.test(repo) || !token) {
      return { status: 400, payload: { ok: false, error: 'Missing required GitHub BYOK fields (repo as owner/name, token)' } };
    }
    let upstreamRes;
    try {
      upstreamRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'User-Agent': 'DocKernel-Worker',
        },
        body: JSON.stringify({
          title: summary,
          body: buildMarkdownDescription({ description, guide, section, score, reporter, backlink }),
          labels: ['dockernel', 'docs-feedback'],
        }),
      });
    } catch (err) {
      return { status: 502, payload: { ok: false, error: `GitHub network error: ${err?.message || 'request failed'}` } };
    }
    const rawBody = await upstreamRes.text();
    let data = {};
    try { data = JSON.parse(rawBody); } catch {}
    if (!upstreamRes.ok || !data?.number) {
      return { status: 502, payload: { ok: false, error: sanitizeUpstreamMessage(rawBody, upstreamRes.status) } };
    }
    const ticket = {
      id: String(data.id || data.number),
      ticketId: `#${data.number}`,
      ticketKey: `#${data.number}`,
      provider: 'github',
      summary,
      guide,
      section,
      status: 'created',
      createdAt: new Date().toISOString(),
      issueUrl: data.html_url,
      url: data.html_url,
    };
    const existing = (await kvGetJson(env, `ws_tickets:${wsSlug}`, [])) || [];
    existing.unshift(ticket);
    await kvPutJson(env, `ws_tickets:${wsSlug}`, existing.slice(0, 30));
    return { status: 200, payload: { ok: true, wsSlug, ticket } };
  }

  return { status: 400, payload: { ok: false, error: `Unsupported ticket provider "${provider}". Use jira, linear, or github.` } };
}
