import fs from 'node:fs/promises';
import path from 'node:path';
import { tokenize, searchWorkspace } from './search.mjs';

const VECTOR_DIMS = 128;

/**
 * Compute a deterministic 128-dim local semantic n-gram embedding (zero network calls).
 * @param {string} text
 * @returns {number[]}
 */
export function embedTextLocal(text) {
  const vec = new Float64Array(VECTOR_DIMS);
  const tokens = tokenize(text);

  for (const tok of tokens) {
    // Word + character trigram hashing for semantic/fuzzy similarity
    const parts = [tok];
    for (let i = 0; i <= tok.length - 3; i++) {
      parts.push(tok.slice(i, i + 3));
    }
    for (const p of parts) {
      let h = 2166136261;
      for (let i = 0; i < p.length; i++) {
        h ^= p.charCodeAt(i);
        h = Math.imul(h, 16777619);
      }
      const idx = Math.abs(h) % VECTOR_DIMS;
      const sign = (h & 1) === 0 ? 1 : -1;
      vec[idx] += sign;
    }
  }

  let norm = 0;
  for (let i = 0; i < VECTOR_DIMS; i++) norm += vec[i] * vec[i];
  norm = Math.sqrt(norm) || 1;
  return Array.from(vec, (v) => Number((v / norm).toFixed(4)));
}

function cosineSimilarity(a, b) {
  let dot = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    dot += a[i] * b[i];
  }
  return dot;
}

/**
 * Build and persist `.docos/vector-index.json` for fast monorepo RAG retrieval.
 * @param {string} rootDir
 * @param {Array<{ path: string, type: string, title: string, content: string }>} documents
 */
export async function buildVectorIndex(rootDir, documents) {
  const entries = documents.map((doc) => ({
    path: doc.path,
    type: doc.type,
    title: doc.title,
    snippet: doc.content.slice(0, 280).replace(/\s+/g, ' ').trim(),
    vector: embedTextLocal(`${doc.path} ${doc.title} ${doc.content.slice(0, 2500)}`),
  }));

  const docosDir = path.join(path.resolve(rootDir), '.docos');
  await fs.mkdir(docosDir, { recursive: true });
  await fs.writeFile(
    path.join(docosDir, 'vector-index.json'),
    JSON.stringify({ version: 1, dims: VECTOR_DIMS, updatedAt: new Date().toISOString(), entries }),
    'utf8'
  );
  return entries.length;
}

/**
 * Hybrid RAG search: blends TF-IDF lexical ranking with cosine vector similarity.
 * @param {string} rootDir
 * @param {string} query
 * @param {number} [limit]
 */
export async function hybridSearchWorkspace(rootDir, query, limit = 15) {
  const lexical = await searchWorkspace(rootDir, query, limit * 2);
  const lexicalMap = new Map(lexical.map((r) => [r.path, r]));

  const vecPath = path.join(path.resolve(rootDir), '.docos', 'vector-index.json');
  let vecData;
  try {
    vecData = JSON.parse(await fs.readFile(vecPath, 'utf8'));
  } catch {
    return lexical.slice(0, limit);
  }

  const qVec = embedTextLocal(query);
  const combined = [];

  for (const entry of vecData.entries || []) {
    const sim = cosineSimilarity(qVec, entry.vector || []);
    const lex = lexicalMap.get(entry.path)?.score || 0;
    const hybridScore = Number((lex + Math.max(0, sim) * 12).toFixed(2));
    if (hybridScore > 1.5) {
      combined.push({
        path: entry.path,
        type: entry.type,
        title: entry.title,
        snippet: entry.snippet,
        score: hybridScore,
      });
    }
  }

  return combined.sort((a, b) => b.score - a.score).slice(0, limit);
}
