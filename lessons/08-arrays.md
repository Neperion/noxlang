---
title: Arrays
summary: Arrays in Nox have a length known at compile time; for goes through their items.
---
`[4]i32` is an array of four `i32`. Its length is part of its type, and
`scores.len` gives it. Items are counted from 0.

`for score: in scores` goes through the items. `for score: in scores, i: in
0..` counts them at the same time.

An index past the end stops the program, as a sum that doesn't fit does,
rather than read whatever lies next in memory.

**Your turn.** `best` is only the first score of its round. Go through the
others and keep the highest.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    // three rounds of four scores: an array of arrays
    rounds: [3][4]i32 = [[12, 31, 7, 25], [18, 9, 22, 40], [-6, -8, -2, -5]];
    for scores: in rounds, n: in 1.. {
        best := scores[0];
        println(f"round {n}: the best of {scores.len} is {best}");
    }
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    // three rounds of four scores: an array of arrays
    rounds: [3][4]i32 = [[12, 31, 7, 25], [18, 9, 22, 40], [-6, -8, -2, -5]];
    for scores: in rounds, n: in 1.. {
        best := scores[0];
        for score: in scores {
            if score > best { best = score }
        }
        println(f"round {n}: the best of {scores.len} is {best}");
    }
};
```

```output
round 1: the best of 4 is 31
round 2: the best of 4 is 40
round 3: the best of 4 is -2
```
