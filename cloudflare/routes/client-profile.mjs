/**
 * Per-Client Product Profile & Integrations Hub helpers.
 * Shared across Cloudflare Worker (DOCKERNEL_KV) and local Studio server.
 */

export const VALID_PRODUCT_TYPES = ['software', 'hardware', 'hybrid'];
export const VALID_PLATFORMS = [
  'web-api',
  'cloud-saas',
  'mobile-sdk',
  'embedded-mcu',
  'edge-iot',
  'desktop-cli',
];

export function normalizeProductType(raw) {
  const val = String(raw || '').trim().toLowerCase();
  return VALID_PRODUCT_TYPES.includes(val) ? val : 'software';
}

export function getDefaultPresetForProductType(productType) {
  const pt = normalizeProductType(productType);
  if (pt === 'hardware' || pt === 'hybrid') return 'manufacturing-iot';
  return 'saas-api';
}

export function getDefaultClientProfile(wsSlug = 'default', overrides = {}) {
  const productType = normalizeProductType(overrides.productType || 'software');
  const defaultPlatforms = productType === 'hardware'
    ? ['embedded-mcu', 'edge-iot']
    : productType === 'hybrid'
      ? ['edge-iot', 'web-api']
      : ['web-api', 'cloud-saas'];
  const platforms = Array.isArray(overrides.platforms) && overrides.platforms.length
    ? overrides.platforms.filter((p) => VALID_PLATFORMS.includes(p))
    : defaultPlatforms;

  return {
    wsSlug,
    clientId: overrides.clientId || wsSlug,
    orgId: overrides.orgId || 'default-org',
    productType,
    platforms: platforms.length ? platforms : defaultPlatforms,
    primaryPlatform: overrides.primaryPlatform || platforms[0] || defaultPlatforms[0],
    preset: overrides.preset || getDefaultPresetForProductType(productType),
    complianceFrameworks: Array.isArray(overrides.complianceFrameworks)
      ? overrides.complianceFrameworks
      : ['SOC 2', 'GDPR'],
    integrations: {
      source: {
        githubRepo: overrides.integrations?.source?.githubRepo || '',
        gitlabRepo: overrides.integrations?.source?.gitlabRepo || '',
        prDriftEnabled: overrides.integrations?.source?.prDriftEnabled !== false,
      },
      trackers: {
        jiraBaseUrl: overrides.integrations?.trackers?.jiraBaseUrl || '',
        jiraEmail: overrides.integrations?.trackers?.jiraEmail || '',
        jiraProjectKey: overrides.integrations?.trackers?.jiraProjectKey || '',
        linearTeamId: overrides.integrations?.trackers?.linearTeamId || '',
        githubIssuesRepo: overrides.integrations?.trackers?.githubIssuesRepo || '',
      },
      designCad: {
        figmaFileKey: overrides.integrations?.designCad?.figmaFileKey || '',
        diagramPath: overrides.integrations?.designCad?.diagramPath || 'docs/diagrams',
        cadBomPath: overrides.integrations?.designCad?.cadBomPath || (productType === 'software' ? '' : 'hardware/bom.csv'),
      },
      runtime: {
        apiBaseUrl: overrides.integrations?.runtime?.apiBaseUrl || '',
        uiCrawlerUrl: overrides.integrations?.runtime?.uiCrawlerUrl || '',
        deviceCliCmd: overrides.integrations?.runtime?.deviceCliCmd || (productType === 'software' ? 'npm test' : 'dockernel verify --device'),
      },
    },
    updatedAt: overrides.updatedAt || new Date().toISOString(),
  };
}

export function sanitizeClientProfileForResponse(profile, secrets = {}) {
  const safe = getDefaultClientProfile(profile?.wsSlug || 'default', profile || {});
  return {
    ...safe,
    secretsStatus: {
      hasJiraToken: Boolean(secrets?.jira?.apiToken || secrets?.jiraApiToken),
      hasLinearKey: Boolean(secrets?.linear?.apiKey || secrets?.linearApiKey),
      hasGithubToken: Boolean(secrets?.github?.token || secrets?.githubToken),
      hasFigmaToken: Boolean(secrets?.figmaToken),
    },
  };
}

export function mergeClientProfileUpdate(existingProfile, existingSecrets = {}, body = {}) {
  const wsSlug = String(body.wsSlug || existingProfile?.wsSlug || 'default').trim() || 'default';
  const productType = body.productType
    ? normalizeProductType(body.productType)
    : normalizeProductType(existingProfile?.productType || 'software');

  const rawPlatforms = Array.isArray(body.platforms)
    ? body.platforms.filter((p) => VALID_PLATFORMS.includes(p))
    : existingProfile?.platforms;

  const base = getDefaultClientProfile(wsSlug, {
    ...(existingProfile || {}),
    ...body,
    productType,
    platforms: rawPlatforms,
  });

  const nextInt = body.integrations && typeof body.integrations === 'object' ? body.integrations : {};
  base.integrations = {
    source: { ...base.integrations.source, ...(nextInt.source || {}) },
    trackers: { ...base.integrations.trackers, ...(nextInt.trackers || {}) },
    designCad: { ...base.integrations.designCad, ...(nextInt.designCad || {}) },
    runtime: { ...base.integrations.runtime, ...(nextInt.runtime || {}) },
  };
  base.updatedAt = new Date().toISOString();

  // Extract any secrets into separate KV object; never store raw secrets in profile
  const nextSecrets = {
    ...(existingSecrets || {}),
    jira: {
      ...(existingSecrets?.jira || {}),
      baseUrl: base.integrations.trackers.jiraBaseUrl || existingSecrets?.jira?.baseUrl || '',
      email: base.integrations.trackers.jiraEmail || existingSecrets?.jira?.email || '',
      projectKey: base.integrations.trackers.jiraProjectKey || existingSecrets?.jira?.projectKey || '',
      ...(nextInt.trackers?.jiraApiToken ? { apiToken: String(nextInt.trackers.jiraApiToken).trim() } : {}),
    },
    linear: {
      ...(existingSecrets?.linear || {}),
      teamId: base.integrations.trackers.linearTeamId || existingSecrets?.linear?.teamId || '',
      ...(nextInt.trackers?.linearApiKey ? { apiKey: String(nextInt.trackers.linearApiKey).trim() } : {}),
    },
    github: {
      ...(existingSecrets?.github || {}),
      repo: base.integrations.trackers.githubIssuesRepo || base.integrations.source.githubRepo || existingSecrets?.github?.repo || '',
      ...(nextInt.source?.githubToken ? { token: String(nextInt.source.githubToken).trim() } : {}),
    },
    ...(nextInt.designCad?.figmaToken ? { figmaToken: String(nextInt.designCad.figmaToken).trim() } : {}),
  };

  // Strip secret properties from trackers/source/designCad in case caller sent them inline
  delete base.integrations.trackers.jiraApiToken;
  delete base.integrations.trackers.linearApiKey;
  delete base.integrations.source.githubToken;
  delete base.integrations.designCad.figmaToken;

  return { nextProfile: base, nextSecrets };
}
