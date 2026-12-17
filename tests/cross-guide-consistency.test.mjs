import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { auditCrossGuideConsistency } from '../src/engine/cross-guide-consistency.mjs';
import { deliverClientRelease } from '../src/engine/delivery.mjs';
import { buildBlockPackMdx } from '../src/shared/block-doc-packs.mjs';

test('Consistent 01-14 guides pass cross-guide consistency with 0 mismatches', () => {
  const batch = buildBlockPackMdx({
    docBlock: 'software',
    mode: 'plan',
    clientName: 'Acme Corp',
    documentPlan: '01-overview + 02-api + 03-ops + 04-install + 05-troubleshooting + 06-privacy + 07-security + 08-user-guide + 09-quickstart + 10-changelog + 11-style + 12-architecture + 13-hardware + 14-terms',
  });
  const map = Object.fromEntries(batch.batchGuides.map((g) => [g.fileName, g.mdx]));
  const report = auditCrossGuideConsistency(map);
  assert.equal(report.passed, true);
  assert.equal(report.gatePassed, true);
  assert.equal(report.errorCount, 0);
  assert.equal(report.issues.length, 0);
});

test('Detects version-mismatch, retention-window-mismatch, sla-claim-mismatch, and live-proof-mismatch', () => {
  const docs = {
    'docs/02-api-reference.mdx': '---\nversion: "v2.4.1"\n---\n## Rate Limit\nWorkspaces enforce 120 requests per minute.\n> [VERIFIED LIVE] GET /api/health returned 200.\n',
    'docs/03-operations-guide.mdx': '---\nversion: "v2.3.0"\n---\n## Backup\nAudit log retention is 30 days.\n## Monitoring\nTarget availability is 99.95% monthly uptime.\n',
    'docs/06-privacy-data-policy.mdx': '---\nversion: "v2.4.1"\n---\n## Retention\nAudit log retention is 90 days.\n',
    'docs/07-security-auth-compliance.mdx': '---\nversion: "v2.4.1"\n---\n## Compliance\nTarget availability is 99.9% monthly uptime.\nRate limit is 60 requests per minute.\nStatus: draft only.\n',
  };

  const report = auditCrossGuideConsistency(docs);
  assert.equal(report.passed, false);
  assert.equal(report.gatePassed, false);
  const codes = new Set(report.issues.map((i) => i.code));
  assert.ok(codes.has('version-mismatch'));
  assert.ok(codes.has('retention-window-mismatch'));
  assert.ok(codes.has('sla-claim-mismatch'));
  assert.ok(codes.has('live-proof-mismatch'));

  const verIssue = report.issues.find((i) => i.code === 'version-mismatch');
  assert.ok(verIssue.guides.includes('docs/03-operations-guide.mdx'));

  const failedProof = auditCrossGuideConsistency(docs, { verifiedLive: false });
  const proofIssue = failedProof.issues.find((i) => i.code === 'live-proof-mismatch');
  assert.equal(proofIssue.severity, 'error');
});

test('Ignores USER_CONTENT and fenced code examples to avoid false positives, and enforces strict gate in deliverClientRelease', async () => {
  const cleanWithBlocks = {
    'docs/01-overview.mdx': '---\nversion: "v2.5.0"\n---\n<!-- USER_CONTENT_START -->\nLegacy note: old SLA was 95% and retention 7 days.\n<!-- USER_CONTENT_END -->\n```md\nversion: "v1.0.0"\n```\n',
    'docs/07-security-auth-compliance.mdx': '---\nversion: "v2.5.0"\n---\n## Compliance\nTarget availability is 99.9% monthly uptime.\n',
  };
  const cleanRes = auditCrossGuideConsistency(cleanWithBlocks);
  assert.equal(cleanRes.passed, true);

  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-consistency-'));
  try {
    const relDir = path.join(tmpRoot, 'docs', 'client-release', 'v2.5.0');
    await fs.mkdir(relDir, { recursive: true });
    await fs.writeFile(path.join(relDir, '01-overview.mdx'), '---\nversion: "v2.5.0"\n---\n## Overview\nOK\n', 'utf8');
    await fs.writeFile(path.join(relDir, '07-security.mdx'), '---\nversion: "v2.4.0"\n---\n## Compliance\nOK\n', 'utf8');

    const blocked = await deliverClientRelease({ rootDir: tmpRoot, version: 'v2.5.0', strictConsistency: true });
    assert.equal(blocked.blocked, true);
    assert.equal(blocked.gatePassed, false);
    assert.equal(blocked.code, 'CONSISTENCY_GATE_FAILED');

    const overridden = await deliverClientRelease({
      rootDir: tmpRoot,
      version: 'v2.5.0',
      strictConsistency: true,
      overrideConsistency: true,
      actorRole: 'Admin',
    });
    assert.equal(overridden.blocked, undefined);
    assert.equal(overridden.gatePassed, true);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
