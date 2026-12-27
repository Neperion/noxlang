# Why Nox?

Every systems language asks you to give something up. C gives you the
machine and leaves every mistake to you. C++ gives you every
abstraction, in a language no one holds in their head. Go stays small by
bringing a garbage collector. Rust proves your memory safe, and asks for
lifetimes in return. Zig keeps C's directness, adds code that runs while
compiling, and then spends its simplicity on special cases.

Nox bets that most of those trades are optional. It belongs to Zig's
family, and takes the family's best ideas without pretending to have
invented them: no hidden control flow, no hidden allocation, ordinary
code run at compile time, C headers read as they are. Where Zig adds a
special case, Nox looks for the rule underneath: one arrow for every
value that may not be there, one way to declare anything, generics that
say what they need. It checks what it can while compiling, keeps the
run-time checks whose cost it has measured, and lists every place where
they're off.

What it doesn't do is prove memory safety, and it has no ecosystem yet;
the end of this page says what else it isn't. If you're weighing it, the
other candidates are most likely Rust and Zig, so most comparisons below
are with them. Every snippet on the page was compiled for it.

## What you get

- **[One arrow for every value that may not be there](#one-arrow-for-a-value-that-may-not-be-there).**
  `=>` binds an optional, a union variant, a result or an array element,
  and is itself a `bool`, so it chains with `and`.
- **[Errors that carry data and convert themselves](#errors-that-carry-their-reason).**
  A variant holds what went wrong, and `try` wraps it into the caller's
  error type. No `From`, no out-parameter.
- **[Cleanup you can cancel](#cleanup-you-can-call-off)**, with the
  `break` you already know, on the line where ownership moves.
- **[Generics whose requirements are plain predicates](#generics-that-say-what-they-need)**,
  explained down to the missing method when they fail, and met by any
  type that has the methods, including types you didn't write.
- **[Format strings that take any expression](#format-strings-and-default-arguments)**,
  checked while compiling, allocating nothing.
- **[Default arguments](#format-strings-and-default-arguments)**,
  including the caller's location.
- **[A stack bound from the toolchain](#questions-the-toolchain-answers)**,
  which also sizes each task's stack.
- **[A warning for a blocking call inside an event loop](#questions-the-toolchain-answers)**,
  followed down to the C function that waits.

Rust 1.101 and Zig 0.17.1 have none of the eight. Each section below puts
Nox next to the code it replaces, and
[What Rust and Zig both left on the table](blog/counterpoint/left-on-the-table.md)
argues five of them at more length.

## One arrow for a value that may not be there

Every language has to say how you use a value that may not be there. C
compares with `NULL` and hopes. Swift and Rust bind it with `if let` and
a family of relatives: `guard let` or `let else`, `while let`, `switch`
or `match` arms and, in Rust since 1.88, `let` chains. Zig attaches a
capture to each construct that can produce a value: `|x|` after `if`,
`while`, `for` and switch prongs, `|*x|` for a pointer, `|x, i|` for an
index, `catch |e|`, `else |e|`. Each form belongs to its construct and
goes nowhere else.

Nox has one operator, `=>`. It binds a value that may not be there, and
it is an ordinary `bool` expression, so it goes wherever a condition
goes. Here it is next to Zig, whose syntax is the closest:

| Binding | Zig | Nox |
|---|---|---|
| an optional | `if (x) \|v\| { }` | `if x? => v: { }` |
| an iterator | `while (it.next()) \|line\| { }` | `while it.next()? => line: { }` |
| a union's payload | `.circle => \|r\| ...` | `.circle => r: do { }` |
| an error | `if (r) \|v\| { } else \|e\| { }` | `if r.err => e: { }` |
| an array element | `if (i < a.len) { const v = a[i]; }` | `if a[i] => v: { }` |
| a pointer to the payload | `if (x) \|*p\| { }` | `if x? mut& => p: { }` |
| with a test after it | a nested `if` | `if x? => v: and v > 0 { }` |
| into an existing variable | `x = v;` inside the block | `=> best` |

The same four expressions, `x?`, `u.circle`, `r.ok` and `a[i]`, take
`orelse` for the other direction: `a[i] orelse 0` is the element, or 0
when `i` is out of bounds.

```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    primes := [2, 3, 5, 7];
    i: usize = 9;
    println(f"{primes[i] orelse 0}");
    if primes[2] => p: and p > 4 { println(f"third: {p}") }
};
```

```output
0
third: 5
```

Loops read the same way. Sequences walk in step, a range has the type
you give it, and a step can be negative:

```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    names := ["Ada"&, "Grace"&, "Linus"&];
    for name: in names, i: in 1.. {
        println(f"{i}. {name}");
    }
    for c: u8 in 'a'..='e' {            // c is a u8, not a usize
        print(f"{c#c}");
    }
    println("");
    for i: in 0..3 by -1 {
        print(f"{i}... ");
    }
    println("liftoff");
};
```

```output
1. Ada
2. Grace
3. Linus
abcde
2... 1... 0... liftoff
```

The same program in Zig. Its ranges are always `usize` and stop before
their last value, so the letters need `'e' + 1` and a cast back to `u8`,
and counting down is a `while` with the decrement at the top:

```zig
for (names, 1..) |name, i| {
    std.debug.print("{d}. {s}\n", .{ i, name });
}
for ('a'..'e' + 1) |c| { // c is a usize
    std.debug.print("{c}", .{@as(u8, @intCast(c))});
}
std.debug.print("\n", .{});
var i: usize = 3;
while (i > 0) {
    i -= 1;
    std.debug.print("{d}... ", .{i});
}
std.debug.print("liftoff\n", .{});
```

[One colon, and an arrow that points the right way](blog/design-notes/one-colon.md)
has the whole rule.

## Errors that carry their reason

C returns a code and leaves the reason in `errno`. C++ throws, past
every frame that doesn't mention it. Go returns an interface value,
usually a message wrapped again at each level. Zig and Rust return a
value too, and each leaves out half.

A Zig error is a name. It can't hold the byte that wasn't a digit or the
key that was missing; the standard library passes those through a
separate `Diagnostics` parameter, by convention. Letting errors carry a
value is one of the most wanted proposals Zig hasn't accepted
([#2647](https://github.com/ziglang/zig/issues/2647)).

Rust lets an error hold anything, then asks you to say how each one
converts. `?` goes through `From`, so every error you pass up needs an
`impl From`, a crate that writes them, or a `Box<dyn Error>` that can no
longer be matched:

```rust
#[derive(Debug)]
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

In Nox, an error is a union you declare, its variants hold what went
wrong, and `try` does the conversion:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

ConfigError := union {
    std: Error,                        // whatever the standard library reports
    missing: *str,                     // a setting that isn't there
};

port := proc(config: *str) -> Result(ConfigError, u16) {
    with lines := config.tokenize("\n"&) while lines mut&.next()? => line: {
        if line.starts_with("port="&) {
            return try u16.parse(line[5..]);
        }
    }
    return .{ .missing = "port"& };
};

main := proc() -> Result(ConfigError) {
    println(f"{try port("host=noxlang.dev\nport=8080\n"&)}");
    println(f"{port("port=80x\n"&)}");
    println(f"{try port("host=noxlang.dev\n"&)}");
    return .ok;
};
```

```text
8080
.err(.std(.parse_int(.invalid_character(2))))
error: .missing("port")
error return trace:
    at example.nox:15:5
    at example.nox:21:16
```

`try` saw that `ConfigError` has a variant holding the standard library's
`Error`, which has one for a `ParseIntError`, and wrapped the error twice.
Nothing is called to do it. The payload says which byte was wrong, where
Rust's `ParseIntError` says `InvalidDigit`, and the return trace, which
Nox takes from Zig, says where the error came from.

## Cleanup you can call off

C cleans up with `goto`, Go and Swift with `defer`, C++ and Rust with
destructors. Zig has `defer`, plus `errdefer` for cleanup that should run
only when the function returns an error. That is right until something
else takes ownership. After that, a later error still runs it:

```zig
// Copies `name` into `names`, which owns the copy from then on.
fn add(a: Allocator, names: *std.ArrayList([]u8), name: []const u8) !void {
    const copy = try a.dupe(u8, name);
    errdefer a.free(copy);
    try names.append(a, copy); // `names` owns the copy now
    try log(names); // if this fails, the errdefer frees what `names` holds
}
```

When `log` fails, the copy is freed while the list still holds it, and
the program crashes when the list is cleaned up:

```text
add: LogFull
Segmentation fault at address 0x7f941e9c0000
handoff.zig:22:37: 0x11e4880 in main (handoff.zig)
        for (names.items) |n| a.free(n);
                                    ^
```

Zig's standard library has a line for this situation,
`errdefer comptime unreachable;`, which turns any error after it into a
compile error. It solves the problem by forbidding the fallible step,
which is a fair sign that the keyword doesn't fit the job. Rust doesn't
meet this case in this form: pushing the copy into the list moves it,
and the duty to free it moves too, checked by the compiler. That is the
borrow checker's work, which Nox doesn't have. For cleanup that isn't a
value's own, C++ and Rust use a guard object that can be dismissed,
usually from a library.

Nox has no `errdefer`. A `defer` can have a label, and `break` with that
label cancels it, on the line where the cleanup stops being yours:

```nox
std := import("std.nox");
using std.prelude;

AddError := union { alloc: std.mem.AllocError, log_full: };

log := proc(names: *List(*mut str)) -> Result(AddError) {
    if names.len() > 1 { return .log_full }
    return .ok;
};

// Copies `name` into `names`, which owns the copy from then on.
add := proc(a: Allocator, names: *mut List(*mut str), name: *str) -> Result(AddError) {
    copy := try a.dupe_str(name);
    @undo defer a.free(copy);
    try names.append(a, copy);
    break @undo;                       // `names` owns the copy now
    try log(names);                    // a failure here leaves it there
    return .ok;
};

main := proc() -> Result(Error) {
    gpa := std.heap.DebugAllocator.new(std.heap.allocator);
    a := gpa mut&.allocator();
    names: List(*mut str) = .{ };
    defer {
        for n: in names.elems { a.free(n*) }
        names mut&.drop(a);
    }
    _ = add(a, names mut&, "Ada"&);
    if add(a, names mut&, "Grace"&).err => e: { println(f"add: {e}") }
    return .ok;
};
```

```output
add: .log_full
```

A labeled `defer` works for every way out, not only error returns: a
`?T` that returns `null`, a `bool`, a loop that breaks. The price is that
the success path has to say `break @undo;`. Forget it, and the cleanup
runs on success, which the first test notices. An `errdefer` mistake
waits for the rare error.

## Generics that say what they need

For thirty years, C++ checked nothing about a template's types until it
was instantiated, and C++20's concepts finally put the requirements in
front. Rust checks generics through traits. Zig's standard library still
looks like the C++ of before. This is the signature of its `clamp`:

```zig
pub fn clamp(val: anytype, lower: anytype, upper: anytype) @TypeOf(val, lower, upper)
```

Three parameters of no particular type, returning the type of all three,
whatever that turns out to mean. What `clamp` accepts is decided inside
its body, by a `switch` on `@typeInfo` that ends in a hand-written
`@compileError`. Call it with a struct and the error points into the
standard library, with your line further down, in a list of references:

```text
lib/std/math.zig:534:17: error: Expected an int, float or vector of one, found clamp.Point
referenced by:
    main: clamp.zig:7:29
```

No struct can pass, either: Zig has no way for a type to say that it can
be ordered.

A Nox generic says what it needs before its body, as a C++ concept does.
The type comes from the arguments, and any type that has the method
qualifies:

```nox
std := import("std.nox");
using std.prelude;
builtin := import("builtin");

with T: type {
    require(T.is.comparable());        // has `order: proc(T, T) -> Order`
    clamp := proc(x: T, lo: T, hi: T) -> T {
        if x.order(lo) == .less { return lo }
        if x.order(hi) == .greater { return hi }
        return x;
    };
}

Version := struct { major: u32, minor: u32 };

Version.order := proc(a: Self, b: Self) -> builtin.Order {
    if a.major != b.major { return a.major.order(b.major) }
    return a.minor.order(b.minor);
};

main := proc() {
    println(f"{clamp(150, 0, 100)}");
    v := clamp(Version{ 3, 1 }, Version{ 1, 0 }, Version{ 2, 4 });
    println(f"{v.major}.{v.minor}");
};
```

```output
100
2.4
```

A type without `order` stops the build at your call, and the notes say
why:

<!-- fails -->
```nox
# std := import("std.nox");
# using std.prelude;
#
# with T: type {
#     require(T.is.comparable());
#     clamp := proc(x: T, lo: T, hi: T) -> T {
#         if x.order(lo) == .less { return lo }
#         if x.order(hi) == .greater { return hi }
#         return x;
#     };
# }
#
Point := struct { x: f64, y: f64 };

main := proc() {
    p := clamp(Point{ 1, 2 }, Point{ 0, 0 }, Point{ 5, 5 });
};
```

```text
error: 'clamp' can't be used with T = Point: `T.is.comparable()` is false
        p := clamp(Point{ 1, 2 }, Point{ 0, 0 }, Point{ 5, 5 });
                  ^
note: because `Point.has.method("order", proc(Point, Point) -> Order)` is false
```

Rust has had checked generics for years, through traits, but a type
meets a trait only through an `impl`, and the orphan rule forbids an
`impl` of someone else's trait for someone else's type. Nox's
requirements are predicates: a type qualifies by having the methods, and
any file can add a method to any type, a struct from a C header or `i32`
included. There is no wrapper type to declare.

The same gap shows in everyday calls. Sorting people by age in Zig names
the type twice, passes an empty context, and declares a struct just to
hold the comparison, since Zig has no function literals:

```zig
std.sort.pdq(Person, &people, {}, struct {
    fn lessThan(_: void, a: Person, b: Person) bool {
        return a.age < b.age;
    }
}.lessThan);
```

```nox
std := import("std.nox");
using std.prelude;

Person := struct { name: *str, age: u32 };

main := proc() {
    people: [3]Person = [.{ "Ada"&, 36 }, .{ "Linus"&, 21 }, .{ "Grace"&, 45 }];
    std.sort.sort_by(people mut&[..], proc(a:, b:) -> { return a.age < b.age; });
    for p: in people { println(p.name) }
};
```

```output
Linus
Ada
Grace
```

## Format strings and default arguments

An f-string takes any expression, is checked while compiling, and
allocates nothing: it formats straight into wherever the text goes. A
parameter can have a default, and a default can be where the call came
from:

```nox
std := import("std.nox");
using std.prelude;
builtin := import("builtin");

Point := struct { x: i32, y: i32 };

warn := proc(text: *str, level: u8 = 1, at: *str = builtin.caller_location()&) {
    println(f"{at}: level {level}: {text}");
};

main := proc() {
    p := Point{ 3, 4 };
    println(f"{p.x + p.y} {p} {255 * p.x#x}");
    warn("disk almost full"&);
    warn("disk full"&, 3);
};
```

```output
7 Point{ .x = 3, .y = 4 } 2fd
example.nox:14:9: level 1: disk almost full
example.nox:15:9: level 3: disk full
```

Zig, like C, has no interpolation: every `print` takes a format and a
tuple, `.{ p.x + p.y, p }`, and the format names the kind of most values,
`{d}`, `{s}`, `{any}`, as `printf` does with `%d` and `%s`. Rust
interpolates names only:

```text
error: invalid format string: field access isn't supported
 --> fmt.rs:4:16
  |
4 |     println!("{p.x}");
  |                ^^^ not supported in format string
```

C++, Swift and D have had default arguments for years, and each can
default a parameter to the caller's file and line. Rust and Zig have
neither. Zig's idiom is a struct of options with defaults, passed as
`.{}`; Rust's is a builder, or `..Default::default()`.
For the caller's location, Zig passes `@src()` by hand at every call,
and Rust has an attribute for that one purpose, `#[track_caller]`.

## Questions the toolchain answers

How much stack can this program use? `nox stack` reads the frames of the
build you would ship, gives the worst case, or names the recursion that
makes it unbounded. `std.stream.Evented` sizes each task's stack from the
same number:

```text
$ nox stack checksum.nox -O small
checksum.nox, small build: at most 3920 bytes of stack from main
deepest calls (bytes, procedure):
    1200  main (C entry)
     336  Writer.print    std/io/reader_writer.nox:146
      16  an f-string     std/io/reader_writer.nox:147
      32  an f-string     std/io.nox:128
      48  an f-string     checksum.nox:13
  ...
```

Does this event-loop code block the thread? The compiler follows the
calls, through the library and down to the C function that waits:

```text
lint.nox:10:8: warning: 'nap' blocks the thread in 'serve', which takes a Stream (nap -> sleep)
```

GCC and Clang report each function's frame with `-fstack-usage`; a bound
for the whole program takes a separate tool. Neither Rust nor Zig ships
one, and neither compiler warns about a call that blocks an event loop. `nox size`
completes the set: it says what put each byte in the executable.

## Everything is `name := value`

C declares by shape, `int *p[4]`, and C++ added `auto` on top. Rust has
`let`, `let mut`, `fn`, `const` and `static`; Go has `var`, `const`,
`func`, `type` and `:=`. Zig has a keyword for each kind too. A local is
`const` or `var`, and a `var` that is never written is a compile error. A function
is `fn`, a form of its own. A type is `const Point = struct { ... }`, and
anything visible from outside needs `pub`.

Nox, like Odin, needs no keyword, apart from `static` for the rare
global that changes. A name followed by `:` is new, and what it names is
whatever the value is:

```nox
std := import("std.nox");             // a module
using std.prelude;

LIMIT := 100;                          // a constant, as is everything at the top
Point := struct { x: i32, y: i32 };    // a type
twice := proc(n: i32) -> i32 {         // a procedure
    return n * 2;
};

main := proc() {
    count := twice(LIMIT);             // a variable, as locals are
    p: Point = .{ count, 1 };          // one with its type written
    p.y += count;
    println(f"{p}");
};
```

```output
Point{ .x = 200, .y = 201 }
```

A procedure is a value like the others, so the same `proc` literal
declares a procedure, passes a closure to `sort_by`, fills a
`*proc(...)` field of a table, and attaches a method to a type. Zig once
accepted a proposal to make function definitions expressions
([#1717](https://github.com/ziglang/zig/issues/1717)) and never did it:
a Zig function is still declared with `fn`, and it has no literal form.

## A struct is its fields

C++ and Zig declare a type's methods inside the type. Rust attaches them
from outside, in `impl` blocks, but only in the crate that defines the
type.

In Zig, a struct holds everything: its fields, its methods, its
constants, its nested types, and a `pub` before each one that should be
seen. A namespace is a struct without fields, and a file is a struct
too, which is why some files of Zig's standard library declare fields at
their top level.

In Nox, a struct is its fields, on one line when they fit. Methods are
attached from outside, and a namespace is a `namespace`:

```nox
std := import("std.nox");
using std.prelude;

Point := struct { x: f64, y: f64 };

Point.len := proc(self: Self) -> f64 {
    return std.math.sqrt(self.x * self.x + self.y * self.y);
};

shapes := namespace {
    circle_area := proc(r: f64) -> f64 { return 3.14159 * r * r };
};

main := proc() {
    p := Point{ 3, 4 };
    println(f"{p.len()} {shapes.circle_area(1)}");
};
```

```output
5.0 3.14159
```

```zig
const Point = struct {
    x: f64,
    y: f64,

    pub fn len(self: Point) f64 {
        return @sqrt(self.x * self.x + self.y * self.y);
    }
};

const shapes = struct {
    pub fn circleArea(r: f64) f64 {
        return 3.14159 * r * r;
    }
};
```

Attaching from outside is what keeps a type open: any file can give
`Point`, a struct from a C header, or `i32` the method a generic asks
for, and one block gives a method to every list, `List(T).append := ...`.
Swift's extensions work the same way. Go, Rust and Zig keep a type's
methods in its own package, crate or declaration.
The kinds of struct and union are written on the keyword,
`struct.packed`, `struct.ordered`, `union.raw`, `union.tag(u8)`, where
Zig has `packed struct`, `extern struct`, `enum`, `union(enum)`,
`error{ ... }` and `opaque`.

## Every procedure checked, and warnings that stay warnings

Go refuses to build a program with an unused local variable or import.
Zig refuses an unused local too, and an unused parameter, a `var` that
is never written, a name that shadows another, or a tab inside a
comment:

```text
unused.zig:4:11: error: unused local constant
    const answer = 42;
          ^~~~~~
```

And it builds, without a word, a program in which a function nobody
calls returns 300 as a `u8`, because Zig only analyses the code a build
reaches:

```zig
fn neverCalled() u8 {
    return 300;
}
```

Nox does it the other way round. Unused names are warnings, shadowing is
allowed, and every procedure that isn't generic is checked, called or
not:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

never_called := proc() -> u8 {
    return 300;
};

main := proc() {
    println("hello");
};
```

```text
example.nox:4:14: warning: 'never_called' is neither exported nor used
    never_called := proc() -> u8 {
                 ^
note: remove it, list it in `export { ... }`, or start its name with `_`
example.nox:5:12: error: value 300 does not fit in 'u8' (0..255)
        return 300;
               ^
```

## Fewer words to learn

Nox has 35 keywords, counting `true`, `false`, `null` and `undefined`:
more than Go, fewer than C or Rust. Zig, the closest relative, has 46
without those four, plus 128 builtins in a namespace of their own,
marked with `@`. In Nox, what the compiler knows about a type is a member
of that type, declared in an ordinary file you can read,
`lib/builtin.nox`:

| Zig | Nox |
|---|---|
| `@sizeOf(T)`, `@alignOf(T)`, `@typeName(T)` | `T.size`, `T.align`, `T.name` |
| `@TypeOf(x)` | `x.type` |
| `@typeInfo(T).@"struct".field_names`, `.field_types` | `T.fields` |
| `inline for (info.field_names, info.field_types) \|name, F\|` | `for f: in T.fields` |
| `@intCast(x)`, `@floatFromInt(x)`, `@ptrFromInt(x)`, `@intFromPtr(p)` | `T.from(x)`, checked when it can fail |
| `@truncate(x)`, `@bitCast(x)`, `@constCast(p)` | `T.truncate(x)`, `T.bitcast(x)`, `T.unconst(p)` |
| `@hasDecl(T, "f")`, `@hasField(T, "f")` | `T.has.decl("f")`, `T.has.field("f")` |
| `pub` on each declaration | one `export { ... }` list per file |

A `for` over `T.fields` is unrolled because it has to be, so there is no
`inline for` to remember, and no `comptime` block to place: code runs at
compile time when its result is needed there.

[The special cases Zig kept](blog/counterpoint/special-cases.md) goes
through these differences one by one, with the decisions Zig's users
argued with most, and the many where Nox agrees with Zig.

## Safe by default, and priced

Pointers are read-only unless you say otherwise, as Rust's references
are. `*T` reads and `*mut T` writes, and a call shows which one it hands
out, `x&` or `x mut&`. In C, C++ and Zig, the plain pointer writes, and
the read-only one is the longer `const T *` or `*const T`, so the careful
choice is the one you have to type.

Nox has Zig's four build modes. `safe` is optimized like `fast` and keeps
the checks: integer overflow, bounds, null, division by zero, alignment,
a union's inactive variant. [The ledger](blog/the-ledger/what-safe-costs.md)
measured them at nothing for a matrix product and 21% for the worst of
its programs, with the compiler itself in between at 7 to 11%. Rust's
release profile, the one most programs ship with, turns its overflow
checks off.

Where a check costs too much, turn it off for one block. `nox audit`
then lists that block, with every other place the compiler can't check:

```text
$ nox audit sum.nox
sum.nox:5:46: safety off: set_runtime_safety(false): checks off until the block ends
1 site in 1 file: 1 safety off (U12) (rows of docs/reference/safety.md)
```

Zig has `@setRuntimeSafety(false)` too, and nothing that lists where it
is used. The [safety catalogue](reference/safety.md) numbers every check
and every hole.

Some mistakes don't wait for a run. Freeing a value ends with
`this* = undefined;`, so the check every compiler already has, "used
before assigned", catches a use after free in the same procedure:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    names: List(*str) = .{ };
    try names mut&.append(a, "Ada"&);
    names mut&.drop(a);
    println(names.elems[0]*);
    return .ok;
};
```

```text
example.nox:9:13: error: 'names' is used after it was made undefined
        println(names.elems[0]*);
                ^
note: it became undefined at example.nox:8:11; assign it again first
```

The same goes for the address of a local returned, and for a pointer
into a list kept across a call that may move the list.
[Use after free, caught by "used before assigned"](blog/design-notes/undefined.md)
explains the trick and its limits.

## C, and no OS at all

`import("sqlite3.h")` reads a C header and gives you its functions,
types and `#define` constants. Rust generates bindings with `bindgen` as
a separate step, and Zig, which had `@cImport` until 0.17, now
translates headers in the build script. `nox build --lib` makes a
library that C can call.

Nox writes machine code itself, for x86-64, AArch64 and WebAssembly,
with its own optimizer. A program for x86-64 Linux or a web page that
uses no C needs no other tool to build. For the remaining targets, small
chips among them, Nox writes C. Targets without an OS are built in:
`--target arm-freestanding --cpu cortex-m3` gives a program with its
vector table and start-up code, and [716 bytes of
flash](blog/bare-metal/five-hundred-ticks.md) are enough for a timer
that counts interrupts and prints the result.

## Small enough to know

The language fits in a [tour](learn/tour.md) you can read in an
afternoon, and the book in eighteen chapters. The compiler is written in
Nox, about 180,000 lines, and builds itself from nothing in about a
second and a half.

## What Nox is not

- **Not finished.** Nox is 0.x: the compiler builds itself and every
  example on this site is tested, but the language still changes between
  minor versions.
- **Not memory-safe by proof.** If your problem needs the borrow
  checker's guarantee, Rust is the right choice, and nothing on this page
  changes that.
- **Not Zig's toolchain.** One Zig download compiles C and Zig for most
  targets, runs your build script, and has years of production users
  behind it. Nox needs a C compiler as soon as a program uses C or is
  for anything but x86-64 Linux and WebAssembly. It fetches the packages
  a project names, by address and hash, but has no registry and no build
  scripts yet.
- **Not a big ecosystem.** The standard library is young. Every C
  library is available through its header, which helps.

If that trade sounds right, take the [tour](learn/tour.md), or try it in
the [playground](play.md) without installing anything.
