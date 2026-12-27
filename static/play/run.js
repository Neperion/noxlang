// The playground's program worker: runs the module the compiler made, once.
// It has nothing but its standard input, an empty folder in memory and the
// clock; the page ends it by ending the worker.
//
//   in:  { program: bytes, input: text }
//   out: { fd, bytes } for each piece it prints, then { code, stopped, ms }
'use strict';
importScripts('wasi.js');

const MOST = 1 << 20;             // bytes of output, before it is stopped
class TooMuch { get message() { return 'it printed more than 1 MB'; } }

// Each piece goes to the page as it is printed; when there are many, those
// of the same twentieth of a second go together.
let sent = 0, pieces = 0, since = 0, held = [], heldFd = 0;
function flush() {
  if (!held.length) return;
  const bytes = new Uint8Array(held.reduce((n, h) => n + h.length, 0));
  let at = 0;
  for (const h of held) { bytes.set(h, at); at += h.length; }
  held = [];
  postMessage({ fd: heldFd, bytes }, [bytes.buffer]);
}
function write(fd, chunk) {
  if (fd !== heldFd) { flush(); heldFd = fd; }
  held.push(chunk.length > MOST - sent ? chunk.slice(0, MOST - sent) : chunk);
  sent += chunk.length;
  if (sent > MOST) throw new TooMuch();
  const now = performance.now();
  if (now - since > 50) { since = now; pieces = 0; }
  if (++pieces < 50) flush();
}

// Why a program ended without an exit code, in words. A panic, once it has
// printed its message, stops on an `unreachable` instruction.
function why(e) {
  const said = String(e.message || e);
  if (/unreachable/i.test(said)) return 'it panicked';
  if (e instanceof RangeError || /recursion|call stack/i.test(said)) return 'its calls went too deep for the stack';
  return said;
}

onmessage = async e => {
  const { program, input } = e.data;
  let result, ms = 0;
  try {
    const compiled = await WebAssembly.compile(program);
    const t = performance.now();
    result = runWasi(compiled, ['main'], makeFs(new Map(), {}, enc.encode(input)), write);
    ms = performance.now() - t;
  } catch (x) {
    result = { code: 134, stopped: x };
  }
  flush();
  postMessage({ code: result.code, stopped: result.stopped && why(result.stopped), ms });
};
