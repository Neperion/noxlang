---
date: 2026-12-12
summary: Config structs with field defaults, and `caller_location()`.
reply: Rust and Default Parameters | Jimmy Hartzell | 2023 | https://www.thecodedmessage.com/posts/default-params/
was: docs/blog/design/default-parameters.md
---
# Yes, Nox has default parameters. Sorry.

Hartzell's post is a careful, sympathetic "no" to a feature request Rust
newcomers make constantly. He likes what default parameters are *for*:
not repeating yourself, and not making every caller think about details
that almost never matter. What he doesn't like is the C++ and Python
mechanism, where a call can quietly leave off trailing arguments. Reading
`open_window("main")`, you can't tell that there are four more parameters
you didn't set. Rust promises that a function always takes the same
number of arguments, and he thinks that promise is worth more than the
typing it saves.

Then he shows what Rust does instead, and it's good: replace the `bool`
parameter with an enum that has a default, gather the many parameters
into a config struct that implements `Default`, override what you need
with `..Default::default()`, and add constructors like
`WindowConfig::dialog()` for other sets of defaults. He tolerates the
builder pattern but clearly doesn't love it ("a solution without a
problem", which made us laugh, because yes).

Nox does almost everything on his list. It *also* has default parameters.
We want to explain why both, and why we think the one place Nox uses them
most is a case his post doesn't cover.

## His pattern, without the trait

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

Visibility := union { shown:, hidden: };

WindowConfig := struct {
    title: *str,                        // no default: every caller must say
    width: u32 = 800,
    height: u32 = 600,
    visibility: Visibility = .shown,
    resizable: bool = true,
};

Window := struct { config: WindowConfig };

open_window := proc(config: WindowConfig) -> Window {
    return .{ .config = config };
};

// A second set of defaults is just a procedure.
dialog := proc(title: *str) -> WindowConfig {
    return .{ .title = title, .width = 400, .height = 200, .resizable = false };
};

test_config := proc() -> Result(Error) {
    w := open_window(.{ .title = "main"& });
    try expect(w.config.width == 800 and w.config.visibility == .shown);
    d := open_window(dialog("save?"&));
    try expect(!d.config.resizable);
    tweaked := dialog("save?"&);
    tweaked.visibility = .hidden;
    try expect(open_window(tweaked).config.visibility == .hidden);
    return .ok;
};
```

This is his Rust version, minus some machinery:

- **Defaults live on the fields.** No `impl Default`, no derive. A field
  with `= 800` has a default, and a field without one doesn't.
- **Some fields have no sensible default, and that's expressible.** Rust's
  `Default` is all or nothing: if `title` has no sensible default, you
  can't derive `Default` for the struct, and you're back to a
  constructor. In Nox, `.{ .title = "main"& }` must set `title` and may
  set the rest; forget `title` and you're told which field and how to fix
  it:

  ```text
  error: missing field 'title' in a literal of 'WindowConfig'
  note: 'title' has no default value; give it one (`title: *str = ...`) or set it in the literal
  ```

- **`.{ ... }` plays the part of the struct update syntax.** The literal's type comes
  from the parameter, so the call site names exactly the fields it cares
  about, and *it's visible that there's a struct with other fields*: the
  braces say so. That's the readability property Hartzell wanted, kept.
- **The enum instead of the bool** is just a union with empty variants
  and a default. Same advice, same result.

I'd go further than him on one point: Nox's standard library uses this
for `std.fs.File.open(path, options)`, and I'm convinced it's the right
default (pun intended) for anything with more than two optional knobs.

## So why default parameters too?

Because of this:

```nox
std := import("std.nox");
builtin := import("builtin");

check := proc(ok: bool, where: *str = builtin.caller_location()&) {
    if !ok { std.println(f"check failed at {where}") }
};

main := proc() {
    check(1 + 1 == 2);
    check(2 + 2 == 5);
};
```

Saved as `main.nox` and run, it prints:

```text
check failed at main.nox:10:10
```

A default argument is evaluated *at the call site*. So
`builtin.caller_location()` as a default gives the procedure the location
of whoever called it. That one rule is how `std.panic`, `std.assert` and
every `expect` in `std.testing` report the line in *your* code, while
being ordinary procedures written in Nox.

Rust needs an attribute for this, `#[track_caller]`, plus a special
`Location::caller()` that only means something under it. C and C++ use
macros (`__FILE__`, `__LINE__`; C++20 added `std::source_location`,
which, as it happens, relies on a default argument). Nox has neither
macros nor attributes, and one small, general feature turned out to cover
it.

The other big user is `require(ok, message = "")`: most guards don't
need a message, because the failing expression is shown anyway, and a
few do. Two procedures (`require` and `require_with_message`) would be
the Rust answer. We don't think two names would be clearer.

## But his objection still stands, so here's the rule

Hartzell's point is about reading: at the call site, you can't see that
a parameter was defaulted. We agree that's a cost, and Nox's answer is a
style rule rather than a language rule:

- a default parameter should be something the *caller* almost never
  thinks about: where the call is, a message for a failure that won't
  happen, a base for parsing (`i32.parse(text, base = 10)`);
- anything a caller might reasonably want to set goes in a struct with
  field defaults, where the braces at the call site show that there are
  more knobs.

That's not enforced, and we can imagine someone writing `open_window(title,
width = 800, height = 600, ...)` in Nox and making exactly the API he
warns about. Nox's position is that the language gives you the struct
version for free (no trait to implement, no derive, partial defaults
allowed), so the bad version is never the *easier* one. That's the most a
language can do without banning a feature that's genuinely useful in its
narrow lane.

## Overloading, while we're here

Hartzell mentions in passing that Rust has no overloading either, and Nox
agrees: one name, one procedure, in a given scope. There are no variadic
procedures either: `println` takes one value, and formatting several is
an f-string's job. Between "one procedure per name" and "the arguments
are always the ones written, plus defaults the caller can't care about",
we think a Nox call is about as readable as his Rust one, and the panic
messages are better.

---

**Sources**

- Jimmy Hartzell, [Rust and Default Parameters](https://www.thecodedmessage.com/posts/default-params/), *The Coded Message*, 2023.
- Nox: [`lib/std.nox`](../../../lib/std.nox) (`panic`, `assert`), [`lib/builtin.nox`](../../../lib/builtin.nox) (`require`), [`lib/std/fs.nox`](../../../lib/std/fs.nox) (`OpenOptions`); [language reference](../../reference/language.md) (Procedures; Builtins: `caller_location`).
