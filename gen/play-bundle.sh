#!/bin/sh
# The playground's standard library, for the compiler running in the
# browser (static/play/worker.js reads it):
#
#   sh gen/play-bundle.sh core _site/play/lib.txt
#
# Every .nox file of core/lib, the examples of its menu, and the C headers std imports (plus the
# usual ones of C's library) as `gcc -E -dD -P` writes them for
# x86_64-linux, in lib/headers/x86_64-linux/: there is no C preprocessor
# in a browser, so the compiler reads these (compiler/modules.nox,
# Program.preprocessed_before). The headers are the GNU C Library's
# (LGPL-2.1-or-later). The format: "PATH\nLENGTH\nBYTES\n" for each file.
set -eu
core=$1
out=$2
headers="unistd.h sys/mman.h sys/stat.h poll.h ucontext.h sys/wait.h sys/socket.h
pthread.h netdb.h fcntl.h dirent.h stdio.h stdlib.h string.h math.h time.h
stdint.h stddef.h stdbool.h ctype.h errno.h signal.h limits.h"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$(dirname "$out")"
: > "$out"
add() {   # add PATH FILE
    printf '%s\n%s\n' "$1" "$(wc -c < "$2" | tr -d ' ')" >> "$out"
    cat "$2" >> "$out"
    printf '\n' >> "$out"
}
(cd "$core" && find lib -name '*.nox' | sort) | while read -r f; do
    add "$f" "$core/$f"
done
# the examples of the menu: core's examples/ and the playground's own (play/)
for f in "$core"/examples/*.nox; do
    add "examples/$(basename "$f")" "$f"
done
for f in "$(dirname "$0")"/../play/*.nox; do
    add "examples/$(basename "$f")" "$f"
done
# the compiler's version, its commit and that commit's day, for the page to say
printf '%s %s\n' "$("$core/bin/nox" version | cut -d ' ' -f 2)" "$(git -C "$core" log -1 --format='%H %cs')" > "$work/version"
add version "$work/version"
for h in $headers; do
    printf '#include <%s>\n' "$h" | gcc -E -dD -P -x c - > "$work/h"
    add "lib/headers/x86_64-linux/$h" "$work/h"
done
echo "play-bundle: $(wc -c < "$out" | tr -d ' ') bytes in $out"
