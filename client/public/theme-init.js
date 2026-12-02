/*
 * Paints the colour theme before the page is drawn, so it never flashes in the wrong colours. Loaded by index.html
 * as a normal (blocking) script; a separate file because the Content-Security-Policy allows no inline scripts.
 * Stage 19 (1 Dec 2026): five light and two dark themes. The person's own theme (src/lib/themes.js) wins over the company colour
 * (src/lib/brand.js); with neither, the design's Lavender colours in index.css apply.
 */
(function () {
  var root = document.documentElement;
  var mode = 'light';
  try {
    var saved =
      JSON.parse(window.localStorage.getItem('op_palette_sets') || 'null') ||
      JSON.parse(window.localStorage.getItem('op_brand') || 'null');
    var set = saved && saved.light;
    if (saved && saved.mode === 'dark') mode = 'dark';
    if (set) {
      for (var name in set) root.style.setProperty(name, set[name]);
    }
  } catch {
    // nothing remembered or storage blocked: the design colours apply
  }
  // Black & Gold and Midnight are dark themes: native controls and scrollbars follow.
  root.setAttribute('data-theme', mode);
  root.style.colorScheme = mode;
  // "Pause animations" (src/lib/motion.js), remembered per browser.
  try {
    if (window.localStorage.getItem('op_motion') === 'off') root.setAttribute('data-motion', 'off');
  } catch {
    // storage blocked: animations run
  }
})();
