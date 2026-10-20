import { createHash, randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';

/**
 * Where attachment files live (D-106): UPLOAD_DIR, outside the web root and the release folders. Each file is
 * stored under a random 32-character key in a sub-folder named after its first two characters (ab/ab12…), never
 * under its original name, readable by the app user only. The database row keeps the name, type, size and SHA-256.
 */
const KEY = /^[0-9a-f]{32}$/;

/** The file's path for a storage key; refuses anything that is not a key (no "../" can ever get in). */
export function filePath(storageKey, dir = env.uploadDir) {
  if (!KEY.test(storageKey)) throw new Error('Invalid storage key');
  return path.join(dir, storageKey.slice(0, 2), storageKey);
}

/** Saves the bytes under a new key; returns { storageKey, checksum }. Written to a temporary name first. */
export async function saveFile(buffer, dir = env.uploadDir) {
  const storageKey = randomBytes(16).toString('hex');
  const target = filePath(storageKey, dir);
  await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
  const temporary = `${target}.partial`;
  await writeFile(temporary, buffer, { mode: 0o600, flag: 'wx' });
  await rename(temporary, target);
  return { storageKey, checksum: createHash('sha256').update(buffer).digest('hex') };
}

export const openFile = (storageKey, dir = env.uploadDir) => createReadStream(filePath(storageKey, dir));

export async function fileExists(storageKey, dir = env.uploadDir) {
  try {
    return (await stat(filePath(storageKey, dir))).isFile();
  } catch {
    return false;
  }
}

/** Deletes the file (if it is still there). */
export const removeFile = (storageKey, dir = env.uploadDir) => rm(filePath(storageKey, dir), { force: true });
