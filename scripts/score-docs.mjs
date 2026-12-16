import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED_SECTIONS = {
  '01-overview': ['Architecture Overview', 'System Requirements', 'Glossary'],
  '02-api-reference': ['Authentication', 'Endpoint', 'Error Code', 'Rate Limit'],
  '03-operations-guide': ['Standard Operating', 'Backup', 'Monitoring'],
  '04-installation-guide': ['Prerequisites', 'Install', 'Verification'],
  '05-troubleshooting': ['Error Code', 'Diagnostic', 'FAQ'],
  '06-privacy-data-policy': ['Data', 'Retention', 'Compliance'],
  '07-security-auth-compliance': ['Authentication', 'Access Control', 'Compliance'],
  '08-product-user-guide': ['Capabilities', 'Workflows', 'Limits'],
  '09-quickstart-sdk-examples': ['Token', 'Quickstart', 'Verification'],
  '10-changelog-migration': ['Release', 'Breaking Changes', 'Checklist'],
  '11-editorial-style-guide': ['Voice', 'Terminology', 'Formatting'],
  '12-architecture-rfc': ['Context', 'Decision', 'Alternatives', 'Rollback'],
  '11-hardware-safety-sop': ['PPE', 'Lockout', 'Calibration'],
};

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

export function scoreMarkdownDoc(filePath, content) {
  const base = path.basename(filePath, path.extname(filePath));
  const headings = [...content.matchAll(/^#{1,4}\s+(.+)$/gm)].map((m) => m[1].trim());
  const required = REQUIRED_SECTIONS[base] ?? ['Overview', 'Usage'];

  const matchedSections = required.filter((req) =>
    headings.some((h) => h.toLowerCase().includes(req.toLowerCase()))
  );
  const sectionScore = Math.round((matchedSections.length / required.length) * 25);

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

  return {
    file: filePath,
    sectionScore,
    missingSections: required.filter((r) => !matchedSections.includes(r)),
    readabilityScore,
    fkGrade: Number(fkGrade.toFixed(1)),
    avgSentenceLen: Number(avgSentenceLen.toFixed(1)),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const targetDir = process.argv[2] || 'docs';
  const files = fs.existsSync(targetDir)
    ? fs.readdirSync(targetDir).filter((f) => /\.(md|mdx)$/i.test(f))
    : [];
  const results = files.map((f) => {
    const full = path.join(targetDir, f);
    return scoreMarkdownDoc(full, fs.readFileSync(full, 'utf8'));
  });
  console.log(JSON.stringify(results, null, 2));
}
