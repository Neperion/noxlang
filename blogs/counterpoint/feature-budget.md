---
date: 2026-12-12
summary: Nox's refusals, run through a checklist for language features.
reply: Can you have too many programming language features? | Jimmy Hartzell | 2022 | https://www.thecodedmessage.com/posts/2022-05-11-programming---multiparadigm/
reply: What Features Should Rust Include? Part I: Not Inheritance. | Jimmy Hartzell | 2025 | https://www.thecodedmessage.com/posts/pl-features/
was: docs/blog/design/feature-budget.md
---
# The feature budget of a language one person can hold in their head

These two posts, three years apart, make one argument from two
directions. The 2022 one says C++'s problem isn't the *number* of its
features but that they were never designed together. C is in there, an
object-oriented layer is in there, a template language is in there, and
they meet at awkward seams: slicing a derived object into a base one,
exceptions crossing code that was written to be exception-free, three
kinds of pointer with three ownership conventions, two kinds of
polymorphism with two sets of error messages. Since code is read more
than it's written, every feature anyone on the team uses is a feature
everyone on the team must know. He sums it up with an analogy we can't
improve on: "C++ is the Perl, and Rust is the Python."

The 2025 post turns that into a checklist for judging new features. We'll
paraphrase his list, because it's the useful part: features should work
together; the set should be curated, not accumulated; a missing feature
that the others imply is a flaw too; watch for safety holes and for
features that spread through a codebase (his example is `async`); don't
block better designs later; keep the invariants programmers rely on;
prefer clarity over convenience; overlap needs a real reason, like a
different memory layout; and the burden of proof is on whoever wants the
feature. He then applies it to inheritance, and inheritance fails almost
every test. He calls it a multitool, and not a flattering one: one
feature bundling several jobs (closed sets of variants, open interfaces,
code reuse, shared fields), each of which has a better dedicated tool.

We think his checklist is right, and we want to run Nox through it, because
Nox is a small language that has already said no to a lot of things, and
it's worth checking whether those were principled refusals or just
laziness with good PR.

## Inheritance: the jobs, and the tools

Nox has no inheritance, and for the reasons he gives: every job it does
has a dedicated tool. The two big ones:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

// The closed set: a union, and `switch` checks that every case is handled.
Shape := union {
    circle: f64,
    square: f64,
};

Shape.area := proc(self: Self) -> f64 {
    switch self {
        .circle => r: do { return 3.0 * r * r }
        .square => s: do { return s * s }
    }
};

// The open set: an interface is a struct of procedure pointers, and an
// object is a pointer to its data next to a pointer to its table.
SpeakerTable := struct { speak: *proc(ctx: usize) -> *str };

Speaker := struct { ctx: usize, vtable: *SpeakerTable };

Speaker.speak := proc(self: Self) -> *str {
    return self.vtable*.speak*(self.ctx);
};

Dog := struct { name: *str };

dog_speak := proc(ctx: usize) -> *str {
    dog := (*Dog).from(ctx);
    return "woof"& if dog*.name.len > 0 else "..."&;
};

dog_table := SpeakerTable{ .speak = dog_speak& };

Dog.speaker := proc(this: *Self) -> Speaker {
    return .{ .ctx = usize.from(this), .vtable = dog_table& };
};

