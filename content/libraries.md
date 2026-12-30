---
title: Libraries
summary: Libraries for Nox: windows, input and sound, graphics on the GPU and user interfaces, how to add one to a program, and how to use a C library.
---
<header class="lede">

# Libraries

Nox comes with a standard library: collections, text, files, processes,
threads and event loops, JSON, HTTP and TLS. It has a
[guide](reference/stdlib.md) and an entry for
[every name](std/index.md). These
libraries are apart from it: pictures, fonts, sound, windows and the graphics
card. They aren't installed with Nox: a program
[downloads the ones it uses](#adding-one-to-a-program).
[What to use for what](learn/what-to-use.md) says which part does which job.

</header>
<section class="made lib">
<div>

## ui

User interfaces, drawn by the library itself and the same on every system.
The program describes its whole window every frame from its own data, so
there is nothing to create, connect or free.

Buttons, text fields, menus, tables, trees, docked panes and dialogs; text
in Latin, Arabic, Hindi or Chinese; screen readers; high-DPI screens. Drawn
on the processor or on the GPU.

[ui's website](https://neperion.github.io/ui/), with demos to try and edit, and
[ui on GitHub](https://github.com/Neperion/ui).

</div>
<img src="made/ui.png" alt="The ui library's gallery: buttons, checkboxes, sliders, text fields, tabs and a list, each beside the line of Nox that makes it" width="2000" height="1008">
</section>
<section class="made lib">
<div>

## media

A window, its keyboard, mouse, touch and gamepads, and sound: Linux
(Wayland and X11), Windows, macOS and the browser.

It reads and writes pictures (PNG, JPEG, WebP, GIF and more), reads sound
(FLAC, Ogg Vorbis, Opus, MP3, WAV) and draws text from TrueType and OpenType
fonts, all in Nox.

[media's website](https://neperion.github.io/media/), with tests for your
keyboard, mouse and gamepads, and [media on GitHub](https://github.com/Neperion/media).

</div>
<img src="made/media.png" alt="media's keyboard tester: a keyboard on the screen, the keys held down lit in blue and the ones already pressed in green" width="2360" height="1280" loading="lazy">
</section>
<section class="made lib">
<div>

## gpu

The GPU, shaped like WebGPU: one API on Linux, Windows, macOS and in a page.
Shaders are Nox procedures, so they share their types with the rest of the
program, and a mistake in one is a compile error. WGSL works too.

On the desktop it draws through Vulkan, Direct3D 12 or Metal with
wgpu-native, which it downloads by itself; in a page, through the browser's
WebGPU.

[gpu on GitHub](https://github.com/Neperion/gpu).

</div>

<!-- fragment -->
```nox
gpu := import("gpu");

Particle := struct { at: Vec(2, f32), speed: Vec(2, f32) };

// Runs on the GPU, once for each particle.
move := proc.kernel(64)(
    particles: *mut []Particle,
    time: *f32,
    id: gpu.Ids,
) {
    p := particles[id.global.x] orelse return;
    p*.at += p*.speed * Vec(2, f32).splat(time*);
};
```

</section>
<section class="more">

## Adding one to a program

`nox fetch --save` downloads a library and writes it, with its hash, into
the `build.nox` beside your program:

```sh
nox fetch --save ui https://github.com/Neperion/ui/archive/COMMIT.tar.gz
```

Then the program imports it by name:

<!-- fragment -->
```nox
ui := import("ui");
```

COMMIT is the commit you want: `git ls-remote https://github.com/Neperion/ui HEAD`
prints the newest. The libraries have
no releases yet, and they change along with the language. If your program
uses media or gpu beside ui, take the commits that
[ui's own build.nox](https://github.com/Neperion/ui/blob/main/build.nox)
names, so that all of it shares one copy. The reference has the rest about
[packages](reference/tooling.md#packages).

## C libraries

A C library needs no wrapper: import its header and call it. The
book shows how in [C headers are modules too](book/14-modules.md#c-headers-are-modules-too)
and [Importing a header](book/17-c-and-the-machine.md#importing-a-header).

## For editors

[tree-sitter-nox](https://github.com/Neperion/tree-sitter-nox) is a grammar
for Neovim, Helix, Zed and other editors that use tree-sitter. VS Code has
[an extension of its own](reference/tooling.md#editors).

## Yours

Made a library? Tell us in the
[discussions](https://github.com/Neperion/nox/discussions), and it can be
listed here.

</section>
