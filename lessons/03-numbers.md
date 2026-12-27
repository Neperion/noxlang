---
title: Numbers
summary: Integer and float types in Nox, conversions between them, and what happens when a number does not fit.
---
Number types say their size: `u8` is 0 to 255, `i32` has 32 bits and a
sign, `f64` is a float. `usize` counts and indexes things.

A type that holds every value of another takes them as they are: a `u8`
goes into a `u16`. The other way is written out, `u8.from(x)`, and stops
the program when `x` doesn't fit.

Sums that don't fit stop the program too, instead of wrapping round in
silence. `u8.wrapping.add(a, b)` wraps, for when you want that. (Builds with
`-O fast` leave these checks out, once a program has been tested with
them.)

**Your turn.** 200 and 100 are fine as `u8`, but their sum isn't. The
compiler sees it before the program even runs. Make `sum` a `u16`, by
turning one of the two into one first.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    morning: u8 = 200;
    evening: u8 = 100;
    sum := morning + evening;
    println(f"{sum} visitors, in a {sum.type}");
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    morning: u8 = 200;
    evening: u8 = 100;
    sum := u16.from(morning) + evening;
    println(f"{sum} visitors, in a {sum.type}");
};
```

```output
300 visitors, in a u16
```
