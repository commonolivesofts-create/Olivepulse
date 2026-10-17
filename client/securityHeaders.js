/**
 * Security headers for the built web app (5D-2, D-89, spec 10.1 "Content Security Policy where feasible").
 * Used by `npm run preview` (the production-like test server) and copied into the production web server in 5E.
 * Not used by `npm run dev`: the development server needs inline scripts for hot reloading.
 *
 * The policy allows only OlivePulse's own files: no inline scripts, no outside scripts, fonts or styles.
 * React's `style={…}` is set through the DOM, which a CSP does not block, so no 'unsafe-inline' is needed.
 */
export const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  // data: for the QR code of two-step sign-in (an SVG image).
  "img-src 'self' data:",
  "font-src 'self'",
  // API calls go to the same address (/api/v1), through the web server.
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Nobody may show OlivePulse inside a frame on their own page (clickjacking).
  "frame-ancestors 'none'",
].join('; ');

export const SECURITY_HEADERS = {
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  // Links to other sites get only "olivepulse.example.com", never the page address (which can hold a reset link).
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
};
