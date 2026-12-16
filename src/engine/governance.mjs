import fs from 'node:fs/promises';
import path from 'node:path';
import { hashContent } from './scanner.mjs';

/**
 * Append an immutable governance event to `.docos/audit-log.jsonl`.
 * @param {string} rootDir
 * @param {object} event
 */
export async function appendAuditEvent(rootDir, event) {
  const resolvedRoot = path.resolve(rootDir);
  const docosDir = path.join(resolvedRoot, '.docos');
  await fs.mkdir(docosDir, { recursive: true });
  const record = {
    timestamp: new Date().toISOString(),
    ...event,
  };
  await fs.appendFile(path.join(docosDir, 'audit-log.jsonl'), JSON.stringify(record) + '\n', 'utf8');
  return record;
}

/**
 * Read all immutable audit events from `.docos/audit-log.jsonl`.
 * @param {string} rootDir
 */
export async function getAuditLog(rootDir) {
  const logPath = path.join(path.resolve(rootDir), '.docos', 'audit-log.jsonl');
  try {
    const raw = await fs.readFile(logPath, 'utf8');
    return raw
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } catch {
    return [];
  }
}

/**
 * Load review sign-offs from `.docos/reviews.json`.
 * @param {string} rootDir
 */
export async function loadReviews(rootDir) {
  const revPath = path.join(path.resolve(rootDir), '.docos', 'reviews.json');
  try {
    return JSON.parse(await fs.readFile(revPath, 'utf8'));
  } catch {
    return {};
  }
}

/**
 * Mark a documentation file as Reviewed by a user, storing its SHA-256 hash so any future edit
 * automatically invalidates the sign-off until re-reviewed.
 * @param {{ rootDir: string, relPath: string, reviewer: string, notes?: string }} opts
 */
export async function markDocReviewed(opts) {
  const resolvedRoot = path.resolve(opts.rootDir);
  const targetAbs = path.resolve(resolvedRoot, opts.relPath);
  if (!targetAbs.startsWith(resolvedRoot + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  const content = await fs.readFile(targetAbs, 'utf8');
  const docHash = hashContent(content);

  const reviews = await loadReviews(resolvedRoot);
  reviews[opts.relPath] = {
    status: 'reviewed',
    reviewer: opts.reviewer || 'Org Reviewer',
    notes: opts.notes || '',
    docHash,
    reviewedAt: new Date().toISOString(),
  };

  const docosDir = path.join(resolvedRoot, '.docos');
  await fs.mkdir(docosDir, { recursive: true });
  await fs.writeFile(path.join(docosDir, 'reviews.json'), JSON.stringify(reviews, null, 2), 'utf8');

  await appendAuditEvent(resolvedRoot, {
    action: 'DOC_REVIEWED',
    relPath: opts.relPath,
    actor: opts.reviewer || 'Org Reviewer',
    docHash,
  });

  return reviews[opts.relPath];
}

/**
 * Check review status for all markdown files in `/docs`.
 * @param {string} rootDir
 */
export async function getDocsReviewStatus(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const docsDir = path.join(resolvedRoot, 'docs');
  const reviews = await loadReviews(resolvedRoot);

  let entries = [];
  try {
    entries = await fs.readdir(docsDir, { withFileTypes: true });
  } catch {
    return { allReviewed: false, files: [] };
  }

  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(md|mdx)$/i.test(entry.name)) continue;
    const relPath = `docs/${entry.name}`;
    const content = await fs.readFile(path.join(docsDir, entry.name), 'utf8');
    const currentHash = hashContent(content);
    const rec = reviews[relPath];
    const isReviewed = Boolean(rec && rec.status === 'reviewed' && rec.docHash === currentHash);
    files.push({
      relPath,
      status: isReviewed ? 'reviewed' : 'needs-review',
      reviewer: rec?.reviewer || null,
      reviewedAt: rec?.reviewedAt || null,
    });
  }

  return {
    allReviewed: files.length > 0 && files.every((f) => f.status === 'reviewed'),
    files,
  };
}
