// WASI (preview 1) for a page's workers: what a WebAssembly program built
// for `wasm32-wasi` asks its host for, on a file system kept in memory.
// worker.js runs the compiler with it, and run.js the user's program.
'use strict';

const NOT = { BADF: 8, EXIST: 20, INVAL: 28, ISDIR: 31, NOENT: 44, NOSYS: 52, NOTDIR: 54, NOTEMPTY: 55 };
const enc = new TextEncoder(), dec = new TextDecoder();

class Exit { constructor(code) { this.code = code; } }

// The file system of one run: files by path ('lib/std.nox'), folders, open
// descriptors. `library`: files every run has (a Map of path to bytes);
// `given`: this run's own (path to text).
function makeFs(library, given, input) {
  const files = new Map(), dirs = new Set(['', 'tmp']);
  const addDirs = p => { for (let k = p.lastIndexOf('/'); k > 0; k = p.lastIndexOf('/', k - 1)) dirs.add(p.slice(0, k)); };
  for (const [p, data] of library) { files.set(p, { data, size: data.length, shared: true }); addDirs(p); }
  for (const [p, text] of Object.entries(given)) { const data = enc.encode(text); files.set(p, { data, size: data.length }); addDirs(p); }
  const fds = new Map([[0, { kind: 'in', data: input, pos: 0 }], [1, { kind: 'out' }], [2, { kind: 'out' }], [3, { kind: 'dir', path: '' }]]);
  return { files, dirs, fds, next: 4 };
}

