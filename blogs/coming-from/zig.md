---
date: 2026-12-13
summary: Nox for Zig programmers. The closest neighbour: the same four build modes, allocators, defer, try and orelse. What maps, the false friends (starting with which pointer is read-only), and what you'll miss.
---
# Coming from Zig

Of all the languages here, Zig is the one Nox borrows from most, and
you'll recognise much of it on the first page: allocators passed by the
caller, `defer`, `try`, `orelse`, optionals, `undefined`, packed
structs, types as compile-time values, generics as procedures that
return a type, and the same four build modes under the same names
(`debug`, `safe`, `fast`, `small`). The differences are in the details,
and a few of them point the other way from what your fingers expect.

## Word for word

| Zig | Nox |
|---|---|
| `const x: i32 = 5;`, `var y = x;` | `x: i32 = 5;`, `y := x;` (locals are mutable) |
| `&x`, `p.*`, `opt.?` | `x&` or `x mut&`, `p*`, `opt?` |
| `*T`, `*const T` | `*mut T`, `*T`: read-only is the default |
| `[]const u8`, `[]T` | `*str` or `*[]u8`, `*mut []T` |
| `[*]T`, `[N]T` | `[*]T`, `[N]T` |
| `?T`, `null`, `orelse` | `?T`, `null`, `orelse` |
| `E!T`, `error{A, B}` | `Result(E, T)`, a union: `union { a:, b: u8 }` |
| `try x`, `x catch 0` | `try x`, `x.ok orelse 0` |
| `if (opt) \|v\| { }` | `if opt? => v: { }` |
| `errdefer cleanup();` | `@failed defer cleanup();`, cancelled by `break @failed;` |
| `for (xs, 0..) \|x, i\| { }` | `for x: in xs, i: in 0.. { }` (`x` is a pointer) |
| `switch (s) { .circle => \|r\| ... }` | `switch s { .circle => r: do { } }` |
| `fn List(comptime T: type) type` | `List := proc(T: type) -> type` |
| `comptime n: usize` | `n: compl usize` |
| `anytype` | `with T: type { ... }`, with guards |
| `@intCast`, `@truncate`, `@bitCast` | `T.from(x)` (checked), `T.truncate(x)`, `T.bitcast(x)` |
| `@sizeOf(T)`, `@TypeOf(x)` | `T.size`, `x.type` |
| `a +% b` | `u32.wrapping.add(a, b)`, or `using u32.wrapping;` |
| `@import("file.zig")` | `import("file.nox")` |
| `pub fn` | one `export { ... }` list per file |
| `b.addTranslateC(...)` in `build.zig` | `import("math.h")` |
| `std.debug.print("{d}\n", .{n})` | `println(f"{n}")` |
| `test "name" { }` | `test_name := proc() -> Result(Error) { }` |

## Side by side

Adding up the numbers in a line, and saying which word wasn't one. In
Zig, an error is a name and can't carry a value, so the bad word goes
out through a pointer:

```zig
const std = @import("std");

const SumError = error{ Empty, BadNumber };

fn sum(text: []const u8, bad: *[]const u8) SumError!i64 {
    var words = std.mem.tokenizeScalar(u8, text, ' ');
    var total: i64 = 0;
    var count: usize = 0;
    while (words.next()) |word| {
        const n = std.fmt.parseInt(i64, word, 10) catch {
            bad.* = word;
            return error.BadNumber;
        };
        total += n;
        count += 1;
    }
    if (count == 0) return error.Empty;
    return total;
}

pub fn main() void {
    const inputs = [_][]const u8{ "1 2 3", "4 five 6", "" };
    for (inputs) |input| {
        var bad: []const u8 = "";
        if (sum(input, &bad)) |total| {
            std.debug.print("'{s}': {d}\n", .{ input, total });
        } else |err| switch (err) {
            error.BadNumber => std.debug.print("'{s}': bad number '{s}'\n", .{ input, bad }),
            error.Empty => std.debug.print("'{s}': empty\n", .{input}),
        }
    }
}
```

In Nox, the error is a union, and a variant can hold the word:

```nox
std := import("std.nox");
using std.prelude;

SumError := union {
    empty:,
    bad_number: *str,
};

sum := proc(text: *str) -> Result(SumError, i64) {
    total: i64 = 0;
    count: usize = 0;
    with words := text.tokenize(" "&) while words mut&.next()? => word: {
        n := i64.parse(word).ok orelse return .{ .bad_number = word };
        total += n;
        count += 1;
    }
    if count == 0 { return .empty }
    return total;
};

main := proc() {
    inputs: [.]*str = ["1 2 3"&, "4 five 6"&, ""&];
    for input: in inputs {
        switch sum(input) {
            .ok => total: do { println(f"'{input}': {total}") }
            .err => e: do {
                switch e {
                    .bad_number => word: do { println(f"'{input}': bad number '{word}'") }
                    .empty do { println(f"'{input}': empty") }
                }
            }
        }
    }
};
```

