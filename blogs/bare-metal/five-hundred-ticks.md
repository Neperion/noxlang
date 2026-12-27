---
date: 2026-12-12
summary: A Cortex-M3 program that counts SysTick interrupts and prints the result, with no C or linker script to write and one instruction of assembly.
---
# Five hundred ticks on a Cortex-M3, in one Nox file

The goal for this first log is small on purpose. Take the Cortex-M3
board that QEMU emulates (`mps2-an385`, clocked at 25 MHz), start the
SysTick timer at one interrupt per millisecond, wait for 500 of them,
print how many arrived, and exit. Everything lives in one Nox file:
there's no C file, no linker script, and no assembly beyond one
instruction we'll get to.

The five pieces below are the whole program, in order.

<!-- build systick.nox: --target arm-freestanding --cpu cortex-m3 --cc arm-none-eabi-gcc -O small -->

## The board, described in `options`

<!-- part of systick.nox -->
```nox
std := import("std.nox");
builtin := import("builtin");

export { options }
options := std.Options{
    // QEMU's mps2-an385 board: 4 MiB of flash at 0, RAM at 0x2000_0000.
    .memory = .{ .flash = .{ .origin = 0, .size = 4 * 1024 * 1024 }, .ram = .{ .origin = 0x2000_0000, .size = 256 * 1024 } },
    .interrupts = .{ .SysTick = tick& },
    .console = write&,
};
```

A program tells the build about its chip by exporting `options`. Three
fields do the work here:

