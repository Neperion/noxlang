---
title: Procedures
summary: Writing procedures in Nox: parameters, results and default values.
---
A procedure names its parameters with their types, and after `->` the type
of its result. `return` gives the result back.

A parameter can have a default: `greet("Ada"&)` leaves out the second one.

The order of declarations doesn't matter: `main` may call procedures that
come after it.

**Your turn.** `is_prime` says yes to everything. Make it return `false`
when some number from 2 up to `n - 1` divides `n`.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    greet("Ada"&);
    greet("Grace"&, "Good morning"&);
    for n: i32 in 2..30 {
        if is_prime(n) { print(f"{n} ") }
    }
    println("");
};

greet := proc(name: *str, words: *str = "Hello"&) {
    println(f"{words}, {name}!");
};

is_prime := proc(n: i32) -> bool {
    return true;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    greet("Ada"&);
    greet("Grace"&, "Good morning"&);
    for n: i32 in 2..30 {
        if is_prime(n) { print(f"{n} ") }
    }
    println("");
};

greet := proc(name: *str, words: *str = "Hello"&) {
    println(f"{words}, {name}!");
};

is_prime := proc(n: i32) -> bool {
    for d: in 2..n {
        if n % d == 0 { return false }
    }
    return true;
};
```

```output
Hello, Ada!
Good morning, Grace!
2 3 5 7 11 13 17 19 23 29
```
