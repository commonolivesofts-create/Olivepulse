import path from 'node:path';
import { fileTypeFromBuffer } from 'file-type';
import { AppError } from '../../utils/AppError.js';

/** 10 MB per file (D-105). */
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

/**
 * The allowed file types (D-104), by extension, with the type the file's content must have. Refused on purpose:
 * SVG and HTML (they can run scripts in a browser), programs and scripts, archives (they hide other files) and
 * old Office files (macros). Text and CSV have no signature: they must be valid UTF-8 text without NUL bytes.
 */
export const ALLOWED_TYPES = Object.freeze({
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  docx: DOCX,
  xlsx: XLSX,
  pptx: PPTX,
  txt: 'text/plain',
  csv: 'text/csv',
});
export const ALLOWED_EXTENSIONS = Object.keys(ALLOWED_TYPES);
const TEXT_TYPES = new Set(['text/plain', 'text/csv']);

/** Shown in the browser (pictures, in a locked-down sandbox); everything else, PDFs too, is downloaded. */
export const INLINE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const refused = (message) => new AppError(400, 'FILE_NOT_ALLOWED', message);

/**
 * A safe file name for showing and downloading: no folders, no control or reserved characters, at most 200
 * characters with the extension kept. On disk the file never uses it (it is stored under a random key).
 */
export function cleanFileName(name, extension) {
  const base = String(name ?? '')
    .split(/[\\/]/)
    .pop()
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!base || base.startsWith('.')) return `file.${extension}`;
  if (base.length <= 200) return base;
  const ext = path.extname(base);
  return `${base.slice(0, 200 - ext.length)}${ext}`;
}

function isPlainText(buffer) {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Checks a file by its name AND its content (D-104), so a program renamed to "report.pdf" is refused.
 * @returns {Promise<{ mimeType: string, name: string }>}
 */
export async function checkFile(buffer, originalName) {
  if (!buffer?.length) throw refused('The file is empty.');
  if (buffer.length > MAX_FILE_BYTES) {
    throw new AppError(413, 'FILE_TOO_LARGE', 'The file is larger than 10 MB.');
  }
  const extension = path
    .extname(String(originalName ?? ''))
    .slice(1)
    .toLowerCase();
  const expected = ALLOWED_TYPES[extension];
  if (!expected) {
    throw refused(`This type of file cannot be attached. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}.`);
  }
  const detected = await fileTypeFromBuffer(buffer);
  const matches = TEXT_TYPES.has(expected) ? !detected && isPlainText(buffer) : detected?.mime === expected;
  if (!matches) throw refused(`The file's content is not a real .${extension} file.`);
  return { mimeType: expected, name: cleanFileName(originalName, extension) };
}
