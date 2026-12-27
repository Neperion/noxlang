// Light or dark. The page follows the system until the button in the top
// bar says otherwise; that choice is kept for the next visit, and dropped
// again once it is the same as the system's. `.dark` on the root element
// is what the stylesheets look at. Loaded before the page is drawn, so
// that a dark page never starts out white.
(() => {
  const root = document.documentElement, system = matchMedia('(prefers-color-scheme: dark)');
  const KEY = 'nox-theme';
  let chosen = null;      // 'dark', 'light' or null (the system's)
  // (storage may be refused: the choice then lasts as long as the page)
  const read = () => { try { chosen = localStorage.getItem(KEY); } catch { } };
  const keep = () => { try { chosen ? localStorage.setItem(KEY, chosen) : localStorage.removeItem(KEY); } catch { } };
  const apply = () => {
    const dark = chosen ? chosen === 'dark' : system.matches;
    root.classList.toggle('dark', dark);
    const button = document.querySelector('header.top button.theme');
    if (button) button.title = dark ? 'Switch to light' : 'Switch to dark';
    return dark;
  };
  read();
  apply();
  system.addEventListener('change', apply);
  addEventListener('storage', e => { if (e.key === KEY || e.key === null) { read(); apply(); } });
  addEventListener('pageshow', e => { if (e.persisted) { read(); apply(); } });     // (back to a page the browser kept)
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.querySelector('header.top button.theme').addEventListener('click', () => {
      const dark = !root.classList.contains('dark');
      chosen = dark === system.matches ? null : dark ? 'dark' : 'light';
      keep();
      apply();
    });
  });
})();
