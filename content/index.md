---
summary: Nox is a small, explicit language for the places C goes: kernels, microcontrollers, games, tools, and the libraries other languages call.
---
<section class="hero">
<div class="hero-text">
<h1><picture><source media="(prefers-color-scheme: dark)" srcset="brand/nox-wordmark-on-dark.svg"><img src="brand/nox-wordmark-on-light.svg" alt="Nox" width="222" height="82"></picture></h1>
<p class="tagline">A small, explicit language for the places C goes: kernels, microcontrollers, games, tools, and the libraries other languages call.</p>
<p class="actions"><a class="button" href="learn/tour.html">Take the tour</a> <a class="button ghost" href="play.html">Try it online</a> <a class="button ghost" href="install.html">Install</a> <a class="button ghost" href="book/index.html">Read the book</a></p>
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
<div><h2>Compile time is just Nox</h2><p>Generics, reflection and type functions are ordinary procedures the compiler runs. No macro language, no template syntax.</p></div>
<div><h2>Safety you choose and can see</h2><p>Four build modes, from fully checked to fully fast. <code>nox audit</code> lists the operations the compiler can't check.</p></div>
<div><h2>No hidden allocation</h2><p>Allocators are values you pass. Format strings print without allocating. The debug allocator catches leaks and double frees.</p></div>
<div><h2>One kind of function</h2><p>Whether code blocks or runs on an event loop is a parameter, so the same code serves both.</p></div>
<div><h2>C without bindings</h2><p>Import a C header and call it. Nox makes the machine code itself on the common systems, and C for every other, so it runs wherever a C compiler does.</p></div>
<div><h2>Down to bare metal</h2><p>Cortex-M start-up in the library, no libc, and <code>nox stack</code> tells you the most stack a program can use.</p></div>
</section>
<section class="status">
<p><strong>Status: development builds.</strong> The compiler builds itself, and the examples of the tour, the book and the blogs are tested, but the language and the library still change from one build to the next, with no promise that code keeps working.</p>
</section>
