---
date: 2026-12-27
summary: Bun's team moved half a million lines from Zig to Rust, and published the list of memory bugs that made them do it. We rebuilt the kinds of bug on it in Nox, to see which ones the compiler stops. Fewer than we'd like.
reply: Rewriting Bun in Rust | Jarred Sumner | 2026 | https://bun.com/blog/bun-in-rust
reply: My Thoughts on the Bun Rust Rewrite | Andrew Kelley | 2026 | https://andrewkelley.me/post/my-thoughts-bun-rust-rewrite.html
---
# Bun left Zig for Rust. Would it have left Nox?

In May, the team behind Bun, a JavaScript runtime, ported it from Zig to
Rust: about 535,000 lines, in eleven days, with Claude writing the code.
In July Jarred Sumner wrote down why. Zig had made Bun possible, he says, and he
doesn't blame it for what came next. But Bun mixes values that
JavaScript's garbage collector owns with memory it frees by hand, and
the second part kept going wrong. The post lists the fixes of
one release: writes and reads after a free, a double free, buffers that
leak when something fails half way.

Andrew Kelley, who makes Zig, answered the next day. The post offers a
choice between a style guide and a language feature, he says, and that
hides the way bugs are really removed, which is to spend engineering
time on it. His example is TigerBeetle, which is written in Zig and did
the work.

Before we go on: Bun belongs to Anthropic, which makes Claude, and the
posts on this site are written with Claude. Weigh what follows
accordingly.

We think both are right about their own half. We also have a language in
Zig's family with the same answer to "who frees this?", which is "you
do". So the fair question for us isn't which of them won. It is what
Nox would have done with that list. We wrote each kind of bug down in
Nox, as small as it gets, and compiled it.

## Freed twice

One bug on the list is a double free in the CSS parser. In its simplest
form, one variable dropped twice, it doesn't compile:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    selectors: List(u32) = .{ };
    try selectors mut&.append(a, 7);
    selectors mut&.drop(a);
    selectors mut&.drop(a);
    return .ok;
};
```

```text
error: 'selectors' is used after it was made undefined
```

Few double frees look like that. The usual one has two owners: a rule is
copied, both copies hold the same list, and each is dropped by code that
is right on its own. In Nox that compiles. Assignment copies the bytes,
and the compiler doesn't count owners:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

Rule := struct { selectors: List(u32) };

Rule.drop := proc(this: *mut Self, a: Allocator) {
    this*.selectors mut&.drop(a);
    this* = undefined;
};

main := proc() -> Result(Error) {
    gpa := std.heap.DebugAllocator.new(std.heap.allocator);
    a := gpa mut&.allocator();
    rule := Rule{ .selectors = .{ } };
    try rule.selectors mut&.append(a, 7);
    prefixed := rule;                       // two owners of one list
    rule mut&.drop(a);
    prefixed mut&.drop(a);
    return .ok;
};
```

```text
DebugAllocator: free of memory already freed
```

You find out when it runs, from the debugging allocator, with the place
that freed it first. In Rust `let prefixed = rule;` moves the list, and
using `rule` afterwards is an error before anything runs.

## Freed while you were looking

Several entries on Bun's list are one story told again. Native code holds a pointer into a buffer. It calls something
that turns out to run JavaScript, a `valueOf` or an error handler. The
JavaScript closes the stream or detaches the buffer. The native code
goes on with its pointer.

Nox stops one version of this. When the callback is a closure, the
compiler sees what it changes:

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

Session := struct { sent: u32 };

// Counts what session `id` sent, once `on_write` has run.
write := proc(sessions: *mut HashMap(u32, Session), id: u32, on_write: proc()) {
    s := sessions.get_ptr(id)? orelse return;
    on_write();                             // may open more sessions
    s*.sent += 1;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    sessions: HashMap(u32, Session) = .{ };
    try sessions mut&.put(a, 1, .{ .sent = 0 });
    write(sessions mut&, 1, proc() {
        for id: u32 in 2..100 { _ = sessions mut&.put(a, id, .{ .sent = 0 }) }
    });
    return .ok;
};
```

```text
error: 'sessions' is changed by a closure given in this call, so it can't also be passed by pointer to the same call
```

That is close to Bun's HTTP/2 bug, where a callback grew a hash map and
the pointers into it went stale. Close isn't the same, though. In a
JavaScript runtime the callback goes through an engine written in C++
and comes back through a table of procedures, and there the compiler
sees nothing. Here is the same mistake with the buffer passed along, as
an engine would:

```nox
std := import("std.nox");
using std.prelude;

// A buffer that a script owns, and may let go of whenever it runs.
Buffer := struct { bytes: List(u8), a: Allocator };

send := proc(buffer: *mut Buffer, run_script: *proc(b: *mut Buffer)) -> usize {
    bytes := buffer*.bytes.elems;
    run_script*(buffer);                    // the script may drop the buffer
    sum: usize = 0;
    for b: in bytes { sum += b* }
    return sum;
};

detach := proc(b: *mut Buffer) { b*.bytes mut&.drop(b*.a) };

