---
date: 2026-12-12
summary: Every name is introduced with `name:`, and every arrow points from a value to where it goes.
was: docs/blog/own/one-colon.md
---
# One colon, and an arrow that points the right way

Most languages have several ways to introduce a name: `let`, `var`,
`const`, function parameters, `for` variables, pattern bindings in
`match`, `if let`, `while let`, `catch (e)`. Each has its own syntax, and
each answers "is this a new name or an old one?" in its own way. Nox has
one answer, written with one character, and it turned out to make a lot
of other syntax unnecessary.

## The rule

**`:` declares. A name without `:` already exists.**

| New name (`:`) | Existing name (no `:`) |
|---|---|
| `x := 5`, `x: u8 = 5`, `x: u8;` | `x = 5` |
| `for i: in 0..n` | `for i in 0..n` |
| `if found? => v: { }` | `if found? => v { }` |
| `.circle => r: do { }` (in a `switch`) | `.circle => r do { }` |
| `(a:, b:) = pair` | `(a, b) = pair` |
| parameters `x: i32`, fields `x: f32`, variants `none:` | |

That's the whole rule. A reader never has to know which construct they're
in to know whether a name is new: they look for the colon.

Three consequences fall out of it for free.

**Typos don't create variables.** `totl = 0;` is an error (`use of
undeclared identifier`), not a new variable as in Python or JavaScript.

**Loops can write to existing variables**, which other languages make
awkward. Where did a search stop? Without the colon, the loop variable is
the outer one:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

test_where_it_stopped := proc() -> Result(Error) {
    data := [3, 8, 0, 5];
    i: usize = 0;
    for i in 0..data.len {
        if data[i] == 0 { break }
    }
    try expect(i == 2);
    return .ok;
};
```

**Patterns can assign to fields and existing variables.** `=> best` puts
a value into `best`, whatever `best` is.

## The arrow

The second piece is `=>`, which Nox calls *right assignment*:
`e => target` assigns the value of `e` to `target`. That alone would be a
curiosity. What makes it useful is that it only assigns **if `e` has a
value**, and is itself a `bool` saying whether it did.

Which expressions "may not have a value"? Exactly four kinds, and they
are the same four everywhere in the language:

| Expression | Has no value when |
|---|---|
| `x?` | the optional `x` is null |
| `u.variant` | another variant of the union is active |
| `r.ok`, `r.err` | the `Result` is the other one |
| `a[i]` | `i` is out of bounds |

Put the arrow in an `if` and you have Rust's `if let`. Put it in a
`while` and you have `while let`. Put it in a `switch` prong and you
have a pattern binding. One operator instead of three constructs:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

Shape := union { circle: f64, square: f64, point: };

test_arrow := proc() -> Result(Error) {
    s: Shape = .{ .circle = 2.0 };
    if s.circle => r: { try expect(r == 2.0) }          // if let
    args := ["prog"&, "input.txt"&];
    if args[1] => name: { try expect(name.eq("input.txt"&)) }   // a bounds check and a read
    total := 0.0;
    shapes: [3]Shape = [.{ .square = 1.0 }, .point, .{ .square = 2.0 }];
    for sh: in shapes {
        switch sh {
            .square => side: do { total += side * side }
            else { }
        }
    }
    try expect(total == 5.0);
    hit := shapes[1].square => _;                        // just the bool
    try expect(!hit);
    return .ok;
};
```

## `orelse`: the same four, the other way

The arrow asks "is there a value?" and binds it. `orelse` asks the same
question and supplies a fallback. It works on the same four kinds of
expressions, and nothing else, so learning one teaches the other:

```nox
std := import("std.nox");
using std.prelude;
using std.testing;

first_word := proc(text: *str) -> *str {
    space := text.index_of_scalar(' ')? orelse return text;
    return text.part(0, space);
};

test_orelse := proc() -> Result(Error) {
    try expect(first_word("hello world"&).eq("hello"&) and first_word("solo"&).eq("solo"&));
    table := [10, 20, 30];
    try expect((table[7] orelse -1) == -1);              // out of bounds: the fallback
    r: Result(Error, u32) = .{ .os = .not_found };
    try expect((r.ok orelse 0) == 0);
    return .ok;
};
```

The fallback can be a value, or anything that leaves: `return`, `break`,
`continue`, a panic. In Rust that list is spread over `unwrap_or`,
`unwrap_or_else`, `let ... else`, `?` and `.get(i)`; in Zig over
`orelse`, `catch` and `if (x) |v|`. Nox has `orelse` and `=>`, and a
table of four rows.

## Why it's more than tidiness

Uniform rules compound. Because `a[i]` is one of the four, safe indexing
needed no new method; because a `Result` is a union, `r.ok` needed no
new operator; because `:` means "declare" everywhere, the `for` that
assigns an outer variable needed no new keyword. Each feature that fits
the existing rules is one less thing to learn, and one less thing to
specify, implement and document.

## Where it falls short

- `x?` alone (no arrow, no `orelse`) panics on null, and so does `r.ok`
  on an error: the short spellings are the unsafe ones. That's a
  deliberate choice, argued in [the post on `unwrap`](../counterpoint/unwrap.md), but it's the one
  place where the uniformity points toward the sharp edge.
- `=>` reads backwards to people used to `let x = ...`. The direction
  is the point (the value flows into the name, as in a pipeline), but it
  takes a day to stop seeing it as a typo.
- Destructuring assignment uses `(a:, b:)`, a colon with nothing after
  it. Consistent, and a little odd-looking.

---

**Sources**

- Nox: [language reference](../../reference/language.md) (Declarations; Expressions: `=>`,
  `orelse`), [book, chapter 2](../../book/02-names-and-values.md),
  [book, chapter 8](../../book/08-optionals-and-errors.md).
