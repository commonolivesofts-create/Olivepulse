import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
// Self-hosted fonts and icons (no outside requests). Stage 20: Geist for text, Bricolage Grotesque for headings and
// big numbers, Geist Mono for codes and times, Material Symbols Rounded for icons.
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import './styles/icons.css';
import { App } from './app/App.jsx';
import { initTheme } from './lib/brand.js';
import './styles/index.css';

// Dark or light (remembered per browser) with the workspace accent.
initTheme();

// Stage 18A: Framer Motion springs and press effects. reducedMotion="user" turns them off when the computer is set
// to reduce motion (the CSS rule in index.css does the same for CSS transitions).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 400, damping: 30 }}>
      <App />
    </MotionConfig>
  </StrictMode>,
);
