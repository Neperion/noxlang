---
title: Optionals
summary: A value that may be missing has a type that says so, and has to be asked for.
---
`?usize` is a `usize` or `null`. No other type can be `null`: a `*i32`
always points to an `i32`.

`x?` takes the value out, and stops the program when there is none. Two
ways ask first:

- `if x? => i: { ... }` runs the block with the value in `i`, if there is
  one. It can have an `else`.
- `x? orelse 0` is the value, or 0 when there is none.

**Your turn.** There is no 9 in the list, so the program stops. Make
`report` print `9 isn't there` instead, and the same for any other
number that is missing.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

find := proc(items: *[]i32, wanted: i32) -> ?usize {
    for item: in items, i: in 0.. {
        if item* == wanted { return i }
    }
    return null;
};

report := proc(items: *[]i32, wanted: i32) {
    println(f"{wanted} is at {find(items, wanted)?}");
};

main := proc() {
    items: [3]i32 = [5, 7, 3];
    for wanted: i32 in [7, 9, 5, 4] {
        report(items&, wanted);
    }
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

find := proc(items: *[]i32, wanted: i32) -> ?usize {
    for item: in items, i: in 0.. {
        if item* == wanted { return i }
    }
    return null;
};

report := proc(items: *[]i32, wanted: i32) {
    if find(items, wanted)? => i: {
        println(f"{wanted} is at {i}");
    } else {
        println(f"{wanted} isn't there");
    }
};

main := proc() {
    items: [3]i32 = [5, 7, 3];
    for wanted: i32 in [7, 9, 5, 4] {
        report(items&, wanted);
    }
};
```

```output
7 is at 1
9 isn't there
5 is at 0
4 isn't there
```
