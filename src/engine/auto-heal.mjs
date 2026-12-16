import { scanWorkspace } from './scanner.mjs';
import { verifyEndpoint } from './runner.mjs';

/**
 * Auto-Heal Verification Loop:
 * When an endpoint check fails (e.g. 404 after a route rename), inspects the local workspace's
 * current discovered routes, finds the closest matching active endpoint, and re-verifies it.
 * @param {{ rootDir: string, baseUrl: string, failedPath: string, method?: string }} opts
 */
export async function autoHealEndpoint(opts) {
  const scan = await scanWorkspace(opts.rootDir);
  const method = (opts.method || 'GET').toUpperCase();
  const base = opts.baseUrl.replace(/\/+$/, '');

  // 1. Try the original path first
  const initial = await verifyEndpoint({
    url: `${base}${opts.failedPath.startsWith('/') ? opts.failedPath : '/' + opts.failedPath}`,
    method,
    rootDir: opts.rootDir,
  });
  if (initial.ok) {
    return { healed: false, alreadyHealthy: true, result: initial };
  }

  // 2. Find candidate route with matching method or similar segment
  const targetTokens = opts.failedPath.toLowerCase().split('/').filter(Boolean);
  const candidates = (scan.routes || [])
    .filter((r) => r.method === method)
    .map((r) => {
      const rTokens = r.path.toLowerCase().split('/').filter(Boolean);
      const overlap = rTokens.filter((t) => targetTokens.includes(t)).length;
      return { route: r, score: overlap };
    })
    .sort((a, b) => b.score - a.score);

  for (const cand of candidates.slice(0, 3)) {
    const attempt = await verifyEndpoint({
      url: `${base}${cand.route.path.startsWith('/') ? cand.route.path : '/' + cand.route.path}`,
      method,
      rootDir: opts.rootDir,
    });
    if (attempt.ok) {
      return {
        healed: true,
        originalPath: opts.failedPath,
        healedPath: cand.route.path,
        result: attempt,
      };
    }
  }

  return { healed: false, alreadyHealthy: false, result: initial };
}
