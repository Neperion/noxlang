---
date: 2026-12-13
summary: `anytype`, captures, `const` and `var`, `errdefer`, the `@` namespace and a struct that doubles as a namespace, held against Zig's own zen, with the rule Nox uses for each.
reply: Zig's Lovely Syntax | Alex Kladov | 2025 | https://matklad.github.io/2025/08/09/zigs-lovely-syntax.html
reply: The Zen of Zig | Andrew Kelley | 2017 | https://ziglang.org/documentation/master/#Zen
---
# The special cases Zig kept

Alex Kladov has written a great deal of Zig, and his post about its
syntax is a fond one. He likes that types read left to right and a dereference comes
last, that `and` and `or` are keywords because they decide control flow,
that a block has no value and `return` is always written out, that
comments are line comments only, and that a struct literal,
`.{ .x = 1 }`, greps like the assignment it resembles. He has two
complaints: `const` is a long word for the most common declaration, and
`while (i < 10) : (i += 1)` makes control jump around the source.

Nox agrees with almost all of it. It has prefix types and a postfix
dereference (`p*`), `and` and `or`, explicit `return`, line comments
only, and `.{ }` literals. We part ways over what surrounds them.

The zen of Zig is twelve lines that `zig zen` prints. Three of them are
the measure for this post: communicate intent precisely, have an
idiomatic way to do a thing, and reduce the amount one must remember.
Zig keeps to them better than most languages do. It also keeps a special
case in many places where a general rule would serve, and every special
case is one more thing to remember. Below, each one is set next to the
rule Nox uses instead. At the end there is a tour of the calls Andrew
Kelley made that his users argued with most, including the many where we
think he was right.

## Syntax is an argument on its own

Most of what a reader meets is not semantics. It's the same dozen
spellings, thousands of times:

| | Zig | Nox |
|---|---|---|
| a constant | `const limit = 100;` | `limit := 100;` |
| a variable | `var count: u32 = 0;` | `count: u32 = 0;` |
| a procedure | `fn twice(n: i32) i32 {` | `twice := proc(n: i32) -> i32 {` |
| one that can fail | `fn run() !void {` | `run := proc() -> Result(Error) {` |
| a string | `[]const u8` | `*str` |
| printing | `std.debug.print("{d} {s}\n", .{ n, name });` | `println(f"{n} {name}");` |
| a struct value | `Point{ .x = 3, .y = 4 }` | `Point{ 3, 4 }` |
| a condition | `if (n > 0) {` | `if n > 0 {` |
| unwrap, dereference | `x.?`, `p.*` | `x?`, `p*` |
| a checked cast | `const b: u8 = @intCast(n);` | `b := u8.from(n);` |
| a loop with an index | `for (names, 0..) \|name, i\| {` | `for name: in names, i: in 0.. {` |

Zig wins two rows: `!void` is shorter than `Result(Error)`, and its
return type needs no arrow. Kladov explains the arrow: Zig has no
function literals, so a return type is never left out, and there is
nothing for an arrow to separate. The rest
go the other way, and the gap is widest where it's used most: every
`print` takes a tuple and a letter per value, as `printf` does, and
every string is spelled `[]const u8`.

Zig's style guide adds three naming cases: TitleCase for types,
camelCase for functions, snake_case for everything else. A procedure
in Nox is a value like any other, so Nox code uses two, TitleCase for
types and snake_case for the rest.

## Three ways to be generic, and the one Nox has

Zig writes generic code in three ways, and each one costs something.

**Name the type at every call.** Zig never infers a generic parameter.
Kladov counts that as a plus: `ArrayList(u32)` is an ordinary call, and
the list's methods don't repeat the type. That holds for containers. For
a function it's a tax paid at every call: `std.mem.eql(u8, a, b)`, and
for the smallest number and the first name in alphabetical order,

```zig
fn lessByText(_: void, a: []const u8, b: []const u8) bool {
    return std.mem.order(u8, a, b) == .lt;
}

const t = std.sort.min(i32, &temps, {}, std.sort.asc(i32));
const n = std.sort.min([]const u8, &names, {}, lessByText);
```

which names `i32` twice, passes an empty context, and needs a named
function for strings, since there is no literal to write inline.