function resolve(fs, fd, rel) {
  const at = fs.fds.get(fd);
  if (!at || at.kind !== 'dir') return null;
  const parts = at.path ? at.path.split('/') : [];
  for (const p of rel.split('/')) {
    if (p === '' || p === '.') continue;
    if (p === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(p);
  }
  return parts.join('/');
}

// Runs `compiled` with `args` (its own name first) on `fs`. `write(fd, bytes)`
// gets what it prints. The exit code, or `stopped`: why it ended without one.
function runWasi(compiled, args, fs, write) {
  let memory = null;
  const view = () => new DataView(memory.buffer);
  const bytes = () => new Uint8Array(memory.buffer);
  const str = (p, n) => dec.decode(bytes().subarray(p, p + n));
  const argv = args.map(a => enc.encode(a + '\0'));

  const grow = (node, need) => {
    if (node.shared || need > node.data.length) {
      const data = new Uint8Array(Math.max(need, node.data.length * 2, 256));
      data.set(node.data.subarray(0, node.size));
      node.data = data; node.shared = false;
    }
  };
  const stat = (buf, node, isDir) => {
    const v = view();
    for (let k = 0; k < 64; k += 8) v.setBigUint64(buf + k, 0n, true);
    v.setUint8(buf + 16, isDir ? 3 : 4);
    v.setBigUint64(buf + 24, 1n, true);
    v.setBigUint64(buf + 32, BigInt(isDir ? 0 : node.size), true);
  };
  const children = dir => {
    const pre = dir ? dir + '/' : '', names = new Map();
    for (const p of fs.files.keys()) if (p.startsWith(pre) && !p.slice(pre.length).includes('/')) names.set(p.slice(pre.length), 4);
    for (const p of fs.dirs) if (p && p.startsWith(pre) && !p.slice(pre.length).includes('/')) names.set(p.slice(pre.length), 3);
    return names;
  };

  const wasi = {
    args_sizes_get(cP, sP) { const v = view(); v.setUint32(cP, argv.length, true); v.setUint32(sP, argv.reduce((n, a) => n + a.length, 0), true); return 0; },
    args_get(pP, bP) {
      const v = view(), m = bytes();
      for (const a of argv) { v.setUint32(pP, bP, true); pP += 4; m.set(a, bP); bP += a.length; }
      return 0;
    },
    environ_sizes_get(cP, sP) { const v = view(); v.setUint32(cP, 0, true); v.setUint32(sP, 0, true); return 0; },
    environ_get() { return 0; },
    clock_time_get(id, precision, tP) { view().setBigUint64(tP, BigInt(Math.round((performance.timeOrigin + performance.now()) * 1e6)), true); return 0; },
    random_get(p, n) { for (let k = 0; k < n; k += 65536) crypto.getRandomValues(bytes().subarray(p + k, p + Math.min(n, k + 65536))); return 0; },
    proc_exit(code) { throw new Exit(code); },
    // Waits for the first of some times; standard input always has its text or its end.
    poll_oneoff(inP, outP, n, doneP) {
      const v = view(), now = performance.now();
      const events = [];
      let first = Infinity;
      for (let k = 0; k < n; k++) {
        const s = inP + 48 * k, kind = v.getUint8(s + 8);
        let until = now;
        if (kind === 0) {
          const time = Number(v.getBigUint64(s + 24, true)) / 1e6, absolute = v.getUint16(s + 40, true) & 1;
          until = absolute ? time - performance.timeOrigin : now + time;      // (both clocks count from 1970 here)
        }
        first = Math.min(first, until);
        events.push({ id: v.getBigUint64(s, true), kind, until });
      }
      if (first > now) sleep(first - now);
      let done = 0;
      for (const e of events) {
        if (e.until > first) continue;
        const p = outP + 32 * done++;
        v.setBigUint64(p, e.id, true);
        v.setUint16(p + 8, 0, true);
        v.setUint8(p + 10, e.kind);
        v.setBigUint64(p + 16, e.kind === 0 ? 0n : 1n, true);
        v.setUint16(p + 24, 0, true);
      }
      v.setUint32(doneP, done, true);
      return 0;
    },
    sched_yield() { return 0; },
    fd_prestat_get(fd, p) {
      if (fd !== 3) return NOT.BADF;
      const v = view(); v.setUint8(p, 0); v.setUint32(p + 4, 1, true); return 0;
    },
    fd_prestat_dir_name(fd, p, n) { if (fd !== 3) return NOT.BADF; bytes()[p] = 46; return 0; },   // "."
    fd_fdstat_get(fd, p) {
      const f = fs.fds.get(fd);
      if (!f) return NOT.BADF;
      const v = view();
      v.setUint8(p, f.kind === 'dir' ? 3 : f.kind === 'file' ? 4 : 2);
      v.setUint16(p + 2, 0, true);
      // (a stream that can't seek is a terminal: a program sends it each line as it is printed)
      v.setBigUint64(p + 8, f.kind === 'out' || f.kind === 'in' ? 0xffffffffffffffffn & ~(1n << 2n | 1n << 5n) : 0xffffffffffffffffn, true);
      v.setBigUint64(p + 16, 0xffffffffffffffffn, true);
      return 0;
    },
    fd_close(fd) { if (!fs.fds.delete(fd)) return NOT.BADF; return 0; },
    fd_write(fd, iovs, n, wP) {
      const f = fs.fds.get(fd);
      if (!f) return NOT.BADF;
      const v = view();
      let total = 0;
      for (let k = 0; k < n; k++) {
        const p = v.getUint32(iovs + 8 * k, true), len = v.getUint32(iovs + 8 * k + 4, true);
        const chunk = bytes().slice(p, p + len);
        if (f.kind === 'out') write(fd, chunk);
        else if (f.kind === 'file') {
          const node = f.node;
          if (f.append) f.pos = node.size;
          grow(node, f.pos + len);
          node.data.set(chunk, f.pos);
          f.pos += len;
          node.size = Math.max(node.size, f.pos);
        } else return NOT.BADF;
        total += len;
      }
      view().setUint32(wP, total, true);
      return 0;
    },
    fd_read(fd, iovs, n, rP) {
      const f = fs.fds.get(fd);
      if (!f) return NOT.BADF;
      const v = view();
      let total = 0;
      if (f.kind === 'file' || f.kind === 'in') {
        const { data, size } = f.kind === 'in' ? { data: f.data, size: f.data.length } : f.node;
        for (let k = 0; k < n; k++) {
          const p = v.getUint32(iovs + 8 * k, true), len = v.getUint32(iovs + 8 * k + 4, true);
          const take = Math.max(0, Math.min(len, size - f.pos));
          bytes().set(data.subarray(f.pos, f.pos + take), p);
          f.pos += take; total += take;
          if (take < len) break;
        }
      } else return NOT.BADF;
      view().setUint32(rP, total, true);
      return 0;
    },
    fd_seek(fd, offset, whence, pP) {
      const f = fs.fds.get(fd);
      if (!f || f.kind !== 'file') return NOT.BADF;
      const base = whence === 0 ? 0 : whence === 1 ? f.pos : f.node.size;
      const pos = base + Number(offset);
      if (pos < 0) return NOT.INVAL;
      f.pos = pos;
      view().setBigUint64(pP, BigInt(pos), true);
      return 0;
    },
    fd_readdir(fd, buf, len, cookie, usedP) {
      const f = fs.fds.get(fd);
      if (!f || f.kind !== 'dir') return NOT.BADF;
      const list = [['.', 3], ['..', 3], ...children(f.path)];
      let at = buf;
      const end = buf + len;
      for (let k = Number(cookie); k < list.length && at < end; k++) {
        const name = enc.encode(list[k][0]);
        const entry = new Uint8Array(24 + name.length);
        const v = new DataView(entry.buffer);
        v.setBigUint64(0, BigInt(k + 1), true);
        v.setBigUint64(8, BigInt(k + 1), true);
        v.setUint32(16, name.length, true);
        v.setUint8(20, list[k][1]);
        entry.set(name, 24);
        const take = Math.min(entry.length, end - at);
        bytes().set(entry.subarray(0, take), at);
        at += take;
      }
      view().setUint32(usedP, at - buf, true);
      return 0;
    },
    path_open(fd, dirflags, pP, pN, oflags, base, inheriting, fdflags, fdP) {
      const path = resolve(fs, fd, str(pP, pN));
      if (path === null) return NOT.NOENT;
      if (fs.dirs.has(path)) {
        if (oflags & 4 && oflags & 1) return NOT.EXIST;
        fs.fds.set(fs.next, { kind: 'dir', path });
      } else {
        if (oflags & 2) return fs.files.has(path) ? NOT.NOTDIR : NOT.NOENT;
        let node = fs.files.get(path);
        if (node && oflags & 1 && oflags & 4) return NOT.EXIST;
        if (!node) {
          if (!(oflags & 1)) return NOT.NOENT;
          const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
          if (!fs.dirs.has(parent)) return NOT.NOENT;
          node = { data: new Uint8Array(0), size: 0 };
          fs.files.set(path, node);
        }
        if (oflags & 8) node.size = 0;
        fs.fds.set(fs.next, { kind: 'file', path, node, pos: 0, append: !!(fdflags & 1) });
      }
      view().setUint32(fdP, fs.next++, true);
      return 0;
    },
    path_filestat_get(fd, flags, pP, pN, buf) {
      const path = resolve(fs, fd, str(pP, pN));
      if (path === null) return NOT.NOENT;
      if (fs.dirs.has(path)) { stat(buf, null, true); return 0; }
      const node = fs.files.get(path);
      if (!node) return NOT.NOENT;
      stat(buf, node, false);
      return 0;
    },
    path_create_directory(fd, pP, pN) {
      const path = resolve(fs, fd, str(pP, pN));
      if (path === null) return NOT.NOENT;
      if (fs.dirs.has(path) || fs.files.has(path)) return NOT.EXIST;
      const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
      if (!fs.dirs.has(parent)) return NOT.NOENT;
      fs.dirs.add(path);
      return 0;
    },
    path_remove_directory(fd, pP, pN) {
      const path = resolve(fs, fd, str(pP, pN));
      if (path === null || !fs.dirs.has(path)) return NOT.NOENT;
      if (children(path).size) return NOT.NOTEMPTY;
      fs.dirs.delete(path);
      return 0;
    },
    path_unlink_file(fd, pP, pN) {
      const path = resolve(fs, fd, str(pP, pN));
      if (path !== null && fs.dirs.has(path)) return NOT.ISDIR;
      if (path === null || !fs.files.delete(path)) return NOT.NOENT;
      return 0;
    },
    path_rename(fd, oP, oN, fd2, nP, nN) {
      const from = resolve(fs, fd, str(oP, oN)), to = resolve(fs, fd2, str(nP, nN));
      if (from === null || to === null) return NOT.NOENT;
      const node = fs.files.get(from);
      if (!node) return NOT.NOENT;
      fs.files.delete(from);
      fs.files.set(to, node);
      return 0;
    },
    path_filestat_set_times() { return 0; },
    path_readlink(fd, pP, pN) {
      const path = resolve(fs, fd, str(pP, pN));
      return path !== null && (fs.files.has(path) || fs.dirs.has(path)) ? NOT.INVAL : NOT.NOENT;
    },
  };


  // A program's imports are of this module alone; what isn't here answers "not supported".
  const imports = {};
  for (const { module, name } of WebAssembly.Module.imports(compiled)) {
    (imports[module] ||= {})[name] = module === 'wasi_snapshot_preview1' && wasi[name] || (() => NOT.NOSYS);
  }
  try {
    const instance = new WebAssembly.Instance(compiled, imports);
    memory = instance.exports.memory;
    instance.exports._start();
    return { code: 0 };
  } catch (e) {
    if (e instanceof Exit) return { code: e.code };
    return { code: 134, stopped: e };
  }
}

// Holds this worker for `ms` milliseconds without using the processor,
// where the browser lets it (a page needs no permission for a memory of
// its own to wait on).
let bed;
function sleep(ms) {
  try {
    bed ||= new Int32Array(new WebAssembly.Memory({ initial: 1, maximum: 1, shared: true }).buffer);
    Atomics.wait(bed, 0, 0, ms);
  } catch {
    for (const end = performance.now() + ms; performance.now() < end;);
  }
}
