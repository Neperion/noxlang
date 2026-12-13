---
date: 2026-12-12
summary: Freeing a value makes it undefined, so the "used before assigned" check catches use after free.
was: docs/blog/own/undefined.md
---
# Use after free, caught by "used before assigned"

Every compiler for a language with variables already does one piece of
dataflow analysis: "is this variable assigned on every path before it's
read?" Nox reuses that check to catch a large class of use-after-free
bugs, with no borrow checker, no destructors and no annotations. The
trick is one keyword, `undefined`, and one convention.

## `undefined` is a state

In Zig, `x: T = undefined` declares a variable without initializing it.
Nox has the same spelling, with a twist: `undefined` is not a value. It
can't be read, compared or passed; it can only be *assigned*, and
assigning it puts the variable back in the state it was in before its
first assignment. So the compiler's existing check applies:

<!-- fragment -->
```nox
x: u32 = undefined;
print(x);                      // error: 'x' is used before it is initialized
x = 4;
print(x);                      // fine
x = undefined;
print(x);                      // error: 'x' is used after it was made undefined
```

Nothing new to learn for the reader: an undefined variable is one that
isn't assigned.

## The convention: `drop` ends with `this* = undefined;`

A type that owns memory frees it in a `drop` method, and every `drop` in
the standard library ends the same way:

<!-- fragment -->
```nox
List(T).drop := proc(this: *mut Self, a: Allocator) {
    if this*.capacity > 0 {
        a.free(this*.elems.ptr[0..this*.capacity]);
    }
    this* = undefined;
};
```

When a procedure's body ends by undefining what one of its pointer
parameters points to, the compiler records it. At every call, the
variable passed as `x mut&` for that parameter becomes undefined in the
caller. So:

<!-- fragment -->
```nox
names: List(*str) = .{ };
try names mut&.append(a, "ada"&);
names mut&.drop(a);
println(names.elems[0]*);
```

```text
error: 'names' is used after it was made undefined
```

That's a use-after-free, reported at compile time, by the
"used before assigned" check every compiler has. Assigning the variable
again (`names = .{ };`) makes it usable, exactly as you'd expect.

Your own types get the same protection by following the same
convention:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

Buffer := struct { bytes: *mut []u8 };

Buffer.new := proc(a: Allocator, n: usize) -> Result(AllocError, Self) {
    return .{ .bytes = try a.alloc(u8, n) };
};

Buffer.drop := proc(this: *mut Self, a: Allocator) {
    a.free(this*.bytes);
    this* = undefined;           // callers' variables are undefined after drop
};

test_reuse := proc() -> Result(Error) {
    a := std.testing.allocator;
    b := try Buffer.new(a, 16);
    b mut&.drop(a);
    b = try Buffer.new(a, 32);   // assigned again: usable
    defer b mut&.drop(a);
    try expect(b.bytes.len == 32);
    return .ok;
};
```

## What it doesn't catch, and the backstop

The analysis is the same simple one as for initialization, so it has the
same limits: it sees one procedure at a time, it follows variables, not
copies of pointers, and it doesn't follow a loop into its next turn. A
second pointer to the freed list, or a `drop` in another procedure, gets
past it.

For those, there's a runtime backstop, also borrowed from Zig. In
`debug` and `safe` builds, assigning `undefined` really writes `0xAA`
into every byte. A freed list's length becomes `0xAAAAAAAAAAAAAAAA`, a
pointer becomes `0xAAAA...`, which no allocator ever returns. A read the
compiler couldn't see then produces a value that's *obviously* wrong (or
an immediate crash), instead of a plausible stale one that works in
tests and fails in production:

```nox
std := import("std.nox");
builtin := import("builtin");
using std.prelude;
using std.testing;

poison := proc(x: *mut u32) {
    x* = undefined;
};

test_poison := proc() -> Result(Error) {
    if builtin.mode != .debug and builtin.mode != .safe { return skip("checked builds only"&) }
    n: u32 = 7;
    p := n mut&;
    poison(p);                   // through a copy of the pointer: the compiler can't follow it
    try expect(n == 0xAAAA_AAAA);
    return .ok;
};
```

In `fast` builds the write disappears, so the convention costs nothing
where speed matters.

## Statics and fields

The same keyword covers the other places "no value yet" makes sense:

- `static buffer: [65536]u8 = undefined;` reserves memory without putting
  64 KiB of zeros in the executable;
- a struct field can default to `undefined` (`items: [N]T = undefined`),
  so that a literal may leave it out: the ring buffer whose slots are
  filled later, without inventing a zero `T`.

## Why it fits Nox

Rust solves use-after-free completely, with ownership and lifetimes. It's
a real achievement, and it costs a lot of language. C solves nothing.
Nox's position, the same as for lifetimes ([book, chapter 9](../../book/09-memory.md)),
is: report what can be known for sure, cheaply, and make the rest loud at
run time. `undefined` is the cleanest example of that position, because
it adds no new analysis at all, only a new way to reach an old one.

## Where it falls short

- It's a convention. A `drop` that forgets `this* = undefined;` loses the
  protection silently. A lint ("a method named `drop` that doesn't
  undefine its receiver") would close that.
- The "not in a branch" rule is strict: a `drop` that undefines `this`
  only on one path doesn't count, because then the caller's variable
  would be undefined only sometimes.
- It catches the *variable*, not the memory: `q := names; names mut&.drop(a);
  q.elems` compiles. The `0xAA` backstop helps only if `q` and `names`
  shared the poisoned bytes, which, for a struct copied by value, they
  don't.

---

**Sources**

- Nox: [language reference](../../reference/language.md) (Declarations: `undefined`),
  [`compiler/check.nox`](../../../compiler/check.nox) (`undefines_param`), [`compiler/check_expr.nox`](../../../compiler/check_expr.nox)
  (`make_undefined`), [`lib/std/list.nox`](../../../lib/std/list.nox) (`drop`).
- Zig's `undefined` and its `0xAA` fill in debug builds, which Nox
  follows.
