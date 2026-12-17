import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scoreMarkdownDoc } from '../scripts/score-docs.mjs';
import { GUIDE_CATALOG, buildDeterministicHardwareSafetyMdx, buildDeterministicArchitectureRfcMdx, buildRoutedSectionsForScan } from '../src/engine/generator.mjs';
import { evaluateEditorialRubric, auditEmbeddedAssets, auditDocumentHygiene } from '../src/shared/editorial-rubric.mjs';
import { BLOCK_DOC_PACKS, buildBlockPackMdx } from '../src/shared/block-doc-packs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const FIXTURES_DIR = path.join(__dirname, 'fixtures', 'docs-scoring');

test('Editorial Scoring Rubric: passing, wordy, and missing-sections fixtures', () => {
  // 1. Passing fixture >= 90 (PASS)
  const passPath = path.join(FIXTURES_DIR, '01-overview.passing.mdx');
  const passScore = scoreMarkdownDoc(passPath, fs.readFileSync(passPath, 'utf8'));
  assert.ok(passScore.totalScore >= 90, `Expected passing fixture >= 90, got ${passScore.totalScore}`);
  assert.equal(passScore.status, 'PASS');
  assert.deepEqual(passScore.missingSections, []);

  // 2. Wordy & passive fixture deducts style + readability points
  const wordyPath = path.join(FIXTURES_DIR, '02-api-reference.wordy.mdx');
  const wordyScore = scoreMarkdownDoc(wordyPath, fs.readFileSync(wordyPath, 'utf8'));
  assert.ok(wordyScore.styleScore < 35, `Expected styleScore < 35, got ${wordyScore.styleScore}`);
  assert.ok(wordyScore.readabilityScore < 30, `Expected readabilityScore < 30, got ${wordyScore.readabilityScore}`);
  assert.ok(wordyScore.avgSentenceLen > 22, `Expected avgSentenceLen > 22, got ${wordyScore.avgSentenceLen}`);

  // 3. Missing-sections fixture flags Prerequisites & Rollback and fails CLI threshold
  const missPath = path.join(FIXTURES_DIR, '04-installation-guide.missing-sections.mdx');
  const missScore = scoreMarkdownDoc(missPath, fs.readFileSync(missPath, 'utf8'));
  assert.ok(missScore.sectionScore < 25, `Expected sectionScore < 25, got ${missScore.sectionScore}`);
  assert.ok(missScore.missingSections.includes('Prerequisites'));
  assert.ok(missScore.missingSections.includes('Rollback'));

  // 4. CLI exits non-zero when fixtures directory includes below-threshold doc (--min-score 75)
  const jsonOut = path.join(FIXTURES_DIR, '.tmp-report.json');
  const mdOut = path.join(FIXTURES_DIR, '.tmp-summary.md');
  try {
    const cli = spawnSync(
      process.execPath,
      ['scripts/score-docs.mjs', FIXTURES_DIR, '--min-score', '75', '--json', jsonOut, '--markdown', mdOut],
      { cwd: ROOT, encoding: 'utf8' }
    );
    assert.equal(cli.status, 1, 'Expected non-zero exit code when a fixture is below min-score');
    assert.ok(fs.existsSync(jsonOut));
    assert.ok(fs.existsSync(mdOut));
  } finally {
    fs.rmSync(jsonOut, { force: true });
    fs.rmSync(mdOut, { force: true });
  }
});

