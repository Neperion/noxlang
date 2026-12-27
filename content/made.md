---
title: Made with Nox
summary: Programs written in Nox, from a kernel and a microcontroller's firmware to a text editor, a web server and the Nox compiler itself.
---
<header class="lede">

# Made with Nox

Programs from the bottom of the machine to the top: a kernel, firmware, an
editor, a web server, windows and graphics, and the compiler that builds
them all.

</header>
<section class="made made-compiler">
<div>

## The Nox compiler

Nox is written in Nox, about 180,000 lines of it. The one program checks
and optimizes code, writes the machine code, formats, runs tests, and
answers your editor as its language server. It builds itself from nothing
in about a second and a half.

It also runs in your browser: the [playground](play.md) is the same
compiler, built for WebAssembly.

[Source](https://github.com/Neperion/nox) · [Inside the compiler](blog/inside-the-compiler/README.md), its blog

</div>
<img class="otus" src="brand/otus-reading.svg" alt="Otus, the Nox owl, reading" width="224" height="224">
</section>
<section class="made made-strix">
<div>

## Strix, a kernel

A small x86-64 kernel with nothing under it: no C library, no runtime. It
switches the processor to 64 bits, builds its page tables, handles
interrupts, draws its own console on the screen and gives you a shell.
Its heap is an ordinary Nox `Allocator`, so the standard library's lists
and strings work inside the kernel.

About 1,750 lines, 30 KiB in a small build. It runs in QEMU.

<p class="tag">Source not published yet</p>

</div>
<img src="made/strix.png" alt="Strix's shell: the processor's name, the memory in use, and sixteen colours" width="640" height="344" loading="lazy">
</section>
<section class="made made-roost">
<div>

## Roost, firmware

Firmware for an Arm Cortex-M3 board: tasks with priorities, a shell on the
serial port, a thermometer read over I2C, and two LEDs. There is no
allocator, and no guess about stacks: the compiler works out the most each
task can use and makes its stack that long, as `tasks` shows here.

11 KiB of flash and about 2 KiB of RAM in a small build. It runs on QEMU's
model of the board.

<p class="tag">Source not published yet</p>

</div>

```output
> temp
21.500 °C
> alarm 21
alarm above 21.000 °C
> leds
LED 0 on, LED 1 on
> tasks
task      prio  state      stack used / given
idle         0  ready         64 / 72
shell        3  ready       1400 / 1424
sensor       2  sleeping      80 / 104
blink        1  sleeping      64 / 72
```

</section>
<section class="made made-noxed">
<div>

## noxed, a text editor

An editor for the terminal, on Linux and Windows, with the keys you already
know: tabs, undo, the mouse, find as you type, colours for Nox and other
languages. For Nox files it formats with Alt+F and
marks the lines with errors with F7.

About 3,000 lines on the standard library alone, with no C in it.

<p class="tag">Source not published yet</p>

</div>
<img src="made/noxed.png" alt="noxed with the Nox compiler's lexer open, every match of a search marked" width="1006" height="656" loading="lazy">
</section>
<section class="made made-http">
<div>

## A web server

An HTTP/1.1 and HTTPS server library: one event loop per processor core,
and each connection a task written as plain blocking code. TLS 1.3, routes,
static files, JSON and streamed answers, from Nox's standard library with
no C underneath.

About 1,100 lines, and this program is all it takes to use it.

<p class="tag">Source not published yet</p>

</div>

<!-- fragment -->
```nox
std := import("std.nox");
using std.prelude;
http := import("http");

hello := proc(
    ex: *mut http.Exchange,
    _: http.NoState,
) -> Result(Error) {
    return ex.respond(200, "text/plain"&, "Hello, World!"&);
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    return http.serve(a, .{ .port = 8080 }, hello, http.no_state);
};
```

</section>
<section class="made made-ui">
<div>

## Windows, graphics and sound

Three libraries for programs with a window: **media** opens it and reads
the keyboard, the mouse and gamepads, **gpu** draws on the graphics card,
and **ui** puts buttons, text and tables in it. The same program runs on
the desktop and in a web page.

[What each one does, and how to add it](libraries.md)

</div>
<img src="made/ui.png" alt="The ui library's gallery: buttons, checkboxes, sliders, text fields, tabs and a list, each beside the line of Nox that makes it" width="2000" height="1008" loading="lazy">
</section>
<section class="made made-site">
<div>

## This website

A Nox program of about 2,800 lines turns the documentation's Markdown into
these pages, in about a second. It colours the examples with the compiler's
own lexer, and another one runs them, so an example that stops working
stops the site from being published.

[Source](https://github.com/Neperion/noxlang)

</div>
</section>
<section class="more">

## Yours

Made something with Nox? Show it in the
[discussions](https://github.com/Neperion/nox/discussions).

</section>
