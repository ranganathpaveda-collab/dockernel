import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const INGEST_EXTS = new Set(['.txt', '.csv', '.html', '.htm', '.xml', '.rst', '.docx', '.pdf']);

/**
 * Extract readable text from a `.docx` ZIP archive (`word/document.xml`) using Node's zlib.
 * @param {Buffer} buf
 */
export function extractDocxText(buf) {
  let offset = 0;
  while (offset + 30 <= buf.length) {
    if (buf.readUInt32LE(offset) !== 0x04034b50) break;
    const compression = buf.readUInt16LE(offset + 8);
    const compSize = buf.readUInt32LE(offset + 18);
    const nameLen = buf.readUInt16LE(offset + 26);
    const extraLen = buf.readUInt16LE(offset + 28);
    const name = buf.subarray(offset + 30, offset + 30 + nameLen).toString('utf8');
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataBuf = buf.subarray(dataStart, dataStart + compSize);

    if (name === 'word/document.xml') {
      const xmlBuf = compression === 8 ? zlib.inflateRawSync(dataBuf) : dataBuf;
      return xmlBuf
        .toString('utf8')
        .replace(/<\/w:p>/g, '\n')
        .replace(/<[^>]+>/g, '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/\s+\n/g, '\n')
        .trim();
    }
    offset = dataStart + compSize;
  }
  return '';
}

/**
 * Extract readable text from PDF text operators `(text) Tj` / FlateDecode streams.
 * @param {Buffer} buf
 */
export function extractPdfText(buf) {
  const raw = buf.toString('latin1');
  const chunks = [];

  // Extract literal PDF text strings in parentheses
  const tjRe = /\(([^()\\]{2,200})\)\s*Tj/g;
  let m;
  while ((m = tjRe.exec(raw)) !== null) {
    chunks.push(m[1]);
  }

  // Attempt FlateDecode stream extraction if direct Tj strings were sparse
  if (chunks.length < 3) {
    const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    while ((m = streamRe.exec(raw)) !== null) {
      try {
        const inflated = zlib.inflateSync(Buffer.from(m[1], 'latin1')).toString('latin1');
        let sub;
        const subRe = /\(([^()\\]{2,200})\)\s*Tj/g;
        while ((sub = subRe.exec(inflated)) !== null) {
          chunks.push(sub[1]);
        }
      } catch {
        // non-deflate stream
      }
    }
  }

  return chunks.join(' ').replace(/\s+/g, ' ').trim();
}

/**
 * Ingest non-code industry files (SOPs, CSV data dictionaries, HTML manuals, XML specs, .docx, .pdf)
 * from `sops/`, `inputs/`, or `manuals/` and extract clean text for search indexing.
 * @param {string} rootDir
 */
export async function ingestLegacySops(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const candidateDirs = ['sops', 'inputs', 'manuals'];
  const ingested = [];

  for (const dirName of candidateDirs) {
    const dirPath = path.join(resolvedRoot, dirName);
    let entries = [];
    try {
      entries = await fs.readdir(dirPath, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const ext = path.extname(entry.name).toLowerCase();
      if (!INGEST_EXTS.has(ext)) continue;

      const fullPath = path.join(dirPath, entry.name);
      let cleanText = '';

      if (ext === '.docx') {
        cleanText = extractDocxText(await fs.readFile(fullPath));
      } else if (ext === '.pdf') {
        cleanText = extractPdfText(await fs.readFile(fullPath));
      } else {
        const raw = await fs.readFile(fullPath, 'utf8');
        cleanText = raw;
        if (ext === '.html' || ext === '.htm' || ext === '.xml') {
          cleanText = raw
            .replace(/<script[\s\S]*?<\/script>/gi, ' ')
            .replace(/<style[\s\S]*?<\/style>/gi, ' ')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim();
        } else if (ext === '.csv') {
          cleanText = raw.split(/\r?\n/).filter(Boolean).slice(0, 30).join('\n');
        }
      }

      ingested.push({
        relPath: `${dirName}/${entry.name}`,
        ext,
        title: entry.name.replace(ext, ''),
        content: cleanText.slice(0, 8000),
      });
    }
  }

  return ingested;
}
