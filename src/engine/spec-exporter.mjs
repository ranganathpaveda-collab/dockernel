/**
 * Phase 4: OpenAPI 3.1, JSON Schema 2020-12, Chunked RAG Retrieval Manifest (JSONL),
 * and Docusaurus / Mintlify / MkDocs Framework Export Builders.
 */

export function buildOpenApi31Spec(scan = {}) {
  const title = scan?.projectName || 'DocKernel API';
  const routes = Array.isArray(scan?.routes) ? scan.routes : [];
  const paths = {};

  for (const r of routes) {
    const rawPath = String(r?.path || '/api/health').trim();
    const oasPath = rawPath.replace(/:([a-zA-Z0-9_]+)/g, '{$1}');
    const method = String(r?.method || 'GET').toLowerCase();
    if (!paths[oasPath]) paths[oasPath] = {};
    paths[oasPath][method] = {
      summary: `${method.toUpperCase()} ${oasPath}`,
      operationId: `${method}_${oasPath.replace(/[^a-zA-Z0-9]/g, '_').replace(/^_+|_+$/g, '') || 'root'}`,
      responses: {
        200: {
          description: 'Successful JSON response',
          content: { 'application/json': { schema: { type: 'object' } } },
        },
      },
    };
  }

  return {
    openapi: '3.1.0',
    info: {
      title,
      version: '2.5.0',
      summary: `Auto-generated OpenAPI 3.1 specification for ${title}`,
    },
    paths,
  };
}

export function buildJsonSchemaBundle(scan = {}) {
  const tables = Array.isArray(scan?.tables) ? scan.tables : [];
  const defs = {};
  for (const t of tables) {
    const name = String(t || '').trim();
    if (!name) continue;
    defs[name] = {
      type: 'object',
      title: name,
      properties: { id: { type: 'string' } },
      additionalProperties: true,
    };
  }
  return {
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    title: `${scan?.projectName || 'Workspace'} Data Models`,
    $defs: defs,
  };
}

export function buildRetrievalChunksJsonl(docsMap = {}) {
  const chunks = [];
  for (const [relPath, mdx] of Object.entries(docsMap || {})) {
    const lines = String(mdx || '').split(/\r?\n/);
    let section = 'Overview';
    let buf = [];
    for (const line of lines) {
      if (line.startsWith('## ')) {
        if (buf.join('\n').trim()) {
          chunks.push({ id: `${relPath}#${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, relPath, section, text: buf.join('\n').trim() });
        }
        section = line.slice(3).trim();
        buf = [line];
      } else {
        buf.push(line);
      }
    }
    if (buf.join('\n').trim()) {
      chunks.push({ id: `${relPath}#${section.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, relPath, section, text: buf.join('\n').trim() });
    }
  }
  return chunks.map((c) => JSON.stringify(c)).join('\n');
}

export function buildFrameworkConfig(docsMap = {}, { target = 'docusaurus', projectName = 'DocKernel Docs' } = {}) {
  const keys = Object.keys(docsMap || {}).sort();
  const docIds = keys.map((k) => k.replace(/^docs\//, '').replace(/\.mdx?$/, ''));
  if (target === 'mintlify') {
    return {
      fileName: 'mint.json',
      content: JSON.stringify(
        {
          name: projectName,
          navigation: [{ group: 'Documentation', pages: docIds }],
        },
        null,
        2
      ),
    };
  }
  if (target === 'mkdocs') {
    return {
      fileName: 'mkdocs.yml',
      content: `site_name: ${projectName}\nnav:\n${keys.map((k) => `  - ${k.replace(/^docs\//, '')}`).join('\n')}\n`,
    };
  }
  return {
    fileName: 'docusaurus-sidebars.json',
    content: JSON.stringify({ docsSidebar: docIds }, null, 2),
  };
}
