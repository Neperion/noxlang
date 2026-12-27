---
date: 2026-12-12
summary: A sort that looks like `qsort` and compiles like a template, and traits as predicates.
reply: Sorting Polymorphically in Many Languages | Jimmy Hartzell | 2024 | https://www.thecodedmessage.com/posts/polymorphism-many-languages/
was: docs/blog/generics/sorting.md
---
# Sorting, one more language

Hartzell's tour takes one problem (sort a list, generically) through C,
Java, C++, Haskell and Rust, and uses it to show that polymorphism comes
in more flavors than "objects with virtual methods". A generic sort needs
to know how to compare, how to move items around and how to step from
one item to the next. Each language answers those questions in its own
place: C at run time with a function pointer and a byte size, Java with
an interface on every object, C++ by stamping out a copy per type, Haskell
by passing a dictionary of `Ord` operations, Rust with a trait that's
checked once and then monomorphized like a template.

His verdicts, roughly: C is honest but every `void *` is a chance to get
the size wrong; Java's per-object dispatch is overkill (sorting needs one
comparison procedure, not one per element); C++ templates are zero-cost
but duck-typed, with errors that surface deep in the instantiation and
concepts that only help if the template author opts in; Haskell is
principled; Rust gets the best of everything with one trait system
covering compile-time and run-time polymorphism.

So here's a sixth language. We're going to argue that Nox lands somewhere
odd: its sort *looks* like C's `qsort`, compiles like a C++ template, and
checks its requirements in a way that's closer to C++ concepts than to
Rust traits. And then we're going to try to defend the concept-like part,
which is the part Hartzell likes least.

## The qsort that isn't

```nox
std := import("std.nox");
sort := std.sort;
using std.prelude;
using std.testing;

Person := struct { name: *str, age: u32 };

by_age := proc(a: Person, b: Person) -> bool {
    return a.age < b.age;
};

test_sorting := proc() -> Result(Error) {
    numbers := [5, 3, 9, 1];
    sort.sort(numbers mut&[..]);                 // numbers have `<`
    try expect(numbers[0] == 1 and numbers[3] == 9);

    people := [
        Person{ .name = "Ada"&, .age = 36 },
        Person{ .name = "Grace"&, .age = 85 },
        Person{ .name = "Alan"&, .age = 41 },
    ];
    sort.sort_by(people mut&[..], by_age);       // structs say how
    try expect(people[0].name.eq("Ada"&));
    sort.sort_by(people mut&[..], proc(a: Person, b: Person) -> bool {
        return a.name.order(b.name) == .less;
    });
    try expect(people[2].name.eq("Grace"&));
    return .ok;
};
```

`sort_by(items, less_than)` has the shape of `qsort`: the data, and a
procedure that compares two items. But it's missing all the parts
Hartzell found error-prone. There's no element size (the slice knows its
type), no `void *` (the comparison takes two `Person`s), and no
"negative, zero or positive" return convention to remember (it's a
`bool`: does `a` go first?).

And it isn't an indirect call. In Nox a `proc(...)` value, as opposed to a
*pointer* to a procedure, only exists at compile time, like a type. So
`less_than` is a compile-time argument, and every distinct comparison gets
its own instance of the sort, with the comparison right there for the
compiler to inline. Hartzell points out that `qsort`'s indirect call can't
be optimized across the library boundary, so hot code ends up with a
hand-written sort. Here the "function pointer" was never a pointer. If
you *want* a run-time choice of comparison, you pass a `*proc(...)` and
call it with `less_than*(a, b)`, and the star tells every reader that the
call is indirect.

This is where Nox and his C section part ways on philosophy, too. He
calls C admirably direct; Nox tries to keep the directness (it's a
procedure, you pass it) while making the cost model explicit in the
types: `proc` is free, `*proc` is a call through memory.

## Plain `sort`, and what happens to a struct

`sort.sort(items)` sorts by `<`, or by a type's `order` method when it
has one, as text does. Nox has no operator overloading, so `<` exists
for numbers and nothing else. Try it on people and you get:

```text
error: 'sort' can't be used with T = Person: compares items with `<` or their `order` method; sort other types with sort_by
        std.sort.sort(people mut&[..]);
                     ^
note: required at lib/std/sort.nox:194:5
```

That's Hartzell's first complaint about C++ templates, addressed: the
error is at *your* line, says which type, says what's wrong, and suggests
what to do. It comes from one line at the top of the generic block in
the standard library:

<!-- fragment -->
```nox
with T: type {
    require(T.supports(.order) or T.is.comparable(), "compares items with `<` or their `order` method; sort other types with sort_by");
    sort := proc(items: *mut []T) { ... };
}
```

`require` is a plain procedure from the standard library, not syntax. It
runs at compile time for every instance, and if its argument is false,
compilation stops with the message. The message is written by the
library author, for the library's user.

## Traits as predicates

Now the interesting part. Suppose you want the Rust experience: a generic
procedure that works on anything with a `less` method, checked before the
body is even looked at.

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

// A "trait" is a predicate: a procedure from a type to a bool.
ordered := proc(T: type) -> bool {
    return T.has.method("less", proc(T, T) -> bool);
};

