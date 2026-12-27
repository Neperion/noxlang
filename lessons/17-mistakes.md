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
- `goodbye` reads `name` after freeing it.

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

goodbye := proc(a: Allocator, who: *str) -> Result(Error) {
    name := try a.dupe_str(who);
    a.free(name);
    println(f"goodbye, {name}");
    return .ok;
};

main := proc() -> Result(Error) {
    println(f"the largest is {largest([3, 9, 4]&)*}");
    println(f"the largest is {largest([8, 1, 6]&)*}");

    debug := std.heap.DebugAllocator.new(std.heap.allocator);
    try goodbye(debug mut&.allocator(), "Ada"&);
    try goodbye(debug mut&.allocator(), "Grace"&);
    println(f"still in use: {debug&.live_count()}");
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

goodbye := proc(a: Allocator, who: *str) -> Result(Error) {
    name := try a.dupe_str(who);
    defer a.free(name);
    println(f"goodbye, {name}");
    return .ok;
};

main := proc() -> Result(Error) {
    println(f"the largest is {largest([3, 9, 4]&)*}");
    println(f"the largest is {largest([8, 1, 6]&)*}");

    debug := std.heap.DebugAllocator.new(std.heap.allocator);
    try goodbye(debug mut&.allocator(), "Ada"&);
    try goodbye(debug mut&.allocator(), "Grace"&);
    println(f"still in use: {debug&.live_count()}");
    return .ok;
};
```

```output
the largest is 9
the largest is 8
goodbye, Ada
goodbye, Grace
still in use: 0
```
