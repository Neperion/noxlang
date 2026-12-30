---
date: 2026-12-12
summary: Two's complement, why `+` shouldn't wrap, and what `-O fast` really means.
reply: What Bits Mean: Binary Integers and Two's Complement | Jimmy Hartzell | 2024 | https://www.thecodedmessage.com/posts/twos-complement/
was: docs/blog/bits/overflow.md
---
# 255 + 1 is a question, not an answer

Hartzell's two's complement post is a review for people who already know
the material, and it's a good one: 4-bit integers so every value fits on
a page, a full adder written out as a Rust function, then wrapping
explained as an odometer, then the reveal that signed and unsigned are the
same bits read two ways. The top bit is a sign bit, and he has words for
teachers who won't say so.

We want to talk about the part he only touches: what a *language* should do
when the odometer rolls over. He shows the same program in Rust and C.
Rust in a debug build panics with "attempt to add with overflow". Rust in
a release build prints 0. C prints 0 too, because the standard says
unsigned arithmetic wraps. He flags the Rust behavior as a problem: the
same program means different things depending on how you built it.

He's right that it's a problem. Nox has the same problem, and then makes
it worse on purpose. Let's defend that.

## The bits are the same, so make the reading explicit

First, the part of his post Nox takes completely at face value. Signed
and unsigned integers are the same bits, so converting between them is
either "keep the bits" or "keep the value", and those are different
operations with different names:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

test_same_bits := proc() -> Result(Error) {
    minus_one: i8 = -1;
    try expect(u8.bitcast(minus_one) == 255);       // same bits, other reading
    try expect(i8.bitcast(u8.from(128)) == -128);
    try expect(u8.truncate(u32.from(0x1ff)) == 0xff); // keep the low bits, on purpose
    try expect(u8.from(200) == 200);                // fits: fine
    return .ok;
};

test_say_what_you_mean := proc() -> Result(Error) {
    a: u8 = 250;
    try expect(u8.wrapping.add(a, 10) == 4);        // an odometer
    try expect(u8.saturating.add(a, 10) == 255);    // a volume knob
    try expect(u8.checked.add(a, 10) == null);      // a question
    try expect(u8.checked.add(a, 5)? == 255);
    return .ok;
};

// FNV-1a: the one place where wrapping *is* the meaning.
fnv1a := proc(text: *str) -> u32 {
    h: u32 = 2166136261;
    using u32.wrapping;
    for c: in text { h = mul(h ^ c*, 16777619) }
    return h;
};

test_hash := proc() -> Result(Error) {
    try expect(fnv1a("a"&) == 0xe40c292c);
    return .ok;
};
```

`T.from(x)` keeps the value and panics if it can't (`u8.from(300)` is a
bug, so it stops the program). `T.truncate` keeps the low bits, which is
what C's cast does silently. `T.bitcast` keeps all the bits and changes
the reading. Three operations, three names. C has one cast for all of
them and you find out which one you got by reading the standard.

Then there's the arithmetic itself. Hartzell describes wrapping as
modular arithmetic, and it is: but in our experience, almost no
arithmetic in a program *wants* to be modular. Hashes do. Checksums do.
Random number generators do. Your loop counter and your buffer length
very much do not. So in Nox, `+` means "the sum, which had better fit",
and the other three meanings are spelled out: `wrapping` for the
odometer, `saturating` for the volume knob, `checked` when you actually
want to ask. The hash function says `using u32.wrapping;` once at the top,
and from then on `mul` means the wrapping multiply. You can see the mode
of a whole computation in one line.

Rust has all of these too (`wrapping_add`, `saturating_add`,
`checked_add`), as methods. The difference is that Nox has no
`Wrapping<u32>` type and no wrapping operators like Swift's `&+`: the
mode lives in the code, not in the type of the data. A hash state is
just a `u32`.

## Overflow at compile time is just an error

If the compiler can see the overflow, there's no question to ask:

<!-- fragment -->
```nox
X: u8 = 255 + 1;
```

```text
error: value 256 does not fit in 'u8' (0..255)
    X: u8 = 255 + 1;
                ^
