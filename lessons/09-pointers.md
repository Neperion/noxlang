---
title: Pointers
summary: Taking pointers with & and mut&, and following them with a star after the name.
---
A procedure gets a copy of what it is given. To change the caller's
variable, it takes a pointer.

`x&` is a pointer to `x` for reading, and `x mut&` one for writing. The
star that follows a pointer comes after it: `p*` is what `p` points to.

All of it is written where it happens. In `birthday(age mut&)`, you see at
the call that `age` may change.

**Your turn.** `swap` does nothing yet. Make it exchange the two values.
It needs a variable to keep one of them.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

birthday := proc(age: *mut u32) {
    age* += 1;
};

swap := proc(a: *mut u32, b: *mut u32) {
    // Your code here.
};

main := proc() {
    ada: u32 = 36;
    grace: u32 = 85;
    birthday(ada mut&);
    println(f"Ada is {ada}, Grace is {grace}");
    swap(ada mut&, grace mut&);
    println(f"swapped: {ada} and {grace}");

    left: u32 = 1;
    right: u32 = 2;
    swap(left mut&, right mut&);
    println(f"swapped: {left} and {right}");
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

birthday := proc(age: *mut u32) {
    age* += 1;
};

swap := proc(a: *mut u32, b: *mut u32) {
    kept := a*;
    a* = b*;
    b* = kept;
};

main := proc() {
    ada: u32 = 36;
    grace: u32 = 85;
    birthday(ada mut&);
    println(f"Ada is {ada}, Grace is {grace}");
    swap(ada mut&, grace mut&);
    println(f"swapped: {ada} and {grace}");

    left: u32 = 1;
    right: u32 = 2;
    swap(left mut&, right mut&);
    println(f"swapped: {left} and {right}");
};
```

```output
Ada is 37, Grace is 85
swapped: 85 and 37
swapped: 2 and 1
```
