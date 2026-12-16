#!/usr/bin/env node
/**
 * Posts or updates a single sticky PR comment with DocKernel's editorial & Vale quality report.
 * Safely exits 0 on non-PR events, forked PRs without write token, or missing report files.
 */

import fs from 'node:fs';

const MARKER = '<!-- dockernel-docs-quality-report -->';

async function main() {
  const token = process.env.GITHUB_TOKEN || '';
  const eventPath = process.env.GITHUB_EVENT_PATH || '';
  const repo = process.env.GITHUB_REPOSITORY || '';
  const reportPath = process.argv[2] || 'docs-score-report.json';

  if (!token || !eventPath || !repo || !fs.existsSync(eventPath)) {
    console.log('Skipping PR comment (missing GITHUB_TOKEN or pull_request event context).');
    return;
  }

  const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'));
  const prNumber = event.pull_request?.number;
  if (!prNumber) {
    console.log('Not a pull_request event; skipping PR comment.');
    return;
  }

  if (!fs.existsSync(reportPath)) {
    console.log(`Report file ${reportPath} not found; skipping PR comment.`);
    return;
  }

  const report = JSON.parse(fs.readFileSync(reportPath, 'utf8'));
  const results = report.results || [];
  const totalVale = results.reduce(
    (acc, r) => ({
      errors: acc.errors + (r.valeSummary?.errors || 0),
      warnings: acc.warnings + (r.valeSummary?.warnings || 0),
      suggestions: acc.suggestions + (r.valeSummary?.suggestions || 0),
    }),
    { errors: 0, warnings: 0, suggestions: 0 }
  );

  const body = `${MARKER}\n${report.markdownSummary || ''}\n**Vale / Style Summary:** ${totalVale.errors} error(s) · ${totalVale.warnings} warning(s) · ${totalVale.suggestions} suggestion(s)\n\n_Updated at ${new Date().toISOString()}_`;

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
    'User-Agent': 'dockernel-docs-quality',
  };

  try {
    const listUrl = `https://api.github.com/repos/${repo}/issues/${prNumber}/comments?per_page=100`;
    const listRes = await fetch(listUrl, { headers });
    if (!listRes.ok) {
      console.log(`Unable to list PR comments (HTTP ${listRes.status}); skipping gracefully.`);
      return;
    }
    const comments = await listRes.json();
    const existing = Array.isArray(comments) ? comments.find((c) => String(c.body || '').includes(MARKER)) : null;

    if (existing) {
      const patchRes = await fetch(`https://api.github.com/repos/${repo}/issues/comments/${existing.id}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ body }),
      });
      console.log(`Updated sticky PR comment #${existing.id} -> HTTP ${patchRes.status}`);
    } else {
      const postRes = await fetch(`https://api.github.com/repos/${repo}/issues/${prNumber}/comments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ body }),
      });
      console.log(`Created sticky PR comment -> HTTP ${postRes.status}`);
    }
  } catch (err) {
    console.log(`PR comment skipped safely: ${err.message}`);
  }
}

main();
