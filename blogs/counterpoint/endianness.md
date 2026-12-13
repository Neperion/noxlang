---
date: 2026-12-12
summary: `htons` lies about its type; a `BigEndian(T)` that holds bytes, and byte order as a compile-time value instead of a trait.
reply: Endianness, and why I don't like htons(3) and friends | Jimmy Hartzell | 2023 | https://www.thecodedmessage.com/posts/endianness/
reply: Endianness, API Design, and Polymorphism in Rust | Jimmy Hartzell | 2021 | https://www.thecodedmessage.com/posts/endian_polymorphism/
was: docs/blog/bits/endianness.md
---
# Endianness is a type, not a function call

We'll start with a confession: Nox's standard library has `math.byte_swap`.
It takes a `u32` and gives you back a `u32` with the bytes reversed. By
the standard of Hartzell's two endianness posts, that's the wrong
abstraction, and he's right. Let's explain why we agree, and then why we
think Nox can do slightly better than both of the fixes he proposes,
without adding a single feature to the language.

## The type is lying

His complaint about `htons` is simple and, once you've seen it, you can't
unsee it. `htons(80)` returns a `uint16_t`. That value is 20480. It isn't
a port. It isn't anything. If you add one to it, compare it, or print it,
you get garbage, and the type system is perfectly happy to let you.
Endianness, he points out, only exists in memory: a number in a register
has no byte order, it's just a number. The moment you say "a big-endian
`u16`" you're talking about two bytes in a particular order, so the type
should be two bytes.

Rust's `to_be_bytes` gets this right (it returns `[u8; 2]`), and Rust's
older `to_be` gets it wrong (it returns another `u16`). He notes, with
some satisfaction, that the good one came later.

We're entirely on board. The fun part is what he does next: a C++
`big_endian<T>` class, first as a byte-swapping hack, then (the version he
prefers) as an array of `sizeof(T)` bytes, alignment 1, that converts on
assignment. You drop it into a packed wire-format struct and the
conversion just happens.

## The same thing in Nox

Here's the second version of his class, in Nox. A type is a value, so a
"template" is a procedure that returns one:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

// An integer stored as bytes, most significant first. Not a number you
// can add to by accident: you get the number out with `get`.
BigEndian := proc(T: type) -> type {
    require(T.is.integer(), "BigEndian holds integers");
    return struct { bytes: [T.size]u8 };
};

with T: type {
    BigEndian(T).of := proc(value: T) -> Self {
        out: Self = .{ .bytes = [0].repeat(T.size) };
        value.write(out.bytes mut&[..], .big);
        return out;
    };

    BigEndian(T).get := proc(self: Self) -> T {
        return T.read(self.bytes&[..], .big);
    };
}

// A wire header, laid out exactly as it goes on the network.
Header := struct.ordered {
    magic: [4]u8,
    length: BigEndian(u32),
    port: BigEndian(u16),
};

std.assert(Header.size == 10 and Header.align == 1);

test_wire_header := proc() -> Result(Error) {
    h := Header{
        .magic = "NOX1",
        .length = BigEndian(u32).of(70000),
        .port = BigEndian(u16).of(80),
    };
    try expect(h.port.get() == 80);
    try expect(h.port.bytes[0] == 0 and h.port.bytes[1] == 80);
    try expect(h.length.get() + 1 == 70001);
    return .ok;
};
```

A few things we like about this, in decreasing order of smugness:

- **The layout check is part of the program.** `std.assert(...)` at the
  top level runs at compile time. If someone adds a field and the header
  stops being 10 bytes, the build stops. No `static_assert`, no separate
  syntax: a statement outside any procedure is just "evaluate this while
  compiling".
- **No `__attribute__((packed))`.** Every field is made of bytes, so the
  alignment is 1 and there's no padding to remove. `struct.ordered` only
  promises the field order. That's what Hartzell's version 2 gets
  (alignment 1 "for free"), and it falls out here too.
- **The mistake doesn't compile.** Write `h.length + 1` and you get
  `invalid operands to '+': 'BigEndian(u32)' and 'int'`. That's the whole
  point of his post, enforced.
- **The silly instance doesn't either.** `BigEndian(f64)` fails with
  `'BigEndian' can't be used with T = f64: BigEndian holds integers`,
  pointing at the use, not at some line deep inside `x.write`.

What's missing compared to the C++ version: implicit conversion. In C++,
`header.sequence_number = 42;` quietly calls the conversion. Nox has no
implicit conversions to user types and no assignment operators to
overload, so you write `BigEndian(u32).of(42)`. We think that's fine. It's
six more characters, and anyone reading the line knows a conversion
happens. Hartzell would probably call the C++ version more convenient and
the Nox version clearer, and we're going to choose to read that as a
compliment.

