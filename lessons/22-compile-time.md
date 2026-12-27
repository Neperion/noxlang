---
title: While compiling
summary: Constants are computed by running ordinary Nox code during compilation.
---
The compiler can run your procedures. A constant such as `CUBES` needs its
value before the program exists, so `cubes()` runs while compiling, and the
program starts with the finished table in it.

There is no special language for this: `cubes` is an ordinary procedure and
could be called from `main` as well.

A statement outside every procedure runs while compiling too. With
`std.assert`, it checks the program itself, and a false one stops the
build.

**Your turn.** The build stops, because the table holds squares. Make it
hold cubes.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

cubes := proc() -> [10]u32 {
    table: [10]u32;
    for item: in table mut&, i: u32 in 0.. {
        item* = i * i;
    }
    return table;
};

CUBES := cubes();
std.assert(CUBES[3] == 27);

main := proc() {
    println(CUBES);
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

cubes := proc() -> [10]u32 {
    table: [10]u32;
    for item: in table mut&, i: u32 in 0.. {
        item* = i * i * i;
    }
    return table;
};

CUBES := cubes();
std.assert(CUBES[3] == 27);

main := proc() {
    println(CUBES);
};
```

```output
[0, 1, 8, 27, 64, 125, 216, 343, 512, 729]
```
