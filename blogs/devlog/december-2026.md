---
date: 2026-12-13
summary: The compiler moved from Python to Nox and compiled itself, then started writing machine code. Along the way: settled data layouts, a safety catalogue, event loops on three kernels, Cortex-M chips, WebAssembly, and a website with a playground.
---
# December 2026: Nox compiles itself

The month started with a compiler of about 15,000 lines of Python that
turned Nox into C. It ends with a compiler of about 57,000 lines of Nox
that builds itself, through C or straight to x86-64 machine code. This
entry goes through what landed, in roughly the order it did, with the
numbers that moved.

## Settling the language first

Before porting a line, we settled everything whose answer the second
compiler would have to reproduce: data layout, calling conventions, and
the small rules that had been accidents of the first implementation.

- **Union tags** are the smallest unsigned integer that holds the
  variants, and **niches** work as in Rust: `?*T` is one pointer,
  `?bool` one byte, a `Result` whose error has no payload hides its tag
  in a spare value of the success type.
- **Slice pointers are never null**, as in Rust and Zig, so `?*[]T` is
  two words.
- **Constants are data.** Everything known while compiling is a C static
  initializer, read-only where nothing can write it, so tables of
  procedures land in `.rodata` and no code runs before `main`.
- **Large parameters go by pointer** when the procedure can't observe
  the difference, and **`noalias`** parameters become `restrict`, with
  an overlap check in checked builds.
- **`builtin.unreachable()`** is a panic in checked builds and an
  optimizer fact in the others; `std.assert` is built on it.
- **`Vec(N, T)`** brings SIMD types, emitted as GCC and Clang vector
  extensions.
- **`std.Error`** shrank to 12 bytes by holding no text, so a
  `Result(Error, u32)` comes back in two registers.
- **Floats print with Ryu**, shortest and exact, about 18 times faster
  than going through `snprintf` and reading the text back.

Each of these is written down, with its comparison to C, Rust and Zig,
in [Zero cost and safety](../../compare/performance.md).

## The port

The compiler was rewritten in Nox in five phases, each ending with
something that could be checked: the library a compiler needs, the
front end, semantic analysis into a typed form, the C backend and the
driver, then self-hosting. On December 10 the compiler built from the
Python compiler and the compiler built by itself wrote the same 11 MB of
C for the compiler's own source, and the test suite passed with it.

The Python compiler is now frozen in `bootstrap/`. New features go only
into the Nox one. A fresh checkout builds from C files of the compiler
checked in per target (the seeds), so building Nox needs a C compiler
and nothing else. The editor support (`nox lsp`, used by the VS Code
extension), the formatter and the audit tools came across in the same
phase.

Porting doubled as a review of the language: wherever writing the
compiler in Nox was clumsy, the friction went into a log, and several
entries changed the language. One example: a local that nothing ever
changes now counts as known while compiling, so `os :=
builtin.target.os; if os == .windows { ... }` drops the branch the
target can't link.

## Safety, written down

`docs/reference/safety.md` is now a catalogue of everything in Nox that
can lead to undefined behaviour, and for each, where it is caught: at
compile time, at run time in `debug` and `safe` builds, or not at all.
The "not at all" list got shorter this month:

- `nox audit` lists every place a program uses a feature whose mistakes
  nothing checks;
- `nox stack` gives the worst-case stack from `main`, and the
  recursions that have no limit;
- a pointer returned from a procedure carries the lifetime of the
  argument it came from, so returning the address of a local through a
  helper is a compile error;
- `DebugAllocator` reports double frees and leaks with the procedures
  that allocated and freed, poisons memory, and can keep addresses out
  of reuse or put each allocation on pages of its own;
- `--sanitize` passes AddressSanitizer and UBSan to the C compiler, and
  the whole suite runs clean under it.

[The ledger](../the-ledger/what-safe-costs.md) measures what the run-time
checks cost.

## Waiting without blocking

`std.Stream` is how Nox code waits: on files, sockets, processes, timers,
other tasks. Its event loop, `Stream.Evented`, now runs on io_uring on
Linux, on an I/O completion port on Windows and on kqueue for macOS and
FreeBSD (so far tested on Linux through libkqueue, not on those
systems), with `poll` as the fallback. Tasks run on stacks of their own,
each sized from what its procedure needs (`builtin.stack_need`, the
same computation as `nox stack`), with a guard page below. A new
warning finds calls that would block the whole thread inside code that
takes a `Stream`; on its first run it found a deadlock in the standard
library's own `process.run`.

## No OS, small memory

Nox now targets chips with no operating system and no C library. On a
Cortex-M, the start-up code, the vector table and the linker script all come
from the program: interrupt handlers are named in the program's options and
checked while compiling, a chip's registers are typed structs written from
its SVD file, and a stack overflow runs off the start of RAM and faults
instead of corrupting the statics. Formatting and parsing numbers, floats
included, are plain Nox, so printing needs no `snprintf`. The tests run on
QEMU. The [Bare metal](../bare-metal/five-hundred-ticks.md) blog follows one
such program from its first line to its output.

## WebAssembly and GPUs

`wasm32-wasi` builds programs that `wasmtime` runs, with files, clocks
and random numbers through wasi-libc; threads, processes and sockets are
compile errors there, not run-time surprises. `wasm32-freestanding`
builds modules for a web page, with the page's functions as `extern
"env"` imports. On the GPU side, no language change was needed: C header
import is enough to drive WebGPU, and `examples/gpu/compute.nox` runs a
compute shader through it.

## Machine code

Then the backend of its own. The native backend lowers the typed form to
an intermediate form and writes x86-64 ELF objects, linked by the
system linker for now:

- **Stage 1**: an x86-64 core; a program can be built hybrid, each
  procedure in machine code or in C.
- **Stage 2**: everything the typed form has. Every procedure of the
  test suite, and every procedure of the compiler itself, is machine
  code, and the compiler built that way writes the same C.
- **Stage 3**, under way: values in registers by linear scan, constants
  and addresses folded into instructions, compares fused with their
  branches. The natively built compiler now runs as fast as its GCC
  `-O0` build, and building the compiler natively takes 1.7 s, against
  26 s through C.

The C backend stays: it builds `fast` and `small`, and every target the
native backend doesn't have.

## Faster everyday

- Hello world builds in 0.19 s, down from 0.46 s, because the C headers
  a program imports are preprocessed once and cached in the user's
  cache folder.
- The compiler skips work it had been doing twice (checking a program,
  then checking it again to build it), and the whole test suite went
  from 3.5 minutes to about 2.

## A website, and a playground in it

This site is new, generated by a program written in Nox. The book, the
tour and the references are here, and the Nox examples on it are
compiled when the site is built; the ones that are programs are run, and
what they print must match what the page shows. The
[playground](../../play.md) is the compiler itself, built for
`wasm32-wasi` and running in the browser: it checks as you type, formats,
audits and shows the C. Every program on the site opens there with the
▶ button.

## In numbers

| | early December | now |
|---|---|---|
| Compiler | ~15,000 lines of Python | ~57,000 lines of Nox |
| Test cases | 366 | 807 |
| Targets | Linux, Windows | also Cortex-M chips, WASI, web pages |
| Build the compiler | (it was Python) | 1.7 s native, 26 s through C |

## Next

- Stage 4 of the native backend: debug information (DWARF), so a
  debugger shows Nox lines. With it, native code becomes the default
  for `debug` and `safe` builds.
- Then no libc on Linux and Windows, an own linker, AArch64 and Windows
  objects.
- Audits: what the compiler knows that library code could do, and which
  features took their shape from compiling to C.
- The first public release, 0.1.
