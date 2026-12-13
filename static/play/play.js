// The playground page: an editor, and what the compiler says about the
// program, run by worker.js (the compiler as WebAssembly, in the browser).
{
  const $ = id => document.getElementById(id);
  const src = $('play-src'), hl = $('play-hl'), view = $('play-view'), status = $('play-status');
  const pick = $('play-example'), target = $('play-target');
  const NAMES = { hello: 'Hello', primes: 'Primes', mistakes: 'Three mistakes', list: 'A generic list', calc: 'A calculator', wordfreq: 'Word frequencies' };
  const KW = new Set('and break by compl continue defer do else for if in or orelse return switch try while with'.split(' '));
  const KD = new Set('align export extern linksection mut namespace noalias proc static struct union using volatile'.split(' '));
  const CST = new Set('false null true undefined'.split(' '));
  const TY = new Set('Self bool f128 f16 f32 f64 f80 i128 i16 i32 i64 i8 int isize str type u128 u16 u32 u64 u8 usize'.split(' '));
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const span = (cls, t) => `<span class="${cls}">${esc(t)}</span>`;

  // Nox to HTML, with the site's token classes (gen/highlight.nox names them)
  const TOKEN = /(\/\/[^\n]*)|(f?"(?:\\.|[^"\\\n])*"?|`[^`\n]*`?|'(?:\\.|[^'\\\n])+')|(\b(?:0x[0-9a-fA-F_]+|0b[01_]+|0o[0-7_]+|\d[\d_]*(?:\.\d[\d_]*)?(?:[eE][+-]?\d+)?)\b)|(@"[^"\n]*"|[A-Za-z_][A-Za-z0-9_]*)|(\s+)|([()[\]{},;])|(.)/g;
  function nox(text) {
    let out = '', m, prev = '';
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(text))) {
      const [t, com, str, num, word, space, pun] = m;
      if (com) out += span('com', t);
      else if (str) out += span('str', t);
      else if (num) out += span('num', t);
      else if (word) {
        const rest = text.slice(TOKEN.lastIndex);
        let cls = '';
        if (KW.has(t)) cls = 'kw';
        else if (KD.has(t)) cls = 'kd';
        else if (CST.has(t) || prev === '.' && /^[a-z_]/.test(t) && /^\s*(=>|do\b|,|\)|$)/.test(rest)) cls = 'cst';
        else if (TY.has(t) || /^[A-Z][a-z0-9]/.test(t) || /^[A-Z]$/.test(t)) cls = 'ty';
        else if (/^[A-Z][A-Z0-9_]+$/.test(t)) cls = 'cst';
        else if (t === 'import' || t === 'builtin') cls = 'bi';
        else if (t === 'this') cls = 'self';
        else if (/^\s*:=\s*proc\b/.test(rest)) cls = 'fn def';
        else if (/^\s*(:=|:\s)/.test(rest) && prev !== '.') cls = 'def';
        else if (/^\s*\(/.test(rest)) cls = 'fn';
        else if (prev === '.') cls = 'fld';
        out += cls ? span(cls, t) : esc(t);
      } else if (space) out += t;
      else if (pun) out += span('pun', t);
      else out += span('op', t);
      if (!space) prev = t;
    }
    return out;
  }

  // compiler messages: `error:` lines, carets, and `main.nox:4:14` links into the editor
  function messages(text) {
    const lines = text.replace(/\n$/, '').split('\n');
    return lines.map((l, i) => {
      if (/^\s*\^[~^]*\s*$/.test(l)) return span('dc', l);
      if (i + 1 < lines.length && /^\s*\^[~^]*\s*$/.test(lines[i + 1])) return nox(l);
      let h = esc(l).replace(/(^\s*|: )(error|warning|note|help)(:)/, (_, s, w, c) => `${s}<span class="${w === 'error' ? 'de' : w === 'warning' ? 'dw' : 'dn'}">${w}${c}</span>`);
      return h.replace(/main\.nox:(\d+):(\d+)/g, (t, ln, col) => `<a class="loc" href="#" data-line="${ln}" data-col="${col}">${t}</a>`);
    }).join('\n');
  }

  // the C view: your own procedures (those with `#line N "main.nox"`), or all of it
  function ownC(c) {
    const lines = c.split('\n'), parts = [];
    let start = -1, mine = false;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (start < 0 && /^[A-Za-z_].*\)\s*\{\s*$/.test(l)) { start = i; mine = false; }
      if (start >= 0 && /^#line \d+ "\/?main\.nox"/.test(l)) mine = true;
      if (start >= 0 && l === '}') {
        if (mine) parts.push(lines.slice(start, i + 1).filter(x => !x.startsWith('#line ')).join('\n'));
        start = -1;
      }
    }
    return parts.join('\n\n');
  }
  const C_WORDS = /\b(static|const|struct|union|enum|typedef|return|if|else|for|while|do|switch|case|break|continue|goto|void|int|char|long|short|unsigned|signed|float|double|bool|sizeof|extern|inline)\b/g;
  const cview = t => esc(t).replace(/(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\\n])*")|\b(u?int(?:8|16|32|64)_t|size_t)\b/g, (m, com, str, ty) => com ? `<span class="com">${com}</span>` : str ? `<span class="str">${str}</span>` : `<span class="ty">${ty}</span>`).replace(C_WORDS, '<span class="kw">$1</span>');

  // ---------------------------------------------------------------- the worker
  let worker, ready = false, next = 0, waiting = new Map(), examples = {};
  function start() {
    ready = false;
    worker = new Worker('play/worker.js');
    worker.onmessage = e => {
      const m = e.data;
      if (m.failed) { status.textContent = `The compiler didn't load: ${m.failed}`; return; }
      if (m.ready) { ready = true; examples = m.examples; menu(); status.textContent = 'Ready'; refresh(); return; }
      const done = waiting.get(m.id);
      if (done) { waiting.delete(m.id); done(m); }
    };
  }
  function compile(args, read) {
    return new Promise(resolve => {
      const id = ++next;
      const timer = setTimeout(() => {
        waiting.delete(id); worker.terminate(); start();
        resolve({ code: -1, out: '', err: 'The compiler took more than 20 seconds and was stopped.', files: {}, ms: 20000 });
      }, 20000);
      waiting.set(id, m => { clearTimeout(timer); resolve(m); });
      worker.postMessage({ id, args, files: { 'main.nox': src.value }, read });
    });
  }

  // ---------------------------------------------------------------- the views
  let tab = 'check', allC = false, shown = '', timer = 0;
  const tabs = [...document.querySelectorAll('#play-tabs button')];
  // Otus beside the status: reading while the compiler works, then how it went
  const otus = $('play-otus');
  const OTUS = { reading: 'Otus is reading', 'tests-pass': 'No problems', 'does-not-compile': "This doesn't compile", unsafe: 'This program turns checks off or uses unsafe operations' };
  const pose = kind => { if (!otus) return; otus.src = otus.src.replace(/otus-[a-z-]+\.svg$/, `otus-${kind}.svg`); otus.title = OTUS[kind]; };
  async function refresh() {
    if (!ready) return;
    const key = `${tab} ${target.value} ${allC} ${src.value}`;
    if (key === shown) return;
    shown = key;
    pose('reading');
    const t = ['--target', target.value];
    let r, html;
    if (tab === 'check') {
      r = await compile(['check', 'main.nox', ...t]);
      html = r.code === 0 ? `<span class="dok">No problems.</span> The program type-checks for ${esc(target.value)}.` : messages(r.err || r.out);
    } else if (tab === 'audit') {
      r = await compile(['audit', 'main.nox', ...t]);
      html = r.code === 0 ? messages(r.out || 'no unsafe sites') : messages(r.err || r.out);
    } else {
      r = await compile(['c', 'main.nox', ...t, '-o', 'main.c'], ['main.c']);
      const c = r.files['main.c'];
      if (r.code !== 0 || c === undefined) html = messages(r.err || r.out);
      else {
        const own = ownC(c), total = c.split('\n').length;
        html = `<span class="dm">${allC ? `All ${total.toLocaleString('en')} lines` : 'Your procedures only'} · <a href="#" id="play-allc">${allC ? 'show your procedures only' : `show all ${total.toLocaleString('en')} lines, with the runtime and the library`}</a></span>\n\n` + cview(allC ? c : own || '// no procedures of main.nox in the C (nothing called them)');
      }
    }
    if (key !== shown) return;           // the source changed meanwhile
    view.innerHTML = html;
    pose(r.code !== 0 ? 'does-not-compile' : tab === 'audit' && !(r.out || '').includes('no unsafe sites') ? 'unsafe' : 'tests-pass');
    status.textContent = `${tab === 'check' ? 'Checked' : tab === 'audit' ? 'Audited' : 'Compiled to C'} in ${Math.round(r.ms)} ms`;
  }
  const later = () => { clearTimeout(timer); timer = setTimeout(refresh, 300); };

  view.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a) return;
    e.preventDefault();
    if (a.id === 'play-allc') { allC = !allC; refresh(); return; }
    if (a.dataset.line) {
      const lines = src.value.split('\n'), ln = +a.dataset.line, col = +a.dataset.col;
      let at = 0;
      for (let i = 0; i < ln - 1 && i < lines.length; i++) at += lines[i].length + 1;
      src.focus();
      src.setSelectionRange(at + col - 1, at + col - 1);
      src.scrollTop = Math.max(0, (ln - 5) * parseFloat(getComputedStyle(src).lineHeight));
    }
  });
  for (const b of tabs) b.addEventListener('click', () => {
    tab = b.dataset.tab;
    for (const x of tabs) x.setAttribute('aria-selected', x === b);
    refresh();
  });
  target.addEventListener('change', refresh);

  // ---------------------------------------------------------------- the editor
  function paint() { hl.innerHTML = nox(src.value) + '\n'; hl.scrollTop = src.scrollTop; hl.scrollLeft = src.scrollLeft; }
  function changed() { paint(); try { localStorage.setItem('nox-play', src.value); } catch {} later(); }
  src.addEventListener('input', changed);
  src.addEventListener('scroll', () => { hl.scrollTop = src.scrollTop; hl.scrollLeft = src.scrollLeft; });
  src.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '    '); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); shown = ''; refresh(); }
    else if (e.key === 'Enter') {
      const before = src.value.slice(0, src.selectionStart), line = before.slice(before.lastIndexOf('\n') + 1);
      const indent = line.match(/^ */)[0] + (/[{(\[]\s*$/.test(line) ? '    ' : '');
      e.preventDefault();
      document.execCommand('insertText', false, '\n' + indent);
    }
  });
  function load(text) { src.value = text; paint(); shown = ''; later(); }
  function menu() {
    pick.innerHTML = '<option value="">Examples…</option>' + Object.keys(NAMES).filter(k => examples[k]).map(k => `<option value="${k}">${NAMES[k]}</option>`).join('');
    // play.html#example=calc: the links of the site's examples page
    const asked = location.hash.match(/^#example=([\w-]+)/);
    if (asked && examples[asked[1]]) load(examples[asked[1]]);
    else if (!src.value) load(examples.hello || '');
  }
  pick.addEventListener('change', () => { if (pick.value) { load(examples[pick.value]); pick.value = ''; } });

  $('play-format').addEventListener('click', async () => {
    if (!ready) return;
    const r = await compile(['fmt', 'main.nox'], ['main.nox']);
    if (r.code === 0 && r.files['main.nox'] !== undefined) {
      if (r.files['main.nox'] !== src.value) {
        src.focus(); src.select();
        document.execCommand('insertText', false, r.files['main.nox']);   // keeps undo
      }
      status.textContent = `Formatted in ${Math.round(r.ms)} ms`;
    } else { view.innerHTML = messages(r.err || r.out); status.textContent = 'Format needs a program that parses'; }
  });

  // a link holding the program: #code=… (deflated, base64url)
  async function pack(text) {
    const z = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const b = new Uint8Array(await new Response(z).arrayBuffer());
    let s = ''; for (const x of b) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  async function unpack(code) {
    const s = atob(code.replace(/-/g, '+').replace(/_/g, '/'));
    const b = Uint8Array.from(s, c => c.charCodeAt(0));
    return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }
  $('play-share').addEventListener('click', async () => {
    const url = `${location.href.split('#')[0]}#code=${await pack(src.value)}`;
    history.replaceState(null, '', url);
    try { await navigator.clipboard.writeText(url); status.textContent = 'Link copied'; } catch { status.textContent = 'The link is in the address bar'; }
  });

  (async () => {
    let first = '';
    const m = location.hash.match(/^#code=([A-Za-z0-9_-]+)/);
    if (m) { try { first = await unpack(m[1]); } catch {} }
    if (!first) { try { first = localStorage.getItem('nox-play') || ''; } catch {} }
    if (first) load(first);
    start();
  })();
}
