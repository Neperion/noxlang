---
date: 2026-12-12
summary: `f"..."` is a value that prints itself, so formatting needs no allocator.
was: docs/blog/own/format-strings.md
---
# An f-string that allocates nothing

`f"{user} failed {n} times"` looks like Python, and in Python it builds a
new string. In a language without a garbage collector, a new string means
an allocation, which means an allocator, which means someone frees it.
C avoids that with `printf`'s varargs, and pays with no type checking.
C++20's `std::format` returns a `std::string`. Rust's `format!` allocates
a `String`, while `println!` and `write!` don't, through `format_args!`,
a macro that borrows the values and formats them later.

Nox's f-strings work like Rust's `format_args!`, as a part of the
language instead of a macro. This post is about how.

## Two kinds of f-string

**All values known at compile time**: the compiler formats it, and the
result is an ordinary string, like a literal (a `str` in a constant, a
`*str` elsewhere). It works anywhere a string does, including `require`
messages and constants:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

VERSION := 3;
BANNER := f"nox v{VERSION}, {u64.bits}-bit counters";

test_folded := proc() -> Result(Error) {
    try expect(BANNER&.eq("nox v3, 64-bit counters"&));
    return .ok;
};
```

**Some values known only at run time**: the f-string is a value of type
`Format`, and nothing is formatted yet. A `Format` is two words: a
pointer to the *values*, copied into a small block of the current stack
frame, and a pointer to a *formatting procedure* the compiler generated
for this particular f-string. The procedure knows the text pieces, the
types and the format specifiers; the values are just bytes.

A `Format` is passed to whatever writes it: `println(f)`, `w.print(f)`,
`s.print(a, f)`, `f.write_to(buf)`, `f.allocate(a)`, `f.len()`. The
receiver calls the formatting procedure, which writes the text straight
into the receiver's buffer: stdout's buffer, a file writer's buffer, the
end of a `String`, a stack array. One pass, no intermediate string.

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

warn := proc(message: Format) {
    println(f"warning: {message}");            // a Format inside another Format
};

test_runtime := proc() -> Result(Error) {
    user := "ada"&;
    n := 3;
    warn(f"{user} failed {n} times");          // no allocation anywhere
    buf: [32]u8;
    text := try f"{user}:{n#03}".write_to(buf mut&);
    try expect(text.eq("ada:003"&));
    try expect(f"{user}:{n}".len() == 5);      // counted, not built
    return .ok;
};
```

## The formatter is a Nox library

The formatting procedure the compiler generates is short: for each
`{value#spec}` it calls `format.write(T, buffer, value, spec)`, a
generic procedure in `lib/builtin/format.nox`. That procedure handles
integers and floats itself, and *everything else by reflection*: a
struct is its name and its fields, a union its active variant, an
optional `null` or its value, an array its items. It's the `for f: in
T.fields` loop from chapter 13 of the book, unrolled per type at compile
time.

So `println(p)` for any struct `p` just works, and the compiled code for
it is a fixed sequence of writes, specialized for that struct, with no
runtime type information and nothing for the type's author to write.

## The rule that makes it safe

A `Format` points at values in the stack frame of the procedure that
wrote it. If it outlived that frame, it would point at garbage. So Nox
forbids keeping one: a variable, a field, a global, an array element or
a return value can't hold a `Format`.

<!-- fragment -->
```nox
line := f"{n} items";
```

```text
error: an f-string can't be kept in variable 'line': it points to the values it prints
note: pass it straight to what writes it out: `println(f"...")`, `w.print(f"...")`, or a parameter of type `Format`
```

A *parameter* can hold one, which is what lets `warn` above take a
message and pass it on. In Rust the borrow checker watches over
`format_args!`, and since Rust 1.89 it even allows keeping one in a
variable while the values live. Nox has no borrow checker, so its rule is
blunter: down is fine, through any number of procedures, and everything
else is an error that says what to do.

When you do need to keep the text, say so and say where:
`f.allocate(a)` for new memory, `f.write_to(buf)` for a buffer of yours,
`s.print(a, f)` to append to a `String`.

## Strings are Formats too

A string value converts to a `Format` (a formatting procedure that writes
one string), so a procedure taking a `Format` takes ordinary strings as
well; a `*str` is dereferenced first, `text*`. `std.panic` takes a `Format`, so `panic("bad state")` and
`panic(f"bad index {i} of {n}")` both work, and the second formats only
if the panic actually happens.

## What it costs

- Each f-string with run-time values generates one small procedure. A
  program with thousands of different f-strings has thousands of them,
  each a handful of calls.
- Floats are written by Ryu (shortest text that reads back exactly), in
  Nox, and so are floats of a given precision. Nothing calls `snprintf`,
  so a chip without a C library prints them too.
- A type prints by structure unless asked otherwise. A type that wants
  another look has a method returning `Format.from(self, write&)`, and
  callers ask for it: `f"{p&.fmt()}"`.

That last one was a deliberate choice, compared to Rust's `Display`. A
hook (`if T.has.method("format", ...)`, call it) would be cheap to add,
since the formatter is Nox code, but it would make every f-string a
possible call into user code, and a type gaining such a method would
silently change what existing f-strings print and whether they can still
be formatted at compile time. With `Format.from`, the call is written
where it happens, and the procedure still runs only when the receiving
procedure writes the text out, as for any `Format`.

---

**Sources**

- Nox: [language reference](../../reference/language.md) (Format strings at run time),
  [`lib/builtin/format.nox`](../../../lib/builtin/format.nox), [`compiler/cgen_expr.nox`](../../../compiler/cgen_expr.nox) (`Gen.format`),
  [`compiler/fstring.nox`](../../../compiler/fstring.nox).
- Rust's [`format_args!`](https://doc.rust-lang.org/std/macro.format_args.html).
