---
title: Lists
summary: List is a growable array that takes its allocator at each call.
---
`List(T)` is an array that grows. `.{ }` is an empty one, and `elems` is
the slice of what is in it.

A list doesn't keep an allocator. The calls that may need memory take one,
`squares mut&.append(a, 4)`, and the others don't, so the code shows which
is which.

`drop` frees the list's memory; `defer` it right after the declaration.

**Your turn.** Fill `squares` with the squares of 1 to 5.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    squares: List(i32) = .{ };
    defer squares mut&.drop(a);

    try squares mut&.append(a, 1);
    try squares mut&.append(a, 4);

    for s: in squares.elems { print(f"{s*} ") }
    println(f"make {squares&.len()} squares");
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    squares: List(i32) = .{ };
    defer squares mut&.drop(a);

    for n: i32 in 1..=5 {
        try squares mut&.append(a, n * n);
    }

    for s: in squares.elems { print(f"{s*} ") }
    println(f"make {squares&.len()} squares");
    return .ok;
};
```

```output
1 4 9 16 25 make 5 squares
```
