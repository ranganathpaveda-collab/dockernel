import { performance } from 'node:perf_hooks';
import { loadDocosIndex, saveDocosIndex } from './scanner.mjs';
import { redactSensitiveData } from './redactor.mjs';

/**
 * Live Product Runner: executes a real HTTP request against a local or staging endpoint
 * and returns a verified proof object + insertable MDX snippet.
 * @param {{ url: string, method?: string, headers?: Record<string, string>, body?: string, rootDir?: string }} opts
 */
export async function verifyEndpoint(opts) {
  const method = (opts.method || 'GET').toUpperCase();
  const url = opts.url;
  const started = performance.now();

  let status = 0;
  let ok = false;
  let responseBody = '';
  let contentType = '';
  let errorMessage = null;

  try {
    const fetchOpts = {
      method,
      headers: opts.headers || {},
    };
    if (opts.body && method !== 'GET' && method !== 'HEAD') {
      fetchOpts.body = opts.body;
      if (!fetchOpts.headers['Content-Type']) {
        fetchOpts.headers['Content-Type'] = 'application/json';
      }
    }

    const res = await fetch(url, fetchOpts);
    status = res.status;
    ok = res.ok;
    contentType = res.headers.get('content-type') || '';
    const rawText = await res.text();

    if (contentType.includes('application/json')) {
      try {
        responseBody = JSON.stringify(JSON.parse(rawText), null, 2);
      } catch {
        responseBody = rawText;
      }
    } else {
      responseBody = rawText;
    }

    if (responseBody.length > 2000) {
      responseBody = responseBody.slice(0, 2000) + '\n... (truncated)';
    }
    const redaction = redactSensitiveData(responseBody);
    responseBody = redaction.redacted;
  } catch (err) {
    errorMessage = err.message;
  }

  const latencyMs = Math.round(performance.now() - started);
  const verifiedAt = new Date().toISOString();

  const mdxProofBlock = ok
    ? `> **[VERIFIED LIVE]** \`${method} ${url}\` -> **HTTP ${status}** (${latencyMs}ms) at ${verifiedAt}

\`\`\`json
${responseBody || '{}'}
\`\`\``
    : `> **[VERIFICATION FAILED]** \`${method} ${url}\` -> ${errorMessage || `HTTP ${status}`} (${latencyMs}ms) at ${verifiedAt}`;

  if (opts.rootDir) {
    const index = await loadDocosIndex(opts.rootDir);
    index.verifications = index.verifications || {};
    index.verifications[`${method} ${url}`] = {
      ok,
      status,
      latencyMs,
      verifiedAt,
      error: errorMessage,
    };
    await saveDocosIndex(opts.rootDir, index);
  }

  return {
    ok,
    method,
    url,
    status,
    latencyMs,
    contentType,
    responseBody,
    error: errorMessage,
    verifiedAt,
    mdxProofBlock,
  };
}
