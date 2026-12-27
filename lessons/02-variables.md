---
title: Variables
summary: Declaring names in Nox: types that are inferred, constants outside procedures, f-strings.
---
Inside a procedure, `:=` makes a variable. Its type comes from its value,
or stands after the colon: `pears: i32 = 4`. `=` and `+=` change it.

Outside procedures, `:=` makes a constant.

`f"..."` is an f-string: what stands between braces is printed in its
place.

`using std.prelude;` brings in the names most programs use, so that
`println` needs no `std.` before it.

**Your turn.** The compiler warns that `pears` is never used, and it is
right: they are missing from the total. Add them.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

SHOP := "the corner shop";

main := proc() {
    apples := 3;
    pears: i32 = 4;
    total := apples;
    println(f"{total} pieces of fruit from {SHOP}");
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

SHOP := "the corner shop";

main := proc() {
    apples := 3;
    pears: i32 = 4;
    total := apples;
    total += pears;
    println(f"{total} pieces of fruit from {SHOP}");
};
```

```output
7 pieces of fruit from the corner shop
```
