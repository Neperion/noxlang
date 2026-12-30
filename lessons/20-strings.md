---
title: Building text
summary: String is text that grows, and f-strings write straight into it.
---
`String` is text that grows, as a list does. `s.text` is what it holds, and
it is always valid UTF-8.

`s mut&.print(a, f"...")` adds an f-string to it. The values are written
straight into the string; no text is made on the side.

An `append` that finds no memory leaves `numbered` through its `try`. The
`defer` named `@undo` frees the text on that way out; `break @undo` calls it
off once the text is the caller's.

**Your turn.** The lists end in a comma. Put `, ` before each name but the
first instead: `list.text.len > 0` tells whether something is there.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

numbered := proc(a: Allocator, names: *[]*str) -> Result(Error, String) {
    list: String = .{ };
    @undo defer list mut&.drop(a);
    for name: in names, i: in 1.. {
        try list mut&.print(a, f"{i}. {name*}, ");
    }
    break @undo;
    return list;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    three := try numbered(a, ["Ada"&, "Grace"&, "Barbara"&]&);
    defer three mut&.drop(a);
    println(f"{three.text} ({three.text.len} bytes)");

    two := try numbered(a, ["Edith"&, "Jean"&]&);
    defer two mut&.drop(a);
    println(f"{two.text} ({two.text.len} bytes)");
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

numbered := proc(a: Allocator, names: *[]*str) -> Result(Error, String) {
    list: String = .{ };
    @undo defer list mut&.drop(a);
    for name: in names, i: in 1.. {
        if list.text.len > 0 { try list mut&.append(a, ", "&) }
        try list mut&.print(a, f"{i}. {name*}");
    }
    break @undo;
    return list;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    three := try numbered(a, ["Ada"&, "Grace"&, "Barbara"&]&);
    defer three mut&.drop(a);
    println(f"{three.text} ({three.text.len} bytes)");

    two := try numbered(a, ["Edith"&, "Jean"&]&);
    defer two mut&.drop(a);
    println(f"{two.text} ({two.text.len} bytes)");
    return .ok;
};
```

```output
1. Ada, 2. Grace, 3. Barbara (28 bytes)
1. Edith, 2. Jean (17 bytes)
```
