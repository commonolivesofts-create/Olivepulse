/*
 * Paints the colours before the page is drawn, so it never flashes in the wrong colours. Loaded by index.html
 * as a normal (blocking) script; a separate file because the Content-Security-Policy allows no inline scripts.
 * Stage 20 (7 Dec 2026): dark (default) or light, with the workspace accent. src/lib/brand.js saves the full set.
 */
(function () {
  var root = document.documentElement;
  var mode = 'dark';
  try {
    var saved = JSON.parse(window.localStorage.getItem('op_theme_set') || 'null');
    if (saved && saved.set) {
      for (var name in saved.set) root.style.setProperty(name, saved.set[name]);
      if (saved.mode === 'light') mode = 'light';
      if (saved.app) root.setAttribute('data-app', saved.app);
    }
  } catch {
    // nothing remembered or storage blocked: the dark design colours in index.css apply
  }
  root.setAttribute('data-theme', mode);
  root.style.colorScheme = mode;
  // "Pause animations" (src/lib/motion.js), remembered per browser.
  try {
    if (window.localStorage.getItem('op_motion') === 'off') root.setAttribute('data-motion', 'off');
  } catch {
    // storage blocked: animations run
  }
})();
