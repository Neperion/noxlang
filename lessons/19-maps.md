---
title: Hash maps
summary: HashMap goes from keys to values; strings are compared by their contents.
---
`HashMap(K, V)` finds a value by its key. Keys that are text are compared
by what they say.

- `put(a, key, value)` sets the value of a key.
- `get(key)` is a `?V`: the value, or `null`.
- `get_ptr(key)` points to the value, to change it in place.

`text.split(" "&)` gives the pieces of a text one after another. `with it
:= ... while it mut&.next()? => word:` goes through them, and through
anything else that has a `next`.

**Your turn.** Every word counts once, however often it comes. When the
word is already there, add 1 to its count.

<!-- start -->
```nox
std := import("std.nox");
using std.prelude;

count_words := proc(a: Allocator, text: *str, counts: *mut HashMap(*str, u32)) -> Result(Error) {
    with words := text.split(" "&) while words mut&.next()? => word: {
        try counts.put(a, word, 1);
    }
    return .ok;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    counts: HashMap(*str, u32) = .{ };
    defer counts mut&.drop(a);
    try count_words(a, "to be or not to be"&, counts mut&);
    try count_words(a, "the cat and the dog and the bird"&, counts mut&);

    for word: in ["to"&, "or"&, "the"&, "and"&, "question"&] {
        println(f"{word}: {counts&.get(word)? orelse 0}");
    }
    return .ok;
};
```

<!-- solution -->
```nox
std := import("std.nox");
using std.prelude;

count_words := proc(a: Allocator, text: *str, counts: *mut HashMap(*str, u32)) -> Result(Error) {
    with words := text.split(" "&) while words mut&.next()? => word: {
        if counts.get_ptr(word)? => count: {
            count* += 1;
        } else {
            try counts.put(a, word, 1);
        }
    }
    return .ok;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    counts: HashMap(*str, u32) = .{ };
    defer counts mut&.drop(a);
    try count_words(a, "to be or not to be"&, counts mut&);
    try count_words(a, "the cat and the dog and the bird"&, counts mut&);

    for word: in ["to"&, "or"&, "the"&, "and"&, "question"&] {
        println(f"{word}: {counts&.get(word)? orelse 0}");
    }
    return .ok;
};
```

```output
to: 2
or: 1
the: 3
and: 2
question: 0
```
