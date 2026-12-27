---
date: 2026-12-13
summary: A stack bound, errors that carry their data and convert themselves, someone else's type in someone else's generic, defaults that know the caller, and a warning before an event loop stalls: what neither Rust nor Zig has.
reply: Zig And Rust | Alex Kladov | 2023 | https://matklad.github.io/2023/03/26/zig-and-rust.html
---
# What Rust and Zig both left on the table

Alex Kladov spent years on Rust, rust-analyzer among other things, and
then moved to writing Zig full time. His post compares the two through
the software he built with each. Rust, in his telling, is for modular
software: a language for stating the contracts between components
precisely, with rules too subtle to follow without the compiler's help.
Zig is for software that has to be perfect: smaller, sharper, not memory
safe, and more flexible. His Zig example is TigerBeetle, which allocates
all its memory at start-up and gives every value an upper bound. Early
in the post he makes a remark that stayed with us: most programs can't
say how much memory they need, and Rust programs can't state their
requirements up front.

We agree with his account of both languages, and this reply doesn't pick
between them. It's about five things that neither picked up. Two topics
are left out on purpose. The borrow checker is Rust's alone, Nox
declines it, and if you need its guarantee you should use Rust. Function
colours were answered by Zig's `Io` interface before Nox's `Stream` took
the same shape, as [the function colours post](function-colors.md)
explains.

## The stack, stated up front

