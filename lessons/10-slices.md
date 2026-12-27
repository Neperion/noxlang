---
title: Slices
summary: A slice points to part of an array and knows its length.
---
A slice, `*[]i32`, is a pointer with a length. It can point to a whole
array or to a part of it, so a procedure that takes one works for any
length.

`numbers&[1..3]` is the slice of items 1 and 2, and `numbers&[..]` of all
of them. With `mut&`, the items can be changed.

Going through a slice gives a pointer to each item, so the loop reads
`n*` and could write to it.

**Your turn.** `double` changes every number. Call it with only the last
two.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

sum := proc(numbers: *[]i32) -> i32 {
    total := 0;
    for n: in numbers { total += n* }
    return total;
};

double := proc(numbers: *mut []i32) {
    for n: in numbers { n* *= 2 }
};

main := proc() {
    numbers: [4]i32 = [1, 2, 3, 4];
    println(f"the first two make {sum(numbers&[0..2])}");
    double(numbers mut&[..]);
    println(numbers);
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

sum := proc(numbers: *[]i32) -> i32 {
    total := 0;
    for n: in numbers { total += n* }
    return total;
};

double := proc(numbers: *mut []i32) {
    for n: in numbers { n* *= 2 }
};

main := proc() {
    numbers: [4]i32 = [1, 2, 3, 4];
    println(f"the first two make {sum(numbers&[0..2])}");
    double(numbers mut&[2..4]);
    println(numbers);
};
```

```output
the first two make 3
[1, 2, 6, 8]
```