test('GUIDE_CATALOG & Studio Scorecard Parity: all 14 guides and preset rules align', () => {
  assert.equal(GUIDE_CATALOG.length, 14, 'GUIDE_CATALOG must define all 14 guides');

  const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
  for (const entry of GUIDE_CATALOG) {
    assert.ok(
      appJs.includes(`id: '${entry.id}'`),
      `public/app.js DK_DEFAULT_CATALOG must include guide id "${entry.id}"`
    );
    for (const req of entry.requiredSections) {
      assert.ok(
        appJs.includes(`'${req}'`),
        `public/app.js DK_DEFAULT_CATALOG must include required section "${req}" for ${entry.id}`
      );
    }

    // Complete MDX passes with 0 missing sections
    const headings = entry.requiredSections
      .map((s) => `## ${s}\n\nDocKernel checks ${s.toLowerCase()} rules for this workspace. Run the CLI command to verify your setup.`)
      .join('\n\n');
    const completeMdx = `---\ntitle: "${entry.title}"\nguideId: "${entry.id}"\nversion: "v2.5.0"\nlastUpdated: "2026-12-16"\n---\n\n# ${entry.title}\n\n${headings}\n`;
    const passRes = scoreMarkdownDoc(entry.fileName, completeMdx);
    const sharedRes = evaluateEditorialRubric(entry.fileName, completeMdx);
    assert.deepEqual(passRes.totalScore, sharedRes.totalScore, `Expected CLI & shared rubric totalScore parity for ${entry.fileName}`);
    assert.deepEqual(passRes.missingSections, sharedRes.missingSections, `Expected CLI & shared rubric missingSections parity for ${entry.fileName}`);
    assert.deepEqual(passRes.missingSections, [], `Expected 0 missing sections for ${entry.fileName}`);
    assert.ok(passRes.totalScore >= 90, `Expected >= 90 for ${entry.fileName}, got ${passRes.totalScore}`);

    // Minimal MDX flags every required section
    const emptyMdx = `---\ntitle: "${entry.title}"\nguideId: "${entry.id}"\nversion: "v2.5.0"\nlastUpdated: "2026-12-16"\n---\n\n# Empty Draft\n\nShort summary.\n`;
    const missRes = scoreMarkdownDoc(entry.fileName, emptyMdx);
    assert.deepEqual(missRes.missingSections, entry.requiredSections, `Expected all required sections flagged for ${entry.fileName}`);
  }

  const hwSop = GUIDE_CATALOG.find((g) => g.id === 'hardware-safety');
  assert.ok(hwSop?.presets.includes('manufacturing-iot'));
  assert.ok(hwSop?.presets.includes('regulated-sop'));
  assert.equal(hwSop?.fileName, 'docs/13-hardware-safety-sop.mdx');

  // Verify unique numeric prefixes across all 13 guides (no 11- collision)
  const prefixes = GUIDE_CATALOG.map((g) => path.basename(g.fileName).match(/^(\d+)-/)?.[1]);
  assert.equal(new Set(prefixes).size, GUIDE_CATALOG.length, 'Every guide must have a unique numeric prefix');

  // Backwards-compatible alias lookup for legacy 11-hardware-safety-sop.mdx
  const legacyHwRes = scoreMarkdownDoc('docs/11-hardware-safety-sop.mdx', '# Empty\n\nShort text.\n');
  assert.equal(legacyHwRes.guideId, 'hardware-safety');

  // Genre-calibrated readability thresholds: tech-spec (maxFkGrade 12.5) vs user-guide (maxFkGrade 10.5)
  const denseProse = Array.from({ length: 12 }, () => 'Authenticate requests with scoped tokens and validate payload parameters for each service.').join(' ');
  const apiSpecRes = scoreMarkdownDoc(
    'docs/02-api-reference.mdx',
    `---\ntitle: "API"\nguideId: "api-reference"\nversion: "v2.5.0"\nlastUpdated: "2026-12-16"\n---\n\n## Authentication\n## Endpoint\n## Error Code\n## Rate Limit\n\n${denseProse}\n`
  );
  const userGuideRes = scoreMarkdownDoc(
    'docs/08-product-user-guide.mdx',
    `---\ntitle: "User Guide"\nguideId: "product-guide"\nversion: "v2.5.0"\nlastUpdated: "2026-12-16"\n---\n\n## Getting Started\n## Capabilities\n## Workflows\n## Limits\n\n${denseProse}\n`
  );
  assert.ok(apiSpecRes.fkGrade > 10.5 && apiSpecRes.fkGrade <= 14.5);
  assert.ok(apiSpecRes.readabilityScore >= userGuideRes.readabilityScore, 'tech-spec should tolerate higher FK grade than user-guide');

  // Generated 13-hardware-safety-sop.mdx scores 100/100 out of the box
  const hwGeneratedMdx = buildDeterministicHardwareSafetyMdx({
    projectName: 'iot-gateway',
    hardwareSignals: {
      isHardwareRepo: true,
      firmwareFiles: ['platformio.ini', 'firmware/pins.h'],
      pinouts: [{ name: 'RELAY_PIN', value: 'GPIO12', source: 'firmware/pins.h' }],
      protocols: ['MQTT', 'RS485'],
      voltageSpecs: ['24VDC'],
    },
  }, 'manufacturing-iot');
  const hwScore = evaluateEditorialRubric('docs/13-hardware-safety-sop.mdx', hwGeneratedMdx, { preset: 'manufacturing-iot' });
  assert.equal(hwScore.totalScore, 100, `Expected 13-hardware-safety-sop.mdx to score 100, got ${hwScore.totalScore} (missing: ${hwScore.missingSections.join(', ')})`);

  // Routed multimodal sections preserve 100/100 rubric score on 12-architecture-rfc.mdx
  const routed = buildRoutedSectionsForScan({
    diagrams: [{ format: 'excalidraw', path: 'topology.excalidraw', nodes: [{ id: 'a', label: 'Client' }, { id: 'b', label: 'API' }], edges: [{ from: 'Client', to: 'API', label: 'HTTPS' }] }],
  });
  const rfcWithDiagram = buildDeterministicArchitectureRfcMdx({ projectName: 'mm-app', routes: [{ method: 'GET', path: '/health' }], tables: ['users'] }, 'all-purpose') + routed.diagramBlock;
  const rfcScore = evaluateEditorialRubric('docs/12-architecture-rfc.mdx', rfcWithDiagram);
  assert.equal(rfcScore.totalScore, 100, `Expected routed 12-architecture-rfc.mdx to score 100, got ${rfcScore.totalScore}`);

  // Embedded asset audit enforces non-empty alt text, valid paths, and no localhost URLs
  const badAssets = auditEmbeddedAssets(
    '![](docs/assets/missing.png)\n![Local](http://localhost:3000/img.png)\n',
    { existingAssets: ['docs/assets/ok.png'] }
  );
  assert.equal(badAssets.passed, false);
  assert.deepEqual(badAssets.missingAlt, ['docs/assets/missing.png']);
  assert.deepEqual(badAssets.leakedUrls, ['http://localhost:3000/img.png']);
  assert.deepEqual(badAssets.invalidPaths, ['docs/assets/missing.png']);

  const goodAssets = auditEmbeddedAssets('![Architecture topology](docs/assets/ok.png)', { existingAssets: ['docs/assets/ok.png'] });
  assert.equal(goodAssets.passed, true);
});

