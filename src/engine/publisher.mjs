import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Generate team publishing payloads (Confluence Storage XHTML & Notion Block JSON)
 * from local /docs/*.mdx files so teams can sync without vendor lock-in.
 * @param {string} rootDir
 */
export async function buildPortalSyncPayloads(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  const entries = await fs.readdir(docsDir, { withFileTypes: true });
  const mdFiles = entries.filter((e) => e.isFile() && /\.(md|mdx)$/i.test(e.name)).map((e) => e.name).sort();

  const confluencePages = [];
  const notionPages = [];

  for (const fileName of mdFiles) {
    const content = await fs.readFile(path.join(docsDir, fileName), 'utf8');
    const escaped = content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

    confluencePages.push({
      title: fileName.replace(/\.(md|mdx)$/i, ''),
      storageHtml: `<ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[${content}]]></ac:plain-text-body></ac:structured-macro>`,
      plainHtml: `<pre>${escaped}</pre>`,
    });

    notionPages.push({
      title: fileName.replace(/\.(md|mdx)$/i, ''),
      children: content
        .split(/\r?\n\r?\n/)
        .filter(Boolean)
        .slice(0, 50)
        .map((para) => ({
          object: 'block',
          type: 'paragraph',
          paragraph: {
            rich_text: [{ type: 'text', text: { content: para.slice(0, 1900) } }],
          },
        })),
    });
  }

  const outDir = path.join(resolvedRoot, '.docos', 'sync');
  await fs.mkdir(outDir, { recursive: true });
  await fs.writeFile(path.join(outDir, 'confluence-payload.json'), JSON.stringify(confluencePages, null, 2), 'utf8');
  await fs.writeFile(path.join(outDir, 'notion-payload.json'), JSON.stringify(notionPages, null, 2), 'utf8');

  return {
    pagesCount: mdFiles.length,
    outputs: ['.docos/sync/confluence-payload.json', '.docos/sync/notion-payload.json'],
    confluencePages,
    notionPages,
  };
}

/**
 * Push generated Confluence pages to a Confluence Cloud/Server REST endpoint.
 */
export async function pushToConfluence({ rootDir, baseUrl, spaceKey, email, apiToken }) {
  const { confluencePages } = await buildPortalSyncPayloads(rootDir);
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/wiki/rest/api/content`;
  const auth = Buffer.from(`${email}:${apiToken}`).toString('base64');
  const results = [];

  for (const page of confluencePages) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Basic ${auth}`,
      },
      body: JSON.stringify({
        type: 'page',
        title: page.title,
        space: { key: spaceKey },
        body: { storage: { value: page.storageHtml, representation: 'storage' } },
      }),
    });
    results.push({ title: page.title, status: res.status, ok: res.ok });
  }
  return { target: 'confluence', pushed: results.filter((r) => r.ok).length, results };
}

/**
 * Push generated Notion pages to the Notion API.
 */
export async function pushToNotion({ rootDir, parentPageId, apiToken, apiBase = 'https://api.notion.com' }) {
  const { notionPages } = await buildPortalSyncPayloads(rootDir);
  const endpoint = `${apiBase.replace(/\/+$/, '')}/v1/pages`;
  const results = [];

  for (const page of notionPages) {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiToken}`,
        'Notion-Version': '2022-06-28',
      },
      body: JSON.stringify({
        parent: { page_id: parentPageId },
        properties: { title: { title: [{ text: { content: page.title } }] } },
        children: page.children,
      }),
    });
    results.push({ title: page.title, status: res.status, ok: res.ok });
  }
  return { target: 'notion', pushed: results.filter((r) => r.ok).length, results };
}