```output
'1 2 3': 6
'4 five 6': bad number 'five'
'': empty
```

Both print the same three lines. The Nox version has no out-parameter,
and the f-strings are checked against their arguments while compiling,
like Zig's format strings, without the `.{ }` tuple.

## False friends

**`*T` is read-only.** Zig writes `*T` for a pointer you can write
through and `*const T` for one you can't. Nox turns that around:
`*T` reads, `*mut T` writes, and the call site says which it hands out,
`x&` or `x mut&`. A procedure that only reads never has to promise
anything.

**A string literal is a value.** `"abc"` has the type `str`, three
bytes, like a `[3]u8`. A slice of it is `"abc"&`, a `*str`, which is
what procedures take. The `&` you'll forget most is on literals passed
as arguments: `name.eq("Ada"&)`. Unlike Zig's `[]const u8`, a `str` is
always valid UTF-8: a `*str` reads as a `*[]u8` anywhere, but bytes
become text only through a check, `(*str).from(bytes)`.

**Errors are ordinary unions.** There's no global error set, no
inferred `!T`, and no `anyerror`. An error type is a union you declare,
and its variants can hold data, like `bad_number: *str` above. `try`
converts one error into another when the caller's union has a variant
that holds it, and `std.Error` is a ready-made union of everything the
standard library can return. The price is writing the union down.

**Methods live outside the type.** A struct's body holds only fields.
Methods are declared beside it, `Point.len := proc(self: Self) -> f64 { };`,
and anyone can add one, even to `i32`: the addition is visible in the
file that makes it, and travels with the type it exports.

**There's no `comptime` keyword.** Code runs at compile time when its
result is needed there: a top-level constant, an array length, a type,
a parameter of type `type` or marked `compl`. A top-level statement,
such as an `assert`, runs while compiling and stops the build if it
fails. There's no `comptime { }` block. A `for` over a type's fields
is unrolled by itself, as `inline for` would be, and a `switch` on a
`compl` value compiles only the prong it picks.

**Reading `undefined` is a compile error.** `x: T;` declares a local
with no value, as `var x: T = undefined;` does, but reading it before
every path has written it doesn't compile. For heap memory, checked
builds fill freed blocks with `0xAA`, and the `DebugAllocator` fresh
ones too, as Zig does.

**Loop captures are pointers.** `for x: in xs` gives a pointer to each
item, read-only or writable depending on `xs`, so you read `x*` and
write `x* = 0` without a separate `|*x|` form.

## What you'll miss

**`zig cc` and the bundled toolchain.** Zig ships a C compiler, with
libc for every target. Nox writes its machine code itself, and builds a
program that uses no C with nothing else installed: for Linux, x86-64
Windows, macOS on Apple silicon and WebAssembly, whichever of them you
are on. C headers, C files and the other targets need a C compiler on
your machine, and a cross one when the target is another system.

**`build.zig`.** A `build.nox` is a list, read and never run. It names
the packages a project uses, by address and hash or by path, much as
`build.zig.zon` does, and `nox fetch` gets them. It also names the
project's programs with their options, which `nox build NAME` builds, and
the [steps](../../reference/tooling.md#steps) that make some of its
files. The work of a step is an ordinary Nox program, so what you'd
write in `build.zig` goes there. What a list can't say is a condition: a
build with choices of its own is a program you write, or a script. The
steps of a package you use never run on your computer.

**Duck-typed `anytype` without ceremony.** It works the same way in a
`with T: type` block, but Nox asks you to start that block with guards
saying what `T` must support, so a wrong type gets an error at the
call that names the missing method.

## What you get for it

- Errors that carry data, and `try` that converts between them.
- Closures: a procedure written inside another can use its locals
  (they can't escape it, and nothing is allocated).
- Default parameter values: `add := proc(a: i8, b: i8 = 1) -> i8`.
- f-strings, `f"{x#.2}"`, that allocate nothing.
- Definite assignment instead of reading `undefined`.
- One kind of procedure for blocking and evented I/O: code takes a
  `Stream` and works with either.
- `nox audit`, which lists every place in a program the compiler can't
  check, and `nox stack`, which gives the most stack each procedure can
  use.

The [tour](../../learn/tour.md) covers the language in one page, and
the [comparison with Zig](../../compare/zig.md) goes feature by feature.
