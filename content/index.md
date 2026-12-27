---
summary: Nox is a small, explicit language for the places C goes: kernels, microcontrollers, games, tools, and the libraries other languages call.
---
<section class="hero">
<div class="hero-text">
<h1><img class="on-light" src="brand/nox-wordmark-on-light.svg" alt="Nox" width="222" height="82"><img class="on-dark" src="brand/nox-wordmark-on-dark.svg" alt="Nox" width="222" height="82"></h1>
<p class="tagline">A small, explicit language for the places C goes: kernels, microcontrollers, games, tools, and the libraries other languages call.</p>
<p class="actions"><a class="button" href="tour/index.html">Take the tour</a> <a class="button ghost" href="play.html">Try it online</a> <a class="button ghost" href="install.html">Install</a> <a class="button ghost" href="book/index.html">Read the book</a></p>
</div>
<img class="otus" src="brand/otus-hello.svg" alt="Otus, the Nox owl, waving" width="224" height="224">
</section>
<section class="sample">

```nox
std := import("std.nox");
using std.prelude;

// An ordinary procedure...
is_prime := proc(n: u32) -> bool {
    for d: in 2..n {
        if n % d == 0 { return false }
    }
    return n >= 2;
};

assert(is_prime(97) and !is_prime(91));   // ...run by the compiler too: a wrong answer stops the build

main := proc() {
    for n: u32 in 80..100 {
        if is_prime(n) { println(f"{n} is prime") }
    }
};
```

```output
83 is prime
89 is prime
97 is prime
```

</section>
<section class="features">
<div><h2><a href="book/11-compile-time.html">Compile time is just Nox</a></h2><p>Generics, reflection and type functions are ordinary procedures the compiler runs. No macro language, no template syntax.</p></div>
<div><h2><a href="reference/safety.html">Safety you choose and can see</a></h2><p>Four build modes, from fully checked to fully fast. <code>nox audit</code> lists the operations the compiler can't check.</p></div>
<div><h2><a href="book/09-memory.html">No hidden allocation</a></h2><p>Allocators are values you pass. Format strings print without allocating. The debug allocator catches leaks and double frees.</p></div>
<div><h2><a href="book/16-concurrency.html">One kind of function</a></h2><p>Whether code blocks or runs on an event loop is a parameter, so the same code serves both.</p></div>
<div><h2><a href="book/17-c-and-the-machine.html">C without bindings</a></h2><p>Import a C header and call it. Nox makes the machine code itself on the common systems, and C for every other, so your program can run wherever C does.</p></div>
<div><h2><a href="blog/bare-metal/five-hundred-ticks.html">Down to bare metal</a></h2><p>Cortex-M start-up in the library, no libc, and <code>nox stack</code> tells you the most stack a program can use.</p></div>
</section>
<section class="explains">

## When the compiler says no, it says why

This procedure hands back memory that its own `defer` frees. The compiler
sees it, and says what to write instead.

<!-- fails -->
```nox
std := import("std.nox");
using std.prelude;

greeting := proc(a: Allocator, name: *str) -> Result(AllocError, *str) {
    text := try f"Hello, {name}!".allocate(a);
    defer a.free(text);
    return text;
};
# 
# main := proc() -> Result(Error) {
#     println(try greeting(std.heap.allocator, "Ada"&));
#     return .ok;
# };
```

```text
example.nox:7:12: error: returns memory that is freed when 'greeting' returns
        return text;
               ^
note: the value is made first, then the `defer` at example.nox:6:17 runs 'Allocator.free', which frees what 'text' points to
note: to give the memory to the caller, free it only when the procedure fails (`@failure defer ...;`, then `break @failure;` before the `return`), or return a copy (`a.dupe(...)`)
1 error
```

</section>
<section class="shelf">
<h2><a href="made.html">Made with Nox</a></h2>
<p>A kernel, an editor, windows and graphics, and the compiler itself.</p>
<div>
<a href="made.html#strix-a-kernel"><img src="made/strix.png" alt="" width="640" height="344" loading="lazy">Strix, a kernel</a>
<a href="made.html#noxed-a-text-editor"><img src="made/noxed.png" alt="" width="1006" height="656" loading="lazy">noxed, a text editor</a>
<a href="libraries.html#ui"><img src="made/ui.png" alt="" width="2000" height="1008" loading="lazy">ui, a library for user interfaces</a>
</div>
</section>
<section class="status">
<p><strong>Status: development builds.</strong> The compiler builds itself, and the examples of the tour, the book and the blogs are tested, but the language and the library still change from one build to the next, with no promise that code keeps working.</p>
</section>
