---
title: Generics
summary: with T: type makes a procedure work for any type, and a type can be the result of a procedure.
---
`with T: type { ... }` declares procedures for any type `T`. Which one it
is comes from the arguments: `larger(3, 9)` is about integers and
`larger("a"&, "b"&)` about text.

A type is a value while compiling, so a generic type is a procedure that
returns one. `Pair(i32)` runs it.

`require(...)` says what a type must be able to do. A call with another
one is refused where it is made, with the reason.

**Your turn.** Write `Pair(T).swapped`, which returns the pair the other
way round.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

Pair := proc(T: type) -> type {
    return struct { first: T, second: T };
};

with T: type {
    require(T.is.number());

    larger := proc(a: T, b: T) -> T {
        return a if a > b else b;
    };

    Pair(T).sum := proc(self: Self) -> T {
        return self.first + self.second;
    };
}

main := proc() {
    println(f"{larger(3, 9)} {larger(2.5, 1.5)}");
    p: Pair(i32) = .{ .first = 40, .second = 2 };
    println(f"{p.sum()} {p.swapped().first} {p.swapped().second}");
    q: Pair(f64) = .{ .first = 0.5, .second = 1.25 };
    println(f"{q.sum()} {q.swapped().first} {q.swapped().second}");
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

Pair := proc(T: type) -> type {
    return struct { first: T, second: T };
};

with T: type {
    require(T.is.number());

    larger := proc(a: T, b: T) -> T {
        return a if a > b else b;
    };

    Pair(T).sum := proc(self: Self) -> T {
        return self.first + self.second;
    };

    Pair(T).swapped := proc(self: Self) -> Self {
        return .{ .first = self.second, .second = self.first };
    };
}

main := proc() {
    println(f"{larger(3, 9)} {larger(2.5, 1.5)}");
    p: Pair(i32) = .{ .first = 40, .second = 2 };
    println(f"{p.sum()} {p.swapped().first} {p.swapped().second}");
    q: Pair(f64) = .{ .first = 0.5, .second = 1.25 };
    println(f"{q.sum()} {q.swapped().first} {q.swapped().second}");
};
```

```output
9 2.5
42 2 40
1.75 1.25 0.5
```