## Endianness as a policy

The second post is more ambitious. Rust has six methods (`to_be_bytes`,
`to_le_bytes`, `to_ne_bytes` and the three `from_` versions), and he
asks how to stop writing everything twice. He walks through the options:

1. a runtime `Endian` enum parameter: no duplication, but a branch
   everywhere;
2. a trait with `BigEndian` and `LittleEndian` types (the policy pattern),
   so monomorphization makes the choice at compile time;
3. a generic `EndianBytes` trait, which he found hard to express because
   the length of the returned array depends on the type;
4. for formats where the order is only known at run time (DBus, a UTF-16
   byte-order mark), generate both versions from one generic body and
   `match` once at the top.

Option 2 is the one he likes, and it's the one where Rust needs the most
ceremony: two marker types, a trait, an impl per marker, and a generic
parameter on every function that touches bytes. Option 3 ran into the
trait system.

Nox gets options 2 and 4 with no traits at all. A parameter marked `compl`
must be known at compile time, and each value it's called with gets its
own instance of the procedure:

```nox
std := import("std.nox");
mem := std.mem;
using std.prelude;
using std.testing;

Endian := mem.Endian;

Record := struct { id: u32, size: u32, flags: u16 };

// One body, two instances: `e` is known at compile time, so each order
// gets its own copy of `encode`, with nothing left to decide at run time.
Record.encode := proc(self: Self, out: *mut [10]u8, e: compl Endian) {
    self.id.write(out[0..4], e);
    self.size.write(out[4..8], e);
    self.flags.write(out[8..10], e);
};

// When the order is only known at run time (a byte-order mark, a flag in
// a header), decide once, at the top, and call the right instance.
Record.encode_as := proc(self: Self, out: *mut [10]u8, e: Endian) {
    switch e {
        .little do { self.encode(out, .little) }
        .big do { self.encode(out, .big) }
    }
};

test_policy := proc() -> Result(Error) {
    r := Record{ .id = 1, .size = 0x0203, .flags = 0xff00 };
    old: [10]u8;
    r.encode(old mut&, .big);
    try expect(old[3] == 1 and old[6] == 2 and old[8] == 0xff);
    new: [10]u8;
    r.encode_as(new mut&, .little);
    try expect(new[0] == 1 and new[4] == 3 and new[9] == 0xff);
    return .ok;
};
```

The policy is a *value*, `.big` or `.little`, of an ordinary union type.
It isn't a type pretending to be a value so that the type system can
carry it. And his option 3, the one that fought Rust's trait system, isn't
a problem either: `[T.size]u8` is a perfectly good return type, because
`T.size` is just a number the compiler knows.

His option 4 is `encode_as`: one `switch`, two instances, no branch per
field. We didn't have to design anything for it. It's what you get when
compile-time parameters and ordinary control flow are the same language.

## In the standard library

Both of his fixes are in `std`, in the form above.

- `T.read(bytes, endian)`, `x.write(bytes, endian)` and
  `x.to_bytes(endian)` (which returns `[T.size]u8`, like Rust's
  `to_be_bytes`) take the byte order as a `compl` parameter. The
  signature says what's true: the order is decided while compiling, and
  each order gets its own instance. A format whose order is only known
  at run time switches once, as `encode_as` does.
- `std.mem` has `BigEndian(T)` and `LittleEndian(T)`: the type above,
  with `set` added for writing a new value in place.

One thing we'd still defend rather than fix: `math.byte_swap` is there.
It's useful for hashing and for talking to hardware that wants swapped
registers, and it's named for what it does (swap bytes) rather than for a
byte order. That's the most we'll say for it: it doesn't claim the result
is "big endian", which is the specific lie `to_be` and `htons` tell.

He ends by saying that, for now, the tools that exist will have to do. In
Nox's case the tools that exist turned out to be enough to build the thing
he wanted, which is about the nicest thing we can say about a language
design.

---

**Sources**

- Jimmy Hartzell, [Endianness, and why I don't like htons(3) and friends](https://www.thecodedmessage.com/posts/endianness/), *The Coded Message*, 2023.
- Jimmy Hartzell, [Endianness, API Design, and Polymorphism in Rust](https://www.thecodedmessage.com/posts/endian_polymorphism/), *The Coded Message*, 2021.
- Nox: [`lib/std/mem.nox`](../../../lib/std/mem.nox) (`T.read`, `T.write`, `BigEndian`), [language reference](../../reference/language.md) (Compile time and generics, `compl` parameters; Guards).
