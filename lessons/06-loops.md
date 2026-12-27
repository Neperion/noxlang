---
title: Loops
summary: for over ranges, while with a condition, break and continue.
---
`for i: in 1..10` counts from 1 to 9. `1..=10` takes 10 in as well.

The colon declares `i` for the loop, as it declares names everywhere.
Without it, `for i in ...` would use an `i` that already exists.

`while` goes on as long as its condition holds. `break` leaves a loop, and
`continue` starts its next turn.

**Your turn.** The inner loop adds up every number below `limit`. Make it add
only those that 3 or 5 divide: below 10 these are 3, 5, 6 and 9.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    n := 27;
    steps := 0;
    while n != 1 {
        n = n / 2 if n % 2 == 0 else 3 * n + 1;
        steps += 1;
    }
    println(f"27 takes {steps} steps to reach 1");

    for limit: in [10, 100, 1000] {
        sum := 0;
        for i: in 1..limit {
            sum += i;
        }
        println(f"below {limit}, the sum is {sum}");
    }
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    n := 27;
    steps := 0;
    while n != 1 {
        n = n / 2 if n % 2 == 0 else 3 * n + 1;
        steps += 1;
    }
    println(f"27 takes {steps} steps to reach 1");

    for limit: in [10, 100, 1000] {
        sum := 0;
        for i: in 1..limit {
            if i % 3 == 0 or i % 5 == 0 { sum += i }
        }
        println(f"below {limit}, the sum is {sum}");
    }
};
```

```output
27 takes 111 steps to reach 1
below 10, the sum is 23
below 100, the sum is 2318
below 1000, the sum is 233168
```
