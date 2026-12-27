---
title: Text
summary: Strings in Nox are UTF-8 text reached through a pointer; f-strings format values.
---
Text is reached through a pointer: `"nox"&` is a `*str`. The `&` is always
written, for text as for everything else.

`.len` counts bytes, not characters: text is UTF-8, and `é` takes two.

An f-string can say how to print a value, after a `#`: `{x#.1}` keeps one
digit after the point, `{x#8.1}` also fills up to 8 places, `{n#x}` is
hexadecimal and `{text#s}` prints bytes as text.

**Your turn.** Print the price with two digits after the point.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    drink: *str = "café"&;
    price := 3.5;
    println(f"{drink} is {drink.len} bytes long");
    println(f"it costs {price}");
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    drink: *str = "café"&;
    price := 3.5;
    println(f"{drink} is {drink.len} bytes long");
    println(f"it costs {price#.2}");
};
```

```output
café is 5 bytes long
it costs 3.50
```
