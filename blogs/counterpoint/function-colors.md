---
date: 2026-12-12
summary: `Stream` against `async fn`, the price of fibers, and the "purple" functions Nox still has.
reply: In Defense of Async: Function Colors Are Rusty | Jimmy Hartzell | 2022 | https://www.thecodedmessage.com/posts/async-colors/
was: docs/blog/async/function-colors.md
---
# Nox has a function color. It's a parameter.

Nox's answer to asynchronous code is copied from Zig 0.16's `Io`
interface, with a thread pool and an event loop behind it.
Hartzell's post is the best defence we know of the design Nox *didn't*
pick, so it's the right one to argue with.

## His argument, short version

Bob Nystrom's 2015 post described "red" and "blue" functions: red ones
can only be called from red ones, and calling them is more awkward.
Rust's `async fn` are red. Hartzell's reply is that this isn't a flaw
specific to async: Rust colours *everything*. A parameter can be
`Widget`, `&Widget`, `&mut Widget`, `Option<Widget>`, `Box<dyn Widget>`;
each changes how callers call. A fallible function returns `Result`, and
callers must handle or propagate it, exactly as they must `.await` or
propagate a future. Colours are types, and types are how Rust buys safety
and speed.

Async functions also *are* different: a normal call builds a stack frame,
an async call builds a state object that can sit on the heap next to
thousands of others. The alternative, green threads, gives every task a
stack of its own, which is hard to size and expensive to grow; he
compares that trade to garbage collection, and a systems language
shouldn't make it for you.

Then the sharpest part. The real danger isn't red versus blue: it's
calling *blocking* code from async code, which can stall a scheduler
thread and fail in ways that are far from the cause. He calls these
"purple" functions and wants the compiler to know about them: more
colours, not fewer.

## Where we agree completely

