// The playground page: an editor, what the compiler says about the
// program (worker.js runs the compiler, built as WebAssembly), and what the
// program prints (the compiler makes a WebAssembly program of it, which
// run.js runs). The colours are the site's: highlight.wasm is
// gen/highlight.nox. All of it happens in the browser.
//
// The lessons of the tour (tour/*.html) are the same with less around it:
// one program, its output and its problems. `lesson` is what they have
// besides (lessons.js).
{
  const here = document.currentScript.src.replace(/[^/]*$/, '');     // this script's folder
  const lesson = window.noxLesson;
  const $ = id => document.getElementById(id);
  const src = $('play-src'), hl = $('play-hl'), view = $('play-view'), status = $('play-status');
  const pick = $('play-example'), target = $('play-target') || { value: 'x86_64-linux', addEventListener() {} };
  const NAMES = { hello: 'Hello', primes: 'Primes', mistakes: 'Three mistakes', list: 'A generic list', calc: 'A calculator', wordfreq: 'Word frequencies' };
  const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const span = (cls, t) => `<span class="${cls}">${esc(t)}</span>`;
  const enc = new TextEncoder(), dec = new TextDecoder();

  // Nox to HTML with the site's token classes (gen/play-highlight.nox);
  // plain text until the module is here.
  let colours = null;
  function nox(text) {
    if (!colours) return esc(text);
    try {
      const code = enc.encode(text);
      const at = colours.source(code.length);
      new Uint8Array(colours.memory.buffer, at, code.length).set(code);
      const length = colours.colour();
      return dec.decode(new Uint8Array(colours.memory.buffer, colours.html(), length));
    } catch { return esc(text); }
  }
  async function loadColours() {
    try {
      const bytes = await (await fetch(here + 'highlight.wasm')).arrayBuffer();
      const { instance } = await WebAssembly.instantiate(bytes, { nox: { write() {} } });
      instance.exports.main();
      colours = instance.exports;
      paint();
    } catch {}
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
  let worker, ready = false, next = 0, waiting = new Map(), examples = {}, runFirst = /^#.*&run$/.test(location.hash);
  function start() {
    ready = false;
    worker = new Worker(here + 'worker.js');
    worker.onmessage = e => {
      const m = e.data;
      if (m.failed) { status.textContent = `The compiler didn't load: ${m.failed}`; return; }
      if (m.ready) { ready = true; examples = m.examples; menu(); about(m.version); status.textContent = 'Ready'; refresh(); if (runFirst) { runFirst = false; run(); } return; }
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
  let tab = lesson ? 'run' : 'check', allC = false, shown = '', checked = '', timer = 0;
  const tabs = [...document.querySelectorAll('#play-tabs button')];
  // Otus beside the status: reading while the compiler works, then how it went
  const otus = $('play-otus');
  const OTUS = { reading: 'Otus is reading', 'tests-pass': 'No problems', warnings: 'It compiles, with warnings', panics: 'It went wrong', 'does-not-compile': "This doesn't compile", unsafe: 'This program turns checks off or uses unsafe operations' };
  const pose = kind => { if (!otus) return; otus.src = otus.src.replace(/otus-[a-z-]+\.svg$/, `otus-${kind}.svg`); otus.title = OTUS[kind]; };
  // the count of errors and warnings on the Problems tab, whatever tab is open
  const count = text => { const m = text.match(/^(\d+) errors?\b/m); return m ? +m[1] : (text.match(/: warning: /g) || []).length; };
  // how a program that compiles went: Otus is happy only without warnings
  const well = r => count(r.err) ? 'warnings' : 'tests-pass';
  async function refresh() {
    if (!ready) return;
    if (tab === 'run') {
      const text = src.value, key = `${target.value} ${text}`;
      if (key === checked) return;
      checked = key;
      const r = await compile(['check', 'main.nox', '--target', target.value]);
      if (key === checked) problems(r);
      return;
    }
    const key = `${tab} ${target.value} ${allC} ${src.value}`;
    if (key === shown) return;
    shown = key;
    pose('reading');
    const t = ['--target', target.value];
    let r, html;
    if (tab === 'check') {
      r = await compile(['check', 'main.nox', ...t]);
      const said = r.code === 0 ? r.err.trim() : r.err || r.out;
      html = said ? messages(said) : `<span class="dok">No problems.</span> The program type-checks for ${esc(target.value)}.`;
    } else if (tab === 'audit') {
      r = await compile(['audit', 'main.nox', ...t]);
      html = r.code === 0 ? messages(r.out || 'no unsafe sites') : messages(r.err || r.out);
    } else {
      r = await compile(['c', 'main.nox', ...t, '-o', 'main.c'], ['main.c']);
      const c = r.files['main.c'] && dec.decode(r.files['main.c']);
      if (r.code !== 0 || c === undefined) html = messages(r.err || r.out);
      else {
        const own = ownC(c), total = c.split('\n').length;
        html = `<span class="dm">${allC ? `All ${total.toLocaleString('en')} lines` : 'Your procedures only'} · <a href="#" id="play-allc">${allC ? 'show your procedures only' : `show all ${total.toLocaleString('en')} lines, with the runtime and the library`}</a></span>\n\n` + cview(allC ? c : own || '// no procedures of main.nox in the C (nothing called them)');
      }
    }
    if (key !== shown) return;           // the source or the tab changed meanwhile
    view.innerHTML = html;
    pose(r.code !== 0 ? 'does-not-compile' : tab === 'audit' && !(r.out || '').includes('no unsafe sites') ? 'unsafe' : well(r));
    if (tab !== 'audit') problems(r);
    status.textContent = `${tab === 'check' ? 'Checked' : tab === 'audit' ? 'Audited' : 'Compiled to C'} in ${Math.round(r.ms)} ms`;
  }
  function problems(r) {
    const n = r.code === 0 ? count(r.err) : count(r.err || r.out) || 1;
    tabs.find(b => b.dataset.tab === 'check').textContent = n ? `Problems (${n})` : 'Problems';
  }

  // ---------------------------------------------------------------- running
  let runner = null, runs = 0, ran = false;
  const button = $('play-run'), input = $('play-input') || { value: '' }, out = $('play-result');
  function show(name) {
    tab = name;
    for (const x of tabs) x.setAttribute('aria-selected', x.dataset.tab === name);
    out.hidden = name !== 'run';
    if ($('play-stdin')) $('play-stdin').hidden = out.hidden;
    view.hidden = target.hidden = name === 'run';      // (a program runs as WebAssembly, whatever the target)
    shown = '';
  }
  function finish(line, kind, how) {
    if (runner) runner.terminate();
    runner = null;
    button.textContent = 'Run';
    if (out.lastChild && !out.textContent.endsWith('\n')) out.append('\n');
    out.insertAdjacentHTML('beforeend', `<span class="${kind}">${esc(line)}</span>`);
    out.scrollTop = out.scrollHeight;
    pose(how);
  }
  async function run() {
    if (!ready) { runFirst = true; return; }
    if (runner) { finish('Stopped.', 'dm', 'reading'); return; }
    const mine = ++runs;
    ran = true;
    if (lesson) lesson.running();
    show('run');
    pose('reading');
    status.textContent = 'Compiling…';
    const mode = lesson ? 'debug' : $('play-mode').value;
    // without a `main`, the program is the one `nox test` runs
    const tests = !/^main\s*:=/m.test(src.value) && /^test\w*\s*:=\s*proc\b/m.test(src.value) ? ['--test'] : [];
    const r = await compile(['build', 'main.nox', ...tests, '--target', 'wasm32-wasi', '-O', mode, '-o', 'main.wasm'], ['main.wasm']);
    if (mine !== runs) return;
    if (r.code !== 0 || !r.files['main.wasm']) {
      const said = r.err || r.out;
      const lacks = /no C compiler found|no C preprocessor here|the target's OS \(\.wasi\) has no/.test(said);
      if (/no 'main' procedure/.test(said)) { out.innerHTML = '<span class="dm">Nothing to run: it has no <code>main</code>, and no <code>test…</code> procedures.</span>'; status.textContent = ''; pose('reading'); refresh(); return; }
      if (lacks) { out.innerHTML = messages(said.replace(/^note: (made by the C compiler|install gcc or clang).*\n?/gm, '')) + `\n<span class="dm">This program needs what a browser doesn't have: C, threads, or several tasks\nat once. <a href="${here}../install.html">Install Nox</a> to run it on your machine; Problems, Audit and C work here.</span>`; status.textContent = "It can't run in a browser"; pose('reading'); refresh(); return; }
      out.innerHTML = messages(said);
      problems(r);
      pose('does-not-compile');
      status.textContent = "It doesn't compile";
      refresh();
      return;
    }
    problems(r);
    out.innerHTML = r.err.trim() ? messages(r.err.trim()) + '\n\n' : '';
    const program = r.files['main.wasm'], size = `${(program.length / 1000).toFixed(program.length < 10000 ? 1 : 0)} KB`;
    status.textContent = `Compiled in ${Math.round(r.ms)} ms (${size}), running…`;
    button.textContent = 'Stop';
    const text = { 1: new TextDecoder(), 2: new TextDecoder() };
    let printed = '';                      // on standard output
    const me = runner = new Worker(here + 'run.js');
    runner.onerror = e => { e.preventDefault(); finish(`The program couldn't be started: ${e.message}`, 'de', 'does-not-compile'); };
    runner.onmessage = e => {
      if (runner !== me) return;           // (stopped, with this on its way)
      const m = e.data;
      if (m.bytes) {
        const piece = document.createElement('span');
        if (m.fd === 2) piece.className = 'play-err';
        piece.textContent = text[m.fd].decode(m.bytes, { stream: true });
        if (m.fd === 1) printed += piece.textContent;
        const down = out.scrollTop + out.clientHeight > out.scrollHeight - 30;
        out.append(piece);
        if (down) out.scrollTop = out.scrollHeight;
        return;
      }
      status.textContent = `Compiled in ${Math.round(r.ms)} ms (${size}), ran in ${m.ms < 10 ? m.ms.toFixed(1) : Math.round(m.ms)} ms`;
      if (m.stopped) finish(`The program was stopped: ${m.stopped}.`, 'de', 'panics');
      else if (m.code) finish(`Exit code ${m.code}.`, 'de', 'panics');
      else finish(out.textContent ? 'Finished.' : 'Finished, and printed nothing.', 'dm', well(r));
      // (it went well, but isn't what the lesson asks for)
      if (lesson && !lesson.ran(!m.stopped && !m.code, printed, count(r.err)) && !m.stopped && !m.code) pose('reading');
    };
    runner.postMessage({ program, input: input.value }, [program.buffer]);
    refresh();
  }
  button.addEventListener('click', run);
  const later = () => { clearTimeout(timer); timer = setTimeout(refresh, 300); };

  for (const v of [view, out]) v.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a || a.getAttribute('href') !== '#') return;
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
    if (b.dataset.tab === tab) return;
    show(b.dataset.tab);
    if (tab === 'run' && !ran) run(); else refresh();
  });
  target.addEventListener('change', refresh);

  // the copy buttons (code.js): the program, and what the open tab shows
  // without the page's own remarks (`Finished.`), unless that's all there is
  function copyShown() {
    const pre = tab === 'run' ? out : view, bare = pre.cloneNode(true);
    for (const x of bare.querySelectorAll('.dm')) x.remove();
    let text = bare.textContent;
    if (tab === 'c') text = text.replace(/^\n+/, '');
    return (text.trim() ? text : pre.textContent).replace(/\n*$/, '\n');
  }
  function copyButtons(pane, text, title) {
    const bar = document.createElement('div');
    bar.className = 'code-buttons';
    bar.append(noxCopyButton(text, title));
    pane.append(bar);
  }
  copyButtons($('play-edit'), () => src.value, 'Copy the program');
  copyButtons($('play-shown'), copyShown, 'Copy');

  // the version of the compiler: "0.1.0-dev.1 8feec1c 2026-12-27" (gen/play-bundle.sh)
  function about(version) {
    if (!$('play-version')) return;
    const [number, commit, day] = version.trim().split(' ');
    if (!commit) return;
    const date = new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    $('play-version').innerHTML = `Nox ${esc(number)}, commit <a href="https://github.com/Neperion/nox/commit/${esc(commit)}">${esc(commit.slice(0, 7))}</a> of ${esc(date)}.`;
  }

  // ---------------------------------------------------------------- the editor
  function paint() { hl.innerHTML = nox(src.value) + '\n'; hl.scrollTop = src.scrollTop; hl.scrollLeft = src.scrollLeft; }
  function changed() {
    paint();
    if (lesson) lesson.changed(src.value); else try { localStorage.setItem('nox-play', src.value); } catch {}
    later();
  }
  // another program in the editor's place, which undo takes back
  function replace(text) {
    src.focus(); src.select();
    document.execCommand('insertText', false, text);
    src.setSelectionRange(0, 0);
    src.scrollTop = 0;
    if (matchMedia('(hover: none)').matches) src.blur();     // (no keyboard over a phone's page)
  }
  src.addEventListener('input', changed);
  src.addEventListener('scroll', () => { hl.scrollTop = src.scrollTop; hl.scrollLeft = src.scrollLeft; });
  src.addEventListener('keydown', e => {
    if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '    '); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (runner) run(); run(); }
    else if (e.key === 'Enter') {
      const before = src.value.slice(0, src.selectionStart), line = before.slice(before.lastIndexOf('\n') + 1);
      const indent = line.match(/^ */)[0] + (/[{(\[]\s*$/.test(line) ? '    ' : '');
      e.preventDefault();
      document.execCommand('insertText', false, '\n' + indent);
    }
  });
  function load(text) { src.value = text; paint(); shown = ''; later(); }
  function menu() {
    if (!pick) return;
    pick.innerHTML = '<option value="">Examples…</option>' + Object.keys(NAMES).filter(k => examples[k]).map(k => `<option value="${k}">${NAMES[k]}</option>`).join('');
    // play.html#example=calc: the links of the site's examples page
    const asked = location.hash.match(/^#example=([\w-]+)/);
    if (asked && examples[asked[1]]) load(examples[asked[1]]);
    else if (!src.value) load(examples.hello || '');
  }
  if (pick) pick.addEventListener('change', () => { if (pick.value) { load(examples[pick.value]); pick.value = ''; } });

  $('play-format').addEventListener('click', async () => {
    if (!ready) return;
    const r = await compile(['fmt', 'main.nox'], ['main.nox']);
    const text = r.files['main.nox'] && dec.decode(r.files['main.nox']);
    if (r.code === 0 && text !== undefined) {
      if (text !== src.value) {
        src.focus(); src.select();
        document.execCommand('insertText', false, text);   // keeps undo
      }
      status.textContent = `Formatted in ${Math.round(r.ms)} ms`;
    } else { show('check'); view.innerHTML = messages(r.err || r.out); status.textContent = 'Format needs a program that parses'; }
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
  if ($('play-share')) $('play-share').addEventListener('click', async () => {
    const url = `${location.href.split('#')[0]}#code=${await pack(src.value)}`;
    history.replaceState(null, '', url);
    try { await navigator.clipboard.writeText(url); status.textContent = 'Link copied'; } catch { status.textContent = 'The link is in the address bar'; }
  });

  if (lesson) lesson.editor(replace);
  (async () => {
    if (lesson) { load(lesson.first()); loadColours(); start(); return; }
    let first = '';
    const m = location.hash.match(/^#code=([A-Za-z0-9_-]+)/);
    if (m) { try { first = await unpack(m[1]); } catch {} }
    if (!first) { try { first = localStorage.getItem('nox-play') || ''; } catch {} }
    if (first) load(first);
    loadColours();
    start();
  })();
}
