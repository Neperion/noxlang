---
date: 2026-12-13
summary: Nox for C++ programmers. No classes, exceptions, overloading or destructors, and what takes their place: structs with methods, Result and try, defer, generics that are ordinary code.
---
# Coming from C++

Nox keeps what C++ inherited from C (values in memory, pointers, no
garbage collector, a program that compiles to machine code you could
predict) and leaves most of what C++ added on top. There are no classes,
constructors, destructors, exceptions, overloading, inheritance or
header files. What replaces each of them is smaller, and it's usually
something you can see at the call: a `defer` where a destructor would
run, a `try` where an exception could pass, an allocator where `new`
would hide one.

## Word for word

| C++ | Nox |
|---|---|
| `auto x = 5;` | `x := 5;` |
| `int32_t`, `size_t`, `double` | `i32`, `usize`, `f64` |
| `class Point { ... };` | `Point := struct { x: f64, y: f64 };` |
| a member function | `Point.len := proc(self: Self) -> f64 { };` |
| `this->x` | `this*.x` (by convention `this: *mut Self`) |
| a constructor | a procedure: `Point.new := proc(...) -> Self` |
| a destructor | a `drop` method, called with `defer p mut&.drop();` |
| `const T&`, `T&` | `*T`, `*mut T`; the caller writes `x&` or `x mut&` |
| `std::string_view`, `std::span<T>` | `*str`, `*[]T` |
| `std::string`, `std::vector<T>` | `String`, `List(T)`, with an allocator |
| `std::optional<T>` | `?T` |
| `std::variant<A, B>` and `std::visit` | `union { a: A, b: B }` and `switch` |
| `throw`, `try`/`catch` | `return .{ .err = ... }`, `try`, `switch` on `.err` |
| `template <typename T>` | `with T: type { ... }`, or `proc(T: type) -> type` |
| `concept` | guards: `require(T.is.arithmetic())` |
| `constexpr`, `consteval` | any procedure, run while compiling when needed |
| `static_assert(sizeof(H) == 8)` | `assert(H.size == 8);` at the top level |
| `virtual` | a struct of procedure pointers |
| a lambda | a closure, which can't outlive its procedure |
| `namespace geo { }` | `Geo := namespace { };`, or a file |
| `#include "geo.h"` | `geo := import("geo.nox");` |
| `new T`, `delete p` | `a.create(T)`, `a.destroy(p)` |
| `for (auto& x : xs)` | `for x: in xs` (`x` is a pointer) |
| `std::cout << x << "\n";` | `println(f"{x}");` |

## Side by side

A generic stack whose `pop` fails when it's empty, in C++:

```cpp
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

template <typename T>
class Stack {
public:
    void push(T x) { items.push_back(std::move(x)); }
    T pop() {
        if (items.empty()) throw std::runtime_error("empty stack");
        T x = std::move(items.back());
        items.pop_back();
        return x;
    }
    size_t size() const { return items.size(); }

private:
    std::vector<T> items;
};

void take_two(Stack<std::string>& s) {
    s.pop();
    s.pop();
}

int main() {
    Stack<std::string> s;
    s.push("first");
    s.push("second");
    std::cout << s.pop() << ", " << s.size() << " left\n";
    try {
        take_two(s);
    } catch (const std::exception& e) {
        std::cout << "error: " << e.what() << "\n";
    }
}
```

and in Nox:

```nox
std := import("std.nox");
using std.prelude;
Allocator := std.mem.Allocator;

StackError := union { empty: };

Stack := proc(T: type) -> type {
    return struct { items: List(T) = .{ } };
};

with T: type {
    Stack(T).push := proc(this: *mut Self, a: Allocator, x: T) -> Result(std.mem.AllocError) {
        try this*.items mut&.append(a, x);
        return .ok;
    };

    Stack(T).pop := proc(this: *mut Self) -> Result(StackError, T) {
        x := this*.items mut&.pop()? orelse return .empty;
        return x;
    };

    Stack(T).count := proc(this: *Self) -> usize {
        return this*.items&.len();
    };

    Stack(T).drop := proc(this: *mut Self, a: Allocator) {
        this*.items mut&.drop(a);
    };
}

take_two := proc(s: *mut Stack(*str)) -> Result(StackError) {
    _ = try s.pop();
    _ = try s.pop();
    return .ok;
};

main := proc() -> Result(Error) {
    a := std.heap.allocator;
    s: Stack(*str) = .{ };
    defer s mut&.drop(a);
    try s mut&.push(a, "first"&);
    try s mut&.push(a, "second"&);
    top := s mut&.pop().ok orelse "none"&;
    println(f"{top}, {s&.count()} left");
    if take_two(s mut&).err => e: {
        println(f"error: {e}");
    }
    return .ok;
};
```

