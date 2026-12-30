---
date: 2026-12-13
summary: Nox for C programmers. What maps one to one, the false friends that look like C and behave differently, and what you'll miss in the first week.
---
# Coming from C

You already know most of Nox. It has C's machine model: values laid out
in memory, pointers you take and follow yourself, no garbage collector,
no hidden allocation, no exceptions. It calls C directly, headers
included. This phrasebook starts with what translates
word for word, then the false friends, then what you'll miss.

## Word for word

| C | Nox |
|---|---|
| `int32_t x = 5;` | `x: i32 = 5;` |
| `uint8_t`, `int64_t`, `size_t`, `double` | `u8`, `i64`, `usize`, `f64` |
| `struct point { int x, y; };` | `Point := struct { x: i32, y: i32 };` |
| `&x`, `*p` | `x&` (read-only) or `x mut&`, and `p*` |
| `p->x` | `p*.x` |
| `const int *p`, `int *p` | `*i32`, `*mut i32` |
| `char *s` with a length beside it | `*str` (text: valid UTF-8) or `*[]u8` (any bytes), which carry their length |
| `for (size_t i = 0; i < n; i++)` | `for i: in 0..n` |
| `while (c) { ... }` | `while c { ... }` |
| `c ? a : b` | `a if c else b` |
| `#include <math.h>` | `math := import("math.h");` |
| `extern int abs(int);` | `extern abs: proc(x: c.int) -> c.int;` |
| `static char buf[4096];` (file scope) | `static buf: [4096]u8 = [0].repeat(4096);` |
| `printf("%d items\n", n);` | `println(f"{n} items");` |
| `enum color { RED, GREEN };` | `Color := union { red:, green: };` |
| `malloc`, `free` | `a.alloc(T, n)`, `a.free(p)` on an `Allocator` |
| `goto cleanup;` | `defer` |

Types come after names, and every declaration uses `:`. `x := 5;` lets
the uses of `x` decide its type. A procedure is a value like any other,
declared the same way: `count := proc(...) { ... };`.

A small C program:

```c
#include <stdio.h>
#include <string.h>

struct stats { int letters, digits, other; };

static void count(const char *s, struct stats *out) {
    for (size_t i = 0; i < strlen(s); i++) {
        char c = s[i];
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z')) out->letters++;
        else if (c >= '0' && c <= '9') out->digits++;
        else out->other++;
    }
}

int main(void) {
    struct stats st = {0};
    count("Route 66, exit 7", &st);
    printf("%d letters, %d digits, %d other\n", st.letters, st.digits, st.other);
    return 0;
}
```

and the same in Nox:

```nox
std := import("std.nox");
using std.prelude;

Stats := struct { letters: u32 = 0, digits: u32 = 0, other: u32 = 0 };

count := proc(s: *str, out: *mut Stats) {
    for c: in s {
        if c* >= 'a' and c* <= 'z' or c* >= 'A' and c* <= 'Z' {
            out*.letters += 1;
        } else if c* >= '0' and c* <= '9' {
            out*.digits += 1;
        } else {
            out*.other += 1;
        }
    }
};

main := proc() {
    st: Stats = .{ };
    count("Route 66, exit 7"&, st mut&);
    println(f"{st.letters} letters, {st.digits} digits, {st.other} other");
};
```

```output
9 letters, 3 digits, 4 other
```

The differences are small and all on purpose. `for c: in s` walks the
string, so there's no index to get wrong and no `strlen` on every round.
Iterating a slice gives a pointer to each item, hence `c*`. `out` is
`*mut Stats` because `count` writes through it, and the caller says so
too: `st mut&`. Fields can have defaults, so `.{ }` is the zeroed
struct. Logic is written `and`, `or` and `!`.

## False friends

These look like C and don't behave like it.

**Small integers aren't promoted.** In C, `a + b` on two `uint8_t` is
computed in `int`. In Nox, `u8 + u8` is a `u8`, and going past 255 is
an overflow, which `debug` and `safe` builds stop at:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

average := proc(a: u8, b: u8) -> u8 {
    return (a + b) / 2;
};

main := proc() {
    for a: u8 in [100, 200] {
        println(f"{average(a, 100)}");
    }
};
```

```text
100
panic: integer overflow
    at example.nox:5:15
