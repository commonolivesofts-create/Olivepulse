/*
 * Sets the theme before the page is drawn, so it never flashes in the wrong colours (Amendment 7.2-B).
 * Loaded by index.html as a normal (blocking) script; a separate file because the Content-Security-Policy
 * allows no inline scripts. Same rules as src/lib/theme.js: the person's choice saved in this browser, otherwise
 * the system setting.
 */
(function () {
  var theme = null;
  try {
    theme = window.localStorage.getItem('op_theme');
  } catch (e) {
    // storage blocked (private window, site data off): follow the system
  }
  if (theme !== 'dark' && theme !== 'light') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.style.colorScheme = theme;
})();
