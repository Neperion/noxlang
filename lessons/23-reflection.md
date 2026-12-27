---
title: Reflection
summary: A program can go through the fields of a type while it is compiled.
---
`x.type` is the type of any value, and a type has properties: `name`,
`size`, `fields` and more.

A loop over `T.fields` is unrolled while compiling, one copy of its body
for each field. `f.name` is the field's name, `f.value_type` its
type, and `f.get(value)` reads it. Nothing is looked up while the program runs.

This is how the library reads JSON and command lines into a struct of
yours, without anything to write for it.

**Your turn.** Print only the fields that are numbers:
`f.value_type.is.number()` tells.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

Planet := struct {
    name: *str,
    moons: u32,
    rings: bool,
    radius_km: f64,
};

with T: type {
    show := proc(value: T) {
        for f: in T.fields {
            println(f"{f.name} = {f.get(value)}");
        }
    };
}

main := proc() {
    saturn := Planet{ .name = "Saturn"&, .moons = 274, .rings = true, .radius_km = 58232.0 };
    println(f"{saturn.type} has {saturn.type.fields.len} fields");
    show(saturn);
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

Planet := struct {
    name: *str,
    moons: u32,
    rings: bool,
    radius_km: f64,
};

with T: type {
    show := proc(value: T) {
        for f: in T.fields {
            if f.value_type.is.number() { println(f"{f.name} = {f.get(value)}") }
        }
    };
}

main := proc() {
    saturn := Planet{ .name = "Saturn"&, .moons = 274, .rings = true, .radius_km = 58232.0 };
    println(f"{saturn.type} has {saturn.type.fields.len} fields");
    show(saturn);
};
```

```output
Planet has 4 fields
moons = 274
radius_km = 58232.0
```
