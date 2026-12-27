---
date: 2026-12-13
summary: A test that measures a task's stack failed on one machine with a frame twice the size of its only array. The cause was one line of C the compiler wrote, and an optimizer that wasn't running.
---
# The 600 KiB array that needed 1.2 MB

This one started as a test that passed everywhere except on one Windows
PC. The test belongs to `std.stream.Evented`, the event loop that runs
tasks on their own small stacks. A task's stack is sized from what its
procedure needs, and the compiler works that need out ahead of time
(`builtin.stack_need`): it walks the program's call graph and adds up
the frame sizes. The test gives a task 600 KiB of locals and checks that
the computed need lands between 600 and 700 KiB.

On that PC the test was built through C, by GCC 16 at `-O0`, and the C
compiler reported the frames. The frame of the procedure holding
the array came out at 1.2 MB, and the test failed. One array of
614,400 bytes, and a frame twice as large.

## The procedure

Here is the shape of it, cut down to a program you can run. One local
array, filled with zeros and then with a pattern, then summed:

```nox
std := import("std.nox");
using std.prelude;

checksum := proc(seed: u64) -> u64 {
    big: [600 * 1024]u8 = [0].repeat(600 * 1024);
    for i: usize in 0..big.len {
        big[i] = u8.truncate((u64.from(i) + seed) & 0xFF);
    }
    sum: u64 = 0;
    for b: in big {
        sum += u64.from(b);
    }
    return sum;
};

main := proc() {
    println(f"{checksum(1)}");
};
```

```output
78336000
```

Nothing in it should need a second array. So the second one had to come
from the C the compiler wrote.

## What the compiler wrote

Nox arrays are values: `big` is 614,400 bytes held in the frame, and
assigning it copies all of them. In the C that the compiler writes, an
array type becomes a struct with the array inside, so that C will copy
it on assignment too. And `[0].repeat(600 * 1024)` is, to the
compiler, an array literal of 614,400 items that happen to be equal. It
wrote it as exactly that: a C compound literal with 614,400 zeros,
assigned to the local, which is declared at the top of the function
like all of them. In essence:

```c
Array614400_128 big;
/* ... */
big = (Array614400_128){ { 0, 0, 0, 0, 0, 0, 0, 0, /* ... 614,392 more */ } };
```

For the test file, that was 1.8 MB of C. And at `-O0`, C compilers do
what this line says, literally: build the compound literal, which is an
unnamed object with its own storage in the frame, then copy it into
`big`. Two arrays. With optimizations on (`-O1` is enough), the
temporary disappears, which is why `safe` and `fast` builds never
showed it. The test suite runs debug builds.

GCC 13, the one in our Linux container, happens to fill `big` directly
even at `-O0`; GCC 16 on that PC didn't. Clang 18 doesn't either, so the
container can show it. Both forms, with `-fstack-usage`:

```text
$ clang -O0 -c -fstack-usage lit.c && cat lit.su
lit.c:4:deep_literal	1228808	static
lit.c:9:deep_loop	614424	static
```

`deep_literal` is the line above. `deep_loop` fills the same array
with a `for` loop instead.

## The fix

The C should say what the Nox says: fill this array with this value.
When an array literal has at least 64 items, all the same value known
while compiling (or all the same such fill, for `[[0].repeat(64)].repeat(64)`),
the C backend now writes a loop:

- a local's initializer, or an assignment, fills the target in place:
  `for (size_t i_ = 0; i_ < 614400; i_++) big.a[i_] = 0;`
- anywhere else, such as an argument, it becomes one value built by a
  loop inside a GCC statement expression,
  `({ T r_; for (...) r_.a[i_] = ...; r_; })`;
- a `static` keeps its constant initializer, since C wants a constant
  there and it costs no stack anyway.

A literal with different items, `[1, 2].repeat(50)`, stays a literal.
The same rule now exists in the native backend, which writes machine
code without C in between. The frame on that PC went from 1.2 MB to
614,608 bytes, and the C of the test from 1.8 MB to 652 KB.
`tests/lang/repeat_fill.nox` checks each of the cases above.

`nox stack` shows the frame of the program above, here through C with
Clang, which used to double it:

```text
$ nox stack fill.nox --backend c --cc clang
fill.nox, debug build: at most 615152 bytes of stack from main
deepest calls (bytes, procedure):
      64  main (C entry)
      48  main                       fill.nox:16
  614512  checksum                   fill.nox:4
```

## What it taught us

**`-O0` C is its own target.** A compiler that writes C is tempted to
think "the C compiler will clean this up". At `-O0` it won't, and that
is what a debug build through C runs. What we write is what runs, so
it should already be the code we mean, not code that's only correct
once optimized.

**Values have a cost model to keep.** Arrays as values are one of the
choices that make Nox simpler to read than C: no decay to pointers, `=`
copies, a parameter gets its own array. The price is that the compiler
has to keep track of copies the programmer didn't write, and this was
one.

**Measuring stacks means trusting other people's numbers.** `nox stack`
and `builtin.stack_need` add up the frame sizes that whatever wrote the
machine code reports: Nox's own backend, or here the C compiler. They
were right here: the frame really was 1.2 MB. The test did its job,
which was to notice that one C compiler on one machine laid out a frame
differently from every other one we'd tried.