main := proc() -> Result(Error) {
    gpa := std.heap.DebugAllocator.new(std.heap.allocator);
    a := gpa mut&.allocator();
    buffer := Buffer{ .bytes = .{ }, .a = a };
    for i: u8 in 1..=4 { try buffer.bytes mut&.append(a, i) }
    println(send(buffer mut&, detach&));
    return .ok;
};
```

```output
680
```

It compiles and runs, and 1 + 2 + 3 + 4 comes to 680. That is four times
170, or `0xAA`, the byte that the debugging allocator writes over freed
memory. So the answer is plainly wrong instead of quietly right, and a
test that looks at it fails. With the allocator's `guard_pages` on, the
read itself crashes. In a `fast` build with an ordinary allocator, it's
whatever was left there.

Rust refuses this one when the buffer and the borrow are both Rust's.
At the border with C++ they aren't. By the post's count about 4% of
Bun's Rust is inside `unsafe`, mostly there, and there the compiler
steps back as ours does.

## Forgotten on the way out

Then the leaks: `scrypt` kept its password buffer when a later
allocation failed, a TLS setup kept its passphrase when it returned an
error. A resource is taken, a later step fails, and the early return
forgets.

This is what `defer` is for, and what it can't make you do. Nox compiles
a procedure that forgets, as Zig does. What finds it is a test that
takes the failing path, because the testing allocator fails any test
that leaves memory behind:

<!-- fragment -->
```nox
// Returns a copy of the password, or an error that leaks it.
derive := proc(a: Allocator, password: *str) -> Result(KeyError, *mut []u8) {
    key := try a.dupe(password);
    if password.len < 8 { return .too_short }
    return key;
};
```

```text
test test_derive ... FAIL (allocations not freed: 1)
```

The repair is a line after the `dupe`, `@undo defer a.free(key);`, and a
`break @undo;` before the `return key;`. If no test passes a short
password, nobody hears about it. In Rust the buffer frees itself on
every path, and there is nothing to forget. For memory that C allocated,
which was another entry on the list, neither language helps until
someone wraps the pair of calls.

## Off the end, in production

One detail deserves more attention than it got. On macOS and Linux, Bun
shipped Zig's `ReleaseFast`, which has no bounds checks. When the port
to Rust carried an off-by-one along, Rust panicked where the Zig build
would have written past the end of an array. As the post notes, Zig's
`ReleaseSafe` would have stopped too. They used it on Windows only.

That isn't Zig against Rust. It is a default. Rust keeps bounds checks
in the build everyone ships, and you give them up one line at a time.
Zig asks you to choose a release mode, and "fast" is a tempting word.
Nox has the same four modes under the same names, and so the same trap.
Our answer is to make the safe one cheap enough that the other has no
argument. [Today the checks cost](../the-ledger/what-safe-costs.md)
between nothing and a fifth of the run time. For a program that reads
input from strangers, ship `safe`.

## The score

| On Bun's list | Nox, compiling | Nox, running a checked build |
|---|---|---|
| Dropped twice, one variable | error | |
| Dropped twice, two owners | nothing | `DebugAllocator` stops it |
| Freed by a closure in the call | error | |
| Freed by a callback through a pointer | nothing | reads `0xAA`; a crash with guard pages |
| Leaked on an error path | nothing | a test fails, if one goes there |
| Out of bounds | nothing | a panic, in `safe` too |
| A race with the collector's thread | nothing | nothing |

Had Bun been written in Nox, it would have had most of these bugs. It
would have met more of them in tests, and a few in the editor. So yes,
it might well have left Nox too, and we couldn't have called it a
mistake. For a program that calls into a garbage collector on every
other line, with a script able to run at any moment, Rust is what we'd
recommend.

## Where that leaves us

Sumner says the smart pointers his team built in Zig came out clumsier
than Rust's, "with none of the guarantees". We believe him. A guarantee
isn't a library. If ownership is the hard part of your program, use the
language that has it built in.

Kelley is right that languages don't remove bugs by themselves, and
that TigerBeetle shows what care can do. But TigerBeetle also allocates
everything at start-up and never frees it, which is a design that has
no such list to begin with. Where a program can be shaped like that, or
give its memory to arenas that end all at once, most of this table is
empty. That is the kind of program Nox is for, along with firmware,
tools, games and compilers. Our own is one of them.

What we'd take from the episode is the list itself. It is a plain record
of how a skilled team gets manual memory wrong, sorted by kind. The
first "error" in our table comes from a check we added this week. We'd
like to add another.

---

**Sources**

- Jarred Sumner, [Rewriting Bun in Rust](https://bun.com/blog/bun-in-rust), 2026.
- Andrew Kelley, [My Thoughts on the Bun Rust Rewrite](https://andrewkelley.me/post/my-thoughts-bun-rust-rewrite.html), 2026.
- Nox: [the safety catalogue](../../reference/safety.md) (C2, C5, C15, U2 to U4), [Use after free, caught by "used before assigned"](../design-notes/undefined.md).
