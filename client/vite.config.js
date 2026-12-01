import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { SECURITY_HEADERS } from './securityHeaders.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');

  return {
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      strictPort: true,
      // In development, calls to /api are forwarded to the Express server,
      // so the browser sees one address and no CORS setup is needed locally.
      proxy: {
        '/api': {
          target: env.VITE_API_PROXY_TARGET || 'http://localhost:4000',
          changeOrigin: true,
        },
      },
    },
    build: {
      // Fonts always ship as files: an embedded (data:) font is blocked by the security policy (font-src 'self').
      assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/.test(file) ? false : undefined),
    },
    // npm run preview serves the built app like production, with the security headers (5D-2).
    preview: {
      headers: SECURITY_HEADERS,
    },
  };
});
