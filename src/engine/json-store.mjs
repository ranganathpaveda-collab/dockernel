import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Safely read and parse a JSON file, returning `fallback` if missing or invalid.
 * @template T
 * @param {string} filePath
 * @param {T} fallback
 * @returns {Promise<T>}
 */
export async function readJsonSafe(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

/**
 * Atomically ensure parent directories exist and write formatted JSON.
 * @param {string} filePath
 * @param {unknown} data
 */
export async function writeJsonSafe(filePath, data) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(data, null, 2), 'utf8');
}