with T: type {
    require(ordered(T));

    smallest := proc(items: *[]T) -> T {
        best := items[0]*;
        for x: in items {
            if x*.less(best) { best = x* }
        }
        return best;
    };
}

Version := struct { major: u32, minor: u32 };

Version.less := proc(a: Self, b: Self) -> bool {
    return a.major < b.major or a.major == b.major and a.minor < b.minor;
};

test_traits := proc() -> Result(Error) {
    versions := [Version{ 1, 4 }, Version{ 0, 9 }, Version{ 1, 0 }];
    v := smallest(versions&);
    try expect(v.major == 0 and v.minor == 9);
    return .ok;
};
```

`ordered` is a procedure that takes a type and returns a `bool`. The
compiler runs it. A "trait" with several requirements is a predicate that
`and`s others together. Get the signature wrong (say `less` takes
pointers) and the error walks down through every predicate that said no:

```text
error: 'smallest' can't be used with T = Version: `ordered(T)` is false
note: because `Version.has.method("less", proc(Version, Version) -> bool)` is false
note: because `Version.less` is `proc(*Version, *Version) -> bool`
note: required at sorting.nox:11:5
```

No new syntax was needed for any of this: no `trait`, no `impl`, no
`where` clauses. Just procedures that run at compile time, and one
convention for reporting why they returned false.

## Yes, it's duck typing. Here's our defense.

Hartzell's sharpest criticism of C++ templates is that they're structural:
anything with an `operator<` is accepted, whether or not that `<` is a
strict weak ordering. Nothing ties the type to the template's
expectations. Concepts help, but they're opt-in, so in practice they're
often missing. Rust traits, by contrast, are nominal: `Ord` means
something only because someone wrote `impl Ord for Version` on purpose.

`has.method` is structural. It checks the name and the signature, which is
better than C++'s "does this expression compile", but it would happily
accept a `less` method that returns random booleans. And `require` is
opt-in: a generic procedure without one is checked only when its body is
compiled for a type, which is exactly the C++ experience he dislikes
(though the error still says which instance, with an "in smallest(T =
Version), used at" note pointing back at your call).

Our defense has three parts, in increasing order of conviction.

**First, nominal doesn't buy as much as it seems.** `impl Ord for Version`
is a promise that the ordering is total and consistent. The compiler
doesn't check the promise any more than Nox checks `less`. What the `impl`
buys is that the promise was made *deliberately*, on purpose, by someone
who knew `Ord` existed. That's real, and it's worth something, but it's a
social guarantee, not a semantic one.

**Second, Nox can be nominal when it matters.** A predicate can check
anything the compiler knows about a type, including a declaration that
only exists because someone opted in:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

Version := struct { major: u32 };
Version.total_order := true;        // "yes, I mean it"

marked := proc(T: type) -> bool {
    for d: in T.decls {
        if d.name&.eq("total_order"&) { return true }
    }
    return false;
};

test_marker := proc() -> Result(Error) {
    try expect(marked(Version) and !marked(i32));
    return .ok;
};
```

Put `require(marked(T))` next to `require(ordered(T))` and you have
Rust's deal: the method must exist *and* someone must have said, on
purpose, that it's a total order. If a library wants "you must opt in", it
can say so. The language doesn't force one answer on every library.

**Third, and this is the one we believe: the whole mechanism is library
code.** Rust's trait system is a large, separate language inside Rust,
with its own resolution rules, coherence and orphan rules, and its own
error messages that are, let's say, an acquired taste. Nox's version is
`require` plus procedures that return `bool`, and the error messages are
built from the same predicates you wrote. If you can write a procedure,
you can write a trait, and you can read why one failed. Hartzell's other
complaint about C++ is that it's too big and that what you learn about one
kind of polymorphism doesn't transfer to the other. In Nox neither kind has
rules of its own to learn: compile-time polymorphism is "procedures that run
at compile time", and run-time polymorphism is "a struct of procedure
pointers" (which is exactly how `std.mem.Allocator` and `std.io.Writer`
work).

What Nox gives up is Rust's `dyn Trait`: the same trait, usable for both
static and dynamic dispatch, switching between them with a small change.
In Nox, moving from a generic procedure to a vtable is a real rewrite. We
think that's an honest cost, not a hidden one. Hartzell lists that
flexibility as one of Rust's big wins, and on that point we don't have a
counterargument, only a different priority.

## The scorecard he'd probably give

- Like C: you pass a procedure; the sort is a library function you can
  read.
- Like C++: compiled per type and per comparison, zero overhead.
- Like C++ concepts: checks are opt-in and structural.
- Unlike C++: errors at the use site, written by the library author, with
  a trail of every check that failed.
- Unlike Rust: no `dyn`, no coherence rules, no orphan rules, and no
  promise that a type meant to satisfy a trait.

We'd take that trade for a language whose main goal is to stay small enough
to hold in your head. He might not. That's what comment sections are for.

---

**Sources**

- Jimmy Hartzell, [Sorting Polymorphically in Many Languages](https://www.thecodedmessage.com/posts/polymorphism-many-languages/), *The Coded Message*, 2024.
- Nox: [`lib/std/sort.nox`](../../../lib/std/sort.nox), [`lib/builtin.nox`](../../../lib/builtin.nox) (`require`); [language reference](../../reference/language.md) (Compile time and generics; Guards).
