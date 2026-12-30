---
date: 2026-12-27
summary: Four small programs and the compiler itself, built with every run-time check and without. The checks cost between nothing and a fifth of the run time, and make the programs more than half as big again.
---
# What a `safe` build costs

Nox has four build modes. `debug` and `safe` keep every run-time check
of the [safety catalogue](../../reference/safety.md): a broken rule
stops the program with a message and a source location. `fast` and
`small` drop the checks, and a broken rule becomes undefined behaviour.
This post prices the difference on one machine, says how, and says what
the price buys.

## What it buys

A loop that is told to go one step too far:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

average := proc(xs: *[]i32, n: usize) -> i32 {
    total: i32 = 0;
    for i: in 0..n {
        total += xs[i]*;
    }
    return total / i32.from(xs.len);
};

main := proc() {
    scores := [90, 85, 77, 64, 40];
    println(f"{average(scores&[0..4], 5)}");   // the best four
};
```

In `debug` or `safe`, it stops at the first read past the end:

```text
panic: index out of bounds: index 4, length 4
    at example.nox:7:20
```

Built `fast`, the same program prints this on our machine:

```text
$ nox run average.nox -O fast
89
```

The right answer is 79. The fifth number it added is the 40 it was told
to leave out, because that is what sits in memory after the slice. In
another program it could be anything, or a crash, and nothing would say
where.

(Written as `for i: in 0..=xs.len`, that loop can only fail, so it doesn't
compile at all, in any mode. The checks are for what the compiler can't
tell, such as an `n` that comes from elsewhere.)

The same holds for the rest of the catalogue's first section:
indexes and slices, `x?` on `null`, reading a union variant that isn't
the active one, integer overflow, division by zero, shifts by the width
or more, `T.from` conversions that don't fit or would misalign a
pointer, and overlapping `noalias` arguments. A `safe` build also keeps
error return traces (the `try`s an error went through), and a
`std.heap.DebugAllocator` in it fills new and freed memory with `0xAA`
and holds freed blocks back for a while, to catch writes after free.

## How it was measured

The machine is a cloud VM: 4 vCPUs of an Intel Xeon at 2.10 GHz, Ubuntu
24.04, and the compiler as of the post's date. The programs:

- **sieve**: the primes below 100 million;
- **matmul**: two 1000 × 1000 matrices of `f64`, multiplied by the
  textbook triple loop;
- **sha256**: `std.hash.sha256` over 256 MiB;
- **word count**: [`examples/wordfreq.nox`](../../../examples/wordfreq.nox)
  on a generated text of 44 MB (6 million words), with its
  `DebugAllocator`;
- **the compiler** itself, built both ways, running `nox check` and
  `nox c` on its own source (178,000 lines of Nox).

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

Both builds go through the same optimizer, Nox's own, so the difference
between them is the checks and nothing else.

Each binary ran 21 times (the compiler 11), the builds of one program
taking turns so that the noise of a shared machine falls on all of them
alike. The tables give the best time. The machine is shared, so a
difference of two or three percent is close to its noise.

## The bill

Run time in seconds:

| program | `fast` | `safe` | the checks |
|---|---:|---:|---:|
| matmul | 0.790 | 0.792 | nothing |
| sieve | 0.735 | 0.759 | +3% |
| sha256 | 1.03 | 1.06 | +3% |
| compiler, `nox check` | 0.60 | 0.64 | +7% |
| compiler, `nox c` | 1.70 | 1.89 | +11% |
| word count | 0.305 | 0.369 | +21% (+12% without the `DebugAllocator`) |

## Reading it

**Where the checks cost little.** `for c: in composite` and
`for b: in data` walk slices, and walking a slice checks nothing. Inside
SHA-256, the arithmetic wraps by definition (`using u32.wrapping`), so
there is no overflow to check, and the indexes are loop counters over
constant ranges into fixed-size arrays, which the compiler can often
prove in range. The sieve has a bounds check on `composite[j]` and an
overflow check on `j += i` in its inner `while`: 3%.

**Where the checks move out of the loop.** In the matrix product, every
multiply-add reads `a[i * n + k]` and `b[k * n + j]`: two
multiplications and two additions on `usize`, each checked for overflow,
and two bounds checks. That is six branches around one floating-point
multiply-add, and they cost nothing here. `k` goes up by one each turn,
so what holds in the first turn and in the last holds in all of them.
The optimizer asks that once, before the loop, and then runs a copy of
the loop with no checks in it. When the answer is no, the loop with the
checks runs instead, and stops where the mistake is, with its message.

That works for loops that count. One that a reader can see is safe is
better still, and this one can be written so that there is almost
nothing to check. Walk rows as slices and accumulate a row of `c` at a
time:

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
`safe`, this version runs in 0.46 s against 0.44 s for `fast`. It is
also faster than the first version by almost half in either mode,
because walking `b` by rows is kinder to the cache than walking it by
columns. The other way out, for a loop whose checks do cost, is to turn
them off, which `safe` builds allow and `nox audit` lists:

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

Here it buys nothing: 0.82 s, the time of the checked loop within the
noise. The block is also undefined behaviour again if `n` is wrong, so
it's the second choice even where it helps.

**Where they cost the most.** The compiler and the word count don't
count through arrays. They follow pointers, look words up in hash maps
and take text apart, one small step at a time, and few of those steps
are in a loop whose checks can be asked for in advance. That is what
most programs look like, and it costs 7 to 12% here.

**The debugging allocator.** The other half of the word count's cost is
its `DebugAllocator`, which fills the 44 MB buffer of the text with
`0xAA` twice, when it's allocated and when it's freed, and records where
each allocation was made. With `std.heap.allocator` in its place, the
`safe` build takes 0.343 s against 0.307 s for `fast`.

## Size and build time

Checks are code: a comparison, and a branch to a call that carries a
source location. Sizes in bytes:

| program | `fast` | `safe` | growth |
|---|---:|---:|---:|
| compiler | 8,813,072 | 14,047,632 | +59% |
| sha256 | 46,464 | 80,144 | +72% |
| sieve | 42,216 | 75,896 | +80% |
| word count | 73,448 | 132,248 | +80% |
| matmul | 59,008 | 113,280 | +92% |

The compiler grows by more than half. The small programs grow by 34 to
59 KB, and most of that isn't their own code: a program that prints "hi"
from a `main` returning `Result(Error)` already grows by 34 KB. The
printing of errors and panics, with their locations and traces, is code
with checks in it too, and a small program is mostly that.

Building costs a little more too: 4.2 s for the compiler `safe` against
3.5 s `fast`, both from nothing, and under a tenth of a second for each
of the small programs in either mode.

## The balance

- The checks cost between nothing and a fifth of the run time here, and
  7 to 11% on the compiler, which is ordinary code: trees, hash maps,
  strings.
- Loops that count through arrays are where you'd expect to pay, and
  where the optimizer takes the checks out. Writing the loop over slices
  removes them without relying on it, and was the faster loop anyway.
- They cost more in size than in time: over half again for the
  compiler, and at least 34 KB for a small program.

The programs are all above; anyone with the compiler can run them and
send us their numbers.