- `.memory` gives the build the flash and RAM ranges, and the build
  writes the linker script from them. Its layout puts the statics at the
  *top* of RAM and starts the stack right below them, growing down. A
  stack that runs out then walks off the start of RAM, which is a fault
  on most chips, instead of quietly overwriting the statics. (QEMU's
  board ignores writes below its RAM, so you won't see that fault here.)
- `.interrupts` names the handlers, and the build lays out the vector
  table. This program only uses one of the Cortex-M's own exceptions,
  so the table is 64 bytes: the initial stack pointer and 15 entries.
- `.console` is where `std.println` sends its bytes.

## SysTick, as the manual draws it

<!-- part of systick.nox -->
```nox
// SysTick, the timer every Cortex-M has, as the Arm manual draws it.
Control := struct.packed {
    enable: bool = false, interrupt: bool = false, cpu_clock: bool = false, _3: u13 = 0,
    count_flag: bool = false, _17: u15 = 0,
};
SysTick := struct.ordered { control: Control, reload: u32, current: u32, calibration: u32 };
systick := (*mut volatile SysTick).from(0xE000_E010);
```

`struct.packed` lays fields out bit by bit in declaration order, so
`Control` is the control and status register exactly as the reference
manual draws it, with the reserved bits named `_3` and `_17` after the
bit they start at. `struct.ordered` keeps the four registers in
declaration order, as C would. The `volatile` in the pointer type means
every read and write really happens, in order.

The address is checked when the program compiles. Mistype it as
`0xE000_E012` and the build stops:

```text
systick.nox:18:40: error: address 0xe000e012 is not a multiple of 4, the alignment '*mut volatile SysTick' needs
    systick := (*mut volatile SysTick).from(0xE000_E012);
                                           ^
```

A misspelled field is caught the same way, as it would be for any
struct: `systick*.control.enabled = false` gives `'Control' has no
field 'enabled'`. Neither mistake reaches the chip, which is the point
of describing registers as types rather than as masks and shifts.

## The interrupt handler

<!-- part of systick.nox -->
```nox
static ms: u32 = 0;
tick := proc() { ms += 1 };
```

The handler is an ordinary procedure. One honest note: Nox doesn't yet
check how a static shared with an interrupt handler is used. Its safety
catalogue lists this as an open hole (U8). This program stays on the
safe side by hand: only the handler writes `ms`, and `main` reads it
through a volatile pointer, so every pass of the wait loop reads memory
again rather than a copy the optimizer kept in a register.

## Talking to the host

<!-- part of systick.nox -->
```nox
// Semihosting: a breakpoint that the emulator catches and serves.
semihost := proc.inline(op: u32, arg: usize) -> u32 {
    return builtin.assemble("bkpt 0xAB", .{ .r0 = op, .r1 = arg }, struct { r0: u32 }).r0;
};

write := proc(bytes: *[]u8) {
    for b: in bytes {
        _ = semihost(0x03, usize.from(b));      // SYS_WRITEC: one character
    }
};
```

This is the one instruction. Semihosting is an old Arm convention: the
program executes `bkpt 0xAB` with an operation number in `r0` and an
argument in `r1`, and a debugger, or QEMU, does the work on the host and
leaves its answer in `r0`. `builtin.assemble` inside a procedure is
inline assembly: the literal `.{ .r0 = op, .r1 = arg }` puts the two
values in those registers, and `struct { r0: u32 }` reads the answer
back (a name in both is one register, read and then written). Since
`semihost` is `.inline`, each call is two register loads and the
breakpoint, right where it's written. Operation `0x03` writes one
character, which is all a console needs.

## `main`

<!-- part of systick.nox -->
```nox
main := proc() {
    systick*.reload = 25_000 - 1;               // one interrupt per ms at 25 MHz
    systick*.current = 0;
    systick*.control = .{ .enable = true, .interrupt = true, .cpu_clock = true };
    now: *volatile u32 = ms&;
    while now* < 500 { }
    systick*.control.enable = false;
    std.println(f"{now*} ticks of SysTick, timer {"on"& if systick*.control.enable else "off"&}");
    _ = semihost(0x18, 0x2_0026);               // SYS_EXIT: the application is done
};
```

Writing a whole `Control` stores the register once. Writing one field,
as in `systick*.control.enable = false`, does what the hardware needs:
it reads the whole 32-bit register, changes the bit and writes the whole
register back. For a Cortex-M, Nox writes C, and it's visible there:

```text
rr_ = *ra_; __builtin_memcpy(&rv_, &rr_, sizeof rr_); __auto_type rn_ = rx_; (rv_).enable = rn_; __builtin_memcpy(&rr_, &rv_, sizeof rr_); *ra_ = rr_;
```

The read has a side effect worth knowing on this particular register:
reading SysTick's control register clears `count_flag`. Nothing here
uses the flag, but a field write is a read too. Registers whose bits
clear when written as 1 are a different case, and Nox has a marker for
them: `struct.packed.ones_clear(mask)`.

The last call is semihosting operation `0x18`, exit, with the reason
code that means "the application finished". QEMU then quits with
status 0.

## Build and run

```sh
$ nox build systick.nox --target arm-freestanding --cpu cortex-m3 --cc arm-none-eabi-gcc -O small -o systick.elf
systick.elf: flash 716 B of 4 MiB (0.1%), RAM 8 B of 256 KiB (0.1%) + stack
$ qemu-system-arm -M mps2-an385 -nographic -monitor none -semihosting-config enable=on,target=native -kernel systick.elf
500 ticks of SysTick, timer off
```

`--cc arm-none-eabi-gcc` hands the C to GCC's Arm toolchain. Without it,
Nox uses clang, which works just as well: 744 bytes.

The run takes about 0.54 seconds of wall time: 500 one-millisecond
ticks plus QEMU's start-up. The same program in each build mode:

| Build | Runtime checks | Flash | RAM |
|---|---|---|---|
| `-O debug` (the default) | yes | 4.4 KiB | 16 B |
| `-O safe` | yes | 2.3 KiB | 16 B |
| `-O small` | no | 716 B | 8 B |

All three print the same line and exit with status 0. The RAM is `ms`
and a flag or two of the start-up code and the panic handler, plus
padding.

## Where the 716 bytes go

`nox size` breaks the flash down by what put it there:

```text
  bytes  code (flash)
    148  nox_start (runtime)
     96  an f-string  systick.nox:41
     78  write_bytes  builtin/format.nox:61
     64  Reset_Handler (runtime)
     48  to_console  std/io.nox:198
     46  flush  builtin/format.nox:52
```

The largest piece is the start-up code: `Reset_Handler` copies `.data`
and clears `.bss`, then `nox_start` sets the program up and calls
`main`, which the compiler put inside it. Most of the rest is printing,
starting with the f-string that builds the result line. An f-string
brings in only what its own values need, and the formatter works in the
width of the integer it's given, so printing a `u32` on a 32-bit chip
stays 32-bit, and no 64-bit division routine from libgcc gets pulled in.

That's the log. It's one file and a board, and the program prints a
line and exits cleanly.
