import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Tokenize text into lowercase alphanumeric terms for local BM25/TF-IDF search.
 * @param {string} text
 * @returns {string[]}
 */
export function tokenize(text) {
  return (text || '')
    .toLowerCase()
    .split(/[^a-z0-9_]+/)
    .filter((t) => t.length >= 2);
}

/**
 * Build and persist a local search index in `.docos/search-index.json`.
 * @param {string} rootDir
 * @param {Array<{ path: string, type: string, title: string, content: string }>} documents
 */
export async function buildSearchIndex(rootDir, documents) {
  const indexEntries = documents.map((doc) => {
    const tokens = tokenize(`${doc.path} ${doc.title} ${doc.content}`);
    const freq = {};
    for (const t of tokens) {
      freq[t] = (freq[t] || 0) + 1;
    }
    return {
      path: doc.path,
      type: doc.type,
      title: doc.title,
      length: tokens.length,
      snippet: doc.content.slice(0, 240).replace(/\s+/g, ' ').trim(),
      freq,
    };
  });

  const docosDir = path.join(rootDir, '.docos');
  await fs.mkdir(docosDir, { recursive: true });
  await fs.writeFile(
    path.join(docosDir, 'search-index.json'),
    JSON.stringify({ version: 1, updatedAt: new Date().toISOString(), entries: indexEntries }, null, 2),
    'utf8'
  );
  return indexEntries.length;
}

/**
 * Search the local `.docos/search-index.json` using TF-IDF-style scoring.
 * @param {string} rootDir
 * @param {string} query
 * @param {number} [limit]
 */
export async function searchWorkspace(rootDir, query, limit = 15) {
  const indexPath = path.join(path.resolve(rootDir), '.docos', 'search-index.json');
  let data;
  try {
    data = JSON.parse(await fs.readFile(indexPath, 'utf8'));
  } catch {
    return [];
  }

  const qTokens = tokenize(query);
  if (qTokens.length === 0) return [];

  const totalDocs = data.entries.length || 1;
  const scored = [];

  for (const entry of data.entries) {
    let score = 0;
    for (const qt of qTokens) {
      const tf = entry.freq?.[qt] || 0;
      if (tf > 0) {
        const df = data.entries.filter((e) => (e.freq?.[qt] || 0) > 0).length || 1;
        const idf = Math.log(1 + totalDocs / df);
        score += (tf / Math.max(1, Math.sqrt(entry.length))) * idf * 10;
      }
      if (entry.path.toLowerCase().includes(qt)) score += 3;
      if (entry.title.toLowerCase().includes(qt)) score += 4;
    }
    if (score > 0) {
      scored.push({
        path: entry.path,
        type: entry.type,
        title: entry.title,
        snippet: entry.snippet,
        score: Number(score.toFixed(2)),
      });
    }
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}
