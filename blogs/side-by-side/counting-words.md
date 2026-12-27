---
date: 2026-12-27
summary: The word-frequency program from a well-known comparison, written the simple way in C, Go, Rust, Zig and Nox, and measured: lines, build time, size, run time and memory. Nox builds the fastest, runs a third behind C, and uses twice its memory.
---
# Counting words in five languages

In 2021 Ben Hoyt [compared](https://benhoyt.com/writings/count-words/)
a dozen languages on one small task: read a text, count how often each
word appears, print the words by frequency. It's a good test because it
is the kind of program people really write, and it leans on what a
language gives you for free: reading input, a hash map, sorting,
formatted output. Here is the same task in Nox and four neighbours,
written the simple way, the version you'd write first and keep if it's
fast enough.

## The task and the rules

- Read all of standard input, lowercase it (ASCII), and split it on
  spaces, tabs and line ends. Punctuation stays part of the word.
- Count each word; print `word count` lines, most frequent first, ties
  in byte order.
- Use only the standard library. Every program must print exactly the
  same 24,808 lines, which a Python script also produced, and they all
  do.

The input is 51 MB of generated text, 7 million words over 12,000
distinct ones with a Zipf-like spread. (The original used the King James
Bible ten times over; we generated ours so it can be rebuilt without a
download; the script is at the end.)

## The programs

Nox:

<!-- build count.nox: -O fast -->

<!-- part of count.nox -->
```nox
// Counts the words of stdin and prints each with its count, most
// frequent first (ties alphabetically).
std := import("std.nox");
using std.prelude;

Count := struct { word: *[]u8, n: u64 };   // words as bytes, as read

main := proc() -> Result(Error) {
    arena := std.heap.ArenaAllocator.new(std.heap.allocator);
    defer arena mut&.drop();
    a := arena mut&.allocator();
    s := std.Stream.blocking();

    in_buffer: [64 * 1024]u8;
    stdin := std.io.stdin.reader(s, in_buffer mut&);
    text := try stdin.reader mut&.read_to_end(a);
    std.ascii.lower_in_place(text);

    counts: HashMap(*[]u8, u64) = .{ };
    with words := text.tokenize(" \t\r\n"&) while words mut&.next()? => w: {
        r := try counts mut&.get_or_put(a, w);
        if !r.found_existing { r.value* = 0 }
        r.value* += 1;
    }

    list: List(Count) = .{ };
    with it := counts&.iterator() while it mut&.next()? => e: {
        try list mut&.append(a, .{ .word = e.key*, .n = e.value* });
    }
    std.sort.sort_by(list.elems, proc(x: Count, y: Count) -> bool {
        return x.n > y.n or x.n == y.n and x.word.order(y.word) == .less;
    });

    out_buffer: [64 * 1024]u8;
    stdout := std.io.stdout.writer(s, out_buffer mut&);
    out := stdout.writer mut&;
    for c: in list.elems {
        try out.print(f"{c*.word#s} {c*.n}\n");
    }
    try out.flush();
    return .ok;
};
```

C, which has no hash map or growable buffer in its standard library, so
the program brings its own (an open-addressing table with FNV-1a):

```c
// Counts the words of stdin and prints each with its count, most
// frequent first (ties alphabetically).
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

typedef struct { const char *word; size_t len; uint64_t n; } Count;

static Count *table;
static size_t capacity = 1024, used;

static uint64_t hash(const char *s, size_t len) {
    uint64_t h = 14695981039346656037u;   // FNV-1a
    for (size_t i = 0; i < len; i++) h = (h ^ (unsigned char)s[i]) * 1099511628211u;
    return h;
}

static Count *slot(Count *t, size_t cap, const char *w, size_t len) {
    size_t i = hash(w, len) & (cap - 1);
    while (t[i].word && !(t[i].len == len && memcmp(t[i].word, w, len) == 0))
        i = (i + 1) & (cap - 1);
    return &t[i];
}

static void add(const char *w, size_t len) {
    if (2 * (used + 1) > capacity) {
        Count *bigger = calloc(2 * capacity, sizeof(Count));
        for (size_t i = 0; i < capacity; i++)
            if (table[i].word) *slot(bigger, 2 * capacity, table[i].word, table[i].len) = table[i];
        free(table);
        table = bigger;
        capacity *= 2;
    }
    Count *c = slot(table, capacity, w, len);
    if (!c->word) { c->word = w; c->len = len; used++; }
    c->n++;
}

static int is_space(char c) { return c == ' ' || c == '\t' || c == '\r' || c == '\n'; }

static int order(const void *a, const void *b) {
    const Count *x = a, *y = b;
    if (x->n != y->n) return x->n > y->n ? -1 : 1;
    size_t len = x->len < y->len ? x->len : y->len;
    int d = memcmp(x->word, y->word, len);
    return d ? d : (x->len > y->len) - (x->len < y->len);
}

int main(void) {
    size_t size = 0, cap = 1 << 16;
    char *text = malloc(cap);
    for (size_t n; (n = fread(text + size, 1, cap - size, stdin)) > 0;) {
        size += n;
        if (size == cap) text = realloc(text, cap *= 2);
    }
    for (size_t i = 0; i < size; i++)
        if (text[i] >= 'A' && text[i] <= 'Z') text[i] += 32;

    table = calloc(capacity, sizeof(Count));
    for (size_t i = 0; i < size;) {
        while (i < size && is_space(text[i])) i++;
        size_t start = i;
        while (i < size && !is_space(text[i])) i++;
        if (i > start) add(text + start, i - start);
    }

    size_t k = 0;
    for (size_t i = 0; i < capacity; i++)
        if (table[i].word) table[k++] = table[i];
    qsort(table, k, sizeof(Count), order);
    for (size_t i = 0; i < k; i++)
        printf("%.*s %llu\n", (int)table[i].len, table[i].word, (unsigned long long)table[i].n);
    return 0;
}
```

Go:

```go
// Counts the words of stdin and prints each with its count, most
// frequent first (ties alphabetically).
package main

import (
	"bufio"
	"bytes"
	"fmt"
	"io"
	"os"
	"sort"
)

type count struct {
	word string
	n    int
}

func main() {
	text, err := io.ReadAll(os.Stdin)
	if err != nil {
		panic(err)
	}
	counts := make(map[string]int)
	for _, w := range bytes.Fields(bytes.ToLower(text)) {
		counts[string(w)]++
	}

	list := make([]count, 0, len(counts))
	for w, n := range counts {
		list = append(list, count{w, n})
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].n != list[j].n {
			return list[i].n > list[j].n
		}
		return list[i].word < list[j].word
	})

	out := bufio.NewWriter(os.Stdout)
	defer out.Flush()
	for _, c := range list {
		fmt.Fprintf(out, "%s %d\n", c.word, c.n)
	}
}
```

Rust:

```rust
// Counts the words of stdin and prints each with its count, most
// frequent first (ties alphabetically).
use std::collections::HashMap;
use std::io::{self, BufWriter, Read, Write};

fn main() -> io::Result<()> {
    let mut text = Vec::new();
    io::stdin().read_to_end(&mut text)?;
    text.make_ascii_lowercase();

    let mut counts: HashMap<&[u8], u64> = HashMap::new();
    for word in text.split(|b| b.is_ascii_whitespace()).filter(|w| !w.is_empty()) {
        *counts.entry(word).or_insert(0) += 1;
    }

    let mut list: Vec<(&[u8], u64)> = counts.into_iter().collect();
    list.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));

    let mut out = BufWriter::new(io::stdout().lock());
    for (word, n) in list {
        out.write_all(word)?;
        writeln!(out, " {n}")?;
    }
    Ok(())
}
```

Zig (0.17):

```zig
// Counts the words of stdin and prints each with its count, most
// frequent first (ties alphabetically).
const std = @import("std");

const Count = struct { word: []const u8, n: u64 };

fn moreFrequent(_: void, a: Count, b: Count) bool {
    if (a.n != b.n) return a.n > b.n;
    return std.mem.lessThan(u8, a.word, b.word);
}

pub fn main(init: std.process.Init) !void {
    const arena = init.arena.allocator();
    const io = init.io;

    var in_buffer: [64 * 1024]u8 = undefined;
    var stdin: std.Io.File.Reader = .init(.stdin(), io, &in_buffer);
    const text = try stdin.interface.allocRemaining(arena, .unlimited);
    for (text) |*c| c.* = std.ascii.toLower(c.*);

    var counts: std.StringHashMapUnmanaged(u64) = .empty;
    var words = std.mem.tokenizeAny(u8, text, " \t\r\n");
    while (words.next()) |word| {
        const entry = try counts.getOrPut(arena, word);
        if (!entry.found_existing) entry.value_ptr.* = 0;
        entry.value_ptr.* += 1;
    }

    var list: std.ArrayList(Count) = .empty;
    var it = counts.iterator();
    while (it.next()) |e| try list.append(arena, .{ .word = e.key_ptr.*, .n = e.value_ptr.* });
    std.mem.sort(Count, list.items, {}, moreFrequent);

    var out_buffer: [64 * 1024]u8 = undefined;
    var stdout: std.Io.File.Writer = .init(.stdout(), io, &out_buffer);
    const out = &stdout.interface;
    for (list.items) |c| try out.print("{s} {d}\n", .{ c.word, c.n });
    try out.flush();
}
```

Nox and Zig read alike, which is no accident: Nox's `Allocator`,
readers and writers follow Zig's design. The arena that frees everything
at the end is the same idea too. Rust is the shortest, thanks to
`entry`, `split` with a closure and a sort that takes a chain of
comparisons. C is the longest by far, and most of its length is the hash
table.

## The numbers

Measured on a cloud VM (4 vCPUs of an Intel Xeon at 2.10 GHz, Ubuntu
24.04) with GCC 13.3, Go 1.27.5, Rust 1.101.0, Zig 0.17.1 and the Nox
compiler of this post's date. Each program ran 21 times (Go 11), all of
them taking turns, and the table gives the best run; peak memory is the
largest resident size.

| | lines | build | size (stripped) | run | peak memory |
|---|---:|---:|---:|---:|---:|
| C, `gcc -O2` | 63 | 0.07 s | 14 KB | 0.191 s | 53 MB |
| Zig, `ReleaseFast` | 30 | 16 s | 583 KB | 0.191 s | 52 MB |
| Rust, `--release` | 19 | 0.24 s | 370 KB | 0.227 s | 53 MB |
| Nox, `-O fast` | 34 | 0.03 s | 50 KB | 0.258 s | 118 MB |
| Zig, `ReleaseSafe` | 30 | 16 s | 637 KB | 0.277 s | 52 MB |
| Nox, `-O safe` | 34 | 0.04 s | 100 KB | 0.295 s | 118 MB |
| Go | 38 | 0.15 s | 1.6 MB | 0.796 s | 326 MB |

How to read the columns:

- **Lines** leave out blank lines and comments.
- **Build** is a rebuild after editing the source, with whatever the
  toolchain caches (Go's compiled standard library, Rust's precompiled
  one, Nox's own cache) already there. Without its cache, Nox builds the
  program in 0.07 s. Zig compiles the parts of its standard library the
  program uses, every time, through LLVM; its debug build, without LLVM,
  takes 0.4 s after an edit.
- **Size** is after `strip`. C and Rust link the C library dynamically,
  so theirs doesn't count it; Nox, Go and Zig are static and use none.
  Zig's unstripped binary is 4.2 MB, mostly debug information it keeps
  by default.
- **Checks**: C, Zig's `ReleaseFast` and Nox's `fast` build check nothing.
  Rust's release build checks bounds but not overflow, Go checks bounds
  always, Zig's `ReleaseSafe` and Nox's `safe` check both.

## Where Nox stands

**Build time: the fastest of the five.** Nox writes the machine code and
the executable itself, with its own optimizer and linker, and keeps what
an edit didn't change. A change to this program is built with full
optimization in 0.03 s.

**Run time: a third behind C and Zig.** 0.258 s against 0.191 s for the C
program, which brings a hash table tuned for exactly this, and 14%
behind Rust. GCC and LLVM have had decades to learn what a loop over
bytes can become, and Nox's own optimizer is young. That's the price of
the paragraph above, and we expect it to come down.

**Memory: worse than everyone but Go.** C and Rust grow their buffer
with `realloc`, which gives each outgrown block back: 52 MB, whether the
text comes from a file or a pipe. Zig reads a regular file in one go at
its known size (51 MB; 79 MB through a pipe). Nox's `read_to_end` grows
its buffer by doubling inside the arena, and an arena keeps every
outgrown buffer until it's dropped: 118 MB at the peak, for a 51 MB
input. A size hint for files in `read_to_end`, and an arena that lets
its last block move when it grows, would close the gap. Both are on our
list.

**The checked build costs 14%.** Nox's `safe` build takes 0.295 s, close
to Zig's `ReleaseSafe`, which costs 45% over `ReleaseFast` here. The hot
loop walks the text as a slice, which checks nothing.
[The ledger](../the-ledger/what-safe-costs.md) prices the checks on
more programs.

**Go** is the outlier here because the simple Go program does more
work: `bytes.Fields` builds a slice of 7 million words before counting
starts, and `string(w)` copies each one as a map key. Ben Hoyt's
article shows how far an optimized Go version gets; we kept to the
first version in every language.

## Try it

The five programs are above, and the text generator is a few lines of
Python:

```text
import random
random.seed(11)
syll = ["ka","lo","mi","nu","ri","sa","te","vo","ze","pa","du","fi","or","an","el"]
vocab = list(dict.fromkeys("".join(random.choice(syll) for _ in range(random.randint(1, 4))) for _ in range(40000)))
weights = [1 / (i + 1) ** 1.05 for i in range(len(vocab))]
words = random.choices(vocab, weights=weights, k=7_000_000)
lines = []
for i in range(0, len(words), 11):
    line = words[i:i + 11]
    line[0] = line[0].capitalize()
    lines.append(" ".join(line) + ".\n")
open("text.txt", "w").write("".join(lines))
```

Numbers from another machine are welcome, and so is a simpler version in
any of the five.
