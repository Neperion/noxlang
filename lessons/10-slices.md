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

**Your turn.** `double_last_two` doubles every number. Make it pass on only the
last two, however many there are. A slice has a `.len` too, and
`numbers[i..]` is the part of it from item `i` to the end.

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

double_last_two := proc(numbers: *mut []i32) {
    double(numbers);
};

main := proc() {
    numbers: [4]i32 = [1, 2, 3, 4];
    println(f"the first two make {sum(numbers&[0..2])}");
    double_last_two(numbers mut&[..]);
    println(numbers);

    more: [6]i32 = [5, 5, 5, 5, 5, 5];
    double_last_two(more mut&[..]);
    println(more);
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

double_last_two := proc(numbers: *mut []i32) {
    double(numbers[numbers.len - 2..]);
};

main := proc() {
    numbers: [4]i32 = [1, 2, 3, 4];
    println(f"the first two make {sum(numbers&[0..2])}");
    double_last_two(numbers mut&[..]);
    println(numbers);

    more: [6]i32 = [5, 5, 5, 5, 5, 5];
    double_last_two(more mut&[..]);
    println(more);
};
```

```output
the first two make 3
[1, 2, 6, 8]
[5, 5, 5, 5, 10, 10]
```
