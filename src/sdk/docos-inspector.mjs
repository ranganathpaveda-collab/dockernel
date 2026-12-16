/**
 * Technical Documentation OS — Lightweight Product Inspector SDK
 * Mount this middleware in dev/staging on any Node HTTP or Express app
 * to expose `/__docos/manifest` for live product discovery.
 */
export function createDocosInspector(options = {}) {
  const manifest = {
    sdk: 'technical-documentation-os-inspector',
    version: '0.1.0',
    appName: options.appName || 'Local App',
    appVersion: options.version || '0.0.0',
    environment: options.environment || process.env.NODE_ENV || 'development',
    roles: options.roles || ['admin', 'user'],
    routes: options.routes || [],
    exposedAt: new Date().toISOString(),
  };

  return function docosInspectorMiddleware(req, res, next) {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath === '/__docos/manifest' && req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ...manifest, exposedAt: new Date().toISOString() }, null, 2));
      return true;
    }
    if (typeof next === 'function') {
      next();
    }
    return false;
  };
}

/**
 * Probe a running app's `/__docos/manifest` endpoint from Technical Documentation OS.
 * @param {string} baseUrl
 */
export async function probeInspector(baseUrl) {
  const normalized = baseUrl.replace(/\/+$/, '');
  const target = `${normalized}/__docos/manifest`;
  const res = await fetch(target);
  if (!res.ok) {
    throw new Error(`Inspector probe failed (${res.status}) at ${target}`);
  }
  return res.json();
}
