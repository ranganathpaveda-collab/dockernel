import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { exportAllFormats } from '../src/engine/exporter.mjs';
import { submitClientFeedback, stageClientFeedback } from '../src/engine/enterprise-suite.mjs';
import {
  CANONICAL_ROLES,
  normalizeRole,
  evaluateWorkspaceRbac,
} from '../cloudflare/routes/rbac.mjs';

test('Portal Version Switcher embeds docs/releases/<version>/ snapshots into export-portal.html', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dk-portal-ver-'));
  try {
    await fs.mkdir(path.join(tmpDir, 'docs', 'releases', 'v1.0.0'), { recursive: true });
    await fs.mkdir(path.join(tmpDir, '.docos'), { recursive: true });

    await fs.writeFile(
      path.join(tmpDir, '.docos', 'releases.json'),
      JSON.stringify({ currentVersion: 'v2.0.0', releases: [{ version: 'v2.0.0' }, { version: 'v1.0.0' }] }),
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpDir, 'docs', '01-overview.mdx'),
      '# Overview v2.0.0\n\nLatest release overview.\n',
      'utf8'
    );
    await fs.writeFile(
      path.join(tmpDir, 'docs', 'releases', 'v1.0.0', '01-overview.mdx'),
      '# Overview v1.0.0\n\nArchived v1.0.0 snapshot.\n',
      'utf8'
    );

    await exportAllFormats(tmpDir);
    const html = await fs.readFile(path.join(tmpDir, 'docs', 'export-portal.html'), 'utf8');

    assert.match(html, /id="portalVersionSelect"/);
    assert.match(html, /switchPortalVersion/);
    assert.match(html, /id="dk-version-data"/);
    assert.match(html, /v2\.0\.0 \(Latest\)/);
    assert.match(html, /v1\.0\.0/);
    assert.match(html, /Archived v1\.0\.0 snapshot\./);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Scale-tier RBAC normalizes all 7 canonical roles and enforces endpoint permissions', () => {
  assert.equal(CANONICAL_ROLES.length, 7);
  assert.equal(normalizeRole('Lead'), 'Technical Lead');
  assert.equal(normalizeRole('writer'), 'Technical Writer');
  assert.equal(normalizeRole('po'), 'Product Owner');
  assert.equal(normalizeRole('manager'), 'Manager');
  assert.equal(normalizeRole('Admin'), 'Admin');

  const scaleState = {
    plan: 'scale',
    enforceRbac: true,
    rbac: {
      roles: {
        'lead@acme.com': 'Technical Lead',
        'writer@acme.com': 'Technical Writer',
        'reviewer@acme.com': 'Reviewer',
        'client@acme.com': 'Client',
      },
    },
  };

  // Unauthenticated caller rejected when enforceRbac is active
  const anonRelease = evaluateWorkspaceRbac({
    pathname: '/api/workspace/release',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/release', { method: 'POST' }),
    state: scaleState,
  });
  assert.equal(anonRelease.allowed, false);
  assert.equal(anonRelease.status, 403);
  assert.equal(anonRelease.code, 'RBAC_ROLE_REQUIRED');

  // Client blocked from release, file mutation, and invite
  for (const pathname of ['/api/workspace/release', '/api/workspace/file', '/api/workspace/invite', '/api/workspace/state']) {
    const res = evaluateWorkspaceRbac({
      pathname,
      method: 'POST',
      request: new Request(`https://techwrittech.com${pathname}`, {
        method: 'POST',
        headers: { 'x-dockernel-email': 'client@acme.com' },
      }),
      state: scaleState,
    });
    assert.equal(res.allowed, false, `Expected Client blocked on ${pathname}`);
    assert.equal(res.status, 403);
    assert.equal(res.code, 'FORBIDDEN_ROLE');
  }

  // Client allowed on feedback & deliverable accept
  const clientFeedback = evaluateWorkspaceRbac({
    pathname: '/api/workspace/feedback',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/feedback', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'client@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(clientFeedback.allowed, true);

  // Technical Writer allowed on file mutation, blocked on invite/release
  const writerFile = evaluateWorkspaceRbac({
    pathname: '/api/workspace/file',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/file', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'writer@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(writerFile.allowed, true);

  const writerInvite = evaluateWorkspaceRbac({
    pathname: '/api/workspace/invite',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/invite', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'writer@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(writerInvite.allowed, false);
  assert.equal(writerInvite.status, 403);

  // Reviewer allowed on review, blocked on release
  const reviewerApprove = evaluateWorkspaceRbac({
    pathname: '/api/workspace/review',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/review', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'reviewer@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(reviewerApprove.allowed, true);

  const reviewerRelease = evaluateWorkspaceRbac({
    pathname: '/api/workspace/release',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/release', {
      method: 'POST',
      headers: { 'x-dockernel-email': 'reviewer@acme.com' },
    }),
    state: scaleState,
  });
  assert.equal(reviewerRelease.allowed, false);

  // Admin allowed via explicit role header
  const adminInvite = evaluateWorkspaceRbac({
    pathname: '/api/workspace/invite',
    method: 'POST',
    request: new Request('https://techwrittech.com/api/workspace/invite', {
      method: 'POST',
      headers: { 'x-dockernel-role': 'Admin' },
    }),
    state: scaleState,
  });
  assert.equal(adminInvite.allowed, true);
});

test('Client highlight feedback and Reviewer/Writer closed-loop stage transitions', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dockernel-feedback-loop-'));
  try {
    const created = await submitClientFeedback({
      rootDir: tmpDir,
      relPath: 'docs/02-api-reference.mdx',
      section: 'Rate Limits',
      selectedText: '100 requests per minute',
      suggestedText: '120 requests per minute for Pro tier',
      type: 'change_request',
      senderRole: 'Client',
      comment: 'Please update rate limit to match Pro tier.',
    });
    assert.equal(created.ok, true);
    assert.equal(created.item.selectedText, '100 requests per minute');
    assert.equal(created.item.stage, 'open');

    const rejected = await stageClientFeedback({
      rootDir: tmpDir,
      id: created.item.id,
      stage: 'reject',
      role: 'Reviewer',
      comment: 'Needs code verification before approving.',
    });
    assert.equal(rejected.ok, true);
    assert.equal(rejected.item.stage, 'rejected');
    assert.equal(rejected.item.rejectedBy, 'Reviewer');
    assert.equal(rejected.item.reviewerComments.length, 1);

    const fixed = await stageClientFeedback({
      rootDir: tmpDir,
      id: created.item.id,
      stage: 'fix',
      fixMethod: 'sync_code',
      role: 'Technical Writer',
      comment: 'Synced with live rate limiter config.',
    });
    assert.equal(fixed.ok, true);
    assert.equal(fixed.item.stage, 'fixed');
    assert.equal(fixed.item.fixMethod, 'sync_code');

    const verified = await stageClientFeedback({
      rootDir: tmpDir,
      id: created.item.id,
      stage: 'verify',
      role: 'Reviewer',
      comment: 'Verified against live code.',
    });
    assert.equal(verified.ok, true);
    assert.equal(verified.item.stage, 'verified');
    assert.equal(verified.item.verifiedBy, 'Reviewer');
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
