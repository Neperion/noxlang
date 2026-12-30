---
date: 2026-12-13
summary: Where a variable's type comes from, a sum that doesn't fit, a comparison that won't compile, a loop of defers, and an expression that prints its own order.
---
# Five to start with

Five short programs. Read each one, decide what happens, then open the
answer. Every program here goes through the compiler when the site is
built, and the answers show what the compiler or the program actually
said. You can also open each one in the playground with the ▶ button and
argue with it there.

## 1. Who decides `x`?

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    x := 200;
    println(f"{x + x}");
    small: u8 = x;
    println(f"{small}");
};
```

Does it print `400` and then `200`?

<details><summary>Answer</summary>

It doesn't compile, and the error points at the line *before* the one
that causes it:

```text
example.nox:6:18: error: value 400 does not fit in 'u8' (0..255)
        println(f"{x + x}");
                     ^
1 error
```

`x := 200` doesn't give `x` a type yet. Like Rust, Nox lets the uses of
an untyped local decide, and the decision holds for the whole
procedure, not from that line on: `small: u8 = x` makes `x` a `u8`
everywhere, including the line above it. Nothing ever changes `x`, so
the compiler also knows its value, and `200 + 200` in a `u8` is an
overflow it can see without running anything.

If nothing had decided, `x` would have been an `i32` and the program
would print `400`. To keep it that way, say so: `x: i32 = 200`, and
`small: u8 = u8.from(x)`.

</details>

## 2. A sum that doesn't fit

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

add := proc(a: u8, b: u8) -> u8 {
    return a + b;
};

main := proc() {
    for n: u8 in [100, 200] {
        println(f"{add(n, 100)}");
    }
};
```

In C, `a + b` on two `uint8_t` is computed in `int`, so the sum is 300,
and the `return` then wraps it to 44. What does Nox do?

<details><summary>Answer</summary>

It prints one sum, then stops:

```text
200
panic: integer overflow
    at example.nox:5:14
```

Nox has no integer promotion: `u8 + u8` is a `u8`, and a result that
doesn't fit is an error. This time the values come from a loop, and only
one turn of it goes wrong, so the check happens at run time (in `debug`
and `safe` builds; `fast` and `small` drop it, and an overflow is then
undefined behaviour, as in C's signed arithmetic). A plain
`add(200, 100)` can only fail, so it doesn't compile: the error is where
the call is, and says what the sum would be. When wrapping is what you
want, ask for it:
`u8.wrapping.add(a, b)` gives 44, and `u8.saturating.add(a, b)` gives
255.

</details>

## 3. Same letters, same answer?

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    a := "nox"&;
    buffer := [3]u8{ 'n', 'o', 'x' };
    b := (*str).from(buffer&[..]);       // (checked: bytes become text)
    println(f"{a == b} {a.eq(b)}");
};
```

`a` points at a string literal, `b` at three bytes on the stack. Is it
`false true`, or `true true`?

<details><summary>Answer</summary>

Neither: the compiler refuses the `==`.

```text
example.nox:8:18: error: '==' can't compare slices ('*str'): compare the contents, `a.eq(b)`, or the pointers, `a.ptr == b.ptr`
        println(f"{a == b} {a.eq(b)}");
                     ^
1 error
```

Both readings of `==` on a slice are reasonable, and each is the wrong
one half of the time, so Nox has neither. Say which you mean:
`a.eq(b)` (or `std.mem.eql`) compares the bytes, and `a.ptr == b.ptr`
compares where they are. With the `==` gone, the program prints `true`.

</details>

## 4. Defer in a loop

```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    for i: in 0..3 {
        defer println(f"defer {i}");
        println(f"body {i}");
    }
};
```

A Go programmer expects the three bodies first, then the defers
backwards: `defer 2`, `defer 1`, `defer 0`. Is that what happens?

<details><summary>Answer</summary>

```output
body 0
defer 0
body 1
defer 1
body 2
defer 2
```

In Go, `defer` belongs to the function: everything deferred waits for
the function to return. In Nox, as in Zig, it belongs to the block it's
written in, and the body of a loop is a block that ends at every
iteration. So a `defer` that closes a file opened in the loop closes it
before the next one opens, which is usually what the loop needs, and a
loop of 100,000 iterations doesn't pile up 100,000 pending calls.

</details>

## 5. Which runs first?

```nox
std := import("std.nox");
using std.prelude;

show := proc(n: i32) -> i32 {
    print(f"{n} ");
    return n;
};

main := proc() {
    x := show(1) - show(2) * show(3);
    println(f"= {x}");
};
```

`*` binds tighter than `-`, so is it `2 3 1 = -5`?

<details><summary>Answer</summary>

```output
1 2 3 = -5
```

Precedence decides how the results combine, not when the operands are
computed. Nox computes operands, arguments included, from left to right,
always. In C the order of `show(1)`, `show(2)` and `show(3)` is
unspecified, and different compilers (or the same one at another
optimization level) can print them differently. So when Nox builds a
program through C, it writes C that leaves the C compiler no choice: the
left operand's result goes into a temporary, sequenced before the right
one by C's comma operator (`o_0 = f_show(1), ...`).

</details>
