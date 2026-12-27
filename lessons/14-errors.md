---
title: Errors
summary: A procedure that can fail returns a Result, and try passes the error on.
---
A procedure that can fail returns `Result(E, T)`: a `T` in `ok`, or an
error of type `E` in `err`. An error is an ordinary value, usually a union
of what can go wrong, and it can carry details.

`try` takes the value out of a result. When there is an error instead, it
returns that error from the procedure it stands in.

`r.ok` and `r.err` can be asked for as optionals are: `r.ok orelse 0`, `if
r.err => e: { ... }`.

**Your turn.** `add` should read both numbers and return their sum. Read
the second one with `try` too.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

add := proc(a: *str, b: *str) -> Result(std.ParseIntError, i32) {
    x := try i32.parse(a);
    return x;
};

show := proc(a: *str, b: *str) {
    switch add(a, b) {
        .ok => sum: do { println(f"{a} + {b} = {sum}") }
        .err => e: do { println(f"{a} + {b}: {e.describe()}") }
    }
};

main := proc() {
    show("40"&, "2"&);
    show("5"&, "-6"&);
    show("40"&, "two"&);
    show("1"&, "9999999999"&);
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

add := proc(a: *str, b: *str) -> Result(std.ParseIntError, i32) {
    x := try i32.parse(a);
    y := try i32.parse(b);
    return x + y;
};

show := proc(a: *str, b: *str) {
    switch add(a, b) {
        .ok => sum: do { println(f"{a} + {b} = {sum}") }
        .err => e: do { println(f"{a} + {b}: {e.describe()}") }
    }
};

main := proc() {
    show("40"&, "2"&);
    show("5"&, "-6"&);
    show("40"&, "two"&);
    show("1"&, "9999999999"&);
};
```

```output
40 + 2 = 42
5 + -6 = -1
40 + two: not a digit
1 + 9999999999: the number is too large for its type
```