**Take `anytype`.** The type is inferred, and the signature says nothing
about it. `std.math.clamp` takes three `anytype` parameters, and what it
accepts is decided by a `switch` in its body, so a wrong call fails
there, in the library. The standard library uses `anytype` hundreds of
times. The zen asks for intent communicated precisely, and `anytype` is
the one type that communicates none.

**Erase the type.** A pointer and a table of functions, as Zig's
`Allocator` is and, since 0.15, `std.Io.Writer`. The release notes give
the reason for the Writer: the generic version forced `anytype` through
all the code that held a stream. Erasure is the right tool for a choice
made at run time. Nox's `Allocator` and `Writer` are built the same way
([Interfaces are structs](../design-notes/interfaces.md)). But in Zig it
was also the way out of `anytype`.

Nox has one form. A `with` block names the type parameter once, says
what it needs, and everything inside is generic over it, procedures and
methods alike:

```nox
std := import("std.nox");
using std.prelude;

with T: type {
    require(T.is.comparable(), "needs `order` between items");

    // The smallest item, or null for an empty slice.
    (*[]T).smallest := proc(items: *[]T) -> ?T {
        if items.len == 0 { return null }
        best := items[0]*;
        for x: in items[1..] {
            if x*.order(best) == .less { best = x* }
        }
        return best;
    };
}

main := proc() {
    temps: [3]i32 = [12, -3, 7];
    names := ["Grace"&, "Ada"&, "Linus"&];
    println(f"{temps&[..].smallest()} {names&[..].smallest()}");
    none: [0]f64 = [];
    println(f"{none&[..].smallest()}");
};
```

```output
-3 Ada
null
```

The requirement sits on top, where a reader looks first. It's an
ordinary `bool` computed while compiling, so it can ask about anything:
a method, a field, a size. The type comes from the arguments. And
because the block attaches `smallest` to every slice whose items can be
ordered, the call reads `temps&[..].smallest()`, the way every slice in
the standard library has `eq` and `index_of`.

What `require` doesn't do is check the body against the requirement. If
`smallest` used something the guard didn't ask for, you'd learn it when
a type that passes the guard failed inside. Rust's traits check that.
Nox doesn't, and neither does Zig.

## One colon, one arrow

Kladov likes that Zig names the sequence first and the item after it,
`for (items) |item|`. So do we: Nox writes `for item: in items` and
`while lines mut&.next()? => line:`, the value first, then where it goes. The
difference is what does the binding. In Zig it's a capture, and each
construct places it its own way: after the condition of `if` and
`while`, after the sequences of `for`, in switch prongs, after `catch`
and `else`, with a `*` inside the pipes for a pointer, and several names
at once only in `for`. A `while` also takes a continue expression after
a colon, the form Kladov names as the one he dislikes.

Nox has two rules. A colon after a name declares it, wherever the name
appears: `n := 5`, `for i: in 0..n`, `=> v:`, parameters, fields, and
destructuring, where new and existing names mix,
`(quotient:, rest) = divmod(17, 5)`. And one operator, `=>`, binds
whatever may be missing: an optional, a union's variant, a result, an
array element. It returns a `bool`, so it composes with `and` and `!`
like any other. Here is a default port that a command line may
override:

```nox
std := import("std.nox");
using std.prelude;

main := proc() {
    args := ["serve"&, "90x"&];
    port: u16 = 8080;                          // the default
    if args[1] => text: and !(u16.parse(text).ok => port) {
        println(f"not a port: {text}");
    }
    println(f"port {port}");
};
```

```output
not a port: 90x
port 8080
```

One line asks three questions: is there an argument, does it parse,
and if it does, the value goes straight into `port`. There is no colon
after `port` because it already exists. The Zig version is idiomatic
and perfectly clear, and it needs a capture, an `else` capture and a
discard to say the same:

```zig
var port: u16 = 8080; // the default
if (args.len > 1) {
    if (std.fmt.parseInt(u16, args[1], 10)) |p| {
        port = p;
    } else |_| {
        std.debug.print("not a port: {s}\n", .{args[1]});
    }
}
```

[One colon, and an arrow that points the right way](../design-notes/one-colon.md)
has both rules in full, with `orelse`, which works on the same four
kinds of expression.