test('Shared isomorphic modules match byte-for-byte (CRLF-normalized) between src/shared and public/shared', () => {
  const norm = (s) => String(s).replace(/\r\n/g, '\n');
  for (const file of ['editorial-rubric.mjs', 'block-doc-packs.mjs']) {
    const src = norm(fs.readFileSync(path.join(process.cwd(), 'src/shared', file), 'utf8'));
    const pub = norm(fs.readFileSync(path.join(process.cwd(), 'public/shared', file), 'utf8'));
    assert.equal(src, pub, `Expected src/shared/${file} and public/shared/${file} to match`);
  }
});

test('All 36 BLOCK_DOC_PACKS score 100/100 and auditDocumentHygiene detects formatting/grammar/fence/USER_CONTENT defects', () => {
  let totalPacks = 0;
  for (const [docBlock, packs] of Object.entries(BLOCK_DOC_PACKS)) {
    for (const pack of packs) {
      totalPacks += 1;
      const draft = buildBlockPackMdx({ docBlock, packId: pack.id, industry: pack.industry, clientName: 'Acme Corp' });
      const score = evaluateEditorialRubric(`${draft.guideId}.mdx`, draft.mdx);
      assert.equal(
        score.totalScore,
        100,
        `Expected 100/100 for ${docBlock}/${pack.id}, got ${score.totalScore} (missing: ${score.missingSections.join(', ')})`
      );
      const hygiene = auditDocumentHygiene(draft.mdx);
      assert.equal(hygiene.passed, true, `Expected clean hygiene for ${docBlock}/${pack.id}: ${JSON.stringify(hygiene.warnings)}`);
    }
  }
  assert.equal(totalPacks, 36);
  for (const vertical of ['legal-compliance', 'fintech-payments', 'industrial-iot']) {
    assert.equal(BLOCK_DOC_PACKS[vertical]?.length, 4, `Expected 4 vertical packs for ${vertical}`);
  }

  const defective = [
    '# Heading',
    '<!-- USER_CONTENT_START -->',
    'This prose has  double spaces, TODO, and &amp; plus http://insecure.example.com/docs.',
    '| Col1 | Col2 |',
    '| :--- | :--- |',
    '| OnlyOneCell |',
    '```js',
    'const unclosed = true;',
  ].join('\n');
  const bad = auditDocumentHygiene(defective);
  assert.equal(bad.passed, false);
  const rules = new Set(bad.warnings.map((w) => w.rule));
  for (const expected of [
    'unclosed-code-fence',
    'unclosed-user-content',
    'table-column-mismatch',
    'double-spaces',
    'stray-html-entity',
    'placeholder-token',
    'insecure-http-link',
  ]) {
    assert.ok(rules.has(expected), `Expected hygiene rule "${expected}" to trigger`);
  }

  const localDev = auditDocumentHygiene('Verify locally via http://127.0.0.1:4890/api/health and http://localhost:3000.');
  assert.equal(localDev.passed, true);

  // Sync mode with scanSignals injects code/URL signals while keeping 100/100 score
  const synced = buildBlockPackMdx({
    docBlock: 'software',
    packId: 'api-sla-runbook',
    mode: 'sync',
    industry: 'saas-api',
    clientName: 'Acme Corp',
    productUrl: 'https://acme.example.com',
    scanSignals: {
      routes: [{ method: 'POST', path: '/v1/webhooks/dispatch' }],
      tables: ['webhooks', 'audit_logs'],
      piiFields: ['email'],
      outboundDomains: ['api.resend.com'],
    },
  });
  assert.match(synced.mdx, /Synced Code & Telemetry Summary/);
  assert.match(synced.mdx, /POST \/v1\/webhooks\/dispatch/);
  assert.equal(evaluateEditorialRubric(`${synced.guideId}.mdx`, synced.mdx).totalScore, 100);
});