```output
second, 1 left
error: .empty
```

The same program, with every hidden step written out:

- `Stack(T)` is a procedure that returns a type. The compiler runs it
  once per `T`, as it would instantiate a template.
- `push` takes the allocator. `std::vector` used one you never saw,
  and could throw `bad_alloc` from any `push_back`; here running out of
  memory is an error value that `push` returns.
- `pop` returns `Result(StackError, T)`. `take_two` passes the error up
  with `try`, so you can tell from its signature, and from each call
  inside it, where it can leave early.
- The destructor became `drop`, and the scope's end became
  `defer s mut&.drop(a);`, written once, right after the declaration.

## False friends

**Assignment copies bytes.** There are no copy constructors, move
constructors or assignment operators. `b := a` copies the bytes of
`a`, so two copies of a `List` share the same items, and freeing both
is a double free (checked builds report it when the allocator can see
it, and `DebugAllocator` always does). To copy the items, call
`list&.clone(a)`; to hand a list over, copy it and stop using the old
one.

**Nothing runs at the end of a scope unless you `defer` it.** There's
no RAII. `defer` runs on every exit of its block, including `return`,
`break` and `try`, and a labeled one (`@failed defer undo();`) can be
cancelled with `break @failed;` once the work succeeded.

**Templates are checked per type, and guards say why.** Like a
template, a `with T: type` block is checked for each `T` it's used
with. A guard at its top, `require(T.has.method("area", proc(T) -> f64))`,
stops the build at the caller's line with that condition, not inside
the body. Guards are ordinary compile-time Nox, so a `concept` is just
a procedure returning `bool`.

**No overloading.** One name, one procedure. `print(i32)` and
`print(f64)` are one generic procedure, or two names. Operators work
only on built-in types: `a + b` on two structs doesn't compile, so a
vector type gets `a.add(b)`. Default parameter values are there:
`add := proc(a: i8, b: i8 = 1) -> i8`.

**`*T` is never null.** A pointer that can be missing is `?*T`, the
same size, and you get to the pointer with `p? => q: { }` or
`p? orelse ...`. A reference that can't be reseated doesn't exist;
every pointer is a value you can assign.

**Undefined behaviour is opt-in.** Overflow, an index out of bounds,
division by zero or a null `?*T` unwrapped stop a `debug` or `safe` build
with a message and the line. In `fast` and `small` builds all of them are
undefined behaviour, unsigned overflow included, and `nox audit` lists the
places in a program where the compiler can't check at all.

## What you'll miss

**Destructors.** Forgetting a `defer` is a leak, which
`std.testing.allocator` turns into a failing test and `DebugAllocator`
into a report when it is dropped, but the compiler doesn't insert it for you.

**Inheritance and virtual functions.** For a closed set of kinds, a
union and a `switch` that must cover all of them. For an open set, a
struct of procedure pointers, as
[this design note](../design-notes/interfaces.md) shows. There are no
class hierarchies.

**Operator overloading,** for vector maths and big numbers. Methods
read longer: `a.add(b).scale(2.0)`.

**Private members.** Privacy is per file: a file exports only what its
`export { }` list names, and a `struct.opaque` type hides its layout
entirely. A struct's fields are visible wherever the struct is.

**The standard library's breadth.** `std` has lists, hash maps, sorting,
files, processes, threads, sockets, HTTP and TLS, JSON, regular
expressions and formatting, but no ranges library and no `<algorithm>`.

## What you get for it

- Builds in seconds: no headers parsed again for every file, and a
  generic is compiled once per type it's used with.
- Error paths you can read in the code.
- Compile-time code in the language itself, instead of template
  metaprogramming.
- C headers imported directly, without `extern "C"` blocks.
- Four build modes, and a list of what each one checks.
- Generics whose errors point at the caller's line and the condition
  that failed.

The [tour](../../learn/tour.md) covers the language in one page, and
[the book](../../book/README.md) in eighteen chapters.
