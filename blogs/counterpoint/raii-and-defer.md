---
date: 2026-12-12
summary: `defer`, allocators in every signature, a destructor written with reflection, and the aliasing hole Rust doesn't have.
reply: RAII: Compile-Time Memory Management in C++ and Rust | Jimmy Hartzell | 2022 | https://www.thecodedmessage.com/posts/raii/
reply: C++ Move Semantics Considered Harmful (Rust is better) | Jimmy Hartzell | 2021 | https://www.thecodedmessage.com/posts/cpp-move/
was: docs/blog/memory/raii-and-defer.md
---
# No destructors, no moves, and a debug allocator that watches your tests

This is the post where Nox looks worst next to Rust, so let's get it over
with.

Hartzell's RAII post (he'd like it renamed; so would everyone) makes the
case that destructors are compile-time memory management. You allocate,
and the compiler inserts the free at the end of the scope. A struct that
owns a string and a map gets a destructor generated for it that frees
both, recursively, so the knowledge of "how to clean this up" lives in
the types instead of being repeated in hand-written free functions. Then
he walks through what plain RAII can't do (return things, share things)
and how C++ and Rust fill the gaps: copies, moves, borrows, reference
counting. His verdict: Rust gets you garbage-collector-like guarantees at
zero run-time cost, and C++ gets you the leak protection without the
safety.

The move semantics post is the sequel, and it's angrier. C++ moves are
non-destructive: the moved-from object must still be a valid object,
so its destructor still runs, so every resource-owning type needs an
"empty" state and every destructor needs a check for it, and
`unique_ptr` can never be non-null. Rust's moves are just a byte copy
plus the compiler forbidding you from touching the original. No custom
move code, no empty states.

Nox has none of this. No destructors, no moves, no borrow checker. A
struct is copied byte for byte when you assign it, always, and nothing
runs when it goes out of scope. That's C's model, and Zig's. Here's what
Nox does instead, and where it honestly falls short.

## `defer`, and an allocator in every signature

<!-- fragment -->
```nox
list: List(u32) = .{ };
defer list mut&.drop(a);
```

`defer` runs a statement when the scope ends, however it ends (a
`return`, a `try` that fails, a `break`). It's the destructor call,
written out, next to the allocation. Hartzell's post doesn't mention
`defer` at all, and we think it's the strongest alternative he's not
arguing against: it gets you RAII's main property (cleanup tied to scope,
can't be skipped by an early return) with no hidden calls. When you read a
Nox function, every free is on the page.

The other half is that nothing allocates behind your back. A Nox `List`
doesn't even *store* its allocator: every call that may allocate takes
one as an argument, and so does `drop`. That sounds tedious, and it's
a little tedious. What it buys: you can see which calls allocate, you can
hand a function an arena and free everything it made in one go, and you
can hand it a checking allocator in tests.

## Leaks are test failures

`std.testing.allocator` is the checking one. `nox test` fails any test
that leaves an allocation of it unfreed. It's a `DebugAllocator`
underneath, so freeing something twice, or freeing memory it didn't hand
out, panics with a message instead of corrupting the heap.

So Hartzell's first worry about manual memory management ("programmers
forget to free") turns from a silent production leak into a red test:

```text
test test_person ... FAIL (allocations not freed: 3)
```

And his second ("they free twice, or use after free") turns into a panic,
at least for double frees:

```text
DebugAllocator: free of memory already freed (0x7f122d9c5200, 32 bytes)
    freed before in:
        t_free (std/testing.nox)
        Allocator.free (std/mem.nox)
        List(u32).drop (std/list.nox)
        test_double (main.nox)
  ...
```

Some of it is compile-time. A `drop` makes its value `undefined`, so
using that same variable afterwards, or dropping it twice, is
[a compile error](../design-notes/undefined.md) when the compiler can
see both in one procedure. The rest is caught by what your tests
exercise and nothing more. Rust catches all of it before the program
exists. That's the fundamental trade, and we won't pretend otherwise.

## His destructor-generation argument, answered with reflection

The part of his RAII post we found most convincing is about *duplicated
knowledge*. In C, the struct definition says "a person has a name, a
list of nicknames and a map of scores", and then a hand-written
`person_free` says the same thing again, and the two drift apart. A
generated destructor can't drift.

Nox doesn't generate destructors, but its compile-time reflection can
write one, once, in the library, for every struct:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

