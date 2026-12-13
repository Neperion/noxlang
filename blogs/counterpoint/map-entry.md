---
date: 2026-12-12
summary: `get_or_put` against Rust's `Entry`, and the lifetime Nox doesn't check.
reply: A Rust Gem: The Rust Map API | Jimmy Hartzell | 2022 | https://www.thecodedmessage.com/posts/rust-map-entry/
was: docs/blog/library/map-entry.md
---
# Nox's map API is C++'s `insert`, done right. Mostly.

Hartzell's map post is the most joyful thing on his blog. He's
genuinely delighted by Rust's `Entry` API, and the post is an argument
that the delight is about the *language*, not the library: Rust's maps
are good because Rust has sum types and lifetimes, and C++ and Java
maps are worse because those languages don't.

The C++ section is a list of grievances. `find` returns an iterator you
compare to `end()`, so "not found" is an iterator pretending to be an
optional. `operator[]` silently inserts a default-constructed value when
the key is missing. Checking and then inserting walks the tree twice. In
an addendum, responding to readers, he looks at `insert`, which returns
an iterator and a "did I insert" flag, and calls it limited: it's only
`or_insert`, and it can't defer computing the default value.

Java's is shorter and sadder: `get` returns `null` for "absent", but a
map can also *store* `null`, so you need `containsKey` too, which means
two lookups the compiler can't relate.

Rust: `get` returns an `Option`. `entry(k)` returns an enum, `Occupied`
or `Vacant`, and `or_insert`, `or_insert_with` and `and_modify` make
counting a one-liner. Indexing a missing key panics instead of inserting.
And the `Entry` borrows the map, so you can't modify the map while
holding it.

Nox's `HashMap` has `get` returning an optional, and a single
`get_or_put` instead of `Entry`. Let's see how it scores.

## The API

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

test_counting := proc() -> Result(Error) {
    a := std.testing.allocator;
    counts: HashMap(*str, u32) = .{ };
    defer counts mut&.drop(a);
    with words := "the cat saw the other cat"&.tokenize(" "&) while words mut&.next()? => w: {
        r := try counts mut&.get_or_put(a, w);
        if !r.found_existing { r.value* = 0 }
        r.value* += 1;
    }
    try expect(counts&.get("cat"&)? == 2);
    try expect(counts&.get("dog"&) == null);          // absent is an optional, not a sentinel
    try expect((counts&.get("dog"&)? orelse 0) == 0);
    return .ok;
};

Expensive := struct { id: u32, label: *str };

build := proc(id: u32) -> Expensive {
    return .{ .id = id, .label = "built"& };
};

