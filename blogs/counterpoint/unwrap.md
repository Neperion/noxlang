---
date: 2026-12-12
summary: Panics, `orelse`, `try`, and error return traces.
reply: Why Rust should only have provided `expect` for turning errors into panics, and not also provided `unwrap` | Jimmy Hartzell | 2022 | https://www.thecodedmessage.com/posts/2022-07-14-programming-unwrap/
was: docs/blog/errors/unwrap.md
---
# Nox has `unwrap`. It's spelled `?`. We're keeping it.

First, a fairness note. The post now opens with an update, from 2025,
where Hartzell says "I don't really believe this anymore." He doesn't
say which part, so we won't guess. We're arguing with the 2022 post as it
stands, because it's a very good statement of a position a lot of people
still hold, and because Nox made the opposite call and we should be able to
say why.

## His argument, short version

He sorts the ways to handle a `Result` into five: ignore it (Rust warns),
`match` on it, propagate it with `?`, panic with a reason (`expect`), and
panic without one (`unwrap`). The first four are fine in their place. The
fifth is the problem: it's so easy that it spreads. People copy it from
examples, prototypes keep it, prototypes become production code. His
metaphor is the desire path, the trail worn across the grass next to a
perfectly good sidewalk. Make the sidewalk easier than the grass.

`expect` costs one string, and that string documents *why* you believe the
error can't happen, the way a comment on an `unsafe` block does. It also
helps when the backtrace is missing and the error value says nothing.

He's careful to say he isn't anti-panic. Out-of-bounds indexing panics in
Rust, and that's correct: it's a logic error. Compiling a regex from a
constant string can't sensibly fail, so a panicking constructor is fine
there. What he wants is that turning an `Err` into a panic is a decision,
with a reason attached.

## What Nox does

Nox has two "unwrap"s, and neither asks for any ceremony:

- `x?` on an optional is the payload, or a panic:
  `panic: attempt to unwrap null`.
- `r.ok` on a `Result` is the `ok` payload, or a panic:
  `panic: access of '.ok', but the Result holds the error
  .invalid_character`. (A `Result` is an ordinary union with `ok` and
  `err` variants, so this is just a variant access, checked like any
  other, with the error in the message.)

There's no `expect`. The "with a reason" version is `orelse` plus a panic,
which the standard library itself uses:

```nox
std := import("std.nox");
using std.prelude;

DEFAULT_PORT := "8080";

main := proc() {
    // A constant we wrote ourselves: if it doesn't parse, it's a bug here.
    port := u16.parse(DEFAULT_PORT&).ok orelse
        std.panic("DEFAULT_PORT is a valid port number");
    println(port);
};
```

```output
8080
```

And propagation is `try`, which is the default everywhere in the library:

<!-- fragment -->
```nox
load := proc() -> Result(Error, u16) {
    port := try parse_port(text);
    return port;
};
```

So by his taxonomy, Nox has all five, and the "unwrap" one is the
*cheapest*. That's exactly the desire path he warns about. Here's why we
went that way anyway.

## Argument 1: Nox panics always say where

Half of the case for `expect` is debugging: "called `Result::unwrap()` on
an `Err` value" with no backtrace is useless. In Nox, every runtime check
reports its location, in every build that has checks:

```text
panic: attempt to unwrap null
    at server.nox:41:24
```

That's not a backtrace, but it's the line, and in practice the line plus
the type of the thing is enough to know what assumption broke. To be fair,
modern Rust prints the caller's line for `unwrap` too (that's what
`#[track_caller]` is for), so on this half the two languages agree: the
"where" is free, and only the "why" costs anything.

The other half of his case for `expect` is the *why*: the message
documents the author's belief. That part we don't get from the location,
and we concede it. We'd answer it with a comment, which Rust programmers
would rightly point out is unenforced, and they'd be right. But we think
Hartzell's own observation about `unwrap` applies to `expect` too: once
it's habit, the messages degrade into `"failed"`, `"should work"`, and
`"parse"`. The ones that matter get written either way.

## Argument 2: `?` on optionals is mostly not about errors

In Rust, `unwrap` lives on `Result` and `Option` alike, and his post is
mostly about `Result`. In Nox, `?` is only for optionals, and optionals
mostly say "might be absent" rather than "might have failed": a map
lookup, a parent pointer, the next item of an iterator. Most of the time
you check (`if find(x)? => i: { ... }`) or default
(`find(x)? orelse 0`). When you unwrap, it's usually because the absence
is impossible by construction three lines up, and the location says which
construction.

For `Result`, which is where his argument really bites, Nox is closer to
his ideal than it looks. `r.ok` is not a special unwrap method someone
designed to be convenient; it's reading a union variant. Nobody copies
`.ok` from an example as "the way to get the value out", because the
examples all use `try`. The ergonomic gradient goes the right way:
`try x` is shorter than `x.ok orelse std.panic(...)`, and in a procedure
returning `Result(Error, T)`, `try` works on every call in the standard
library (`std.Error` is a union holding every library error, and `try`
puts each one in its variant).

## Argument 3: propagation is where Nox spent its budget

What Nox has instead of an `expect` is a reason to propagate: error
return traces. When `main` returns an error, the program prints where the
error was created and every `try` it went through:

```text
error: .parse_int(.invalid_character(2))
error return trace:
    at parse.nox:67:13
    at config.nox:5:12
    at config.nox:9:13
    at main.nox:14:9
```

This is Zig's idea, and it changes the calculation Hartzell is making.
His worry is that propagation with `?` is *almost* as easy as `unwrap`, so
people should prefer it. In Nox propagation is just as easy *and* gives you
a better report than a panic would. If the path of least resistance is
`try`, the grass stays green.

## Where he's right, and where Nox goes further

His regex example is the most interesting one, and it's where Nox can do
something Rust's regex crate can't. A pattern known at compile time can't
fail at run time; it should fail at *compile* time. Nox runs procedures at
compile time wherever a constant is needed, `?`, `orelse` and `try`
included, so a constant parsed from a literal is parsed by the compiler, and
a typo in it is a compile error, pointing at the literal:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

PORT := u16.parse("80x80"&).ok;

main := proc() {
    println(PORT);
};
```

```text
example.nox:4:28: error: access of inactive union variant 'ok' (it is .err, known at compile time)
    PORT := u16.parse("80x80"&).ok;
                               ^
```

That's the real answer to his regex case: not "panic with a good
message", but "the bad pattern never gets built".

## Scorecard

- Easiest panic in Rust: `unwrap`. In Nox: `?` and `.ok`.
- Both always report the line in Nox, and `.ok` the error it found;
  neither says why you thought it couldn't happen.
- Easiest *non*-panic in both: `?` in Rust, `try` in Nox. Nox's version
  comes with a trace of every hop.
- Constant inputs: Rust panics when the line runs, unless the parser is
  a `const fn`. Nox refuses to compile, whatever the parser.

We think we'd convince 2022 Hartzell of about half of this. Given his 2025
note, we'd like to know which half he'd now give us for free.

---

**Sources**

- Jimmy Hartzell, [Why Rust should only have provided `expect` for turning errors into panics, and not also provided `unwrap`](https://www.thecodedmessage.com/posts/2022-07-14-programming-unwrap/), *The Coded Message*, 2022 (with later updates).
- Nox: [language reference](../../reference/language.md) (Expressions: optionals; Program entry: error return traces), [`lib/std.nox`](../../../lib/std.nox) (`Error`), [`lib/std/string.nox`](../../../lib/std/string.nox) (`append_char`, an `orelse` panic in the library).
