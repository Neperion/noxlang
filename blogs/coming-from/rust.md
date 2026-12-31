---
date: 2026-12-13
summary: Nox for Rust programmers. Enums, Result, `?` and generics have close cousins; ownership is the big absence. What maps, what looks the same but isn't, and what you'll miss.
---
# Coming from Rust

A lot of Nox will feel familiar. Tagged unions with payloads, `switch`
that must cover every case, errors as values passed up with one word,
optionals instead of null, a struct layout the compiler may reorder,
methods declared beside the type, and overflow checks. The big
difference is what isn't there: no borrow checker, no ownership, no
lifetimes. Nox sits where C and Zig sit, with memory you manage and a
compiler that checks what it can at run time and tells you where it
can't.

## Word for word

| Rust | Nox |
|---|---|
| `let x: i32 = 5;` | `x: i32 = 5;` |
| `let mut x = 5;` | `x := 5;` (locals are mutable) |
| `const LIMIT: u32 = 10;` | `LIMIT: u32 = 10;` at the top level |
| `&x`, `&mut x`, `*p` | `x&`, `x mut&`, `p*` |
| `&T`, `&mut T` | `*T`, `*mut T` |
| `&str`, `&[T]` | `*str`, `*[]T` |
| `String`, `Vec<T>` | `String`, `List(T)`, with an allocator |
| `Option<T>`, `None` | `?T`, `null` |
| `Result<T, E>` | `Result(E, T)`: the error comes first |
| `x?` | `try x` |
| `x.unwrap_or(0)` | `x.ok orelse 0`, or `opt? orelse 0` |
| `if let Some(v) = opt { }` | `if opt? => v: { }` |
| `enum Shape { Circle(f64) }` | `Shape := union { circle: f64 };` |
| `match s { ... }` | `switch s { ... }` |
| `impl Shape { fn area(&self) }` | `Shape.area := proc(self: Self) -> f64 { };` |
| `fn max<T: PartialOrd>(a: T, b: T)` | `with T: type { max := proc(a: T, b: T) -> T { }; }` |
| `T: Trait` bounds | guards: `require(T.has.method("area", proc(T) -> f64))` |
| `Box<dyn Trait>` | a struct of procedure pointers |
| `const fn`, macros | ordinary procedures, run while compiling |
| `println!("{x:.2}")` | `println(f"{x#.2}")` |
| `impl Drop` | `defer x.drop();` |
| `mod`, `use` | `import("file.nox")`, `using` |
| `#[test]` | a `test_` procedure, run by `nox test` |
| `unsafe { }` | no such mark: `nox audit` lists the places the compiler can't check |
| `xs.get_unchecked(i)` | `xs[i]` after `builtin.set_runtime_safety(false);` |

## Side by side

Parsing shapes from text and adding up their areas, in Rust:

```rust
use std::f64::consts::PI;
use std::num::ParseFloatError;

enum Shape {
    Circle(f64),
    Square(f64),
}

impl Shape {
    fn area(&self) -> f64 {
        match self {
            Shape::Circle(r) => PI * r * r,
            Shape::Square(side) => side * side,
        }
    }
}

#[derive(Debug)]
enum ParseError {
    Empty,
    UnknownShape,
    BadNumber(ParseFloatError),
}

impl From<ParseFloatError> for ParseError {
    fn from(e: ParseFloatError) -> Self {
        ParseError::BadNumber(e)
    }
}

fn parse(line: &str) -> Result<Shape, ParseError> {
    let mut words = line.split(' ');
    let kind = words.next().ok_or(ParseError::Empty)?;
    let text = words.next().ok_or(ParseError::Empty)?;
    let size: f64 = text.parse()?;
    match kind {
        "circle" => Ok(Shape::Circle(size)),
        "square" => Ok(Shape::Square(size)),
        _ => Err(ParseError::UnknownShape),
    }
}

fn main() {
    let lines = ["circle 1", "square 2", "hexagon 3", "square x"];
    let mut total = 0.0;
    for line in lines {
        match parse(line) {
            Ok(s) => total += s.area(),
            Err(e) => println!("{line}: {e:?}"),
        }
    }
    println!("total area {total:.2}");
}
```

and in Nox:

```nox
std := import("std.nox");
using std.prelude;

Shape := union {
    circle: f64,
    square: f64,
};

Shape.area := proc(self: Self) -> f64 {
    switch self {
        .circle => r: do { return std.math.pi * r * r }
        .square => side: do { return side * side }
    }
};

ParseError := union {
    empty:,
    unknown_shape:,
    bad_number: std.ParseFloatError,
};

parse := proc(line: *str) -> Result(ParseError, Shape) {
    with words := line.tokenize(" "&) {
        kind := words mut&.next()? orelse return .empty;
        text := words mut&.next()? orelse return .empty;
        size := try f64.parse(text);
        if kind.eq("circle"&) { return .{ .circle = size } }
        if kind.eq("square"&) { return .{ .square = size } }
        return .unknown_shape;
    }
};

main := proc() {
    lines: [.]*str = ["circle 1"&, "square 2"&, "hexagon 3"&, "square x"&];
    total := 0.0;
    for line: in lines {
        switch parse(line) {
            .ok => s: do { total += s.area() }
            .err => e: do { println(f"{line}: {e}") }
        }
    }
    println(f"total area {total#.2}");
};
```

```output
hexagon 3: .unknown_shape
square x: .bad_number(.invalid)
total area 7.14
```

The shape of the program is the same. The differences:

