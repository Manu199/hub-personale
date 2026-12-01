// Applies the saved theme before the first paint to avoid a white flash in dark mode.
// External file (not inline) because the Content Security Policy forbids inline scripts.
(function () {
  var dark;
  try {
    var stored = localStorage.getItem('qg-theme');
    dark =
      stored === 'dark' ||
      (stored !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch (e) {
    dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  }
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
})();
