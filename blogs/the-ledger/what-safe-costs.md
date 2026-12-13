---
date: 2026-12-13
summary: Four small programs and the compiler itself, built with every run-time check and without. The checks cost between nothing and a fifth of the run time, and a third in size. A debugging allocator and an inlining decision cost more, and part of that was ours to fix.
---
# What a `safe` build costs

Nox has four build modes. `debug` and `safe` keep every run-time check
of the [safety catalogue](../../reference/safety.md): a broken rule
stops the program with a message and a source location. `fast` and
`small` drop the checks, and a broken rule becomes undefined behaviour.
This post prices the difference on one machine, says how, and says what
the price buys.

## What it buys

A loop that goes one step too far:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

average := proc(xs: *[]i32) -> i32 {
    total: i32 = 0;
    for i: usize in 0..xs.len + 1 {
        total += xs[i]*;
    }
    return total / i32.from(xs.len);
};

main := proc() {
    scores := [90, 85, 77, 64];
    println(f"{average(scores&)}");
};
```

In `debug` or `safe`, it stops at the first read past the end:

```text
panic: index out of bounds: index 4, length 4
    at example.nox:7:20
```

Built `fast`, the same program printed this on our machine:

```text
$ nox run average.nox -O fast
80
```

The right answer is 79. The fifth number it added was whatever sat in
memory after the array. Another compiler, or another day, could print
something else or crash, and nothing would say where.

The same holds for the rest of the catalogue's first section:
indexes and slices, `x?` on `null`, reading a union variant that isn't
the active one, integer overflow, division by zero, shifts by the width
or more, `T.from` conversions that don't fit or would misalign a
pointer, and overlapping `noalias` arguments. A `safe` build also keeps
error return traces (the `try`s an error went through), and a
`std.heap.DebugAllocator` in it fills new and freed memory with `0xAA`
and holds freed blocks back for a while, to catch writes after free.

## How it was measured

The machine is a cloud VM: 4 vCPUs of an Intel Xeon at 2.30 GHz,
Ubuntu 24.04, GCC 13.3, and the compiler as of the post's date. The
programs:

- **sieve**: the primes below 100 million;
- **matmul**: two 1000 × 1000 matrices of `f64`, multiplied by the
  textbook triple loop;
- **sha256**: `std.hash.sha256` over 256 MiB;
- **word count**: [`examples/wordfreq.nox`](../../../examples/wordfreq.nox)
  on a generated text of 42 MB (6 million words), with its
  `DebugAllocator`;
- **the compiler** itself, built both ways, running `nox check` and
  `nox c` on its own source (57,000 lines of Nox).

Here are the first three:

<!-- build sieve.nox: -O fast -->
<!-- build matmul.nox: -O fast -->
<!-- build sha256.nox: -O fast -->

<!-- part of sieve.nox -->
```nox
std := import("std.nox");
using std.prelude;

// Counts the primes below n with the sieve of Eratosthenes.
count_primes := proc(a: Allocator, n: usize) -> Result(Error, usize) {
    composite := try a.alloc(bool, n);
    defer a.free(composite);
    for c: in composite { c* = false }
    count: usize = 0;
    for i: usize in 2..n {
        if composite[i]* { continue }
        count += 1;
        j := i * i;
        while j < n {
            composite[j]* = true;
            j += i;
        }
    }
    return count;
};

main := proc() -> Result(Error) {
    println(f"{try count_primes(std.heap.allocator, 100_000_000)}");
    return .ok;
};
```

<!-- part of matmul.nox -->
```nox
std := import("std.nox");
using std.prelude;

N := 1000;

// c = a * b, square matrices stored row by row
multiply := proc(c: *mut []f64, a: *[]f64, b: *[]f64, n: usize) {
    for i: usize in 0..n {
        for j: usize in 0..n {
            sum: f64 = 0;
            for k: usize in 0..n {
                sum += a[i * n + k]* * b[k * n + j]*;
            }
            c[i * n + j]* = sum;
        }
    }
};

main := proc() -> Result(Error) {
    al := std.heap.allocator;
    a := try al.alloc(f64, N * N);
    b := try al.alloc(f64, N * N);
    c := try al.alloc(f64, N * N);
    defer { al.free(a); al.free(b); al.free(c) }
    for i: usize in 0..N * N {
        a[i]* = f64.from(i % 7) - 3;
        b[i]* = f64.from(i % 5) + 0.5;
    }
    multiply(c, a, b, N);
    trace: f64 = 0;
    for i: usize in 0..N { trace += c[i * N + i]* }
    println(f"{trace}");
    return .ok;
};
```

<!-- part of sha256.nox -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    al := std.heap.allocator;
    data := try al.alloc(u8, 256 * 1024 * 1024);
    defer al.free(data);
    for b: in data, i: in 0.. { b* = u8.truncate(i * 31) }
    println(std.hash.hex(std.hash.sha256(data)));
    return .ok;
};
```

`safe` and `fast` both hand the C to GCC with `-O3`, so the difference
between them is the checks and nothing else.

Each binary ran 11 times, the builds of one program taking turns so that
the noise of a shared machine falls on all of them alike. The tables
give the best time; the medians tell the same story with more noise.

## The bill

Run time in seconds, best of 11:

| program | `fast` | `safe` | the checks |
|---|---:|---:|---:|
| sieve | 0.626 | 0.641 | +2% |
| sha256 | 0.964 | 0.982 | +2% |
| compiler, `nox check` | 0.585 | 0.646 | +10% |
| compiler, `nox c` | 1.577 | 1.759 | +12% |
| matmul | 0.741 | 0.885 | +19% |
| word count | 0.172 | 0.464 | +170% (with `c_allocator`: +4%) |

## Reading it

**Where the checks cost little.** `for c: in composite` and
`for b: in data` walk slices, and walking a slice checks nothing. Inside
SHA-256, the arithmetic wraps by definition (`using u32.wrapping`), so
there is no overflow to check, and the indexes are loop counters over
constant ranges into fixed-size arrays, which GCC can often prove in
range. The sieve keeps a bounds check on `composite[j]` and an overflow
check on `j += i` in its inner `while`: 2%.

**Where they cost a fifth.** In the matrix product, every multiply-add
reads `a[i * n + k]` and `b[k * n + j]`: two multiplications and two
additions on `usize`, each checked for overflow, and two bounds checks.
Six branches around one floating-point multiply-add. The loop can be
written so that there is nothing to check. Walk rows as slices and
accumulate a row of `c` at a time:

```nox
multiply := proc(c: *mut []f64, a: *[]f64, b: *[]f64, n: usize) {
    for i: usize in 0..n {
        out := c[i * n..][0..n];
        for o: in out { o* = 0 }
        for x: in a[i * n..][0..n], k: usize in 0.. {
            for o: in out, y: in b[k * n..][0..n] {
                o* += x* * y*;
            }
        }
    }
};
```

The slices are checked once per row, the inner loop not at all. Built
`safe`, this version runs in 0.289 s, the same as `fast`: the checks are
gone from the profile. It is also two and a half times faster than the
first version in either mode, because walking `b` by rows is kinder to
the cache than walking it by columns. The other way out is to turn the
checks off where they cost, which `safe` builds allow and `nox audit`
lists:

```nox
builtin := import("builtin");

multiply := proc(c: *mut []f64, a: *[]f64, b: *[]f64, n: usize) {
    for i: usize in 0..n {
        for j: usize in 0..n {
            sum: f64 = 0;
            for k: usize in 0..n {
                builtin.set_runtime_safety(false);
                sum += a[i * n + k]* * b[k * n + j]*;
            }
            c[i * n + j]* = sum;
        }
    }
};
```

That one runs in 0.746 s, the time of `fast`. The block is undefined
behaviour again if `n` is wrong, so it's the second choice.

**The word count.** Its +170% is not the checks. With
`std.heap.c_allocator` in place of the `DebugAllocator`, the `safe`
build counts the words in 0.175 s against 0.168 s for `fast`. With the
`DebugAllocator`, `main` grows enough that GCC stops inlining the
tokenizer into it, and out of line the tokenizer looks through all 14
delimiters for every byte of the text instead of using a table built
from the constant set. That's `std`'s to fix, with a set of the
delimiters built once by `tokenize`, and it's on our list.

**Why `-O3`.** Zig's `ReleaseSafe` and Rust's release profile keep their
checks and optimize fully, and `safe` does the same. GCC's `-O2` would
save some size and build time, but it inlines less, and checks make
code larger, so they would hold back exactly the inlining that lets GCC
prove most of them away. At `-O2`, the checked SHA-256 takes 1.366 s
instead of 0.982 s, and the checked word count with `c_allocator` 0.40 s
instead of 0.175 s.

**The debugging allocator.** Measuring this post found a slow check in
it. When a freed block leaves the quarantine, the allocator checks that
it still holds only `0xAA`, and it compared the 42 MB buffer of the text
one byte at a time. It now compares 256 bytes at a time with `memcmp`
and looks at single bytes only in a piece that differs, to report the
exact byte, which took a quarter off the checked word count. The rest
of its cost is filling 42 MB with `0xAA` twice (when the buffer is
allocated and when it's freed) and recording where each allocation was
made. Tests use the same allocator, so they gained the same.

## Size and build time

Checks are code: a comparison, and a branch to a call that carries a
source location. Sizes in bytes:

| program | `fast` | `safe` | growth |
|---|---:|---:|---:|
| sha256 | 32,288 | 37,800 | +17% |
| matmul | 44,672 | 58,784 | +32% |
| sieve | 28,192 | 37,440 | +33% |
| compiler | 3,816,200 | 5,583,840 | +46% |
| word count | 84,296 | 182,528 | +117% |

Small programs grow by a sixth to a third, the compiler by almost half.
The word count more than doubles, and most of that is the
`DebugAllocator`'s checked side: with `c_allocator`, its `safe` build is
97,024 bytes.

Building costs more too, since GCC has more C to optimize: 91 s for the
compiler `safe` against 67 s `fast`, 0.43 s against 0.34 s for the
sieve, and 1.68 s against 1.02 s for the word count.

## The balance

- The checks cost between nothing and a fifth of the run time here, and
  10 to 12% on the compiler, which is ordinary code: trees, hash maps,
  strings.
- Where they cost most, the code computes indexes. Writing the loop over
  slices removes the checks without turning anything off, and was the
  faster loop anyway.
- They cost more in size than in time: a third more for small
  programs, nearly half for the compiler.
- Measuring found a slow check in `std`, now fixed, and a tokenizer
  that is slow when it isn't inlined, now on the list.

The programs and the commands are all above;
anyone with GCC and the compiler can run them and send us their numbers.