// Frees every field that knows how to free itself: a destructor written
// once, as library code, for every struct.
with T: type {
    drop_fields := proc(value: *mut T, a: Allocator) {
        for f: in T.fields {
            if f.value_type.has.method("drop", proc(*mut f.value_type, Allocator) -> ()) {
                part := f.get(value*);
                part mut&.drop(a);
            }
        }
    };
}

Person := struct {
    name: String,
    age: u32,
    nicknames: List(*str),
    scores: HashMap(*str, u32),
};

test_person := proc() -> Result(Error) {
    a := std.testing.allocator;           // fails the test if anything leaks
    p := Person{
        .name = try String.from(a, "Ada"&),
        .age = 36,
        .nicknames = .{ },
        .scores = .{ },
    };
    defer drop_fields(p mut&, a);
    try p.nicknames mut&.append(a, "the Enchantress of Numbers"&);
    try p.scores mut&.put(a, "chess"&, 1700);
    try expect(p.name&.len() == 3 and p.nicknames.elems.len == 1);
    return .ok;
};
```

The loop over `T.fields` runs at compile time, and so does the `if`: for
`Person`, the compiled `drop_fields` is three `drop` calls and nothing
for `age`. Add a field with a `drop` and it's freed; no second list to
update. This is his "the knowledge lives in the type" argument, met with
library code instead of a language feature. It's still opt-in (you have
to call it, or `defer` it), which is the difference between "the compiler
inserts it" and "you can't forget it because a test will fail".

## Moves: Nox doesn't have them, and that has a cost

His move semantics critique doesn't really apply to Nox, because Nox
never moves anything. Assignment copies the bytes, and both copies stay
valid. There's no moved-from state, no empty `unique_ptr`, no custom move
constructor, no null check in a destructor (there are no destructors).
Every type is trivially copyable, in the sense that copying it is a
`memcpy`, which is also his description of what a Rust move is.

The catch is the part of a Rust move that *isn't* the `memcpy`: the
compiler forgetting the original. In Nox:

<!-- fragment -->
```nox
ys := xs;                       // a copy of the header: same buffer
xs mut&.drop(a);
ys mut&.drop(a);              // the same buffer, again
```

Both `xs` and `ys` point to the same buffer, and both think they own it.
That's a double free. In Rust this doesn't compile (`xs` was moved). In
C++ the copy constructor would have duplicated the buffer, silently and
expensively, which is the thing Hartzell's move post starts from. In Nox
it compiles, and with the testing allocator it panics on the second
`drop`. With `std.heap.allocator` in a `fast` build, it's a real double free.

Nox's position is the Zig one: ownership is a convention, documented in
names (`drop`, `clone`, `to_owned_slice`), and checked by allocators in
tests. Copying a container is never the way to duplicate its contents;
`clone(a)` is, and it takes an allocator so it's obvious that it
allocates. That's Rust's `Copy`/`Clone` split in spirit, without the
compiler enforcing which types are which.

## Is that good enough?

For a language whose explicit goal is to stay small and transparent, we
think it's the right trade, and we think the allocator design gets more
of the safety back than people expect. But Hartzell's verdict on C++
applies to Nox too, more or less word for word: it prevents the leaks
you test for, and it does not make memory corruption impossible.

What we'd say back is about where the knowledge lives. In C++, a lot of
it lives in implicit calls: copy constructors, move constructors,
destructors, all running where you didn't write anything. In Rust it
lives in the borrow checker, which is explicit in a different way (you
annotate, it proves). In Nox it lives on the page: every allocation takes
an allocator, every free is a `defer` you can see, every copy is a
`memcpy`. If you can read the function, you know what it does to memory.
That's a weaker guarantee than Rust's and a stronger one than C++'s, and
it's the one Nox is built around.

---

**Sources**

- Jimmy Hartzell, [RAII: Compile-Time Memory Management in C++ and Rust](https://www.thecodedmessage.com/posts/raii/), *The Coded Message*, 2022.
- Jimmy Hartzell, [C++ Move Semantics Considered Harmful (Rust is better)](https://www.thecodedmessage.com/posts/cpp-move/), *The Coded Message*, 2021.
- Nox: [`lib/std/testing.nox`](../../../lib/std/testing.nox), [`lib/std/heap.nox`](../../../lib/std/heap.nox) (`DebugAllocator`), [`lib/std/list.nox`](../../../lib/std/list.nox); [tour](../../learn/tour.md) (Memory; Reflection).
