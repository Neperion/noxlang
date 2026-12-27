---
date: 2026-12-27
summary: Nox writes its own machine code in every mode, for Linux, Windows, macOS and the web, with its own optimizer and linker. Building the compiler again after an edit takes a seventh of a second, a use after free is a compile error when the compiler can see it, and the playground runs programs.
---
# Late December 2026: Nox makes the machine code itself

Two weeks ago Nox could write x86-64 machine code for its own compiler,
and everything you'd ship still went through GCC. Today a program for
x86-64 Linux that uses no C is checked, optimized, written and linked by
`nox` alone. This entry says what changed on the way, what it bought,
and what broke.

## Machine code on the common systems

The native backend covers x86-64 Linux and Windows, AArch64 Linux, macOS
on Apple silicon, and WebAssembly, in all four build modes. It is the
default on all of them. Chips and other targets still go through C, and
`--backend c` does the same for any program, which is also how the test
suite checks one backend against the other.

The larger half of the work was the optimizer: 28,000 lines of Nox that
inline, keep values in registers, move work out of loops, and do loops
over arrays several items at a time.
[The check that left the loop](../inside-the-compiler/checks-that-leave-the-loop.md)
takes one pass apart. It isn't as good as GCC and LLVM everywhere:
[Counting words](../side-by-side/counting-words.md) has it a third
behind C.

Nox also links what it makes: ELF on Linux, `.exe` files on Windows and
signed Mach-O files on macOS. The system linker is the fallback for what
ours can't read, such as Objective-C objects.

## What that bought

The compiler is the program we build most, and it tripled in size while
this was going on.

| | 13 December | 27 December |
|---|---|---|
| Lines of Nox in the compiler | ~57,000 | ~178,000 |
| Compiler, debug build from nothing | 1.7 s | 1.5 s |
| Compiler, `-O safe` build from nothing | 91 s, through GCC | 4.2 s |
| Compiler, `-O safe` build after an edit | 91 s | 0.15 s |
| Test cases | 807 | 1,282 |

(Both columns are from cloud machines of the same size, not the same
machine.)

The last build time comes from keeping work. What an edit didn't touch
isn't parsed, checked, optimized or compiled again, down to the single
procedure. The language server uses the same records, so errors show
sooner in a large project too.

## Freed memory

Four changes make a use after free harder to miss:

- Any use of a variable after its `drop`, in the same procedure, is a
  compile error. That includes a second `drop`, a field, an append, and
  the next turn of a loop.
- So is returning what a `defer` is about to free, and reading a copy of
  the pointer after the memory it leads to was freed.
- Every `drop` in the standard library that frees now ends by making its
  value `undefined`, which is what the first check looks at.
- In `debug` and `safe` builds, `std.heap.allocator` fills freed memory
  with `0xAA`, so what the compiler can't see reads as obvious garbage.

Turned loose on our own code, the new checks found a real use after free
in the standard library's HTTP client.
[Use after free, caught by "used before assigned"](../design-notes/undefined.md)
has the rules and what gets past them.

## The language

- **`str` is its own type**, bytes that are valid UTF-8. A `*str` reads
  as bytes anywhere, and bytes become text only through a check.
- **`for` takes items apart**: `for (name:, age:) in people`. Every
  `name:` may carry a type, there and in any destructuring.
- **Strides work on everything**: `for x: in xs by -1` walks a list
  backwards, and a range always says where it starts.
- **GPU code is Nox.** A `proc.kernel`, `proc.vertex` or `proc.fragment`
  is checked with the rest of the program and written as WGSL, for a
  page or for Vulkan, Metal and Direct3D 12.
- **`std.regex`** has RE2's syntax and matches in time linear in the
  text. A pattern in a top-level constant is compiled with the program,
  so a mistake in it is a build error:

```nox
std := import("std.nox");
using std.prelude;
regex := std.regex;

DATE := regex.must(std.heap.allocator, `(\d{4})-(\d{2})-(\d{2})`&);

main := proc() -> Result(Error) {
    println(try DATE.is_match(std.heap.allocator, "released 2026-12-27"&));
    return .ok;
};
```

```output
true
```

## Around it

The [playground](../../play.md) runs programs now, in your browser. The
compiler there writes WebAssembly itself, and no server is involved.
`nox install` puts a compiler on your path, `nox fmt` takes directories,
and a fresh checkout builds in half a minute.

## What broke

An optimizer is a machine for turning correct programs into fast wrong
ones, and ours did. Several merged versions gave wrong results in some
shape of loop or branch, and each fix is in the changelog under that
name. Most were found by random programs built twice, once optimized and
once not, whose results have to agree. The last two hid until the
compiler built for Windows wrote different WebAssembly from the one built
for Linux. After that one we gave the optimizer a second reader: with
`NOX_PROVE=1` it follows what each register holds through every
procedure it wrote, and ends the build when one reads something else.

One number got worse. The word count in Counting words was 11% behind C
when GCC optimized it, and is a third behind now. We took that trade for
builds that take a fraction of a second, and the gap is on the list.

## Next

- The rest of that gap: the loops where GCC is still well ahead.
- The first packaged release, `0.1.0-dev.1`, once the compiler work
  settles.
- A build system written in Nox.
