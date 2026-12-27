// The site's search: the Search button of the top bar, `/` or Ctrl+K
// opens it. It works in the page: the first use loads search-index.js
// (the text of every page by section, from gen/search.nox), and nothing
// typed is sent anywhere.
(() => {
  const root = new URL('.', document.currentScript.src).href;
  const opener = document.querySelector('header.top button.search');
  if (!opener) return;
  const MOST = 30, PER_PAGE = 3;
  // Parts read less often than the book and the reference come after them.
  const WEIGHT = [[/^std\/(builtin|os\.linux|crypto\.)/, 0.8], [/^reference\/(internals|roadmap|friction)\./, 0.5], [/^blog\//, 0.6], [/^compare\//, 0.8]];

  let index = null, loading = null;
  // sections: { url, page, part, heading, text, and both in lower case }
  function load() {
    return loading ??= new Promise((done, failed) => {
      window.noxSearch = pages => {
        index = [];
        for (const [out, page, part, sections] of pages) {
          const weight = (WEIGHT.find(([at]) => at.test(out)) || [0, 1])[1];
          for (const [id, heading, text] of sections) {
            index.push({ out, id, page, part, heading, text, weight,
              low: text.toLowerCase(), lowHead: heading.toLowerCase(), lowPage: page.toLowerCase() });
          }
        }
        done();
      };
      const s = document.createElement('script');
      s.src = root + 'search-index.js';
      s.onerror = () => { loading = null; s.remove(); failed(); };
      document.head.appendChild(s);
    });
  }

  const isWord = c => c !== undefined && /[\p{L}\p{N}_]/u.test(c);
  // Where `term` is in `text`: a whole word if there is one, else the start
  // of a word, else anywhere. `rank` is 3, 2 or 1; 0 where it isn't.
  function find(text, term) {
    let best = { at: -1, rank: 0 };
    const first = isWord(term[0]), last = isWord(term[term.length - 1]);
    for (let at = text.indexOf(term), n = 0; at >= 0 && n < 200; at = text.indexOf(term, at + 1), n++) {
      const starts = !first || !isWord(text[at - 1]), ends = !last || !isWord(text[at + term.length]);
      const rank = starts && ends ? 3 : starts ? 2 : 1;
      if (rank > best.rank) best = { at, rank };
      if (rank === 3) break;
    }
    return best;
  }
  function count(text, term) {
    let n = 0;
    for (let at = text.indexOf(term); at >= 0 && n < 8; at = text.indexOf(term, at + term.length)) n++;
    return n;
  }

  function search(query) {
    const whole = query.toLowerCase().trim().replace(/\s+/g, ' ');
    if (!whole) return [];
    const terms = [...new Set(whole.split(' '))];
    const found = [];
    for (const s of index) {
      let score = 0, all = true, at = -1;
      for (const term of terms) {
        const head = find(s.lowHead, term).rank, page = find(s.lowPage, term).rank, text = find(s.low, term);
        if (!head && !page && !text.rank) { all = false; break; }
        score += 10 * head + (s.id ? 2 : 6) * page + 2 * text.rank + Math.min(count(s.low, term), 5);
        if (at < 0) at = text.at;
      }
      if (!all) continue;
      if ((s.lowHead || s.lowPage) === whole) score += 30;
      else if (terms.length > 1 && s.lowHead.includes(whole)) score += 15;
      if (terms.length > 1) {
        const together = find(s.low, whole);
        if (together.rank) { score += 8 * together.rank; at = together.at; }
      }
      found.push({ s, at, score: score * s.weight });
    }
    found.sort((a, b) => b.score - a.score);
    const shown = new Map(), out = [];
    for (const f of found) {
      const n = shown.get(f.s.out) || 0;
      if (n === PER_PAGE) continue;
      shown.set(f.s.out, n + 1);
      out.push(f);
      if (out.length === MOST) break;
    }
    return out.map(f => ({ ...f, terms, whole }));
  }

  // The words around the match, all on its line, for the browser to scroll
  // to (`#section:~:text=...`; one that doesn't know it goes to the section).
  function address({ s, at, whole, terms }) {
    let url = root + s.out;
    if (s.id) url += '#' + s.id;
    if (at < 0) return url;
    const from = s.text.lastIndexOf('\n', at - 1) + 1;
    let to = s.text.indexOf('\n', at); if (to < 0) to = s.text.length;
    const length = s.low.startsWith(whole, at) ? whole.length : terms[0].length;
    const before = s.text.slice(from, at).split(/(?<=\s)/).slice(-4).join('');
    const after = s.text.slice(at, at + length) + s.text.slice(at + length, to).split(/(?=\s)/).slice(0, 4).join('');
    const words = encodeURIComponent((before + after).trim()).replace(/-/g, '%2D');
    return url + (s.id ? '' : '#') + ':~:text=' + words;
  }

  // `text` in `into`, the terms marked.
  function marked(into, text, terms) {
    const low = text.toLowerCase();
    let i = 0;
    while (i < text.length) {
      let at = -1, length = 0;
      if (low.length === text.length) for (const t of terms) {
        const n = low.indexOf(t, i);
        if (n >= 0 && (at < 0 || n < at || n === at && t.length > length)) { at = n; length = t.length; }
      }
      if (at < 0) break;
      into.append(text.slice(i, at));
      const m = document.createElement('mark');
      m.textContent = text.slice(at, at + length);
      into.append(m);
      i = at + length;
    }
    into.append(text.slice(i));
  }
  function snippet({ s, at }) {
    const middle = Math.max(at, 0);
    let from = Math.max(0, middle - 50), to = Math.min(s.text.length, middle + 130);
    if (from > 0) { const space = s.text.slice(from, middle).search(/\s/); if (space >= 0) from += space + 1; }
    if (to < s.text.length) { const space = s.text.slice(middle, to).search(/\s\S*$/); if (space > 0) to = middle + space; }
    return (from > 0 ? '… ' : '') + s.text.slice(from, to).replace(/\s+/g, ' ') + (to < s.text.length ? ' …' : '');
  }

  // ------------------------------------------------------------ the dialog
  const dialog = document.createElement('dialog');
  dialog.className = 'search-box';
  dialog.setAttribute('aria-label', 'Search the site');
  dialog.innerHTML = `<div class="search-line"><input type="search" placeholder="Search the docs and the blogs" aria-label="Search" role="combobox" aria-expanded="false" aria-controls="search-found" aria-autocomplete="list" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go"><button type="button">Close</button></div><p class="search-note" role="status"></p><ul id="search-found" role="listbox" aria-label="Results"></ul>`;
  document.body.append(dialog);
  const input = dialog.querySelector('input'), list = dialog.querySelector('ul'), note = dialog.querySelector('p');
  let here = -1;

  function choose(n) {
    const items = list.querySelectorAll('a');
    if (items[here]) items[here].setAttribute('aria-selected', 'false');
    here = items.length ? (n + items.length) % items.length : -1;
    if (here < 0) { input.removeAttribute('aria-activedescendant'); return; }
    items[here].setAttribute('aria-selected', 'true');
    items[here].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', items[here].id);
  }
  function show() {
    if (!index) return;
    const found = search(input.value);
    list.replaceChildren(...found.map((f, n) => {
      const item = document.createElement('li'), a = document.createElement('a');
      item.setAttribute('role', 'presentation');
      a.id = `search-${n}`; a.href = address(f); a.tabIndex = -1;
      a.setAttribute('role', 'option'); a.setAttribute('aria-selected', 'false');
      const title = document.createElement('strong'), where = document.createElement('small'), text = document.createElement('span');
      marked(title, f.s.heading || f.s.page, f.terms);
      where.textContent = [f.s.part, f.s.heading && f.s.page].filter(Boolean).join(' · ');
      marked(text, snippet(f), f.terms);
      a.append(title, where, text);
      a.addEventListener('click', () => dialog.close());
      item.append(a);
      return item;
    }));
    list.scrollTop = 0;
    note.textContent = !input.value.trim() ? '' : !found.length ? 'Nothing found.' : found.length === MOST ? `The ${MOST} best results` : `${found.length} result${found.length === 1 ? '' : 's'}`;
    input.setAttribute('aria-expanded', String(found.length > 0));
    here = -1;
    choose(0);
  }
  function open() {
    if (dialog.open) return;
    dialog.showModal();
    input.select();
    if (index) return;
    note.textContent = 'Loading…';
    load().then(show, () => { note.textContent = 'The search could not load. Close it and try again.'; });
  }

  opener.addEventListener('click', open);
  input.addEventListener('input', show);
  dialog.querySelector('button').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });   // (beside the box)
  input.addEventListener('keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); choose(here + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); choose(here - 1); }
    else if (e.key === 'Escape') { e.preventDefault(); dialog.close(); }   // (else the first one only empties the box)
    else if (e.key === 'Enter') {
      e.preventDefault();
      const a = list.querySelectorAll('a')[here];
      if (a) a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey }));
    }
  });
  document.addEventListener('keydown', e => {
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    const slash = e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey;
    const k = e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey;
    if (slash || k) { e.preventDefault(); open(); }
  });
})();