TigerBeetle states its heap: everything is allocated before the first
request arrives. No program states its stack, because nobody but the
compiler knows how big each frame is once inlining is done. GCC and
Clang print each function's frame with `-fstack-usage`, and adding them
up over a call graph is left to separate tools. Rust has a third-party
one, which needs a nightly compiler. Zig accepted a proposal in
2018 to compute the bound and mark recursion with a builtin
([#1006](https://github.com/ziglang/zig/issues/1006)); Zig 0.17.1 has no
such builtin.

Nox has `nox stack`. It reads the frames of the build you'd ship, adds
them up along the deepest path, and names any recursion, with what each
round costs:

```text
$ nox stack walk.nox -O small
walk.nox, small build: no limit: it recurses
  sum -> sum: 32 bytes a round (walk.nox:6)
with each recursive procedure active once: at most 2960 bytes from main
deepest calls (bytes, procedure):
     224  main (C entry)
     336  Writer.print    std/io/reader_writer.nox:146
      16  an f-string     std/io/reader_writer.nox:147
      32  an f-string     std/io.nox:128
  ...
```

That's a tree walk, so the honest answer is a formula: 2960 bytes, plus
32 for each level of the deepest tree you allow. A program can ask the
same question while compiling, with `builtin.stack_need(p)`, and
`std.stream.Evented` does: each task's stack is sized from it, instead
of from a number someone guessed. Calls into C libraries aren't
counted, and recursion gets a price per round rather than a bound
([tooling](../../reference/tooling.md) has the details).

## Errors that carry their data, and convert themselves

Each language gets half of this right. A Zig error is a name. It can't
say which key was missing or which byte wasn't a digit; the standard
library passes those through a separate `Diagnostics` parameter, by
convention. Letting errors carry a value is one of the most wanted
proposals Zig hasn't accepted
([#2647](https://github.com/ziglang/zig/issues/2647)).

A Rust error holds anything, and the caller can match on it. The price
is the conversion: `?` goes through `From`, so every kind of error you
pass up needs an `impl`:

```rust
enum ConfigError {
    Parse(ParseIntError),
    Missing(&'static str),
}

impl From<ParseIntError> for ConfigError {
    fn from(e: ParseIntError) -> Self {
        ConfigError::Parse(e)
    }
}
```

A crate can write those for you, one attribute per variant, or you can
box every error and give up most of the matching. In Nox, an error is a union,
its variants hold the data, and `try` does the conversion:

```nox
std := import("std.nox");
using std.prelude;

ConfigError := union {
    std: Error,                        // whatever the standard library reports
    missing: *str,                     // the key that isn't there
};

// The value after `key=`, on a line of its own.
setting := proc(config: *str, key: *str) -> Result(ConfigError, *str) {
    with lines := config.tokenize("\n"&) while lines mut&.next()? => line: {
        if line.starts_with(key) and line[key.len..].starts_with("="&) {
            return line.part(key.len + 1, line.len);
        }
    }
    return .{ .missing = key };
};

port := proc(config: *str) -> Result(ConfigError, u16) {
    return try u16.parse(try setting(config, "port"&));
};

main := proc() {
    configs := ["port=8080"&, "port=80x"&, "host=noxlang.dev"&];
    for config: in configs {
        r := port(config);
        if r.ok => p: {
            println(f"port {p}");
        } else if r.err => e: and e.missing => key: {
            println(f"no {key} in the file, using 80");
        } else {
            println(f"{r}");
        }
    }
};
```

```output
port 8080
.err(.std(.parse_int(.invalid_character(2))))
no port in the file, using 80
```

The inner `try` passes the `ConfigError` up as it is. The outer one gets
a `ParseIntError`, finds that `ConfigError` has a variant for the
standard library's `Error`, which has one for a `ParseIntError`, and
wraps it twice. That is decided while compiling, from the types, and no
procedure is called to do it. The caller matches on the data, as in
Rust, and the parse error says which byte was wrong, where Rust's says
`InvalidDigit`. When `main` itself returns an error, Nox prints it with
the return trace it took from Zig.

## Methods for types you didn't write

A generic in Rust asks for a trait, and a type meets the trait through an
`impl`. A trait of your own can go on any type, which is how Rust code adds
a method to one it didn't write. The orphan rule forbids the other case:
someone else's trait for someone else's type.

```text
error[E0117]: only traits defined in the current crate can be implemented for types defined outside of the crate
 --> orphan.rs:6:1
  |
6 | impl PartialOrd for std::time::Instant {
```

The fix is a wrapper type, and forwarding everything else through it.
Zig has the opposite problem: no traits, and no way to add a method to
a type from outside its declaration, so a generic that wants `order`
can't get it from a type you didn't write at all.

In Nox, any file can attach a method to any type, including a struct
from a C header, and a generic's requirement is a predicate the type
then meets:

```nox
std := import("std.nox");
using std.prelude;
builtin := import("builtin");
c := import("time.h");

Timespec := c.struct_timespec;

// A type from C's headers, given an order in this file.
Timespec.order := proc(a: Self, b: Self) -> builtin.Order {
    if a.tv_sec != b.tv_sec { return a.tv_sec.order(b.tv_sec) }
    return a.tv_nsec.order(b.tv_nsec);
};

with T: type {
    require(T.is.comparable());
    latest := proc(items: *[]T) -> T {
        best := items[0]*;
        for x: in items[1..] {
            if x*.order(best) == .greater { best = x* }
        }
        return best;
    };
}

main := proc() {
    times: [3]Timespec = [.{ .tv_sec = 5, .tv_nsec = 0 }, .{ .tv_sec = 7, .tv_nsec = 2 }, .{ .tv_sec = 7, .tv_nsec = 1 }];
    t := latest(times&[..]);
    println(f"{t.tv_sec}.{t.tv_nsec}");
};
```

```output
7.2
```

The orphan rule exists for a reason: two crates that implement the same
trait for the same type would collide. Nox meets that differently. Two
declarations of the same method on the same type are an error, so a
collision is reported, never resolved by guessing. And a method added to
a builtin type such as `i32` exists only in the file that adds it and
in the files that import it from there.

## Defaults that know the caller

Neither language has default arguments. Zig's idiom is a struct of
options with defaults, passed as `.{}`; Rust's is a builder, or
`..Default::default()`. The caller's location is where it shows most.
Zig passes it by hand, at every call:

```zig
warn("disk full", 3, @src());
```

Rust has an attribute for that one purpose, which makes
`Location::caller()` report the caller instead of the function:

```rust
#[track_caller]
fn warn(text: &str, level: u8) {
    let at = std::panic::Location::caller();
    println!("{}:{}: level {}: {}", at.file(), at.line(), level, text);
}
```

In Nox, a parameter can have a default, and the default can be the
caller's location. C++, Swift and D have had this for years:

```nox
std := import("std.nox");
using std.prelude;
builtin := import("builtin");

// Reports a failed check with where it was made, and carries on.
check := proc(ok: bool, what: *str = "check failed"&, at: *str = builtin.caller_location()&) -> bool {
    if !ok { println(f"{at}: {what}") }
    return ok;
};

main := proc() {
    free_mb := 120;
    _ = check(free_mb > 500);
    _ = check(free_mb > 200, "disk almost full"&);
};
```

```output
example.nox:13:14: check failed
example.nox:14:14: disk almost full
```

[Yes, Nox has default parameters](default-parameters.md) argues the case
at length, including the rule that keeps defaults from turning into
overloading.

## A warning before an event loop stalls

Rust's `async` and Zig's `Io` both let code on an event loop call
something that blocks the thread, and the whole loop waits with it.
Tokio's documentation warns about it. Clippy has a lint for a lock held
across an `.await`, and none for the blocking call. Zig's compiler
says nothing either.

Nox's does. In a procedure that takes a `Stream`, a call that blocks the
thread is a warning, followed through the library down to the C
function that waits:

```text
lint.nox:10:8: warning: 'nap' blocks the thread in 'serve', which takes a Stream (nap -> sleep)
        nap();
           ^
note: with `Evented`, every task of the loop waits meanwhile: wait through 's' instead (`s.sleep(ns)`, `std.fs`, `std.net`, `std.process`, futures), or from a thread of its own
```

It also warns about a lock still held at a call that waits through the
`Stream`, the case Clippy covers. It follows direct calls only: a call
through a procedure pointer isn't followed.

## Where Rust is still ahead

- **The proof.** The borrow checker rules out use after free, data
  races and aliasing mistakes, in code that passes it, for good. Nox
  catches some of those with checks and some while compiling, and
  [the safety catalogue](../../reference/safety.md) numbers the holes
  that remain.
- **Generics checked at their definition.** A Rust generic's body is
  checked against its bounds, once. A Nox guard is checked at each call,
  and a body that uses more than its guard asks for fails only for the
  type that lacks it. Rust's `dyn Trait` has no built-in counterpart in
  Nox either: a table of procedures is written by hand.
- **Everything around the language.** Cargo, crates.io, rust-analyzer,
  Clippy, error messages that teach, editions that let the language
  change without breaking code, and a decade of production use.

And Zig still has the better toolchain, as
[the special cases Zig kept](special-cases.md) admits at its end.

---

**Sources**

- Alex Kladov, [Zig And Rust](https://matklad.github.io/2023/03/26/zig-and-rust.html), 2023.
- Zig issues [#1006](https://github.com/ziglang/zig/issues/1006) and [#2647](https://github.com/ziglang/zig/issues/2647).
- Rust: [the orphan rule](https://doc.rust-lang.org/reference/items/implementations.html#orphan-rules), [`#[track_caller]`](https://doc.rust-lang.org/reference/attributes/codegen.html#the-track_caller-attribute).
- Nox: [tooling](../../reference/tooling.md) (`nox stack`, the warnings), [the safety catalogue](../../reference/safety.md).
- Every Rust snippet was run with Rust 1.101, every Zig one with Zig 0.17.1, every Nox one by the site's checker.
