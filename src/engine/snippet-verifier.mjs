import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Swimm-style code-coupled verification:
 * Checks that file paths referenced in `docs/*.mdx` (via `dockernel:ref` or backticked `src/...` paths)
 * actually exist in the local workspace, catching broken doc references before release.
 * @param {string} rootDir
 */
export async function verifyCodeReferences(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  const brokenRefs = [];
  let checkedRefs = 0;

  let entries = [];
  try {
    entries = await fs.readdir(docsDir, { withFileTypes: true });
  } catch {
    return { passed: true, checkedRefs: 0, brokenRefs: [] };
  }

  const refRe = /<!--\s*dockernel:ref\s+path="([^"]+)"\s*-->|`((?:src|app|lib|server|shared)\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)`/g;

  for (const entry of entries) {
    if (!entry.isFile() || !/\.(md|mdx)$/i.test(entry.name)) continue;
    const content = await fs.readFile(path.join(docsDir, entry.name), 'utf8');
    let match;
    while ((match = refRe.exec(content)) !== null) {
      const targetRel = match[1] || match[2];
      checkedRefs++;
      const targetAbs = path.resolve(resolvedRoot, targetRel);
      try {
        await fs.access(targetAbs);
      } catch {
        brokenRefs.push({ doc: `docs/${entry.name}`, missingPath: targetRel });
      }
    }
  }

  return {
    passed: brokenRefs.length === 0,
    checkedRefs,
    brokenRefs,
  };
}
