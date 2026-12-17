import { validateHttpsBaseUrl, verifyPublicDnsResolution } from './tickets.mjs';

function extractPostmanItems(items = [], prefix = '') {
  const routes = [];
  const lines = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (Array.isArray(item?.item)) {
      const folder = prefix ? `${prefix} / ${item.name || 'Folder'}` : (item.name || 'Folder');
      lines.push(`## ${folder}`);
      const sub = extractPostmanItems(item.item, folder);
      routes.push(...sub.routes);
      lines.push(...sub.lines);
      continue;
    }
    const method = String(item?.request?.method || 'GET').toUpperCase();
    const rawUrl = typeof item?.request?.url === 'string'
      ? item.request.url
      : (item?.request?.url?.raw || `/${(item?.request?.url?.path || []).join('/')}`);
    routes.push(`${method} ${rawUrl}`);
    lines.push(`- \`${method} ${rawUrl}\` — ${item?.name || 'Endpoint'}`);
  }
  return { routes, lines };
}

/**
 * Pulls documentation signals or content from external platforms
 * (GitHub, GitLab, Bitbucket, Postman, Figma, Notion, Confluence, Onshape, Altium)
 * using BYOK credentials without echoing secrets back in responses.
 */
export async function pullPlatformContent({ provider, body = {}, storedIntegrations = {} } = {}) {
  const p = String(provider || body.provider || '').trim().toLowerCase();
  const SUPPORTED = ['github', 'gitlab', 'bitbucket', 'postman', 'figma', 'notion', 'confluence', 'onshape', 'altium'];
  if (!SUPPORTED.includes(p)) {
    return { status: 400, payload: { ok: false, error: `Unsupported provider. Use ${SUPPORTED.join(', ')}.` } };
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

  if (p === 'gitlab') {
    const project = String(body.gitlabProject || body.project || body.repo || storedIntegrations?.source?.gitlabProject || '').trim();
    if (!project || !/^[a-zA-Z0-9_.\-/]{2,150}$/.test(project) || !project.includes('/')) {
      return { status: 400, payload: { ok: false, error: 'Valid GitLab project path (group/repo) is required.' } };
    }
    const rawBase = String(body.baseUrl || storedIntegrations?.source?.gitlabBaseUrl || 'https://gitlab.com').trim();
    const check = validateHttpsBaseUrl(rawBase);
    if (!check.ok) return { status: 400, payload: { ok: false, error: check.error } };
    const dnsCheck = await verifyPublicDnsResolution(check.hostname);
    if (!dnsCheck.ok) return { status: 400, payload: { ok: false, error: dnsCheck.error } };
    const token = String(body.token || body.gitlabToken || storedIntegrations?.source?.gitlabToken || '').trim();
    const headers = { 'User-Agent': 'DocKernel-Pull/1.0', Accept: 'application/json' };
    if (token) headers['PRIVATE-TOKEN'] = token;
    const encProj = encodeURIComponent(project);
    const [treeRes, readmeRes] = await Promise.all([
      fetch(`${check.baseUrl}/api/v4/projects/${encProj}/repository/tree?per_page=40`, { method: 'GET', redirect: 'manual', headers }),
      fetch(`${check.baseUrl}/api/v4/projects/${encProj}/repository/files/README.md/raw?ref=main`, { method: 'GET', redirect: 'manual', headers }),
    ]);
    if (!treeRes.ok) {
      return { status: 502, payload: { ok: false, error: `GitLab API returned HTTP ${treeRes.status} for ${project}.` } };
    }
    const items = await treeRes.json().catch(() => []);
    const fileNames = (Array.isArray(items) ? items : []).map((f) => String(f.name || f.path || '')).filter(Boolean).slice(0, 40);
    const readmeText = readmeRes.ok ? (await readmeRes.text()).slice(0, 8000) : '';
    const extractedContent = [
      `# ${project} (GitLab Sync)`,
      '',
      `## Repository Structure (${fileNames.length} entries)`,
      ...fileNames.map((n) => `- \`${n}\``),
      ...(readmeText ? ['', '## Imported README', '', readmeText] : []),
    ].join('\n');
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'gitlab',
        repo: project,
        summary: `Pulled ${fileNames.length} root entries from GitLab ${project}`,
        extractedContent,
        scanSignals: { routes: [], tables: [], files: fileNames },
      },
    };
  }

  if (p === 'bitbucket') {
    const repo = String(body.bitbucketRepo || body.repo || storedIntegrations?.source?.bitbucketRepo || '').trim();
    if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) {
      return { status: 400, payload: { ok: false, error: 'Valid Bitbucket repository (workspace/repo) is required.' } };
    }
    const token = String(body.token || body.bitbucketToken || storedIntegrations?.source?.bitbucketToken || '').trim();
    const email = String(body.email || storedIntegrations?.source?.bitbucketUser || '').trim();
    const headers = { 'User-Agent': 'DocKernel-Pull/1.0', Accept: 'application/json' };
    if (token) {
      headers.Authorization = email ? `Basic ${btoa(`${email}:${token}`)}` : `Bearer ${token}`;
    }
    const [treeRes, readmeRes] = await Promise.all([
      fetch(`https://api.bitbucket.org/2.0/repositories/${repo}/src`, { method: 'GET', redirect: 'manual', headers }),
      fetch(`https://api.bitbucket.org/2.0/repositories/${repo}/src/HEAD/README.md`, { method: 'GET', redirect: 'manual', headers }),
    ]);
    if (!treeRes.ok) {
      return { status: 502, payload: { ok: false, error: `Bitbucket API returned HTTP ${treeRes.status} for ${repo}.` } };
    }
    const data = await treeRes.json().catch(() => ({}));
    const values = Array.isArray(data?.values) ? data.values : [];
    const fileNames = values.map((v) => String(v.path || '')).filter(Boolean).slice(0, 40);
    const readmeText = readmeRes.ok ? (await readmeRes.text()).slice(0, 8000) : '';
    const extractedContent = [
      `# ${repo} (Bitbucket Sync)`,
      '',
      `## Repository Structure (${fileNames.length} entries)`,
      ...fileNames.map((n) => `- \`${n}\``),
      ...(readmeText ? ['', '## Imported README', '', readmeText] : []),
    ].join('\n');
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'bitbucket',
        repo,
        summary: `Pulled ${fileNames.length} root entries from Bitbucket ${repo}`,
        extractedContent,
        scanSignals: { routes: [], tables: [], files: fileNames },
      },
    };
  }

  if (p === 'postman') {
    const collectionId = String(body.collectionId || body.postmanCollectionId || storedIntegrations?.source?.postmanCollectionId || '').trim();
    const token = String(body.token || body.postmanApiKey || storedIntegrations?.source?.postmanApiKey || '').trim();
    if (!collectionId || !/^[a-zA-Z0-9_-]{4,80}$/.test(collectionId) || !token) {
      return { status: 400, payload: { ok: false, error: 'Postman collectionId and API key are required.' } };
    }
    const res = await fetch(`https://api.getpostman.com/collections/${encodeURIComponent(collectionId)}`, {
      method: 'GET',
      redirect: 'manual',
      headers: { 'X-Api-Key': token, Accept: 'application/json' },
    });
    if (!res.ok) {
      return { status: 502, payload: { ok: false, error: `Postman API returned HTTP ${res.status}.` } };
    }
    const data = await res.json().catch(() => ({}));
    const col = data?.collection || {};
    const title = col?.info?.name || collectionId;
    const { routes, lines } = extractPostmanItems(col?.item || []);
    const extractedContent = [
      `# ${title} (Postman Collection Sync)`,
      '',
      `> Discovered ${routes.length} API request(s) from Postman Collection \`${collectionId}\`.`,
      '',
      ...lines,
    ].join('\n');
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'postman',
        collectionId,
        summary: `Pulled ${routes.length} endpoint(s) from Postman "${title}"`,
        extractedContent,
        scanSignals: { routes, tables: [], files: [] },
      },
    };
  }

  if (p === 'onshape') {
    const docId = String(body.documentId || body.onshapeDocId || storedIntegrations?.designCad?.onshapeDocId || '').trim();
    const token = String(body.token || body.onshapeToken || storedIntegrations?.designCad?.onshapeToken || '').trim();
    if (!docId || !/^[a-zA-Z0-9_-]{6,64}$/.test(docId) || !token) {
      return { status: 400, payload: { ok: false, error: 'Onshape documentId and access token are required.' } };
    }
    const res = await fetch(`https://cad.onshape.com/api/v6/documents/${encodeURIComponent(docId)}`, {
      method: 'GET',
      redirect: 'manual',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
    if (!res.ok) {
      return { status: 502, payload: { ok: false, error: `Onshape API returned HTTP ${res.status}.` } };
    }
    const doc = await res.json().catch(() => ({}));
    const wId = doc?.defaultWorkspace?.id || '';
    let elements = [];
    if (wId) {
      const elRes = await fetch(`https://cad.onshape.com/api/v6/documents/d/${encodeURIComponent(docId)}/w/${encodeURIComponent(wId)}/elements`, {
        method: 'GET',
        redirect: 'manual',
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      }).catch(() => null);
      if (elRes?.ok) {
        const elJson = await elRes.json().catch(() => []);
        if (Array.isArray(elJson)) elements = elJson;
      }
    }
    const docName = doc?.name || docId;
    const lines = [
      `# ${docName} (Onshape CAD Sync)`,
      '',
      `- **Document ID:** \`${docId}\``,
      `- **Default Workspace:** \`${wId || 'default'}\``,
      '',
      `## CAD Elements (${elements.length})`,
      ...elements.slice(0, 40).map((el) => `- **${el.elementType || 'ELEMENT'}:** ${el.name || el.id}`),
    ];
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'onshape',
        documentId: docId,
        summary: `Pulled Onshape document "${docName}" (${elements.length} element(s))`,
        extractedContent: lines.join('\n'),
        scanSignals: { routes: [], tables: [], files: elements.map((e) => e.name).filter(Boolean) },
      },
    };
  }

  if (p === 'altium') {
    const projectId = String(body.projectId || body.altiumProjectId || storedIntegrations?.designCad?.altiumProjectId || '').trim();
    const rawBase = String(body.baseUrl || storedIntegrations?.designCad?.altiumBaseUrl || 'https://api.nexar.com').trim();
    const token = String(body.token || body.altiumToken || storedIntegrations?.designCad?.altiumToken || '').trim();
    const check = validateHttpsBaseUrl(rawBase);
    if (!check.ok || !projectId || !/^[a-zA-Z0-9_.-]{2,80}$/.test(projectId) || !token) {
      return { status: 400, payload: { ok: false, error: check.error || 'Valid HTTPS Altium/Nexar baseUrl, projectId, and token are required.' } };
    }
    const dnsCheck = await verifyPublicDnsResolution(check.hostname);
    if (!dnsCheck.ok) return { status: 400, payload: { ok: false, error: dnsCheck.error } };
    const isNexar = check.hostname === 'api.nexar.com';
    const res = isNexar
      ? await fetch('https://api.nexar.com/graphql', {
          method: 'POST',
          redirect: 'manual',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: 'query($id: String!) { desProjectById(projectId: $id) { id name description } }',
            variables: { id: projectId },
          }),
        })
      : await fetch(`${check.baseUrl}/projects/${encodeURIComponent(projectId)}`, {
          method: 'GET',
          redirect: 'manual',
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
        });
    if (!res.ok) {
      return { status: 502, payload: { ok: false, error: `Altium 365 API returned HTTP ${res.status}.` } };
    }
    const data = await res.json().catch(() => ({}));
    const proj = data?.data?.desProjectById || data || {};
    const title = proj?.name || projectId;
    const desc = proj?.description || 'Altium 365 ECAD project synced for hardware BOM and safety SOP generation.';
    return {
      status: 200,
      payload: {
        ok: true,
        provider: 'altium',
        projectId,
        summary: `Pulled Altium 365 project "${title}"`,
        extractedContent: `# ${title} (Altium 365 ECAD Sync)\n\n- **Project ID:** \`${projectId}\`\n\n${desc}`,
        scanSignals: { routes: [], tables: [], files: [title] },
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
  const dnsCheck = await verifyPublicDnsResolution(check.hostname);
  if (!dnsCheck.ok) {
    return { status: 400, payload: { ok: false, error: dnsCheck.error } };
  }
  const authHeader = email ? `Basic ${btoa(`${email}:${token}`)}` : `Bearer ${token}`;
  const res = await fetch(`${check.baseUrl}/wiki/rest/api/content/${encodeURIComponent(pageId)}?expand=body.storage`, {
    method: 'GET',
    redirect: 'manual',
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
