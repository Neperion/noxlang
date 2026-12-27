---
date: 2026-12-12
summary: A short list of warnings in the reference, no knobs, and the one that is an error instead.
reply: Warnings and Linter Errors: The Awkward Middle Children | Jimmy Hartzell | 2022 | https://www.thecodedmessage.com/posts/warnings/
was: docs/blog/errors/warnings.md
---
# Warnings are part of the language (and Nox has no knobs for them)

Hartzell's argument is one we agree with so completely that the
interesting part is where Nox ended up anyway, which is somewhere he
probably wouldn't.

His point: language people like to treat validity as binary. A program
compiles or it doesn't, and everything else (warnings, lints, `clippy`)
is advice, outside the language proper. He thinks that's a harmful
simplification. Unreachable code after a `return` is technically valid,
but no one writes it on purpose. Rust's `#[deny(...)]` turns a lint into
an error, and lifetime errors can't be turned off at all, so in practice
"what compiles" already depends on a layered system of rules. A spec, he
argues, should say which warnings are obligatory and how the levels work,
and an implementation that ignores them shouldn't get to call itself
Rust. His last line is "Programming is about contracts," and his point is
that warnings are part of the compiler's.

## Nox's warnings are in the spec

Nox has a short, fixed list of warnings, and it's in the reference
([tooling reference](../../reference/tooling.md), Building), not in a
linter's docs. The three you'll meet first:

```text
warning: 'unused' is declared but never used
        unused := 3;
               ^
note: remove it, assign the value to `_` (`_ = ...;`), or start its name with `_`

warning: the result of this expression ('i32') is discarded
        area(2, 3);
            ^
note: write `_ = ...;` to discard it on purpose

warning: unreachable code
        std.println("never"&);
                   ^
note: it comes after `return` (line 6)
```

The rest of the list, about twenty in all, includes an unused `import`
or a top-level declaration the file neither exports nor uses (the first
one wearing a hat), a local declared again before its value was read, an
expression that does nothing (usually a guard missing its `require`),
text printed as a list of numbers, a type named inside its own method
instead of `Self`, a pointer conversion that drops `volatile`, and some
about concurrency: in code that takes a `Stream`, a call that blocks the
whole thread or a lock held while it waits, and a pattern of plain loads
and stores between threads that only works with atomics.

Each one is tested the same way errors are. The test suite has a
`tests/warnings/` folder where each file must produce *exactly* its
warning and nothing else, and every other test file must produce no
warnings at all. So in his terms, Nox has three sets of accepted programs:
those with errors (rejected), those with warnings (built, but flagged),
and clean ones. The third set is the one the examples, the tests and every
code block on this blog belong to, and the same script that runs the
tests enforces it.

That's his layered validity, made concrete. We didn't have to invent
anything: once your test suite checks warnings, they *are* part of the
contract.

## No knobs

Here's where we part ways with Rust, and probably with him. Rust has a
rich lint-level system: `#[allow]`, `#[warn]`, `#[deny]`, `#[forbid]`,
per item, per module, per crate, plus `clippy`'s few hundred lints in
groups. Nox has none of it. There's no attribute syntax at all, so
there's nowhere to put `allow`.

What Nox has instead is a way to say "on purpose" *at the site*, in the
code itself, for each warning:

- `_ = f();` discards a result on purpose;
- a local named `_name` may go unused (useful for something kept
  alive only for its effect);
- unreachable code has no opt-out, because there's no reason to write it;
- the rest say in their note what to write instead.

The difference is that an `#[allow(unused)]` at the top of a module
silences every future instance too, including the ones that are mistakes.
`_ = f()` silences one call that someone looked at. We think that's the
better contract: the code records the decision exactly where it was made,
and the same thing reads the same way in every Nox codebase, because no
codebase has its own lint configuration.

His likely objection: what about lints that are *style*, like Rust's
snake_case warning, which he counts as part of Rust as the community
understands it? Nox's answer there is the formatter. `nox fmt` writes
one layout, decided by one rule (a trailing separator spreads a list over
several lines), and the test suite checks that every source file is
already formatted. Naming isn't enforced, and we're genuinely undecided
about whether it should be. Hartzell would say yes, and we can't fault the
argument.

And `-Werror`? He doesn't argue for or against it directly. Nox has it
(`--warnings-as-errors`, or `-Werror`), for build scripts and CI that want
a warning to stop the build; since there are few warnings and no
knobs, turning them all into errors is a reasonable thing to do.

## Not a warning: an error

His C++ example of a non-warning is falling off the end of a function
that should return a value: undefined behavior, and often not even a
warning. In Nox:

<!-- fragment -->
```nox
sign := proc(x: i32) -> i32 {
    if x > 0 { return 1 }
    if x < 0 { return -1 }
};
```

doesn't compile. It isn't one more warning, because there's no version
of that code anyone wants:

```text
error: 'sign' can reach its end without returning a value of type 'i32'
note: every path must end with `return value;`
```

The compiler knows when code is unreachable, and this is the same
analysis run the other way. There's no exception for errors either: a
procedure returning `Result(Error)` doesn't return `.ok` by itself when
it reaches its end. `return .ok;` is written out, like every other
return value ("success is never implied", the note says).

That's the other thing we take from his post. Deciding what's a warning
and what's an error isn't a one-time choice. Each warning is a claim:
"this is usually a mistake, but there are legitimate reasons". When the
legitimate reasons run out, promote it.

---

**Sources**

- Jimmy Hartzell, [Warnings and Linter Errors: The Awkward Middle Children](https://www.thecodedmessage.com/posts/warnings/), *The Coded Message*, 2022.
- Nox: [tooling reference](../../reference/tooling.md) (Building: warnings; Formatting), [`tests/warnings/`](../../../tests/warnings), [`tests/run.nox`](../../../tests/run.nox).
