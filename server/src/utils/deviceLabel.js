/**
 * Turns a browser's User-Agent string into a short label such as "Chrome on Windows",
 * for the "My sessions" page. Only the label is stored, not the full string.
 * @param {string|undefined} userAgent
 */
export function deviceLabel(userAgent) {
  if (!userAgent) return 'Unknown device';
  const ua = String(userAgent);

  const browser =
    (/Edg\//.test(ua) && 'Edge') ||
    (/OPR\//.test(ua) && 'Opera') ||
    (/Firefox\//.test(ua) && 'Firefox') ||
    (/Chrome\//.test(ua) && 'Chrome') ||
    (/Safari\//.test(ua) && 'Safari') ||
    'Browser';

  const os =
    (/Windows/.test(ua) && 'Windows') ||
    (/Android/.test(ua) && 'Android') ||
    (/(iPhone|iPad|iPod)/.test(ua) && 'iOS') ||
    (/Mac OS X/.test(ua) && 'macOS') ||
    (/Linux/.test(ua) && 'Linux') ||
    'unknown OS';

  return `${browser} on ${os}`;
}
