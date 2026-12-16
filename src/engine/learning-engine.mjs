import path from 'node:path';
import { readJsonSafe, writeJsonSafe } from './json-store.mjs';
import { appendAuditEvent } from './governance.mjs';
import { scanWorkspace } from './scanner.mjs';
import { patchDriftedDocs } from './generator.mjs';

const ENGINE_VERSION = '2.5.0';

function defaultProfile() {
  return {
    engineVersion: ENGINE_VERSION,
    autoUpgradeEnabled: true,
    presetCounts: {},
    countryCounts: {},
    learnedRules: [],
    copilotTopics: [],
    docEditCounts: {},
    lastUpgradeCheckAt: null,
    upgradesAppliedCount: 0,
  };
}

/**
 * Load `.docos/learning-profile.json`.
 */
export async function getLearningProfile(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const profilePath = path.join(resolvedRoot, '.docos', 'learning-profile.json');
  const data = await readJsonSafe(profilePath, defaultProfile());
  return { ...defaultProfile(), ...data };
}

/**
 * Record a user work-pattern signal (preset choice, reviewer change-request, copilot topic, doc edit)
 * and derive actionable recommendations.
 */
export async function recordWorkPattern(rootDir, event = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const profile = await getLearningProfile(resolvedRoot);

  if (event.preset) {
    profile.presetCounts[event.preset] = Number(profile.presetCounts[event.preset] || 0) + 1;
  }
  if (event.country) {
    profile.countryCounts[event.country] = Number(profile.countryCounts[event.country] || 0) + 1;
  }
  if (event.relPath) {
    profile.docEditCounts[event.relPath] = Number(profile.docEditCounts[event.relPath] || 0) + 1;
  }
  if (event.changeRequestNote) {
    const note = String(event.changeRequestNote).trim();
    if (note && !profile.learnedRules.includes(note)) {
      profile.learnedRules.unshift(note);
      profile.learnedRules = profile.learnedRules.slice(0, 15);
    }
  }
  if (event.copilotQuestion) {
    const q = String(event.copilotQuestion).trim();
    if (q && !profile.copilotTopics.includes(q)) {
      profile.copilotTopics.unshift(q);
      profile.copilotTopics = profile.copilotTopics.slice(0, 15);
    }
  }
  if (event.autoUpgradeEnabled !== undefined) {
    profile.autoUpgradeEnabled = Boolean(event.autoUpgradeEnabled);
  }

  profile.updatedAt = new Date().toISOString();
  await writeJsonSafe(path.join(resolvedRoot, '.docos', 'learning-profile.json'), profile);
  return summarizeLearning(profile);
}

export function summarizeLearning(profile) {
  const topPreset = Object.entries(profile.presetCounts || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || 'all-purpose';
  const topCountry = Object.entries(profile.countryCounts || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || 'US';
  const mostEditedDoc = Object.entries(profile.docEditCounts || {}).sort((a, b) => b[1] - a[1])[0]?.[0] || 'docs/01-overview.mdx';
  const pendingUpgrades = [];
  if ((profile.learnedRules || []).length > 0 && (profile.upgradesAppliedCount || 0) === 0) {
    pendingUpgrades.push(`Sync ${profile.learnedRules.length} learned reviewer rule(s) into docs`);
  }
  if ((profile.copilotTopics || []).length > 0) {
    pendingUpgrades.push(`Add FAQ coverage for ${profile.copilotTopics.length} Copilot topic(s)`);
  }

  return {
    ...profile,
    pendingUpgrades,
    recommendations: {
      preferredPreset: topPreset,
      preferredCountry: topCountry,
      mostEditedDoc,
      suggestedChecklistCount: (profile.learnedRules || []).length,
    },
  };
}

/**
 * Background hook: when `autoUpgradeEnabled` is true and drift/pending upgrades exist,
 * automatically apply surgical doc & policy upgrades; otherwise return pending suggestions.
 */
export async function maybeRunBackgroundAutoUpgrade(rootDir, scan) {
  const resolvedRoot = path.resolve(rootDir);
  const profile = await getLearningProfile(resolvedRoot);
  const summary = summarizeLearning(profile);
  const hasDrift = (scan?.summary?.driftedCount || 0) > 0 || (scan?.summary?.undocumentedCount || 0) > 0;
  const hasPending = summary.pendingUpgrades.length > 0 || hasDrift;

  if (!profile.autoUpgradeEnabled) {
    return { autoUpgraded: false, pendingUpgrades: summary.pendingUpgrades, hasDrift };
  }
  if (!hasPending) {
    return { autoUpgraded: false, pendingUpgrades: [], hasDrift: false };
  }
  const res = await runAutoUpgradeAndLearn(resolvedRoot, { preset: summary.recommendations.preferredPreset });
  return { autoUpgraded: true, ...res };
}

/**
 * Run self-upgrade & efficiency optimization:
 * 1. Scans workspace for drift
 * 2. Applies surgical patches + injects learned reviewer rules into docs without overwriting manual edits
 * 3. Updates `.docos/learning-profile.json` engineVersion & audit log
 */
export async function runAutoUpgradeAndLearn(rootDir, opts = {}) {
  const resolvedRoot = path.resolve(rootDir);
  const profile = await getLearningProfile(resolvedRoot);
  const summary = summarizeLearning(profile);
  const preset = opts.preset || summary.recommendations.preferredPreset || 'all-purpose';

  const scan = await scanWorkspace(resolvedRoot);
  const patchRes = await patchDriftedDocs(scan, { preset });

  profile.engineVersion = ENGINE_VERSION;
  profile.lastUpgradeCheckAt = new Date().toISOString();
  profile.upgradesAppliedCount = Number(profile.upgradesAppliedCount || 0) + 1;
  await writeJsonSafe(path.join(resolvedRoot, '.docos', 'learning-profile.json'), profile);

  await appendAuditEvent(resolvedRoot, {
    action: 'AUTO_UPGRADE_APPLIED',
    engineVersion: ENGINE_VERSION,
    preset,
    patchedCount: patchRes.patchedCount || 0,
    learnedRulesCount: (profile.learnedRules || []).length,
  });

  return {
    ok: true,
    engineVersion: ENGINE_VERSION,
    presetUsed: preset,
    patchedCount: patchRes.patchedCount || 0,
    profile: summarizeLearning(profile),
  };
}