- `try` wraps the `ParseFloatError` into `ParseError` by itself, because
  `ParseError` has a variant that holds one. No `From` impl.
- Printing a union needs no `derive`: f-strings print any value.
- A missing word returns `.empty` from an `orelse`, where Rust uses
  `ok_or(...)?`.
- `Result(ParseError, Shape)` names the error first, and `.ok` and
  `.err` are its two variants, so `r.ok orelse 0` reads the value.

## False friends

**Assignment copies, and nothing moves.** In Rust, `let b = a;` moves a
`Vec` and `a` is gone. In Nox, every assignment copies the bytes of the
value. For a `List`, those bytes are a pointer and a length, so both
copies point at the same items and nothing stops you freeing them
twice. Checked builds catch the second free when the allocator can
see it, and `DebugAllocator` says where both frees were:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    gpa := std.heap.DebugAllocator.new(std.heap.allocator);
    a := gpa mut&.allocator();

    names: List(*str) = .{ };
    try names mut&.append(a, "Ada"&);
    copy := names;               // copies the list's pointer and length, not its items
    names mut&.drop(a);
    copy mut&.drop(a);           // the same block, freed a second time
    return .ok;
};
```

```text
DebugAllocator: free of memory already freed
```

It goes on to name `List(*str).drop` as the first free, called from
`main`, and the `append` that allocated the block.

Who frees what is a convention you keep, as in C and Zig: the
procedure that allocates documents who owns the result, and `defer`
right after the allocation frees it. What the compiler checks instead
is narrower and local to one procedure: a variable read before it's
written, a pointer used after the call that freed it, the address of a
local returned or stored where it outlives the local, a local used by
its procedure while a thread it was handed to still runs. The
[safety catalogue](../../reference/safety.md) lists every check and
every hole.

**Generics are checked when they're used.** A Rust generic is
type-checked once, against its bounds. A Nox generic is checked for each
type it's used with, like a C++ template or Zig's `anytype`, so a
missing method shows up at the call. Guards (`require(...)` at the top
of a `with T: type` block) turn that into a message at the caller's
line naming the condition that failed. They're the closest thing to
trait bounds, written as ordinary compile-time code.

**Overflow is checked in optimized builds too.** Rust checks integer
overflow in debug builds and wraps in release. Nox's `safe` build is
optimized and still checks, like Zig's `ReleaseSafe`. Only `fast` and
`small` drop the checks, and there overflow is undefined behaviour,
not wrapping. Ask for wrapping when you mean it:
`u32.wrapping.add(a, b)`, or `using u32.wrapping;` for a whole block.

**Closures don't escape.** A procedure written inside another can use
its locals, by reference, but only while the outer one runs: it can be
called or passed to a `proc(...)` parameter, never stored or returned.
There's no `move`, no `Box<dyn Fn>`, and nothing is allocated. For a
callback that's kept, pass a procedure pointer and a pointer to its
data, as C does.

**Strings are UTF-8, indexed by byte.** A `*str` is valid UTF-8, as
`&str` is, and `s.len` counts bytes. But `s[i]` is a byte and `s[a..b]`
gives bytes (`*[]u8`); `s.part(a, b)` gives text, checking that both
ends fall between characters. Paths, arguments and environment
variables are bytes, as `OsStr` is. Iterating a string gives bytes;
`s.chars()` gives each `char`, one valid code point in 4 bytes as
Rust's is. The difference: `'a'` is a `char` or a byte, whichever the
place asks for, so there's no `b'a'`.

## What you'll miss

**The borrow checker.** The compiler reports a use after free or a
dangling pointer when it can see it for certain, mostly within one
procedure, and says nothing about the rest, data races included. Checked
builds and the `DebugAllocator` catch many more at run time, with a
message and a location, and `nox audit` lists the places the compiler
can't check. It is still the largest difference, and the reason to stay
with Rust if it's what you need.

**Traits.** There's no `impl Trait for Type`. Generic code asks
questions about a type instead (`T.has.method(...)`, `T.is.integer()`),
and dynamic dispatch is a struct of procedure pointers, as
[this design note](../design-notes/interfaces.md) explains. Most code
needs neither.

**Iterator chains.** `iter().map().filter().sum()` becomes a `for`
loop. `for x: in items, i: in 0..` walks two things at once, and
`with it := map&.iterator() while it mut&.next()? => e: { }` drives any
iterator by hand.

**Cargo and crates.io.** A `build.nox` names the packages a project
uses, by address and hash or by path, and `nox fetch` gets them. There's
no registry to search and no version solver. C libraries come in through
their headers. Where you'd write a `build.rs`, `build.nox` names a
[step](../../reference/tooling.md#steps): a Nox program and the file it
makes, which runs again when something it read has changed. The steps of
a package you use never run on your computer: it comes with the files
they make.

**Macros and `derive`.** Compile-time code is ordinary Nox, so there's
no second language to learn, but also no way to generate syntax.
Printing works on every value without a `derive`.

## What you get for it

- Compile time in the language itself: a procedure that builds a table
  or a type is the same code that runs at run time.
- Allocators as values. Every allocation is visible in the code, and a
  test fails if it leaks.
- Quick builds: `nox check` goes through the compiler's own 178,000
  lines in about 0.6 s, and an optimized build of a small program takes
  less than a tenth of one.
- C libraries through their headers, with no bindings to write.
- One kind of function for blocking and evented I/O: no `async`
  colours, no runtime to pick.
- Four build modes and a list of what each one checks.

The [tour](../../learn/tour.md) covers the language in one page, and
[the book](../../book/README.md) in eighteen chapters.
