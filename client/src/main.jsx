import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Self-hosted fonts (no request to Google): Figtree for text, Bricolage Grotesque for headings.
import '@fontsource-variable/figtree';
import '@fontsource-variable/bricolage-grotesque';
import { App } from './app/App.jsx';
import './styles/index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
