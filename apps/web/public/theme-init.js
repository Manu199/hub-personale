// Applies the saved theme and style before the first paint to avoid a white flash in dark mode.
// External file (not inline) because the Content Security Policy forbids inline scripts.
// Keep in step with src/app/theme.tsx: no data-theme = automatic, the CSS follows the system.
(function () {
  var root = document.documentElement;
  var theme = null;
  try {
    if (localStorage.getItem('qg-style') === 'glass') root.setAttribute('data-style', 'glass');
    theme = localStorage.getItem('qg-theme');
  } catch (e) {
    // Storage disabled: follow the system.
  }
  if (theme !== 'light' && theme !== 'sand' && theme !== 'dark') return;
  root.setAttribute('data-theme', theme);
  var metas = document.querySelectorAll('meta[data-scheme]');
  for (var i = 0; i < metas.length; i++) {
    metas[i].media = metas[i].getAttribute('data-scheme') === theme ? 'all' : 'not all';
  }
})();
