---
date: 2026-12-12
summary: Most of what templates, macros, constexpr and code generators do, done by one thing: the compiler runs Nox.
was: docs/blog/own/compile-time.md
---
# The compiler runs your code, so the language can be small

C++ has templates, `constexpr`, `consteval`, concepts and the
preprocessor. Rust has generics, traits, `const fn`, declarative macros,
procedural macros and `build.rs`. Each is a sub-language with its own
rules, added to do something the main language couldn't do while
compiling.

Nox, following Zig, has one mechanism instead: **the compiler can run
ordinary Nox**. Most of what those sub-languages do becomes a procedure
call. This post is a tour of how far that goes.

## Constants are procedure calls

Any procedure can compute a constant. There's no marker saying it may run
at compile time; it runs there when its result is needed there:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

// CRC-32's lookup table, computed by the compiler.
crc_table := proc() -> [256]u32 {
    table: [256]u32;
    for i: in 0..256 {
        c := u32.from(i);
        for _ in 0..8 {
            c = 0xedb88320 ^ (c >> 1) if c & 1 != 0 else c >> 1;
        }
        table[i] = c;
    }
    return table;
};

CRC_TABLE := crc_table();

crc32 := proc(bytes: *[]u8) -> u32 {
    c: u32 = 0xffffffff;
    for b: in bytes {
        c = CRC_TABLE[(c ^ b*) & 0xff] ^ (c >> 8);
    }
    return c ^ 0xffffffff;
};

test_crc := proc() -> Result(Error) {
    try expect(CRC_TABLE[1] == 0x77073096);
    try expect(crc32("The quick brown fox jumps over the lazy dog"&) == 0x414fa339);
    return .ok;
};
```

In the executable, `CRC_TABLE` is 256 numbers. In C you'd paste them, or
generate them with a script; in C++ you'd mark the function `constexpr`
and hope everything it calls is too. Here it's an ordinary procedure,
and `crc32` could call the same loop at run time if it wanted.

## Types are values, so generics are procedures

`i32`, `[4]u8` and `struct { ... }` are values of type `type`. A
procedure can take them and return them, which is all a generic type
is:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

// A fixed-capacity vector: no allocator, no heap.
BoundedVec := proc(T: type, N: compl usize) -> type {
    require(N > 0, "a BoundedVec holds at least one item");
    return struct { items: [N]T = undefined, len: usize = 0 };
};

with T: type, N: usize {
    BoundedVec(T, N).push := proc(this: *mut Self, x: T) -> bool {
        if this*.len == N { return false }
        this*.items[this*.len] = x;
        this*.len += 1;
        return true;
    };
}

test_bounded := proc() -> Result(Error) {
    v: BoundedVec(u16, 2) = .{ };
    try expect(v mut&.push(1) and v mut&.push(2) and !v mut&.push(3));
    try expect(BoundedVec(u16, 2) == BoundedVec(u16, 2));     // memoized: one type
    return .ok;
};
```

There's no generics syntax to learn: `BoundedVec(u16, 2)` is a call, its
result is cached so the same arguments give the same type, and the
`require` at the top is an ordinary `bool`, checked at the caller's line.

## Modules are values, and `import` is a procedure

`import` has a type: `proc(path: str) -> namespace`. Its argument is a
compile-time string, so a constant works (`import(BACKEND)`), and its
result is a value you can store or pass to a procedure that takes a
`namespace`. C headers go through the same door: `import("stdio.h")`
returns a namespace translated from the header.

## Checks are statements

A statement at the top level, outside any procedure, runs at compile
time. That covers static assertions and more:

```nox
std := import("std.nox");
builtin := import("builtin");

Header := struct.ordered { magic: u32, count: u16, flags: u16 };

std.assert(Header.size == 8);                               // layout
std.assert(builtin.target.endian == .little or builtin.target.endian == .big);

main := proc() {
    std.println(f"{Header.size} bytes on {builtin.target.os}");
};
```

There's no `static_assert` keyword: `std.assert` is the same procedure
used at run time, and a panic during compile-time evaluation is a compile
error at that line.

## Choosing code is an `if`

An `if` or `switch` on a value known at compile time compiles only the
branch taken. That one rule replaces `#ifdef`, `if constexpr`,
`#[cfg(...)]`, and specialization:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

// The number of set bits: one strategy for integers, another for bools.
ones := proc(T: type, x: T) -> u32 {
    if T == bool {
        return 1 if x else 0;
    } else if T.is.integer() {
        return u32.from(std.math.pop_count(x));
    } else {
        std.panic("ones: integers and bools only");
    }
};

test_dispatch := proc() -> Result(Error) {
    try expect(ones(u8, 0b1011) == 3 and ones(bool, true) == 1);
    return .ok;
};
```

For `bool`, the integer branch is never compiled, so `pop_count(x)`
with a `bool` is never type-checked. Same for the target
(`if builtin.target.os == .windows`) and the build mode.

## What the compiler can't run

The interpreter handles variables, arrays, structs, loops, `switch`,
optionals, results and `try`. It doesn't do I/O (except
`builtin.read_file`, which reads a file *into the compilation*), doesn't
allocate on a heap, and doesn't call C. A procedure that needs any of
those simply isn't usable for a constant, and the error says which line
stopped it. A `static` is no way out: no code runs before `main`, so a
value only the running program knows is computed in `main`.

## Where it falls short

- Compile-time evaluation is an interpreter inside the compiler, so heavy
  computations (a table of a million entries) are slow to compile. Zig has
  the same trade-off.
- Generic code isn't checked until it's used with a type: a body that
  only works for some types is only found out when one of the others
  arrives. Guards move the error to the call; they don't check the body
  against the guard.
- There's no way to generate *declarations* by computation: a procedure
  can return a type, but not add five named constants to a namespace.
  Reflection covers most of the need; macros would cover the rest, and
  Nox has decided against them so far.

---

**Sources**

- Nox: [language reference](../../reference/language.md) (Compile time and generics),
  [`compiler/ctrun.nox`](../../../compiler/ctrun.nox) (the interpreter),
  [book, chapter 11](../../book/11-compile-time.md).
- Zig's `comptime`, which this design follows.
