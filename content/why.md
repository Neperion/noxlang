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
special case, Nox looks for the rule underneath.

It doesn't prove memory safety, and it has no ecosystem yet.
[The end of this page](#what-nox-is-not) says what else it isn't. The
sections before it are what we'd miss most in another language, kept
short, with links to the posts that argue each at length.

## One arrow for a value that may not be there

Rust has `if let`, `let else`, `while let` and `match` arms. Zig has a
capture for each construct, `|x|`, `|*x|`, `catch |e|`. Nox has one
operator, `=>`. It binds an optional, a union's variant, a result or an
array element, and it is itself a `bool`, so it goes wherever a
condition goes:

```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    args := ["serve"&, "8080"&];
    port: u16 = 80;                            // the default
    if args[1] => text: and !(u16.parse(text).ok => port) {
        println(f"not a port: {text}");
    }
    println(f"port {port}, then {args[2] orelse "nothing"&}");
};
```

```output
port 8080, then nothing
```

There is an argument, it parses, and the value goes straight into
`port`. The same expressions take `orelse` for the other direction.
[One colon, and an arrow that points the right way](blog/design-notes/one-colon.md)
has the whole rule.

## Errors that carry their reason

A Zig error is a name, and can't say which key was missing. A Rust error
holds anything, and asks for a `From` to convert each kind into the
next. In Nox an error is a union you declare, its variants hold what
went wrong, and `try` wraps one into another by itself:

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
    println(f"{port("port=80x\n"&)}");
    println(f"{try port("host=noxlang.dev\n"&)}");
    return .ok;
};
```

```text
.err(.std(.parse_int(.invalid_character(2))))
error: .missing("port")
error return trace:
    at example.nox:15:5
    at example.nox:20:16
```

The first says which byte wasn't a digit. The second comes with the
return trace that Nox takes from Zig.

## Cleanup you can call off

`defer` cleans up however a block ends. Zig's `errdefer` does it only
when a function fails, and that goes wrong once something else owns the
value: a later error still runs it, and the value is freed twice. In
Nox, a `defer` can have a label, and `break` cancels it on the line
where ownership moves:

<!-- fragment -->
```nox
add := proc(a: Allocator, names: *mut List(*mut str), name: *str) -> Result(AddError) {
    copy := try a.dupe_str(name);
    @undo defer a.free(copy);
    try names.append(a, copy);
    break @undo;                       // `names` owns the copy now
    try log(names);                    // a failure here leaves it there
    return .ok;
};
```

It works for every way out, a `null` or a loop's `break` included.
[The special cases Zig kept](blog/counterpoint/special-cases.md#errdefer-a-keyword-for-one-kind-of-exit)
shows both versions, with the crash.

## Generics that say what they need

Zig's `clamp` takes three `anytype`s, and a wrong call fails inside the
standard library. A Nox generic names its requirement on top, as a C++
concept does, and any type that has the method meets it:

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
    println(f"{clamp(Version{ 3, 1 }, Version{ 1, 0 }, Version{ 2, 4 })}");
};
```

```output
100
Version{ .major = 2, .minor = 4 }
```

A type without `order` stops the build at your call:

```text
error: 'clamp' can't be used with T = Point: `T.is.comparable()` is false
note: because `Point.has.method("order", proc(Point, Point) -> Order)` is false
```

Any file can add a method to any type, a struct from a C header or `i32`
included, so there is no orphan rule and no wrapper type.
[Sorting, one more language](blog/counterpoint/sorting.md) defends the
idea against the case for Rust's traits.

## Format strings and default arguments

An f-string takes any expression, is checked while compiling, and
allocates nothing. A parameter can have a default, and a default can be
where the call came from. Rust and Zig have no default parameters:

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
};
```

```output
7 Point{ .x = 3, .y = 4 } 2fd
example.nox:14:9: level 1: disk almost full
```

[An f-string that allocates nothing](blog/design-notes/format-strings.md)
and [Yes, Nox has default parameters](blog/counterpoint/default-parameters.md)
explain how, and why.

## Questions the toolchain answers

- **How much stack can this program use?** `nox stack` gives the worst
  case, or names the recursion that has none. The event loop sizes each
  task's stack from the same number.
- **Does this event-loop code block the thread?** The compiler warns,
  following the calls down to the C function that waits.
- **Where can't the compiler help me?** `nox audit` lists every place a
  program turns a check off or does something nothing checks.
- **What put these bytes in my executable?** `nox size` says.

Neither Rust nor Zig ships the first three.
[What Rust and Zig both left on the table](blog/counterpoint/left-on-the-table.md)
shows them at work.

## Small, and safe by default

Nox has 35 keywords. A declaration is `name := value`, whether the value
is a number, a type, a module or a procedure. A struct is its fields, on
one line when they fit, and its methods are attached from outside. An
unused name is a warning, and every procedure that isn't generic is
checked, called or not. The language fits in a [tour](learn/tour.md) you
can read in an afternoon.

`*T` reads and `*mut T` writes, so the careful pointer is the short one.
The `safe` build is optimized and keeps the checks: bounds, overflow,
null, a union's inactive variant.
[The ledger](blog/the-ledger/what-safe-costs.md) measured them at
between nothing and a fifth of the run time. Some mistakes don't wait
for a run, and
[using a list after freeing it](blog/design-notes/undefined.md) in the
same procedure doesn't compile.

## Close to the machine

`import("sqlite3.h")` reads a C header and gives you its functions,
types and constants, and `nox build --lib` makes a library that C can
call. Nox writes and optimizes its own machine code for x86-64, AArch64
and WebAssembly, and goes through C for the rest. The compiler, about
180,000 lines of Nox, builds itself from nothing in about a second and a
half. With no OS at all, a Cortex-M3 program that counts timer
interrupts and prints the result takes
[716 bytes of flash](blog/bare-metal/five-hundred-ticks.md).

## What Nox is not

- **Not finished.** The compiler builds itself, and the examples of the
  tour, the book and the blogs are tested, but the language and the
  library still change, with no promise that today's code keeps working.
- **Not memory-safe by proof.** If your problem needs the borrow
  checker's guarantee, Rust is the right choice, and nothing on this page
  changes that.
- **Not Zig's toolchain.** One Zig download compiles C and Zig for most
  targets, runs your build script, and has years of production users
  behind it. Nox needs a C compiler as soon as a program uses C, or
  is for anything but Linux, x86-64 Windows, macOS on Apple silicon and
  WebAssembly. It fetches the packages a project names, by address and
  hash, but has no registry. A project's programs, and the files made
  before a build, are a list that Nox reads, not a script it runs.
- **Not a big ecosystem.** The standard library is young. Every C
  library is available through its header, which helps.

If that trade sounds right, take the [tour](tour/index.md), or try it in
the [playground](play.md) without installing anything.
