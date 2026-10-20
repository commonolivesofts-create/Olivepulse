/** The file types the server accepts (D-104); the server checks each file's content again. */
export const ATTACH_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'docx', 'xlsx', 'pptx', 'txt', 'csv'];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const ATTACH_ACCEPT = ATTACH_EXTENSIONS.map((ext) => `.${ext}`).join(',');

/** "820 KB", "2.4 MB". */
export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(/\.0$/, '')} MB`;
}

/** A quick check before uploading, so people do not wait for a file the server will refuse anyway. */
export function checkLocalFile(file) {
  const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
  if (!ATTACH_EXTENSIONS.includes(ext)) {
    return `${file.name}: this type of file cannot be attached. Allowed: ${ATTACH_EXTENSIONS.join(', ')}.`;
  }
  if (file.size === 0) return `${file.name} is empty.`;
  if (file.size > MAX_FILE_BYTES) return `${file.name} is larger than 10 MB.`;
  return null;
}
