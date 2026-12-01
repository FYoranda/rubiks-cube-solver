#!/bin/bash
# try one parameter set on a fixed subset at a fixed per-instance budget
set -e
cd /home/ubuntu/bot-mitm2
def=$1; budget=${2:-200e6}
out=/tmp/try.wasm
clang --target=wasm32 -O3 -flto -nostdlib -fno-builtin -Wl,--no-entry -Wl,--export-all \
      -Wl,--initial-memory=67108864 $def solver.c -o $out
for id in i003 i007 i010; do ONLY=$id node dev/wtest.mjs $out $budget /tmp/try.txt 2>&1 | head -1 | cut -c1-60; done
