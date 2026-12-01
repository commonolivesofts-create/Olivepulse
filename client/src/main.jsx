import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'framer-motion';
// Self-hosted fonts (no outside requests), Stage 18C: Inter for all text, JetBrains Mono for codes and numbers.
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import { App } from './app/App.jsx';
import { initBrand } from './lib/brand.js';
import { followThemeChanges } from './lib/theme.js';
import './styles/index.css';

// The theme itself is set by public/theme-init.js before this runs; from here on it follows the system setting.
followThemeChanges();
// Company colour (Admin → Settings): the remembered one at once, then the server's current one.
initBrand();

// Stage 18A: Framer Motion springs and press effects. reducedMotion="user" turns them off when the computer is set
// to reduce motion (the CSS rule in index.css does the same for CSS transitions).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', stiffness: 400, damping: 30 }}>
      <App />
    </MotionConfig>
  </StrictMode>,
);
