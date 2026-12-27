---
title: Hello
summary: The first lesson of the tour: a Nox program that prints a line, and how the page works.
---
A Nox program starts in `main`. `import("std.nox")` gives the standard
library, and `std.println` prints a line.

`name := value` declares a name, here `std` and `main`. A procedure is a
value like any other, which is why `main` is declared the same way as
`std`.

The program on this page can be changed. **Run** compiles it and runs it
here, in your browser. Each lesson ends with something to do, and the page
tells you when the program prints the right thing.

**Your turn.** Make the program greet Nox instead of the world.

<!-- start -->
```nox
std := import("std.nox");

main := proc() {
    std.println("Hello, world!");
};
```

<!-- solution -->
```nox
std := import("std.nox");

main := proc() {
    std.println("Hello, Nox!");
};
```

```output
Hello, Nox!
```
