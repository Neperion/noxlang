# Install

There is no packaged release yet: for now, you build Nox from source,
which takes a C compiler and about half a minute.

## Get a C compiler

- **Linux:** gcc or clang, from your distribution.
- **macOS:** Apple's command line tools, `xcode-select --install`.
- **Windows:** install [MSYS2](https://www.msys2.org/), run
  `pacman -S mingw-w64-ucrt-x86_64-gcc` in its terminal, and put
  `C:\msys64\ucrt64\bin` on your `PATH`. Nox also finds MSYS2's compilers
  in `C:\msys64` by itself when gcc isn't on the `PATH`.

Nox makes the machine code of your programs itself on these systems. It
still uses the C compiler for what is C in a program (a C library's
header, a `.c` file), on macOS and Windows to find out how programs are
linked there, and to build for other systems. On x86-64 Linux, a program
that uses no C is built without one.

## Build Nox

On Linux and macOS:

```sh
git clone https://github.com/Neperion/nox
cd nox
sh bootstrap/build.sh
bin/nox run examples/hello.nox
```

On Windows, in a Command Prompt or PowerShell:

```sh
git clone https://github.com/Neperion/nox
cd nox
bootstrap\build.cmd
bin\nox run examples\hello.nox
```

The script compiles the C seed for your system (`bootstrap/seed/`, the
compiler as C) and then has that compiler build itself from
`compiler/nox.nox`. There are seeds for Linux and Windows on x86-64, and
for Linux and macOS on 64-bit Arm;
[bootstrap/README.md](../bootstrap/README.md) says how another system
gets its first compiler.

## Put it on your `PATH`

```sh
bin/nox install
```

(`bin\nox install` on Windows.) This copies the compiler and its library
to a folder of your user and puts `nox` on your `PATH` (on Linux and
macOS, through a link in `~/.local/bin`). On Windows and Linux, it also
gives `.nox` files the Nox icon in your file manager. Open a new
terminal, and in any folder:

```sh
nox run hello.nox
```

To update, run `git pull` and the build script in the `nox` folder, then
`bin/nox install` again.

## Editors

- **VS Code:** install
  [Nox for VS Code](https://marketplace.visualstudio.com/items?itemName=neperion.nox-vscode)
  from the Extensions view. It finds `nox` on your `PATH`.
- **Neovim, Helix, Zed, Kate** and others: the compiler includes a
  language server, `nox lsp`; [the tools reference](reference/tooling.md#editors)
  has the setup for each.

## Releases

The first release will have an installer and an archive for each system
(Windows, Linux and macOS), on the
[releases page](https://github.com/Neperion/nox/releases).

## Next

Take [the tour](tour/index.md), or start [the book](book/README.md). Before
your first program of your own, read
[What to use for what](learn/what-to-use.md): it says what is there already.
If a language model writes the program, give it
[llms.txt](https://neperion.github.io/noxlang/llms.txt).
To try Nox without installing anything, there's
[the playground](play.md).
