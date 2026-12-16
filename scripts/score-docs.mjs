import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_CATALOG } from '../src/engine/generator.mjs';

const CATALOG_BY_SLUG = Object.fromEntries(
  GUIDE_CATALOG.map((g) => [path.basename(g.fileName, path.extname(g.fileName)), g])
);

const REQUIRED_FRONTMATTER_KEYS = ['title', 'guideId', 'version', 'lastUpdated'];

function stripCodeAndFrontmatter(raw) {
  return raw
    .replace(/^---[\s\S]*?---\s*/m, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`]+`/g, ' ');
}

function countSyllables(word) {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  const matches = trimmed.match(/[aeiouy]{1,2}/g);
  return matches ? Math.max(1, matches.length) : 1;
}

function computeStyleAndCompliance(content, valeAlerts = null) {
  let styleScore = 35;
  let valeSummary = { errors: 0, warnings: 0, suggestions: 0 };

  if (Array.isArray(valeAlerts) && valeAlerts.length > 0) {
    for (const a of valeAlerts) {
      const sev = String(a.Severity || '').toLowerCase();
      if (sev === 'error') {
        valeSummary.errors++;
        styleScore -= 10;
      } else if (sev === 'warning') {
        valeSummary.warnings++;
        styleScore -= 3;
      } else {
        valeSummary.suggestions++;
        styleScore -= 1;
      }
    }
  } else {
    const proseOnly = stripCodeAndFrontmatter(content);
    const placeholders = proseOnly.match(/\b(?:TODO|FIXME|TBD)\b|coming soon|lorem ipsum|\{\{[^}]+\}\}/gi) || [];
    const passives = proseOnly.match(/\b(?:is|are|was|were|be|been)\s+(?:automatically\s+)?(?:generated|preserved|configured|stored|enforced|updated|created|validated|deployed)\b|\bcan be found\b/gi) || [];
    const wordy = proseOnly.match(/\b(?:in order to|due to the fact that|at this point in time|prior to|in the event that)\b/gi) || [];
    valeSummary = { errors: placeholders.length, warnings: passives.length, suggestions: wordy.length };
    styleScore -= placeholders.length * 10 + passives.length * 2 + wordy.length * 1;
  }

  styleScore = Math.max(0, styleScore);
  const hasFrontmatter = /^---\s*\n[\s\S]*?\ntitle:/m.test(content);
  const complianceScore = valeSummary.errors === 0 && hasFrontmatter ? 10 : valeSummary.errors === 0 ? 5 : 0;

  return { styleScore, complianceScore, valeSummary };
}

