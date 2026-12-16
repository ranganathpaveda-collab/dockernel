import fs from 'node:fs/promises';
import path from 'node:path';

export const DEFAULT_POLICY = {
  orgName: 'My Organization',
  tone: 'developer-first',
  forbiddenTerms: ['TODO', 'TBD', 'FIXME'],
  requiredDisclaimer: '',
  productRules: [],
  requireReviewBeforeRelease: false,
  clientAccessCode: '',
  deliverySchedule: 'manual',
  deliveryWebhookUrl: '',
};

/**
 * Load organization policy & product rules from `.docos/policy.json`.
 * @param {string} rootDir
 */
export async function loadOrgPolicy(rootDir) {
  const policyPath = path.join(path.resolve(rootDir), '.docos', 'policy.json');
  try {
    const raw = await fs.readFile(policyPath, 'utf8');
    return { ...DEFAULT_POLICY, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_POLICY };
  }
}

/**
 * Save organization policy & product rules to `.docos/policy.json`.
 * @param {string} rootDir
 * @param {Partial<typeof DEFAULT_POLICY>} patch
 */
export async function saveOrgPolicy(rootDir, patch) {
  const resolvedRoot = path.resolve(rootDir);
  const current = await loadOrgPolicy(resolvedRoot);
  const next = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  const docosDir = path.join(resolvedRoot, '.docos');
  await fs.mkdir(docosDir, { recursive: true });
  await fs.writeFile(path.join(docosDir, 'policy.json'), JSON.stringify(next, null, 2), 'utf8');
  return next;
}
