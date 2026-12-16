import { getGitDriftReport } from './git-diff.mjs';
import { scanWorkspace } from './scanner.mjs';
import { patchDriftedDocs } from './generator.mjs';
import { lintDocumentation } from './compliance-linter.mjs';

/**
 * PR Diff-to-Doc Agent:
 * Inspects git changes & SHA-256 drift, surgically patches affected docs,
 * and runs compliance linting to produce a PR-ready summary.
 * @param {string} rootDir
 * @param {{ preset?: string }} [options]
 */
export async function runPrDiffToDocAgent(rootDir, options = {}) {
  const preset = options.preset || 'all-purpose';
  const drift = await getGitDriftReport(rootDir);
  const scan = await scanWorkspace(rootDir);

  let patchResult = { patchedCount: 0, updatedFiles: [] };
  if (drift.driftedFiles.length > 0) {
    patchResult = await patchDriftedDocs(scan, { preset });
  }

  const lint = await lintDocumentation(rootDir, preset);

  return {
    isGitRepo: drift.isGitRepo,
    changedFiles: drift.changedFiles,
    driftedCountBefore: drift.driftedFiles.length,
    patchedCount: patchResult.patchedCount,
    updatedFiles: patchResult.updatedFiles,
    lintPassed: lint.passed,
    lintScore: lint.score,
  };
}
