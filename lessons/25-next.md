---
title: Where to go next
summary: The end of the tour, and what to read or try after it.
---
That was the tour. The program here draws the Mandelbrot set with what you
have seen; change it, or start on something of your own.

- [Install Nox](../install.md) to build programs for your machine.
- [The book](../book/README.md) explains the whole language, with the
  reasons behind it.
- [Nox by example](../learn/tour.md) has more of it on one page, tests
  included.
- [The standard library, name by name](../std/index.md).
- [Why Nox](../why.md), if you want to know what it does differently.

Stuck, or missing something here? [Ask](../community.md).

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

WIDTH := 72;
HEIGHT := 26;
SHADES := " .:-=+*#%@";

// How many steps the point takes to run away, 90 at most.
steps := proc(cx: f64, cy: f64) -> usize {
    x := 0.0;
    y := 0.0;
    for n: in 0..90 {
        if x * x + y * y > 4.0 { return n }
        (x, y) = (x * x - y * y + cx, 2.0 * x * y + cy);
    }
    return 90;
};

main := proc() {
    for row: in 0..HEIGHT {
        for column: in 0..WIDTH {
            cx := f64.from(column) * 3.2 / f64.from(WIDTH) - 2.3;
            cy := f64.from(row) * 2.4 / f64.from(HEIGHT) - 1.15;
            n := steps(cx, cy);
            shade := std.math.min(n / 3, SHADES.len - 1);
            print(f"{SHADES[shade]#c}");
        }
        println("");
    }
};
```