```

(A call that can only overflow, `average(200, 100)`, doesn't compile.)

Say where the room comes from. Widening is implicit, narrowing is
checked with `T.from`:

```nox
std := import("std.nox");
using std.prelude;

average := proc(a: u8, b: u8) -> u8 {
    wide: u16 = a;
    return u8.from((wide + b) / 2);
};

main := proc() {
    println(f"{average(200, 100)}");
};
```

```output
150
```

When wrapping is what you want, ask for it: `u8.wrapping.add(a, b)`.
There are `saturating` and `checked` namespaces too.

**Arrays are values.** They don't decay to pointers. `b := a` copies the
array, and so does passing one to a procedure:

```nox
std := import("std.nox");
using std.prelude;

zero_first := proc(xs: [3]i32) -> [3]i32 {
    xs[0] = 0;
    return xs;
};

main := proc() {
    a := [1, 2, 3];
    b := a;
    b[0] = 9;
    c := zero_first(a);
    println(f"{a} {b} {c}");
};
```

```output
[1, 2, 3] [9, 2, 3] [0, 2, 3]
```

To let a procedure change the caller's array, pass a pointer to it
(`a mut&`), or a slice of it (`a mut&[..]`).

**Strings are slices, not zero-terminated.** A string is a pointer and a
length. `"Ada".len` is 3 and no byte holds a 0. For C, the type
`c.str` is C's `const char *`, and a string literal converts to it with
its 0 added. Comparing contents is a method: `==` on slices doesn't
compile, since it would be ambiguous between comparing addresses and
comparing contents.

```nox
std := import("std.nox");
using std.prelude;
c := import("c");

extern strlen: proc(s: c.str) -> c.size_t;

main := proc() {
    name: *str = "Ada"&;
    println(f"{name.len} {name.eq("Ada"&)} {strlen("Ada")}");
};
```

```output
3 true 3
```

**Conditions are `bool`.** `if count`, `while p` and `if !ptr` don't
compile. Write `count != 0`, and test an optional pointer with
`if p? => q: { ... }`, which also names what's inside. And a local
read before anything was written to it is a compile error, not
whatever was on the stack:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    count: u32 = 3;
    if count { println("some") }
    n: i32;
    println(f"{n}");
};
```

```text
example.nox:6:8: error: condition must be a bool, found 'u32'
```

**Evaluation order is defined.** C leaves the order of `f() + g()` to
the compiler. Nox evaluates left to right, always (the fifth of
[these puzzles](../puzzlers/five-to-start.md) shows it).

**Structs have no fixed layout.** The compiler may reorder fields to
save padding, as Rust does. For a layout C or a file format depends on,
write `struct.ordered`, which keeps C's, or `struct.packed`.

**`switch` doesn't fall through,** and it must cover every case (or
say `else`). A prong can list several values, `1, 2, 3 do { ... }`, or a
range, `5..=100 do { ... }`.

**Division by zero and over-wide shifts** stop a checked build with a
message, and in `fast` builds they're undefined behaviour, as in C.

## What you'll miss

**The preprocessor.** There are no macros. Constants are declarations,
`if builtin.target.os == .windows` drops the branch other targets don't
build, and procedures can run while compiling to compute tables or
types. Header import still reads C's `#define`s for you.

**`i++` and assignments inside expressions.** `i += 1` is a statement,
and so is every assignment: `while ((c = getc(f)) != EOF)` becomes a
loop with the read inside.

**Pointer arithmetic on every pointer.** `*T` points to one item. Only
many-item pointers, `[*]T`, do arithmetic, and most code uses slices
instead.

**Implicit conversions.** Widening is implicit (`u8` into `u16`, `i32`
into `i64`); anything that can lose a value goes through `T.from`
(checked), `T.truncate` or `T.bitcast`.

**Variadic procedures of your own.** C's variadic functions can still
be called.

## What you get for it

- `defer` for cleanup, run on every exit of the block.
- Errors as values, `Result(E, T)`, passed up with `try`, with a trace
  of where they went in checked builds.
- Optionals, `?T`, that cost nothing for pointers.
- Slices that know their length, and bounds checks you can see in the
  C (`nox c`).
- Generics and code that runs while compiling, in plain Nox.
- f-strings that allocate nothing.
- Tests in the language: `nox test file.nox`.
- Every C library, through its header, at the cost of a C call.

The [tour](../../learn/tour.md) covers the rest in one page, and
[the book](../../book/README.md) in eighteen chapters.
