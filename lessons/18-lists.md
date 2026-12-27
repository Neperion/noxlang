---
title: Lists
summary: List is a growable array that takes its allocator at each call.
---
`List(T)` is an array that grows. `.{ }` is an empty one, and `elems` is
the slice of what is in it.

A list doesn't keep an allocator. The calls that may need memory take one,
`list.append(a, 4)`, and the others don't, so the code shows which is
which.

`drop` frees the list's memory; `defer` it right after the declaration.

**Your turn.** `add_squares` always adds 1 and 4. Make it add the squares of 1
up to `count`. (The numbers of `for n: i32 in 1..=count` are `i32`, as
`count` is.)

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

add_squares := proc(a: Allocator, list: *mut List(i32), count: i32) -> Result(Error) {
    try list.append(a, 1);
    try list.append(a, 4);
    return .ok;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    for count: i32 in [2, 5, 9] {
        squares: List(i32) = .{ };
        defer squares mut&.drop(a);
        try add_squares(a, squares mut&, count);

        for s: in squares.elems { print(f"{s*} ") }
        println(f"make {squares&.len()} squares");
    }
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

add_squares := proc(a: Allocator, list: *mut List(i32), count: i32) -> Result(Error) {
    for n: i32 in 1..=count {
        try list.append(a, n * n);
    }
    return .ok;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    for count: i32 in [2, 5, 9] {
        squares: List(i32) = .{ };
        defer squares mut&.drop(a);
        try add_squares(a, squares mut&, count);

        for s: in squares.elems { print(f"{s*} ") }
        println(f"make {squares&.len()} squares");
    }
    return .ok;
};
```

```output
1 4 make 2 squares
1 4 9 16 25 make 5 squares
1 4 9 16 25 36 49 64 81 make 9 squares
```
