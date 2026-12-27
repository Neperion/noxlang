---
title: Caught by the compiler
summary: Two mistakes with memory that Nox finds before the program runs.
---
A pointer can outlive what it points to. In C, such a program compiles and
then does something strange, on some days. The Nox compiler follows the
memory inside each procedure and refuses the mistakes it can see. Checked
builds catch more while the program runs, and the [safety
catalogue](../reference/safety.md) lists what neither finds.

This program has two of them:

- `largest` returns the address of a variable that is gone once it
  returns.
- `main` reads `name` after freeing it.

**Your turn.** Fix both. `best` can be a pointer into `numbers`, which
stays where it is: start it as `numbers[0]`, compare `n*` with `best*`, and
return `best`. The other fix is one word.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

largest := proc(numbers: *[]i32) -> *i32 {
    best := numbers[0]*;
    for n: in numbers {
        if n* > best { best = n* }
    }
    return best&;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    numbers: [3]i32 = [3, 9, 4];
    println(f"the largest is {largest(numbers&)*}");

    name := try a.dupe_str("Ada"&);
    a.free(name);
    println(f"goodbye, {name}");
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

largest := proc(numbers: *[]i32) -> *i32 {
    best := numbers[0];
    for n: in numbers {
        if n* > best* { best = n }
    }
    return best;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    numbers: [3]i32 = [3, 9, 4];
    println(f"the largest is {largest(numbers&)*}");

    name := try a.dupe_str("Ada"&);
    defer a.free(name);
    println(f"goodbye, {name}");
    return .ok;
};
```

```output
the largest is 9
goodbye, Ada
```
