// The buttons of the site's code blocks, at the top right as in the Rust
// book: copy (what the block shows), open in the playground (a block the
// generator marked data-play, all of its program, hidden lines included,
// inside the link as the playground's own share links hold it: deflated,
// base64url; data-play="NAME" joins the parts of the program NAME), and
// show or hide the lines the block hides (data-hidden).
(() => {
  const play = new URL('play.html', document.currentScript.src).href;
  const svg = body => `<svg viewBox="0 0 16 16" aria-hidden="true">${body}</svg>`;
  const ICON = {
    copy: svg('<rect x="5.5" y="5.5" width="8.5" height="8.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H3A1.5 1.5 0 0 0 1.5 3v6A1.5 1.5 0 0 0 3 10.5h.5" fill="none" stroke="currentColor" stroke-width="1.4"/>'),
    done: svg('<path d="M2.5 8.5l3.5 3.5 7.5-8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
    play: svg('<path d="M4.5 2.6v10.8a.7.7 0 0 0 1.06.6l8.6-5.4a.7.7 0 0 0 0-1.2L5.56 2a.7.7 0 0 0-1.06.6z" fill="currentColor"/>'),
    eye: svg('<path d="M1.2 8S3.7 3.3 8 3.3 14.8 8 14.8 8 12.3 12.7 8 12.7 1.2 8 1.2 8z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.1" fill="currentColor"/>'),
    shut: svg('<path d="M1.2 8S3.7 3.3 8 3.3 14.8 8 14.8 8 12.3 12.7 8 12.7 1.2 8 1.2 8z" fill="none" stroke="currentColor" stroke-width="1.4"/><circle cx="8" cy="8" r="2.1" fill="currentColor"/><path d="M2.5 13.5l11-11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),
  };
  async function pack(text) {
    const z = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const b = new Uint8Array(await new Response(z).arrayBuffer());
    let s = ''; for (const x of b) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  const program = pre => pre.querySelector('code').textContent.replace(/\n*$/, '\n');
  // what the block shows: its text without the hidden lines
  const shown = pre => [...pre.querySelector('code').childNodes]
    .filter(n => !(n.classList && n.classList.contains('hide') && !pre.classList.contains('show-hidden')))
    .map(n => n.textContent).join('').replace(/\n*$/, '\n');
  const button = (icon, title) => {
    const b = document.createElement('button');
    b.type = 'button'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = ICON[icon];
    return b;
  };
  // a button that copies the text `text()` gives when it's clicked
  function copyButton(text, title) {
    const copy = button('copy', title);
    copy.addEventListener('click', async () => {
      const copied = text();
      let ok = false;
      try { await navigator.clipboard.writeText(copied); ok = true; } catch {
        // pages in a frame may not have the clipboard API: the old way
        const t = document.createElement('textarea');
        t.value = copied; t.style.position = 'fixed'; t.style.opacity = '0';
        document.body.appendChild(t); t.select();
        try { ok = document.execCommand('copy'); } catch {}
        t.remove();
      }
      if (ok) { copy.innerHTML = ICON.done; copy.classList.add('done'); copy.title = 'Copied'; }
      else copy.title = 'Could not copy';
      setTimeout(() => { copy.innerHTML = ICON.copy; copy.classList.remove('done'); copy.title = title; }, 1500);
    });
    return copy;
  }
  window.noxCopyButton = copyButton;   // (the playground's: play/play.js)
  // Otus marks the blocks that go wrong on purpose (data-otus), as Ferris
  // does in Rust's book.
  const OTUS = {
    'does-not-compile': "This code doesn't compile",
    'panics': 'This code panics',
    'unsafe': 'This code turns the safety checks off',
  };
  for (const pre of document.querySelectorAll('pre.code[data-otus]')) {
    const kind = pre.getAttribute('data-otus');
    if (!OTUS[kind]) continue;
    const img = document.createElement('img');
    img.className = 'otus-mark';
    img.src = new URL(`brand/otus-${kind}.svg`, document.currentScript.src).href;
    img.alt = img.title = OTUS[kind];
    img.width = img.height = 44;
    pre.append(img);
  }
  for (const pre of document.querySelectorAll('pre.code[data-lang]')) {
    const bar = document.createElement('div');
    bar.className = 'code-buttons';
    if (pre.hasAttribute('data-hidden')) {
      const eye = button('eye', 'Show the hidden lines');
      eye.addEventListener('click', () => {
        const on = pre.classList.toggle('show-hidden');
        eye.innerHTML = ICON[on ? 'shut' : 'eye'];
        eye.title = on ? 'Hide the lines that are hidden' : 'Show the hidden lines';
        eye.setAttribute('aria-label', eye.title);
      });
      bar.appendChild(eye);
    }
    bar.appendChild(copyButton(() => shown(pre), 'Copy'));
    if (pre.hasAttribute('data-play')) {
      const name = pre.dataset.play;
      const parts = name ? [...document.querySelectorAll('pre.code[data-play]')].filter(p => p.dataset.play === name) : [pre];
      const a = document.createElement('a');
      a.href = play;
      a.title = name ? `Run ${name}, all its parts, in the playground` : 'Run in the playground';
      a.setAttribute('aria-label', a.title);
      a.innerHTML = ICON.play;
      bar.appendChild(a);
      pack(parts.map(program).join('\n')).then(z => { a.href = `${play}#code=${z}&run`; }, () => {});
    }
    pre.appendChild(bar);
  }
})();
