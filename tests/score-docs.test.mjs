import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { scoreMarkdownDoc } from '../scripts/score-docs.mjs';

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
