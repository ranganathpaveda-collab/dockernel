import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GUIDE_CATALOG } from '../src/engine/generator.mjs';
import { evaluateEditorialRubric } from '../src/shared/editorial-rubric.mjs';

export function scoreMarkdownDoc(filePath, content, options = {}) {
  return evaluateEditorialRubric(filePath, content, {
    catalog: options.catalog || GUIDE_CATALOG,
    minScore: options.minScore,
    valeAlerts: options.valeAlerts,
    preset: options.preset,
  });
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