test_lazy_default := proc() -> Result(Error) {
    a := std.testing.allocator;
    cache: HashMap(u32, Expensive) = .{ };
    defer cache mut&.drop(a);
    ids: [3]u32 = [7, 7, 9];
    for id: in ids {
        r := try cache mut&.get_or_put(a, id);
        if !r.found_existing {
            r.value* = build(id);                        // only built when missing
        }
    }
    try expect(cache.count == 2);
    gone := cache mut&.remove(7)? orelse return fail();
    try expect(gone.id == 7 and !cache&.contains(7));
    return .ok;
};
```

`get_or_put(a, key)` finds the key or adds it, in one lookup, and returns
three things: a pointer to the key, a pointer to the value, and whether
the entry already existed. This is Zig's API, and it's also, shape for
shape, the C++ `insert` that Hartzell found clumsy: a position plus a
"was it new" flag.

The difference is one detail: `insert` in C++ needs the value *up front*,
because it constructs it. `get_or_put` doesn't take a value at all. A new
entry's value is left unset, and you fill it in, *after* you know whether
you need to. That's exactly what his complaint about `insert` asked for:

- counting: `if !r.found_existing { r.value* = 0 }`, then increment;
- `or_insert_with`: compute the default only on the "not found" branch
  (`build(id)` above runs twice for three ids);
- `and_modify`: do something else on the "found" branch.

All three of Rust's combinators are one `if` on a `bool`. No closures
needed: Rust's `or_insert_with(|| expensive(id))` captures `id`, and the
Nox version just uses `id`, because the code is inline rather than in a
lambda. (Nox's own closures can't be kept past the call they're passed
to, so an API built on them would have to be shaped like this anyway.)

The rest of his checklist:

- **`get` returns an optional.** Yes, `?V`, with `orelse` for defaults,
  `if m&.get(k)? => v: { ... }` to check and unpack at once.
- **No inserting on read.** There's no indexing operator on maps at all
  (Nox has no operator overloading), so there's nothing to get wrong.
- **One lookup.** `get_or_put` is the primitive; `put` is written on top
  of it.
- **Absent vs. stored-null.** A `HashMap(K, ?V)` has `get` returning
  `??V`, and the two layers mean different things, as in his
  `Option<Option<...>>` aside. Java's problem can't happen.
- **`remove` returns the value**, as an optional.

So on the "sum types make maps better" axis, Nox agrees with him
completely, because it has sum types: optionals and unions are how it
reports "maybe not there", everywhere, and the map just uses them.

## Where his argument wins: the lifetime

The other half of his thesis is lifetimes, and that's the half Nox
doesn't have. Rust's `Entry` borrows the map, so this doesn't compile:

<!-- fragment -->
```nox
first := try m mut&.get_or_put(a, 0);
first.value* = 1;
for k: in 1..100 { try m mut&.put(a, u32.from(k), 0) }   // grows: the slots move
first.value* = 2;                                         // writes into freed memory
```

In Nox, it compiles. `first.value` is a plain `*mut u32` into the map's
slot array, and growing the map reallocated that array. What happens next
depends on the allocator. `std.heap.DebugAllocator`, which tests use and
checked builds are meant to use, fills freed memory with `0xAA` and holds
it back from reuse for a while; when the old array leaves that
quarantine, the allocator finds the `2` and stops the program:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    debug := std.heap.DebugAllocator.new(std.heap.allocator);
    a := debug mut&.allocator();
    m: HashMap(u32, u32) = .{ };
    first := try m mut&.get_or_put(a, 0);
    first.value* = 1;
    for k: in 1..100 { try m mut&.put(a, u32.from(k), 0) }   // grows: the slots move
    first.value* = 2;                                         // writes into freed memory
    println("still running");
    m mut&.drop(a);
    _ = debug mut&.drop();
    return .ok;
};
```

```output
still running
panic: DebugAllocator: write after free at byte 64 of the 96 bytes freed at 0x56327a7a22c0
```

Caught, but late: the report names the freed block, not the line that
wrote into it. With an allocator that doesn't check, such as
`std.heap.allocator` in a `fast` build, nothing notices at all.

That's a real hole, and the honest answer is the same as for every other
pointer in Nox (and in Zig, and C): don't hold a pointer into a container
across a call that may change it. The API makes this a bit easier to
follow than in C++, because the calls that may change a map are exactly
the ones that take an allocator (`put`, `get_or_put`,
`reserve`), so the danger is visible in the call. But
"visible" isn't "prevented", and Hartzell's point stands: the Rust
version of this API is safe *because* of a language feature Nox chose
not to have.

What we'd add, as a small rebuttal, is that the Rust `Entry` API is also a
fairly big API: `Entry`, `OccupiedEntry`, `VacantEntry`, `or_insert`,
`or_insert_with`, `or_insert_with_key`, `or_default`, `and_modify`,
`key`, `insert`, `remove_entry`, and so on, each of which exists because
the borrow has to be threaded through a method rather than left to plain
code. Nox's is one procedure and a struct with three fields. It's the
same trade as everywhere else in Nox: fewer, plainer things, and the
compiler trusts you with the pointer.

He squealed (his word) when he learned about entries. We didn't squeal
about `get_or_put`, but we did smile when we noticed that his complaint
about C++'s `insert` and Zig's answer to it are the same three fields
apart.

---

**Sources**

- Jimmy Hartzell, [A Rust Gem: The Rust Map API](https://www.thecodedmessage.com/posts/rust-map-entry/), *The Coded Message*, 2022.
- Nox: [`lib/std/hash_map.nox`](../../../lib/std/hash_map.nox) (`get_or_put`, `put`, `get`, `remove`), [standard library reference](../../reference/stdlib.md) (HashMap).
