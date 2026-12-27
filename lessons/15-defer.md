---
title: Defer
uses: defer
summary: defer runs a statement when its block ends, whichever way it ends.
---
What is opened has to be closed, also when a procedure returns early.
`defer` runs a statement when its block ends, whichever way that happens:
at its last line, or through `return`, `break` or `try`.

Several of them run last to first, so what was opened last is closed
first.

That is all the clean-up there is. Nothing runs behind your back: no
destructor, no garbage collector.

**Your turn.** When the kitchen is closed, `visit` returns before it shuts
the door. Move that line right after the one that opens the door, with
`defer` before it.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

visit := proc(kitchen_open: bool) {
    println("open the door");
    if !kitchen_open {
        println("no dinner today");
        return;
    }
    println("eat");
    println("shut the door");
};

main := proc() {
    visit(true);
    visit(false);
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

visit := proc(kitchen_open: bool) {
    println("open the door");
    defer println("shut the door");
    if !kitchen_open {
        println("no dinner today");
        return;
    }
    println("eat");
};

main := proc() {
    visit(true);
    visit(false);
};
```

```output
open the door
eat
shut the door
open the door
no dinner today
shut the door
```