**Waiting should show in the signature.** Nox's whole library is built
on "if it allocates, it takes an `Allocator`". The same reasoning says:
if it waits, it should say so. Hartzell's Result analogy is exactly
right, and Nox already has the Result half (`try` is Rust's `?`).

**Purple is the real problem.** Of everything in his post, this is what
held up best: the bug that bites isn't forgetting an `.await`, it's a
blocking call hiding three layers down inside a task.

## Where Nox went another way

In Nox, a procedure that waits takes a `Stream`:

```nox
std := import("std.nox");
using std.prelude;
Stream := std.Stream;

// "Downloads" something: waits, then answers.
fetch := proc(s: Stream, ms: u64) -> u64 {
    _ = s.sleep(ms * 1_000_000);
    return ms;
};

// Two downloads that may overlap.
both := proc(s: Stream) -> u64 {
    a := s.async(fetch, (s, u64.from(20)));
    b := s.async(fetch, (s, u64.from(20)));
    return a mut&.await(s) + b mut&.await(s);
};

main := proc() {
    println(both(Stream.blocking()));          // one at a time, in this thread

    pool := std.stream.Threaded.new(std.heap.allocator);
    defer pool mut&.drop();
    println(both(pool mut&.stream()));         // on a thread pool

    loop := std.stream.Evented.new(std.heap.allocator);
    defer loop mut&.drop();
    println(both(loop mut&.stream()));         // on fibers, in this thread
};
```

```output
40
40
40
```

Is `s: Stream` a colour? Yes. People say it every time this design comes
up, and they're right: a procedure that takes a stream can only be
called by code that has one. It spreads up the call chain exactly the
way `async` does, and exactly the way `a: Allocator` does. Hartzell
would say that's the point, and we'd agree.

But look at what *doesn't* happen:

- **No second calling convention.** `fetch` is an ordinary procedure,
  compiled once. Calling it from `main` needs a stream, which anyone can
  make: `Stream.blocking()` is two words on the stack. There's no
  `block_on`, no runtime to start, no "can't call red from blue".
  Nystrom's rule 3 is gone; rule 1 (every function has a colour) remains,
  as a parameter.
- **No two libraries.** The standard library's files, processes and
  sockets are written once, against `Stream`. The blocking version and
  the concurrent version are the same code; whoever creates the stream
  picks.
- **Procedure parameters don't split.** A `proc(Stream, T) -> R` passed to
  a generic algorithm is just a procedure. There's no async closure type,
  no `Pin`, no `Send` bound on the future.

So Nox agrees with him on the *information* (waiting is in the type) and
disagrees on the *mechanism* (a different kind of function).

## The price he warned about

He was right about the cost, and Nox pays it. `Evented` runs each task on
a fiber: a stack of its own, mapped when the task starts or taken over
from a task that finished.
That's the green-thread trade:

- **Memory.** Untouched pages of a stack cost nothing, but the address
  space is reserved: 256 KiB a task by default, so ten thousand
  connections reserve 2.5 GiB. When the compiler can count a task's
  deepest call chain (no recursion, no calls through pointers), the stack
  is that plus 64 KiB for the C library, which is often much less. A Rust
  future for the same task is often a few hundred bytes.
- **Sizing.** A fixed stack can overflow. Every fiber's stack has a
  guard page below it, so an overflow is a crash reported as "stack
  overflow" rather than a write over someone else's memory, and where
  `nox stack` can count a task's worst case, the stack is sized from it
  rather than guessed.
- **Switching** costs saving and restoring the registers, more than
  polling a state machine.

What Nox gets back: a task can call *anything*, recursion included, with
no boxing of recursive futures, and the whole library is reused as is.
For a language whose priority is one person holding all of it in their
head, that was the right trade. For a language whose priority is ten
million connections, Hartzell's is.

An interface like this keeps both doors open: the code above doesn't
know whether a task runs on a fiber with its own stack or as a frame the
compiler builds. Nox's `Evented` uses fibers today; a stackless
implementation would be a compiler feature behind the same vtable, not a
change to anyone's code.

## Purple, in Nox

Hartzell's purple functions are the part we most wanted to check, because
`Stream` claims to fix them: if *everything* that waits goes through the
stream, then on `Evented` a file read parks the fiber instead of blocking
the thread, and there's nothing purple left.

That's true for everything in the standard library that takes a stream:
sleeping, sockets, accepting, pipes, waiting for another task. It is not
true for:

- **`std.thread.Mutex`**: locking it waits in the OS, not in the stream.
  Inside an `Evented` task, a contended mutex stops every fiber on that
  thread, and if the holder is another fiber of the same loop, parked
  while it waits for something else, that's a deadlock. Purple.
- **C calls.** An `extern read: proc(...)` doesn't know about streams.
  Purple, and invisible.
- **Regular files** on `Evented`'s `poll`, `kqueue` and IOCP backends:
  the OS reports them always ready, so the read happens in place and
  blocks the loop while the disk works. The io_uring backend (Linux 5.11
  and later) hands those reads to the kernel too, so there they're green.
- **Computation.** A task that never waits never gives the others a turn.
  Hartzell's post has this too.
- **`print`**, which deliberately takes no stream.

Hartzell wants an effect system for this. Nox has something cheaper: a
procedure that takes a `Stream` is code that is supposed to wait through
it, and the compiler can see what it calls. So it checks: inside a
procedure with a `Stream` parameter, the compiler warns
about a call that blocks the thread in C, even several calls down, a lock
held across a wait through the stream, and `Stream.blocking()`:

<!-- fragment -->
```nox
nap := proc() {
    _ = unistd.sleep(1);
};

handle := proc(s: std.Stream) {
    nap();
    // ...
};
```

```text
warning: 'nap' blocks the thread in 'handle', which takes a Stream (nap -> sleep)
        nap();
           ^
note: with `Evented`, every task of the loop waits meanwhile: wait through 's' instead (`s.sleep(ns)`, `std.fs`, `std.net`, `std.process`, futures), or from a thread of its own
```

Writing it found a real deadlock in the standard library (`std.process.run`
joined OS threads from inside an `Evented` task). It doesn't follow calls
through pointers, and computation and `print` stay purple. So the honest
summary is: Nox turns purple from "everywhere a library didn't think
about it" into "a short list, mostly checked", which is better than
Rust's situation and still short of his ideal.

## The postscript: monads

He ends by wishing Rust could abstract over control-flow styles (`?`,
`.await`), so that `map` and `filter` could take closures that fail or
wait. Nox doesn't have monads and won't. But both of his examples come
out simpler than he'd expect: failing is a `Result` return and waiting
is a `Stream` parameter, and both are ordinary values, so a generic
algorithm that takes `proc(T) -> Result(E, U)` or `proc(Stream, T) -> U`
needs nothing special at all. And a procedure literal can use the
locals of the procedure it's written in, as long as it doesn't outlive
the call, so the stream doesn't even have to be threaded through the
algorithm: `each(urls, proc(u:) -> { _ = fetch(s, u) })` reaches `s`
where it already is. That's the colour again, as a value in scope.

## Scorecard

- Waiting visible in the signature: Rust yes (`async`), Nox yes (`s:
  Stream`).
- One function, callable from anywhere: Rust no, Nox yes.
- One library for blocking and concurrent code: Rust no, Nox yes.
- Memory per task: Rust far ahead.
- Purple detected by the compiler: Rust no; Nox partly, with a warning
  for blocking C calls and locks held across a wait, and a list of what
  it can't see in this post.

We think he'd accept the first three and point at the fourth, and he'd be
right to. The thing we'd want to ask him is whether a colour that is a
*value* (a parameter you can construct anywhere) still counts as the
kind of colour he was defending. We think it's the kind he wanted.

---

**Sources**

- Jimmy Hartzell, [In Defense of Async: Function Colors Are Rusty](https://www.thecodedmessage.com/posts/async-colors/), *The Coded Message*, 2022.
- Bob Nystrom, [What Color is Your Function?](https://journal.stuffwithstuff.com/2015/02/01/what-color-is-your-function/), 2015.
- Nox: [`lib/std/stream.nox`](../../../lib/std/stream.nox) (`Stream`, `Threaded`, `Group`, `select`),
  [`lib/std/stream/evented.nox`](../../../lib/std/stream/evented.nox) (the fiber scheduler), [book, chapter 16](../../book/16-concurrency.md).
