/** Only a same-site path is allowed as a redirect target after sign-in (prevents open redirects). */
export function safeNextPath(value) {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/';
}
