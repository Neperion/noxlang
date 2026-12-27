---
date: 2026-12-27
summary: A bounds check in every turn of a loop costs more than the check, because it keeps the loop off vectors. How Nox's optimizer asks once, before the loop, what happens when the answer is no, and the bugs we wrote on the way.
---
# The check that left the loop

`-O safe` promises that an index out of bounds stops the program, with a
message and a line. It also promises to be a build you'd ship. Loops
over arrays are where the two pull against each other, and this post is
about the pass of Nox's optimizer that lets them both win.

## Six checks for one line

Here is a blur in one dimension: each item becomes the mean of itself
and its neighbours.

<!-- fragment -->
```nox
blur := proc(to: *mut []f32, from: *[]f32) {
    for i: usize in 1..from.len - 1 {
        to[i]* = (from[i - 1]* + from[i]* + from[i + 1]*) / 3;
    }
};
```

Every turn does two additions and a division, and asks six questions.
Did `i - 1` go below zero, did `i + 1` overflow, are those two and `i`
itself inside `from`, and is `i` inside `to`? The processor predicts
every answer, so the questions are cheap one by one. What they cost is
the rest of the optimizer. A loop that may stop with a panic in the
middle of any turn can't do four turns at once, because the third might
be the one that panics.

## What holds first and last holds between

A person reading the loop sees at once that nothing can go wrong, as
long as `to` is as long as `from`. The reasoning is short. `i` goes up
by one each turn, so if `i + 1` is in bounds in the first turn and in
the last, it is in bounds in all of them.

So the optimizer asks about those two turns, before the loop, and makes
two loops out of one:

```text
        is every check fine in the first turn and in the last?
              yes |                          | no
     the loop without checks        the loop as it was
```

Our compiler prints what it makes of a program (`NOX_DUMP_OPT=1`). This
is the loop on the left, before it is put on vectors, with nothing in it
but the work:

```text
b4: (loop)
    v115: .i64 = phi v116 v114
    v116: .i64 = .add v115 v5
    v121: .f32 = .load v26 v115 #2
    v123: .f32 = .load v26 v115 #4 #2
    v124: .f32 = .fadd v121 v123
    v128: .f32 = .load v26 v115 #8 #2
    v129: .f32 = .fadd v124 v128
    v130: .f32 = .fdiv v129 v18
    .store v25 v130 v115 #4 #2
    v131: .i8 = .eq v30 v115
    branch v131 b15 b32
```

The loop on the right is the one you wrote, checks and all. It is not a
slower way to the same result. It runs only when some turn could
fail, and it has to do everything the program did before that turn, and
then stop at the right one with the right message:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

add_up := proc(xs: *[]i32, n: usize) -> i32 {
    sum: i32 = 0;
    for i: usize in 0..n { sum += xs[i]* }
    return sum;
};

main := proc() {
    xs: [1000]i32 = [1].repeat(1000);
    println(add_up(xs&, 1000));
    println(add_up(xs&, 1001));
};
```

```text
panic: index out of bounds: index 1000, length 1000
    at example.nox:6:37
```

This is why the pass doesn't panic early, when it learns before the loop
that turn 1,001 will fail. The thousand turns before it may have written
to memory that someone else reads.

## What it follows

The pass knows a number of the loop when it is made from the counter:
the counter itself, sums and differences with a constant or with
anything that stays the same in the loop, and products with something
that stays the same. That covers `xs[i - 1]`, `xs[i + k]` and the
`m[row * width + x]` of a picture stored row by row. The arithmetic that
works out the first and the last index is checked too, since the index
of the last turn may be the one that overflows.

Sums get their own rule. `n += 1` for each match overflows only if there
are more turns than `n` has room for, so that is one question before the
loop as well.

It leaves a loop alone when it calls something, when it is large, or
when it runs only a few turns. For those the questions before the loop
would cost more than they save.

## What it's worth

Best times over a million items (`row_sum`: a thousand rows of a
thousand), on 4 vCPUs of an Intel Xeon at 2.10 GHz. The middle column is
the same compiler with this one pass turned off:

| | `-O fast` | `-O safe`, pass off | `-O safe` |
|---|---:|---:|---:|
| `blur`, as above | 0.30 ms | 1.06 ms | 0.27 ms |
| counting the spaces in a text | 0.03 ms | 0.54 ms | 0.03 ms |
| `row_sum`, `m[row * width + x]` | 0.57 ms | 0.79 ms | 0.57 ms |
| the same sum, on `i32` | 0.27 ms | 1.05 ms | 0.48 ms |

The first three cost what they cost in `fast`, within the noise. The
gain is mostly not the checks. It is that a loop without checks can do
four floats, or sixteen letters, at a time.

The last row is the honest one. On whole numbers, `a + b + c` can
overflow in any turn, and that depends on what is in the array, which no
question before the loop can answer. The bounds checks leave and the
overflow checks stay.
[The ledger](../the-ledger/what-safe-costs.md) has whole programs, where
the answer is between nothing and a fifth.

## Three ways we got it wrong

**A slow loop is still a loop.** The optimizer has a notion of cold
code: blocks that only lead to a panic are moved out of the way, and
nothing is spent on them. A cold block had never been a loop before.
Now the loop on the right was one, and what only it leads to had to
count as cold as well. Until it did, a jump could go to a block that
was never written.

**Minus five isn't always minus five.** `x - 0xFFFF_FFFB` on a `u32`
and `x + 5` give the same bits, and the pass followed constants as
signed numbers. But the first one overflows for nearly every `x`, and
the second for nearly none. A checked subtraction has to stay the
subtraction it was.

**A difference has two ends.** To know the range of `x - y` you need the
smallest `x` with the largest `y`, and the largest `x` with the smallest
`y`. We asked for one of the two.

None of these showed in the test suite as it was. They came from
programs written at random for this one shape: loops with offsets, some
of them wrong on purpose, each run in a process of its own because half
of them are supposed to die. The optimized program has to leave the
same bytes behind as the plain one, and stop with the same message. The
lesson we keep relearning is that a new pass needs random programs of
its own. The old ones only make the loops that the old passes liked.

## What it still can't do

- An index that comes out of the data, such as `counts[text[i]]`, is
  checked every turn.
- So is a loop whose counter goes by anything but one, such as the
  inner loop of a sieve.
- Checks behind an `if` inside the loop stay.

Where a loop can be written that way, the old advice stands. Walk slices
with `for x: in xs`, which has nothing to check in the first place.

---

**Sources**

- Nox: [`compiler/opt_checks.nox`](../../../compiler/opt_checks.nox)
  (the pass), [`compiler/opt_vector.nox`](../../../compiler/opt_vector.nox)
  (loops on vectors),
  [`tests/lang/optimizer_checks.nox`](../../../tests/lang/optimizer_checks.nox)
  (loops that fail on purpose).
