---
title: Unions and switch
summary: A union is one of several variants, and switch has to cover them all.
---
A value of a union is one of its variants, and knows which. A variant can
carry something: a `circle` its radius. A name without a type, `point:`,
carries nothing.

`switch` has a case for each variant. `=> r:` names what the variant
carries. When a case is missing the program doesn't compile, so adding a
variant leads you to every place that has to know about it.

`.{ .circle = 1.0 }` makes a variant with something in it, and `.point` one
without.

**Your turn.** Somebody added the rectangle, and the compiler says what is
left to do. Its area is `r.width * r.height`.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

Shape := union {
    circle: f64,
    rectangle: struct { width: f64, height: f64 },
    point:,
};

Shape.area := proc(self: Self) -> f64 {
    switch self {
        .circle => r: do { return std.math.pi * r * r }
        .point do { return 0.0 }
    }
};

main := proc() {
    shapes: [4]Shape = [
        .{ .circle = 1.0 },
        .{ .rectangle = .{ .width = 2.0, .height = 3.0 } },
        .{ .rectangle = .{ .width = 4.0, .height = 0.5 } },
        .point,
    ];
    for shape: in shapes {
        println(f"{shape.area()#.2}");
    }
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

Shape := union {
    circle: f64,
    rectangle: struct { width: f64, height: f64 },
    point:,
};

Shape.area := proc(self: Self) -> f64 {
    switch self {
        .circle => r: do { return std.math.pi * r * r }
        .rectangle => r: do { return r.width * r.height }
        .point do { return 0.0 }
    }
};

main := proc() {
    shapes: [4]Shape = [
        .{ .circle = 1.0 },
        .{ .rectangle = .{ .width = 2.0, .height = 3.0 } },
        .{ .rectangle = .{ .width = 4.0, .height = 0.5 } },
        .point,
    ];
    for shape: in shapes {
        println(f"{shape.area()#.2}");
    }
};
```

```output
3.14
6.00
2.00
0.00
```