```

The same goes for code the compiler *runs*. A procedure called for a
constant runs at compile time with the same rules, and an overflow in it
is a compile error with the values in the message. Here we ask the
compiler for the 100th Fibonacci number in a `u64`:

<!-- fails -->
```nox
fib := proc(n: u64) -> u64 {
    a: u64 = 0;
    b: u64 = 1;
    for _ in 0..n {
        next := a + b;
        a = b;
        b = next;
    }
    return a;
};

FIB_100 := fib(100);

main := proc() {
    _ = FIB_100;
};
```

```text
example.nox:12:15: error: integer overflow: 7540113804746346429 + 12200160415121876738 = 19740274219868223167 does not fit in 'u64' (0..18446744073709551615)
```

In C you'd get a wrong constant baked into your binary.

## And at run time: it depends on the build. On purpose.

Here's the program from his post, in Nox:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

static x: u8 = 255;

main := proc() {
    x += 1;
    println(x);
};
```

```text
panic: integer overflow
    at example.nox:7:5
```

(`x` is a `static` here for the example's sake. As a local variable,
nothing but 255 can be in it, so `x += 1` doesn't compile: 256 does not
fit in a `u8`.)

That's a `debug` build, the default. Across the four modes:

| Build | What happens |
|---|---|
| `-O debug` (default) | `panic: integer overflow`, with the line |
| `-O safe` | the same panic, in an optimized build |
| `-O fast`, `-O small` | undefined behavior |

These are Zig's four modes, and the important one is `safe`: optimized,
with every check still on. Rust's release profile has nothing like it by
default; you have to set `overflow-checks = true` yourself, and most
people don't, which is how you end up with the debug-panics,
release-wraps split Hartzell is complaining about. In Nox, the shipping
build you're supposed to reach for keeps the checks, so debug and release
agree.

And `fast`? There, overflow isn't "wraps". It's undefined behaviour: the
language makes no promise, and the compiler may assume it never happens.
With today's compiler the 255 version prints `0` in `fast`, because the
processor's own addition wraps. Don't lean on it.
The rule is there so the optimizer can use it, as it uses every check
that `fast` removes: an index assumed in bounds, a union variant assumed
active, a `switch` assumed to have matched. A program that breaks one of
them gets C's undefined behaviour, with C's surprises, and another
target or a newer compiler may surprise differently.

That's the point. `fast` is a promise you make to the compiler: "I've
tested this in `debug` and `safe`, I'm sure, take the checks out." If
the promise is false, you get exactly what C gives you for signed
overflow. We'd rather have that be a build flag you choose for one hot
binary than the default behavior of the `+` operator, which is the C
situation.

Is this better than Rust's wrap-in-release? We think so, because Rust's
release wrap isn't a *meaning* either: nobody writes `x += 1` hoping it
goes to zero. A silently wrong value that flows onward and corrupts a
length three functions later is arguably worse than crashing. The Rust
choice is safe in the memory-safety sense (no UB) and unsafe in the
your-program-is-wrong sense. Nox's `safe` mode is safe in both; `fast`
gives up both, loudly, on request.

## What we'd steal back

His full-adder function is the best part of the post: a Rust function
that adds two 4-bit numbers by literally computing carries, bit by bit.
Nox has arbitrary-width integers (`u4` is a real type), so his 4-bit
examples would work with no masking at all. That's a playground exercise
for anyone who wants it: write `add4(a: u4, b: u4) -> struct { sum: u4,
carry: u1 }` by hand, then check it against `u4.wrapping.add` for all 256
pairs of inputs in a test.

---

**Sources**

- Jimmy Hartzell, [What Bits Mean: Binary Integers and Two's Complement](https://www.thecodedmessage.com/posts/twos-complement/), *The Coded Message*, 2024.
- Nox: [language reference](../../reference/language.md) (Expressions: arithmetic modes, conversions; Runtime safety), [tooling reference](../../reference/tooling.md) (Build modes).
