import { validateHttpsBaseUrl } from './tickets.mjs';

/**
 * Pulls documentation signals or content from external platforms (GitHub, Figma, Notion, Confluence)
 * using BYOK credentials without echoing secrets back in responses.
 */
export async function pullPlatformContent({ provider, body = {}, storedIntegrations = {} } = {}) {
  const p = String(provider || body.provider || '').trim().toLowerCase();
  if (!['github', 'figma', 'notion', 'confluence'].includes(p)) {
    return { status: 400, payload: { ok: false, error: 'Unsupported provider. Use github, figma, notion, or confluence.' } };
  }

  if (p === 'github') {
    const repo = String(body.githubRepo || body.repo || storedIntegrations?.source?.githubRepo || '').trim();
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) {
      return { status: 400, payload: { ok: false, error: 'Valid GitHub repository (owner/repo) is required.' } };
    }
    const token = String(body.token || body.githubToken || storedIntegrations?.source?.githubToken || '').trim();
    const headers = { 'User-Agent': 'DocKernel-Pull/1.0', Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    const [treeRes, readmeRes] = await Promise.all([
      fetch(`https://api.github.com/repos/${repo}/contents`, { method: 'GET', headers }),
      fetch(`https://api.github.com/repos/${repo}/readme`, { method: 'GET', headers: { ...headers, Accept: 'application/vnd.github.raw+json' } }),
    ]);
    if (!treeRes.ok) {
      return { status: 502, payload: { ok: false, error: `GitHub API returned HTTP ${treeRes.status} for ${repo}.` } };
    }
    const items = await treeRes.json().catch(() => []);
    const fileNames = (Array.isArray(items) ? items : []).map((f) => String(f.name || '')).filter(Boolean).slice(0, 40);
    const readmeText = readmeRes.ok ? (await readmeRes.text()).slice(0, 8000) : '';
    const extractedContent = [
      `# ${repo} (GitHub Sync)`,
      '',
      `## Repository Structure (${fileNames.length} root entries)`,
      ...fileNames.map((n) => `- \`${n}\``),
      ...(readmeText ? ['', '## Imported README', '', readmeText] : []),
    ].join('\n');
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'github',
        repo,
        summary: `Pulled ${fileNames.length} root entries from ${repo}`,
        extractedContent,
        scanSignals: { routes: [], tables: [], files: fileNames },
      },
    };
  }

  if (p === 'figma') {
    const fileKey = String(body.figmaFileKey || body.fileKey || storedIntegrations?.designCad?.figmaFileKey || '').trim();
    const token = String(body.token || body.figmaToken || storedIntegrations?.designCad?.figmaToken || '').trim();
    if (!fileKey || !/^[a-zA-Z0-9_-]{6,80}$/.test(fileKey) || !token) {
      return { status: 400, payload: { ok: false, error: 'Figma fileKey and personal access token are required.' } };
    }
    const res = await fetch(`https://api.figma.com/v1/files/${encodeURIComponent(fileKey)}?depth=2`, {
      method: 'GET',
      headers: { 'X-Figma-Token': token },
    });
    if (!res.ok) {
      return { status: 502, payload: { ok: false, error: `Figma API returned HTTP ${res.status}.` } };
    }
    const data = await res.json().catch(() => ({}));
    const pages = Array.isArray(data?.document?.children) ? data.document.children : [];
    const lines = [`# ${data.name || 'Figma Design Spec'}`, ''];
    for (const pg of pages.slice(0, 12)) {
      lines.push(`## Page: ${pg.name}`);
      const frames = Array.isArray(pg.children) ? pg.children.slice(0, 20) : [];
      for (const fr of frames) lines.push(`- **${fr.type || 'FRAME'}:** ${fr.name}`);
      lines.push('');
    }
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'figma',
        fileKey,
        summary: `Pulled ${pages.length} Figma page(s) from "${data.name || fileKey}"`,
        extractedContent: lines.join('\n'),
      },
    };
  }

  if (p === 'notion') {
    const pageId = String(body.pageId || storedIntegrations?.docs?.notionPageId || '').trim();
    const token = String(body.token || body.notionToken || storedIntegrations?.docs?.notionToken || '').trim();
    if (!pageId || !/^[a-zA-Z0-9-]{8,64}$/.test(pageId) || !token) {
      return { status: 400, payload: { ok: false, error: 'Notion pageId and integration token are required.' } };
    }
    const res = await fetch(`https://api.notion.com/v1/blocks/${encodeURIComponent(pageId)}/children?page_size=50`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, 'Notion-Version': '2022-06-28' },
    });
    if (!res.ok) {
      return { status: 502, payload: { ok: false, error: `Notion API returned HTTP ${res.status}.` } };
    }
    const data = await res.json().catch(() => ({}));
    const blocks = Array.isArray(data?.results) ? data.results : [];
    const lines = [`# Notion Sync (${pageId})`, ''];
    for (const b of blocks) {
      const rich = b?.[b.type]?.rich_text;
      if (Array.isArray(rich) && rich.length) {
        const text = rich.map((t) => t.plain_text || '').join('').trim();
        if (text) lines.push(b.type?.startsWith('heading') ? `## ${text}` : `- ${text}`);
      }
    }
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'notion',
        pageId,
        summary: `Pulled ${blocks.length} Notion block(s)`,
        extractedContent: lines.join('\n'),
      },
    };
  }

  // confluence
  const rawBase = String(body.baseUrl || storedIntegrations?.docs?.confluenceBaseUrl || '').trim();
  const pageId = String(body.pageId || storedIntegrations?.docs?.confluencePageId || '').trim();
  const token = String(body.token || body.confluenceToken || storedIntegrations?.docs?.confluenceToken || '').trim();
  const email = String(body.email || storedIntegrations?.docs?.confluenceEmail || '').trim();
  const check = validateHttpsBaseUrl(rawBase);
  if (!check.ok || !pageId || !/^[a-zA-Z0-9_-]{1,64}$/.test(pageId) || !token) {
    return { status: 400, payload: { ok: false, error: check.error || 'Valid HTTPS Confluence baseUrl, pageId, and token are required.' } };
  }
  const authHeader = email ? `Basic ${btoa(`${email}:${token}`)}` : `Bearer ${token}`;
  const res = await fetch(`${check.baseUrl}/wiki/rest/api/content/${encodeURIComponent(pageId)}?expand=body.storage`, {
    method: 'GET',
    headers: { Authorization: authHeader, Accept: 'application/json' },
  });
  if (!res.ok) {
    return { status: 502, payload: { ok: false, error: `Confluence API returned HTTP ${res.status}.` } };
  }
  const data = await res.json().catch(() => ({}));
  const rawHtml = String(data?.body?.storage?.value || '');
  const cleanText = rawHtml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    status: 200,
    payload: {
      ok: true,
      provider: 'confluence',
      pageId,
      summary: `Pulled Confluence page "${data.title || pageId}"`,
      extractedContent: `# ${data.title || 'Confluence Page'}\n\n${cleanText}`,
    },
  };
}