export function scoreMarkdownDoc(filePath, content, options = {}) {
  const rawBase = path.basename(filePath, path.extname(filePath));
  const normalizedSlug = rawBase.replace(/\.(passing|wordy|missing-sections)$/i, '');
  const catalogEntry = CATALOG_BY_SLUG[rawBase] || CATALOG_BY_SLUG[normalizedSlug] || null;
  const required = (catalogEntry && catalogEntry.requiredSections) || ['Overview', 'Usage'];

  const headings = [...content.matchAll(/^#{1,4}\s+(.+)$/gm)].map((m) => m[1].trim());
  const matchedSections = required.filter((req) =>
    headings.some((h) => h.toLowerCase().includes(req.toLowerCase()))
  );

  const fmMatch = content.match(/^---\s*\n([\s\S]*?)\n---/m);
  const fmBlock = fmMatch ? fmMatch[1] : '';
  const matchedFm = REQUIRED_FRONTMATTER_KEYS.filter((k) => new RegExp(`^${k}:`, 'm').test(fmBlock));
  const sectionPts = Math.round((matchedSections.length / required.length) * 20);
  const fmPts = Math.round((matchedFm.length / REQUIRED_FRONTMATTER_KEYS.length) * 5);
  const sectionScore = sectionPts + fmPts;

  const prose = stripCodeAndFrontmatter(content)
    .replace(/^#+\s+.*$/gm, ' ')
    .replace(/[*_>#-]/g, ' ')
    .trim();

  const sentences = prose.split(/[.!?]+/).map((s) => s.trim()).filter(Boolean);
  const words = prose.split(/\s+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  const syllables = words.reduce((acc, w) => acc + countSyllables(w), 0);

  const avgSentenceLen = sentences.length ? words.length / sentences.length : 0;
  const fkGrade =
    sentences.length && words.length
      ? 0.39 * (words.length / sentences.length) + 11.8 * (syllables / words.length) - 15.59
      : 0;

  let readabilityScore = 30;
  if (avgSentenceLen > 22) readabilityScore -= 8;
  else if (avgSentenceLen > 18) readabilityScore -= 4;
  if (fkGrade > 13 || fkGrade < 6) readabilityScore -= 10;
  else if (fkGrade > 11) readabilityScore -= 4;
  readabilityScore = Math.max(0, readabilityScore);

  const { styleScore, complianceScore, valeSummary } = computeStyleAndCompliance(content, options.valeAlerts);
  const totalScore = Math.min(100, styleScore + readabilityScore + sectionScore + complianceScore);
  const minScore = options.minScore ?? 75;
  const status = totalScore >= 90 ? 'PASS' : totalScore >= minScore ? 'WARN' : 'FAIL';

  return {
    file: filePath,
    guideId: catalogEntry?.id || normalizedSlug,
    title: catalogEntry?.title || normalizedSlug,
    sectionScore,
    missingSections: required.filter((r) => !matchedSections.includes(r)),
    missingFrontmatter: REQUIRED_FRONTMATTER_KEYS.filter((k) => !matchedFm.includes(k)),
    readabilityScore,
    styleScore,
    complianceScore,
    totalScore,
    status,
    valeSummary,
    fkGrade: Number(fkGrade.toFixed(1)),
    avgSentenceLen: Number(avgSentenceLen.toFixed(1)),
  };
}

export function formatMarkdownTable(results, minScore = 75) {
  const header = [
    '| Guide / File | Section (25) | FK Grade | Avg Sent Len | Readability (30) | Total (100) | Missing Sections | Status |',
    '| :--- | :---: | :---: | :---: | :---: | :---: | :--- | :---: |',
  ];
  const rows = results.map((r) => {
    const missing = r.missingSections.length ? r.missingSections.join(', ') : 'None';
    return `| \`${r.file.replace(/\\/g, '/')}\` | ${r.sectionScore}/25 | ${r.fkGrade} | ${r.avgSentenceLen} | ${r.readabilityScore}/30 | **${r.totalScore}** | ${missing} | **${r.status}** |`;
  });
  const failing = results.filter((r) => r.totalScore < minScore).length;
  return `### DocKernel Editorial & Section Quality Report (Min Threshold: ${minScore}/100)\n\n${header.concat(rows).join('\n')}\n\n**Summary:** ${results.length} file(s) scored · ${failing} below threshold (${minScore}).\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : null;
  };
  const valueFlags = new Set(['--min-score', '--vale-json', '--json', '--markdown', '--out']);
  const targets = args.filter((a, idx) => !a.startsWith('--') && !valueFlags.has(args[idx - 1]));
  if (targets.length === 0) targets.push('docs');
  const minScore = Number(getArg('--min-score') ?? process.env.DOCS_MIN_SCORE ?? 75);
  const valeJsonPath = getArg('--vale-json');
  const jsonOutPath = getArg('--json') || getArg('--out') || 'docs-score-report.json';
  const mdOutPath = getArg('--markdown') || 'docs-score-summary.md';

  let valeMap = {};
  if (valeJsonPath && fs.existsSync(valeJsonPath)) {
    try {
      valeMap = JSON.parse(fs.readFileSync(valeJsonPath, 'utf8')) || {};
    } catch {}
  }

  const filesToScore = [];
  for (const t of targets) {
    if (!fs.existsSync(t)) continue;
    const st = fs.statSync(t);
    if (st.isDirectory()) {
      for (const f of fs.readdirSync(t).filter((name) => /\.(md|mdx)$/i.test(name)).sort()) {
        filesToScore.push(path.join(t, f));
      }
    } else if (st.isFile() && /\.(md|mdx)$/i.test(t)) {
      filesToScore.push(t);
    }
  }

  const results = filesToScore.map((full) => {
    const norm = full.replace(/\\/g, '/');
    const base = path.basename(full);
    const valeAlerts = valeMap[norm] || valeMap[full] || valeMap[base] || null;
    return scoreMarkdownDoc(full, fs.readFileSync(full, 'utf8'), { minScore, valeAlerts });
  });

  const markdownSummary = formatMarkdownTable(results, minScore);
  const report = { minScore, generatedAt: new Date().toISOString(), results, markdownSummary };
  fs.writeFileSync(jsonOutPath, JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(mdOutPath, markdownSummary, 'utf8');
  console.log(markdownSummary);

  if (results.some((r) => r.totalScore < minScore)) {
    process.exitCode = 1;
  }
}
