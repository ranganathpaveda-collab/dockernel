import fs from 'node:fs/promises';
import path from 'node:path';
import readline from 'node:readline';
import { scanWorkspace } from './scanner.mjs';
import { hybridSearchWorkspace } from './vector-rag.mjs';
import { recommendGuides } from './guide-advisor.mjs';
import { verifyEndpoint } from './runner.mjs';
import { getGitDriftReport } from './git-diff.mjs';

/**
 * Handle a single JSON-RPC 2.0 MCP request against a local DocKernel workspace.
 * @param {string} rootDir
 * @param {object} req
 */
export async function handleMcpRequest(rootDir, req) {
  const { id, method, params = {} } = req;
  const resolvedRoot = path.resolve(rootDir);

  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        serverInfo: { name: 'dockernel-mcp', version: '0.1.0' },
        capabilities: { tools: {}, resources: {} },
      },
    };
  }

  if (method === 'tools/list') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'search_docs',
            description: 'Hybrid BM25 + vector RAG search across local code, SOPs, and verified docs.',
            inputSchema: {
              type: 'object',
              properties: { query: { type: 'string' }, limit: { type: 'number' } },
              required: ['query'],
            },
          },
          {
            name: 'get_doc',
            description: 'Read a local documentation file from /docs by relative path.',
            inputSchema: {
              type: 'object',
              properties: { relPath: { type: 'string' } },
              required: ['relPath'],
            },
          },
          {
            name: 'recommend_guides',
            description: 'Analyze the product and recommend required documentation guides.',
            inputSchema: {
              type: 'object',
              properties: { preset: { type: 'string' } },
            },
          },
          {
            name: 'verify_endpoint',
            description: 'Execute a live HTTP check against a local or staging endpoint.',
            inputSchema: {
              type: 'object',
              properties: { url: { type: 'string' }, method: { type: 'string' } },
              required: ['url'],
            },
          },
          {
            name: 'git_drift',
            description: 'Check documentation drift against git status and SHA-256 hashes.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
    };
  }

  if (method === 'tools/call') {
    const toolName = params.name;
    const args = params.arguments || {};
    let payload;

    if (toolName === 'search_docs') {
      payload = await hybridSearchWorkspace(resolvedRoot, args.query || '', args.limit || 10);
    } else if (toolName === 'get_doc') {
      const target = path.resolve(resolvedRoot, args.relPath || '');
      if (!target.startsWith(resolvedRoot + path.sep)) throw new Error('Path traversal blocked');
      payload = { relPath: args.relPath, content: await fs.readFile(target, 'utf8') };
    } else if (toolName === 'recommend_guides') {
      const scan = await scanWorkspace(resolvedRoot);
      payload = await recommendGuides(scan, args.preset || 'all-purpose');
    } else if (toolName === 'verify_endpoint') {
      payload = await verifyEndpoint({ url: args.url, method: args.method, rootDir: resolvedRoot });
    } else if (toolName === 'git_drift') {
      payload = await getGitDriftReport(resolvedRoot);
    } else {
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } };
    }

    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }],
      },
    };
  }

  if (method === 'resources/list') {
    const scan = await scanWorkspace(resolvedRoot);
    return {
      jsonrpc: '2.0',
      id,
      result: {
        resources: scan.docFiles.map((f) => ({
          uri: `dockernel://${f}`,
          name: f,
          mimeType: 'text/markdown',
        })),
      },
    };
  }

  if (method === 'notifications/initialized') {
    return null;
  }

  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unsupported method: ${method}` } };
}

/**
 * Start the stdio MCP server loop for Cursor, Claude Code, Windsurf, or Antigravity.
 * @param {string} rootDir
 */
export function startMcpStdioServer(rootDir) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed);
      const res = await handleMcpRequest(rootDir, req);
      if (res) process.stdout.write(JSON.stringify(res) + '\n');
    } catch (err) {
      process.stdout.write(
        JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } }) + '\n'
      );
    }
  });
}
