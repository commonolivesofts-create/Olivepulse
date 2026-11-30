import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Self-hosted fonts (no outside requests): Manrope for headings and text, Spline Sans Mono for codes, numbers and labels.
import '@fontsource-variable/manrope';
import '@fontsource-variable/spline-sans-mono';
import { App } from './app/App.jsx';
import { followThemeChanges } from './lib/theme.js';
import './styles/index.css';

// The theme itself is set by public/theme-init.js before this runs; from here on it follows the system setting.
followThemeChanges();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
