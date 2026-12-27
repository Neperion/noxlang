// The playground's compiler worker. It runs the Nox compiler, built for
// WASI (nox.wasm), on a file system kept in memory (wasi.js): the standard
// library from lib.txt (with the C headers std needs, preprocessed for
// x86_64-linux, since a browser has no C preprocessor) and the program
// being edited. Nothing leaves the browser.
//
//   in:  { id, args: ['check', 'main.nox', ...], files: { 'main.nox': text }, read: ['main.c'] }
//   out: { id, code, out, err, files: { 'main.c': bytes }, ms }   or  { ready } / { failed }
'use strict';
importScripts('wasi.js');

let compiled = null, library = null;

// lib.txt: "PATH\nLENGTH\nBYTES\n", again and again
function unbundle(bytes) {
  const files = new Map();
  let i = 0;
  const line = () => { const j = bytes.indexOf(10, i); const s = dec.decode(bytes.subarray(i, j)); i = j + 1; return s; };
  while (i < bytes.length) {
    const path = line(), n = Number(line());
    files.set(path, bytes.subarray(i, i + n));
    i += n + 1;
  }
  return files;
}

async function load() {
  try {
    const [wasm, bundle] = await Promise.all([
      fetch('nox.wasm').then(r => { if (!r.ok) throw new Error(`nox.wasm: ${r.status}`); return r.arrayBuffer(); }),
      fetch('lib.txt').then(r => { if (!r.ok) throw new Error(`lib.txt: ${r.status}`); return r.arrayBuffer(); }),
    ]);
    compiled = await WebAssembly.compile(wasm);
    library = unbundle(new Uint8Array(bundle));
    const examples = {};
    for (const [p, data] of library) if (p.startsWith('examples/')) examples[p.slice(9, -4)] = dec.decode(data);
    postMessage({ ready: true, examples, version: library.has('version') ? dec.decode(library.get('version')) : '' });
  } catch (e) {
    postMessage({ failed: String(e && e.message || e) });
  }
}

function run({ args, files: given, read }) {
  const fs = makeFs(library, given, new Uint8Array(0));
  const outs = { 1: [], 2: [] };
  const t = performance.now();
  const { code, stopped } = runWasi(compiled, ['nox', ...args], fs, (fd, chunk) => outs[fd].push(chunk));
  if (stopped) outs[2].push(enc.encode(`\nthe compiler stopped: ${stopped.message || stopped}\n`));
  const text = list => { const d = new TextDecoder(); return list.map(c => d.decode(c, { stream: true })).join('') + d.decode(); };
  const back = {};
  for (const p of read || []) { const node = fs.files.get(p); if (node) back[p] = node.data.slice(0, node.size); }
  return { code, out: text(outs[1]), err: text(outs[2]), files: back, ms: performance.now() - t };
}

onmessage = e => postMessage({ id: e.data.id, ...run(e.data) });
load();
