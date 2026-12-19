// Applies the saved theme before the first paint to avoid a white flash in dark mode.
// External file (not inline) because the Content Security Policy forbids inline scripts.
// Keep in step with src/app/theme.tsx: no data-theme = automatic, the CSS follows the system.
(function () {
  var theme = null;
  try {
    theme = localStorage.getItem('qg-theme');
  } catch (e) {
    // Storage disabled: follow the system.
  }
  if (theme !== 'light' && theme !== 'sand' && theme !== 'dark') return;
  var root = document.documentElement;
  root.setAttribute('data-theme', theme);
  var metas = document.querySelectorAll('meta[data-scheme]');
  for (var i = 0; i < metas.length; i++) {
    metas[i].media = metas[i].getAttribute('data-scheme') === theme ? 'all' : 'not all';
  }
})();