test('autoFormatAndFixDoc fixes spelling, duplicate words, HTML entities, and adds Cover + TOC + References', async () => {
  const { autoFormatAndFixDoc, auditDocumentHygiene } = await import('../src/shared/editorial-rubric.mjs');
  const dirty = [
    '---',
    'title: "QA Guide"',
    'guideId: "overview"',
    'version: "v2.5.0"',
    'lastUpdated: "2026-12-16"',
    '---',
    '',
    '# QA Guide',
    '',
    '## Overview',
    '',
    'Use teh and the the recieve enviroment &amp; a endpoint with [broken]() link.',
  ].join('\n');

  const bad = auditDocumentHygiene(dirty);
  const badRules = new Set(bad.warnings.map((w) => w.rule));
  assert.ok(badRules.has('spelling-typo'));
  assert.ok(badRules.has('repeated-word'));
  assert.ok(badRules.has('empty-link'));

  const fixed = autoFormatAndFixDoc(dirty.replace('[broken]()', '[Portal](https://techwrittech.com/portal)'), {
    docBlock: 'software',
    clientName: 'Acme Corp',
    liveUrl: 'https://techwrittech.com/portal',
  });
  assert.match(fixed, /Use the and the receive environment & an endpoint/);
  assert.match(fixed, /## Table of Contents/);
  assert.match(fixed, /- \[Overview\]\(#overview\)/);
  assert.match(fixed, /## Revision History/);
  assert.match(fixed, /## Compliance & Sign-Off Appendix/);
  assert.match(fixed, /## Reference Links & Resources/);
  assert.equal(auditDocumentHygiene(fixed).passed, true);
});

test('Blocks 1-4 support Document Plan Only (no code sync) and polite missing-input guidance', () => {
  const plan = '1. System Overview: Core modules and roles\n2. Setup & Onboarding: Account and config steps\n3. Governance & Policies: Security and audit rules';
  for (const docBlock of ['software', 'hardware', 'catalog-policies', 'custom']) {
    const out = buildBlockPackMdx({
      docBlock,
      mode: 'plan',
      clientName: 'Nova Labs',
      customTitle: `Nova Labs ${docBlock} Custom Plan`,
      documentPlan: plan,
    });
    assert.equal(out.ok, true);
    assert.equal(out.needsInput, false);
    assert.match(out.mdx, /## System Overview/);
    assert.match(out.mdx, /<!-- USER_CONTENT_START -->/);
    assert.match(out.mdx, /## Verification Checkpoints/);
  }

  const missingPlan = buildBlockPackMdx({ docBlock: 'hardware', mode: 'plan', documentPlan: '' });
  assert.equal(missingPlan.needsInput, true);
  assert.match(missingPlan.politePrompt, /Please share/i);
  assert.ok(missingPlan.suggestedOptions.length >= 2);

  const missingSync = buildBlockPackMdx({ docBlock: 'catalog-policies', mode: 'sync', productUrl: '' });
  assert.equal(missingSync.needsInput, true);
  assert.match(missingSync.politePrompt, /Product \/ Storefront URL/i);

  const batchOut = buildBlockPackMdx({
    docBlock: 'software',
    mode: 'plan',
    clientName: 'Nova Labs',
    documentPlan: '01-overview + 02-api + 03-ops + 04-install + 05-troubleshooting + 06-privacy + 07-security + 08-user-guide + 09-quickstart + 10-changelog + 11-style + 12-architecture + 13-hardware + 14-terms',
  });
  assert.equal(batchOut.batchGuides.length, 14);
  for (const g of batchOut.batchGuides) {
    const sc = evaluateEditorialRubric(g.fileName, g.mdx);
    assert.equal(sc.totalScore, 100, `Expected 100/100 for batch ${g.guideId}, got ${sc.totalScore} (missing: ${sc.missingSections.join(', ')})`);
    assert.equal(auditDocumentHygiene(g.mdx).passed, true);
  }
});

test('12 vertical packs support scratch, upload, sync modes and escape pipe characters in clientName', () => {
  const verticals = ['legal-compliance', 'fintech-payments', 'industrial-iot'];
  const sampleSignals = {
    routes: [{ method: 'POST', path: '/v1/rules/evaluate' }],
    tables: ['audit_ledger'],
    piiFields: ['email'],
    outboundDomains: ['api.stripe.com'],
    cadAssets: [{ path: 'boards/controller.kicad_pcb' }],
  };
  let count = 0;
  for (const vertical of verticals) {
    for (const pack of BLOCK_DOC_PACKS[vertical]) {
      count += 1;
      const scratchOut = buildBlockPackMdx({
        docBlock: vertical,
        packId: pack.id,
        mode: 'scratch',
        industry: pack.industry,
        clientName: 'Acme Legal | Payments',
      });
      assert.match(scratchOut.mdx, /Acme Legal \\\| Payments/);
      assert.equal(evaluateEditorialRubric(`${scratchOut.guideId}.mdx`, scratchOut.mdx).totalScore, 100);
      assert.equal(auditDocumentHygiene(scratchOut.mdx).passed, true);

      const syncOut = buildBlockPackMdx({
        docBlock: vertical,
        packId: pack.id,
        mode: 'sync',
        industry: pack.industry,
        clientName: 'Acme Legal | Payments',
        productUrl: 'https://acme.example',
        scanSignals: sampleSignals,
      });
      assert.match(syncOut.mdx, /## Synced Code & Telemetry Summary/);
      assert.equal(auditDocumentHygiene(syncOut.mdx).passed, true);

      const uploadOut = buildBlockPackMdx({
        docBlock: vertical,
        packId: pack.id,
        mode: 'upload',
        industry: pack.industry,
        clientName: 'Acme Legal | Payments',
        uploadedContent: 'Custom uploaded policy clause for Acme Legal.',
      });
      assert.match(uploadOut.mdx, /<!-- USER_CONTENT_START -->/);
      assert.match(uploadOut.mdx, /Custom uploaded policy clause for Acme Legal\./);
      assert.match(uploadOut.mdx, /<!-- USER_CONTENT_END -->/);
      assert.equal(auditDocumentHygiene(uploadOut.mdx).passed, true);
    }
  }
  assert.equal(count, 12);
});

test('Every pack within each doc block produces a collision-free serial fileName', () => {
  for (const [docBlock, packs] of Object.entries(BLOCK_DOC_PACKS)) {
    const names = packs.map((p) => buildBlockPackMdx({ docBlock, packId: p.id, industry: p.industry }).fileName);
    const unique = new Set(names);
    assert.equal(unique.size, packs.length, `Expected unique fileNames in ${docBlock}, got: ${names.join(', ')}`);
    for (const n of names) {
      assert.match(n, /^\d{2}-[a-z0-9-]+\.mdx$/);
    }
  }
});
