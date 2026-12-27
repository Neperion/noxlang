---
title: Building text
summary: String is text that grows, and f-strings write straight into it.
---
`String` is text that grows, as a list does. `s.text` is what it holds, and
it is always valid UTF-8.

`s mut&.print(a, f"...")` adds an f-string to it. The values are written
straight into the string; no text is made on the side.

**Your turn.** The list ends in a comma. Put `, ` before each name but the
first instead: `list.text.len > 0` tells whether something is there.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    list: String = .{ };
    defer list mut&.drop(a);

    for name: in ["Ada"&, "Grace"&, "Barbara"&], i: in 1.. {
        try list mut&.print(a, f"{i}. {name}, ");
    }

    println(list.text);
    println(f"{list.text.len} bytes");
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    list: String = .{ };
    defer list mut&.drop(a);

    for name: in ["Ada"&, "Grace"&, "Barbara"&], i: in 1.. {
        if list.text.len > 0 { try list mut&.append(a, ", "&) }
        try list mut&.print(a, f"{i}. {name}");
    }

    println(list.text);
    println(f"{list.text.len} bytes");
    return .ok;
};
```

```output
1. Ada, 2. Grace, 3. Barbara
28 bytes
```
