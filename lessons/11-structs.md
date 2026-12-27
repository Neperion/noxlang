---
title: Structs and methods
summary: Structs hold fields; methods are procedures declared with the type before the dot.
---
A struct has named fields. `Rectangle{ .width = 3.0, .height = 2.0 }` makes
one, and a field with a default can be left out.

A method is a procedure declared with the type before the dot. `Self` is
that type. `r.area()` gives the method a copy of `r`; a method that changes
the struct takes a pointer, and the call says so: `r mut&.grow(1.0)`.

A field reached through a pointer is `this*.width`.

**Your turn.** Write the method `Rectangle.scale`, which multiplies both
sides by `factor`.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

Rectangle := struct {
    width: f64,
    height: f64 = 1.0,
};

Rectangle.area := proc(self: Self) -> f64 {
    return self.width * self.height;
};

Rectangle.grow := proc(this: *mut Self, amount: f64) {
    this*.width += amount;
    this*.height += amount;
};

main := proc() {
    r := Rectangle{ .width = 3.0 };
    r mut&.grow(1.0);
    println(f"{r.width} by {r.height}, area {r.area()}");
    r mut&.scale(10.0);
    println(f"{r.width} by {r.height}, area {r.area()}");
    r mut&.scale(0.25);
    println(f"{r.width} by {r.height}, area {r.area()}");
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

Rectangle := struct {
    width: f64,
    height: f64 = 1.0,
};

Rectangle.area := proc(self: Self) -> f64 {
    return self.width * self.height;
};

Rectangle.grow := proc(this: *mut Self, amount: f64) {
    this*.width += amount;
    this*.height += amount;
};

Rectangle.scale := proc(this: *mut Self, factor: f64) {
    this*.width *= factor;
    this*.height *= factor;
};

main := proc() {
    r := Rectangle{ .width = 3.0 };
    r mut&.grow(1.0);
    println(f"{r.width} by {r.height}, area {r.area()}");
    r mut&.scale(10.0);
    println(f"{r.width} by {r.height}, area {r.area()}");
    r mut&.scale(0.25);
    println(f"{r.width} by {r.height}, area {r.area()}");
};
```

```output
4.0 by 2.0, area 8.0
40.0 by 20.0, area 800.0
10.0 by 5.0, area 50.0
```
