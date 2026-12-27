---
title: Tests
summary: Procedures whose name starts with test are run by nox test, and by this page.
---
A procedure whose name starts with `test` is a test. `nox test file.nox`
runs them all, and so does this page when a program has tests and no
`main`.

A test returns a `Result`. `try expect(ok)` returns an error unless `ok`
holds, which makes the test fail, and `expect_equal(expected, actual)` also
prints both values.

A test can sit right beside what it tests, in the same file.

**Your turn.** One test fails, and it is right. Years that 100 divides are
leap years only when 400 divides them too.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;
using std.testing;

is_leap := proc(year: u32) -> bool {
    return year % 4 == 0;
};

test_every_fourth := proc() -> Result(Error) {
    try expect(is_leap(2024));
    try expect(!is_leap(2025));
    return .ok;
};

test_centuries := proc() -> Result(Error) {
    try expect(!is_leap(1900));
    try expect(is_leap(2000));
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;
using std.testing;

is_leap := proc(year: u32) -> bool {
    return year % 4 == 0 and (year % 100 != 0 or year % 400 == 0);
};

test_every_fourth := proc() -> Result(Error) {
    try expect(is_leap(2024));
    try expect(!is_leap(2025));
    return .ok;
};

test_centuries := proc() -> Result(Error) {
    try expect(!is_leap(1900));
    try expect(is_leap(2000));
    return .ok;
};
```