test_no_inheritance := proc() -> Result(Error) {
    shapes: [2]Shape = [.{ .circle = 1.0 }, .{ .square = 2.0 }];
    total := 0.0;
    for s: in shapes { total += s.area() }
    try expect(total == 7.0);
    rex := Dog{ .name = "Rex"& };
    s := rex&.speaker();
    try expect(s.speak().eq("woof"&));
    return .ok;
};
```

The closed set is his `enum` + `match`: a union and a `switch` that must
cover every variant. The open set is where Nox differs from Rust: there's
no `dyn Trait`, so a run-time interface is written out as what it is, a
data pointer and a table of procedure pointers. That's more typing than
`Box<dyn Speaker>`. It's also exactly what `std.mem.Allocator` and
`std.io.Writer` are, so it's not an exotic pattern: it's the pattern
the standard library is built on, and the layout is right there in the
source. Code reuse is plain procedures; shared fields are a struct inside
a struct.

## The other refusals, through his checklist

Nox's "decided against" list (in the [roadmap](../../reference/roadmap.md)) is longer
than its feature list for some categories. Here's how a few hold up.

**Closures.** Rust's closures pass every test on his list. But in a
language without a borrow checker, a closure that captures a pointer to a
local is a dangling-pointer factory: it can outlive the frame, and
nothing stops it. Rust can have closures *because* it has lifetimes. His
"watch for safety holes" test is why Nox has only half of them: a
procedure written inside another can use its locals, by reference, but
only while that procedure runs. It can be called there or passed to a
procedure parameter, and it has no address, so it can't be stored,
returned or given to a thread. That's the half that needs no lifetimes.
Anything longer-lived passes a context pointer next to a procedure
pointer (as the `Speaker` above does). Features come in sets, which is
his 2022 post's whole point.

**Operator overloading.** Fails "preserve invariants". In Nox, `a + b` never
calls a procedure, `==` never runs code that a type's author wrote, and `x =
y` is always a byte copy. Rust keeps the third of those (no overloaded `=`,
which he cites approvingly) and gives up the first two; C++ gives up all
three. Each one is a promise a reader can rely on without looking anything
up.

**Variadic procedures.** Fails "overlap needs a real reason":
f-strings already format any number of values, so `println` takes one.
There's no `printf` to learn alongside them.

**Default parameters.** We kept these, and we argued for them in
[another post](default-parameters.md). By his test, they need to be
*clearer*, not just shorter. We think `caller_location()` as a default
clears that bar, and his own Rust needs an attribute to do the same
thing.

**`async`.** No keyword, and his "viral features" test is exactly why.
Zig tried language-level async, removed it, and rebuilt it around an IO
interface that you pass around, the way Nox passes allocators. Nox took
that shape: code that waits takes a `Stream` parameter, and the same code
runs on a thread pool or an event loop (see
[the function colours post](function-colors.md)). It's a parameter you can
see, not a colour on every function.

**Guards instead of traits.** This is the one where we most expect
pushback from him. Rust's traits are a carefully curated, well-integrated
feature, and Nox replaces them with "procedures that return `bool`, run
at compile time". We argued the case in
[the sorting post](sorting.md). Through his checklist: it
reuses features that already exist (compile-time evaluation, procedures,
reflection) instead of adding a sub-language, which scores well on
"work together" and "curated". It gives up `dyn Trait`, which is his
"a missing feature the others imply" test, and we think that's the
strongest charge against it.

## Where Nox fails his checklist

His heuristic 3 (a missing feature the others imply is also a flaw) is
the uncomfortable one for a minimalist language, because "we don't have
that" is so easy to say. One place where Nox fails it, we think:

- **Ownership is mostly a convention.** Allocators in every signature
  and a checking allocator in tests are good, and the compiler catches
  the certain cases within a procedure: a use after `free` or `drop`, a
  pointer to a local that outlives it, also through a helper that hands
  its argument back. But nothing in the language says "this pointer must
  not outlive that container" across procedures. We don't want Rust's
  borrow checker in Nox. We're also not sure what we have is the right
  amount.

The other uncomfortable one is his last: the burden of proof is on the
feature. Some of Nox's features took their shape from compiling to C,
which is a bad reason: `Ended(T, s)`, the pointer to items that end with
a sentinel (C's strings), is a pointer kind the compiler knows rather
than library code, so that C sees a plain `T *`. Now that Nox writes
machine code itself, the roadmap wants every feature shaped that way
looked at again, and his list is a good one to do it with.

## Perl, Python, and Nox

His analogy puts each language on a spectrum from "more than one way" to
"one obvious way". Nox is trying to sit at the far end, past Python: one
declaration form (`name := value`), one way to make a generic (a
procedure returning a type), one way to constrain it (a predicate), one
error mechanism (a union), one formatter layout. That's a lot of "one",
and some of it costs expressiveness that Rust has and Nox doesn't.

But his 2022 point is that features are paid for by *readers*, and a
reader of Nox has very little to learn. Whether that's worth what Nox
gives up is the question every one of these blog posts has ended up at.
We don't think it has a universal answer. We do think he's given the best
framework we've seen for asking it.

---

**Sources**

- Jimmy Hartzell, [Can you have too many programming language features?](https://www.thecodedmessage.com/posts/2022-05-11-programming---multiparadigm/), *The Coded Message*, 2022.
- Jimmy Hartzell, [What Features Should Rust Include? Part I: Not Inheritance.](https://www.thecodedmessage.com/posts/pl-features/), *The Coded Message*, 2025.
- Nox: [design decisions](../../compare/decisions.md), [roadmap](../../reference/roadmap.md) (Decided against), [`lib/std/mem.nox`](../../../lib/std/mem.nox) (`Allocator`), [`lib/std/io/reader_writer.nox`](../../../lib/std/io/reader_writer.nox) (`Writer`).
