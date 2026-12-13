# Install

Nox needs a C compiler: gcc or clang on Linux, Apple's command line tools
on macOS (`xcode-select --install`), MSYS2's gcc on Windows.

## From a release

The [releases page](https://github.com/Neperion/nox/releases) has, for
each version:

| System | Installer | Archive |
|---|---|---|
| Windows x86-64 | `nox-VERSION-windows-x86_64-setup.exe` | `nox-VERSION-windows-x86_64.zip` |
| Linux x86-64 | `.deb` (Debian, Ubuntu), `.rpm` (Fedora, openSUSE) | `nox-VERSION-linux-x86_64.tar.gz` |
| macOS, Apple silicon | `nox-VERSION-macos-aarch64.pkg` | `nox-VERSION-macos-aarch64.tar.gz` |

An installer puts `nox` on your `PATH` and shows `.nox` files with the
Nox icon in your file manager. With an archive, unpack it anywhere, put
its `bin` folder on your `PATH`, and run this once for the icon
(`nox setup --remove` takes it back):

```sh
nox setup
```

Then:

```sh
nox run hello.nox
```

## From source

You need a C compiler and nothing else.

```
git clone https://github.com/Neperion/nox
cd nox
sh bootstrap/build.sh
bin/nox run examples/hello.nox
```

`build.sh` compiles the C seed for your system (`bootstrap/seed/`, the
compiler as C) and then has that compiler build itself from
`compiler/nox.nox`. On Windows, `bootstrap\build.cmd` does the same from
a Command Prompt.

## Windows

Install [MSYS2](https://www.msys2.org/), run
`pacman -S mingw-w64-ucrt-x86_64-gcc` in its terminal, and put
`C:\msys64\ucrt64\bin` on your `PATH`. Nox also finds MSYS2's compilers
in `C:\msys64` by itself when gcc isn't on the `PATH`.

## Editors

The compiler includes a language server, `nox lsp`. VS Code, Neovim,
Helix, Zed and Kate setup is in [the tools reference](reference/tooling.md).

## Next

Take [the tour](learn/tour.md), or start [the book](book/README.md).