## `const`, `var`, `fn` and `pub`

Kladov's complaint is that `const` has two syllables. Ours is that it's
a word. Zig declares a local with `const` or `var`, a function with
`fn`, a type as a `const` that holds a `struct`, and anything visible
from outside with `pub` on top. Since 0.12, a `var` that is never
written is a compile error. The compiler knows which keyword is right,
and asks you to type it anyway. Comment out one line while debugging:

```zig
var total: u32 = 0;
for (items) |item| {
    // total += item;
}
```

and two other lines need editing before the program builds again:

```text
never.zig:6:18: error: unused capture
    for (items) |item| {
                 ^~~~
never.zig:4:9: error: local variable is never mutated
    var total: u32 = 0;
        ^~~~~
never.zig:4:9: note: consider using 'const'
```

The same code in Nox builds and prints 0. A name with a colon is new,
and what it names is whatever its value is: a number, a type, a module,
a procedure. Top-level names are constants and locals are variables, so
there is nothing to choose and nothing to flip when the code changes.
Odin made the same choice. Go comes close with `:=`, and keeps `var`,
`func` and `type` beside it.

`fn` is the deeper special case. A Zig function exists only as a
declaration: there is no function literal, so a comparison passed to a sort
is a function declared somewhere else, or one wrapped in a struct for
the occasion. A proposal to make function definitions expressions
([#1717](https://github.com/ziglang/zig/issues/1717)) was accepted, then
rejected. Andrew Kelley's reasons were that functions get symbol names
in the output anyway, and that a little friction against anonymous
functions is welcome. We think that friction falls on the wrong code:
every comparator and callback pays it.

In Nox, `twice := proc(n: i32) -> i32 { ... };` declares a procedure the
way `limit := 100;` declares a number, and the same literal goes inline
where a value is wanted, as the comparison handed to `sort_by` in
[the post on sorting](sorting.md).
A literal can use the locals around it while the enclosing procedure
runs, and can't be stored past it. That's the half of closures that
needs no lifetimes, as [the feature budget](feature-budget.md) explains.

And `pub` becomes one list per file, `export { ... }`, which is the one
place to look for what a file offers.

## `errdefer`, a keyword for one kind of exit

`errdefer` frees a value when the function fails later on. That is right
until something else takes the value over. After that, a later error
still runs it:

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

Zig's standard library knows. It has a line for exactly that
situation, `errdefer comptime unreachable;`, used fifteen times. It
makes every error after it a compile error. That fixes the handoff by
forbidding the step that could fail, which is a fair sign the keyword
doesn't fit the job. And `errdefer` runs only when a function returns an
error. Code that fails by returning `null` or `false`, or by breaking
out of a loop, gets nothing from it.

Nox has no `errdefer`. A `defer` can have a label, and `break` with that
label cancels it, on the line where ownership moves:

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

Several defers can share a label, and one `break` cancels them all, so a
setup that acquires two things reads like Zig's run of `errdefer`s, plus
one line that says where it's done. And it works for every way out, including
this procedure, which fails with `null`:

```nox
std := import("std.nox");
using std.prelude;

Pair := struct { names: *mut []*str, ages: *mut []u32 };

// Two buffers that live together, or neither; null when memory runs out.
make_pair := proc(a: Allocator, n: usize) -> ?Pair {
    names := a.alloc(*str, n).ok orelse return null;
    @setup defer a.free(names);
    ages := a.alloc(u32, n).ok orelse return null;
    @setup defer a.free(ages);
    break @setup;                              // the pair owns both now
    return .{ names, ages };
};

main := proc() {
    gpa := std.heap.DebugAllocator.new(std.heap.allocator);
    a := gpa mut&.allocator();
    if make_pair(a, 3)? => p: {
        println(f"{p.names.len} names, {p.ages.len} ages");
        a.free(p.ages);
        a.free(p.names);
    }
};
```

```output
3 names, 3 ages
```

The price is that the success path has to say so: forget the `break` and
the cleanup runs on success, which the first test catches, here as a
double free from the debug allocator. An `errdefer` mistake waits for
the rare error.

## The `@` namespace

Zig has 46 keywords and 128 builtins in a namespace of their own,
marked with `@`. Kladov likes them because each cast gets a name of its
own, and Nox agrees that a cast should have a name. In Nox the name lives
on the type: `u8.from(n)`, `u32.truncate(x)`, `T.size`, `T.fields`,
declared in `lib/builtin.nox`, a file you can read:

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

The difference is largest where Zig is at its most powerful. Here's a
procedure that prints any struct, booleans as yes or no:

```zig
fn dump(value: anytype) void {
    const info = @typeInfo(@TypeOf(value)).@"struct";
    inline for (info.field_names, info.field_types) |name, T| {
        if (T == bool) {
            std.debug.print("{s}={s}\n", .{ name, if (@field(value, name)) "yes" else "no" });
        } else {
            std.debug.print("{s}={any}\n", .{ name, @field(value, name) });
        }
    }
}
```

`anytype`, three builtins, a field quoted as `@"struct"` because
`struct` is a keyword, and an `inline` before the `for`. The same in
Nox:

```nox
std := import("std.nox");
using std.prelude;

Server := struct { port: u16, verbose: bool = false, workers: u8 = 4 };

with T: type {
    require(T.is.struct());
    dump := proc(value: T) {
        for f: in T.fields {
            if f.value_type == bool {
                println(f"{f.name}={"yes"& if f.get(value) else "no"&}");
            } else {
                println(f"{f.name}={f.get(value)}");
            }
        }
    };
}

main := proc() {
    dump(Server{ .port = 8080 });
};
```

```output
port=8080
verbose=no
workers=4
```

A `for` over `T.fields` is unrolled because it has to be: each field
has its own type. So there's no `inline` to remember, and no `comptime`
keyword to place: code runs while compiling when its result is needed
then.

## A struct that is also a namespace

In Zig, a struct is everything: its fields, its methods, its constants,
its nested types. A namespace is a struct without fields, and a file is
a struct too. Kladov sees a benefit in that: there are no mixins,
traits or extension functions, so `x.foo()` is always a plain method
declared on the type of `x`. The cost is that a type is closed. Nobody
else can give it a method, so a generic that wants `order` can't get it
from a type you didn't write.

Zig used to have an escape, `usingnamespace`, which pulled a mixin's
declarations into a struct. It was removed in 0.15
([#20663](https://github.com/ziglang/zig/issues/20663)), and the release
notes suggest a zero-bit field with `@fieldParentPtr` instead. Giving
two structs a hit counter then looks like this:

```zig
fn Hits(comptime T: type) type {
    return struct {
        pub fn hit(m: *@This()) void {
            const owner: *T = @alignCast(@fieldParentPtr("counter", m));
            owner.hits += 1;
        }
    };
}

const Page = struct {
    url: []const u8,
    hits: u32 = 0,
    counter: Hits(Page) = .{},
};
```

and every struct that wants it carries a `counter` field, called as
`page.counter.hit()`. In Nox, a struct is its fields. Methods are
attached from outside, a namespace is a `namespace { }`, and a guarded
`with` block attaches a method to every type that meets the guard:

```nox
std := import("std.nox");
using std.prelude;

// Every struct with a `hits` field gets `hit`.
with T: type {
    require(T.is.struct() and T.has.field("hits"));
    T.hit := proc(this: *mut T) { this*.hits += 1 };
}

Page := struct { url: *str, hits: u32 = 0 };
Button := struct { label: *str, hits: u32 = 0 };

main := proc() {
    p := Page{ .url = "/"& };
    b := Button{ .label = "OK"& };
    p mut&.hit();
    p mut&.hit();
    b mut&.hit();
    println(f"{p.hits} {b.hits}");
};
```

```output
2 1
```

The cost is the one Kladov's rule avoids: `x.hit()` may be declared far
from `x`'s type. Nox limits it in two ways. Two declarations of the
same method are an error, so there is never a question of which one
runs. And a method added to a builtin type such as `u8` exists only in
the file that adds it, and in the files that import it from there.

## `*T` writes

A Zig pointer writes unless you say otherwise: `*T` writes, `*const T`
reads, and every string is a `[]const u8`. The careful choice is the one
you have to type. And `&x` at a call doesn't say which one the callee
gets.

Nox turns it around, as Rust's references do: `*T` reads, `*mut T`
writes, a string is a `*str`, and the call shows what it hands over,
`x&` or `x mut&`. When a procedure changes something of yours, you can
see it at the call, without opening the procedure.

## The calls Zig's users argued with

Every language has decisions its users push back on. These are Zig's
best-known ones, with where Nox landed. Nox agrees more often than this
post may suggest.

| Decision | Zig | Nox |
|---|---|---|
| Unused locals and parameters are errors ([#335](https://github.com/ziglang/zig/issues/335)) | `_ = x;` to build | unused locals warn, parameters say nothing |
| A `var` never written is an error | since 0.12 | no `var` to flip |
| Shadowing | an error, for locals and declarations | allowed; in the same block, a warning if the first value was never read |
| Tabs | an error until 0.10; allowed in code since, and an error in comments again since 0.14 | allowed |
| Only code the build reaches is analysed | a wrong function builds until it's called | every procedure that isn't generic is checked |
| Function literals ([#1717](https://github.com/ziglang/zig/issues/1717)) | accepted, then rejected | `proc` literals, which can't outlive their frame |
| Errors that carry a value ([#2647](https://github.com/ziglang/zig/issues/2647)) | not accepted: a `Diagnostics` parameter | a variant holds it |
| Default arguments | none: a struct of options, `.{}` | defaults, including the caller's location |
| `usingnamespace` ([#20663](https://github.com/ziglang/zig/issues/20663)) | removed in 0.15 | `using`, local to a block or file, never re-exported |
| `async` and `await` | removed, rebuilt on an `Io` parameter | **agrees**: code that waits takes a `Stream` |
| Operator overloading | none | **agrees**: `a + b` never calls a procedure |
| Private fields ([#9909](https://github.com/ziglang/zig/issues/9909)) | none | **agrees**: a file's export list is the boundary |
| Block comments | none | **agrees**: line comments only |
| Macros, destructors, exceptions | none | **agrees**: none |
| Allocators passed by hand | yes | **agrees**: an allocator in every signature that allocates |
| Interfaces and traits | none | **agrees** on the keyword: a struct of procedures, and guards |

The pattern, as we read it: Andrew Kelley is usually right about what a
language should leave out. Where we differ is the strictness aimed at
drafts. Errors for unused names, never-written `var`s and tabs in
comments catch nothing a reader would see in finished code, and they
arrive while the author is thinking about something else. Nox keeps the
useful ones as [warnings](warnings.md), and saves errors for code that
is wrong.

## Where Zig is still ahead

- **The toolchain.** One download compiles C and C++ for most targets,
  cross-compiles out of the box, and has a build system and packages.
  Nox needs a C compiler on your machine for C headers and for most
  other systems, and its packages are a list of addresses, with no build
  scripts.
- **Shorter where it counts.** `!void` infers a function's error set, so
  "this can fail" costs one character. Nox asks you to name the
  error type.
- **Years of real use.** Ghostty and TigerBeetle are written in Zig, and
  Bun was for its first years. Every rule in this post has been tested
  against far less Nox code than that.

The zen ends with serving the users, and Zig serves them well. Our
disagreement is narrower than this post's length suggests: we think a
reader is better served by a few rules that apply everywhere than by a
form for each place, and that's the trade every section here makes.

---

**Sources**

- Alex Kladov, [Zig's Lovely Syntax](https://matklad.github.io/2025/08/09/zigs-lovely-syntax.html), 2025.
- [The Zen of Zig](https://ziglang.org/documentation/master/#Zen); `zig zen` (0.17.1).
- [Zig 0.15.1 release notes](https://ziglang.org/download/0.15.1/release-notes.html): `usingnamespace` removed, the mixin alternative, `std.Io.Writer`.
- Zig issues [#335](https://github.com/ziglang/zig/issues/335), [#1717](https://github.com/ziglang/zig/issues/1717) (and [its fate on Ziggit](https://ziggit.dev/t/whatever-happened-to-functions-as-expressions/7702)), [#2647](https://github.com/ziglang/zig/issues/2647), [#9909](https://github.com/ziglang/zig/issues/9909), [#20663](https://github.com/ziglang/zig/issues/20663).
- Every Zig snippet was run with Zig 0.17.1, every Nox one by the site's checker.
