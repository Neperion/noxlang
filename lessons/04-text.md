---
title: Text
uses: #.2
summary: Strings in Nox are UTF-8 text reached through a pointer; f-strings format values.
---
Text is reached through a pointer: `"nox"&` is a `*str`. The `&` is always
written, for text as for everything else.

`.len` counts bytes, not characters: text is UTF-8, and `é` takes two.

An f-string can say how to print a value, after a `#`: `{x#.1}` keeps one
digit after the point, `{x#8.1}` also fills up to 8 places, `{n#x}` is
hexadecimal and `{text#s}` prints bytes as text.

**Your turn.** Nobody pays 3.3333333333333335 euros. Print the share with two
digits after the point.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    drink: *str = "café"&;
    share := 10.0 / 3.0;
    println(f"{drink} is {drink.len} bytes long");
    println(f"10 euros split three ways is {share}");
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    drink: *str = "café"&;
    share := 10.0 / 3.0;
    println(f"{drink} is {drink.len} bytes long");
    println(f"10 euros split three ways is {share#.2}");
};
```

```output
café is 5 bytes long
10 euros split three ways is 3.33
```
