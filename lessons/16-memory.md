---
title: Memory
summary: Memory comes from an allocator you pass along, and is freed with defer.
---
Memory that has to outlive a procedure comes from an allocator. Whatever
allocates takes one as an argument, so you see at each call where memory
may be needed, and that it can fail: hence the `try`.

`a.dupe_str(text)` makes a copy of a text, and `a.free(copy)` gives its
memory back. `defer` keeps the two together.

`DebugAllocator` counts what it gave out and didn't get back. In tests,
`std.testing.allocator` does that, and a test that leaks fails.

**Your turn.** `shout` never frees its copy. Free it.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

shout := proc(a: Allocator, text: *str) -> Result(Error) {
    copy := try a.dupe_str(text);
    copy.to_upper_ascii();
    println(f"{copy}!");
    return .ok;
};

main := proc() -> Result(Error) {
    debug := std.heap.DebugAllocator.new(std.heap.allocator);
    a := debug mut&.allocator();
    try shout(a, "fresh fish"&);
    try shout(a, "ripe pears"&);
    println(f"still in use: {debug&.live_count()}");
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

shout := proc(a: Allocator, text: *str) -> Result(Error) {
    copy := try a.dupe_str(text);
    defer a.free(copy);
    copy.to_upper_ascii();
    println(f"{copy}!");
    return .ok;
};

main := proc() -> Result(Error) {
    debug := std.heap.DebugAllocator.new(std.heap.allocator);
    a := debug mut&.allocator();
    try shout(a, "fresh fish"&);
    try shout(a, "ripe pears"&);
    println(f"still in use: {debug&.live_count()}");
    return .ok;
};
```

```output
FRESH FISH!
RIPE PEARS!
still in use: 0
```
