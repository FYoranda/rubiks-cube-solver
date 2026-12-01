# Rubik's cube solver — two-phase, half-turn metric

`solution.txt` per instance, written by `main.ts` (Node 22). The search itself is C compiled to
WebAssembly (`solver.c` -> `solver.wasm`), driven from `main.ts`.

    MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts

## How it works

Herbert Kociemba's two-phase algorithm on the packed cubie model (corner/edge permutation and
orientation), with its own tables: corner twist, edge flip, the FR-to-BR slice, and the phase-2
coordinates, each built once at startup by breadth-first search inside the wasm — nothing is read
from disk, so every run builds the same tables.

The phase-2 corner coordinate is the *whole* corner permutation, not a six-corner window: only that
way does a zero phase-2 lower bound mean the cube is actually solved, since the last two corners and
the last two edges would otherwise be ambiguous against each other.

Phase 1 is an IDA* into the subgroup `<U, D, R2, F2, L2, B2>` with three admissible pruning tables
(twist×flip, slice×twist, slice×flip); every phase-1 endpoint is a candidate, its phase-2 lower bound
is computed, and candidates are buffered and sorted so only the most promising ones run a phase-2
IDA* (with its own two pruning tables and a node cap per endpoint, ascending from the lower bound).
Repeated one-move target searches shorten the best solution; same-face pairs are merged
(`X X'` gone, `X X X -> X'`), and every answer is replayed on the cube model before it is written.

The search is bounded by nodes, never by the clock: the set's node pool is shared out one cube at a
time, and what a cube leaves unspent goes to the cubes after it. Two runs answer byte for byte alike.

If wasm cannot be loaded, or an instance ever comes out unanswered, `fallback.mjs` (the earlier JS
two-phase solver) answers that instance, so nothing is left empty.

## Build

`clang 18` + `wasm-ld`, no libc, no malloc (static arena in linear memory):

    clang --target=wasm32 -O3 -flto -nostdlib -Wl,--no-entry -Wl,--export-all \
          -Wl,--initial-memory=67108864 -Wl,-z,stack-size=1048576 \
          -DCAP_S=1000 -DCAP_M=4000 -DNOSORT -DTOPN=99999 -DSLICES=8 solver.c -o solver.wasm

`dev/test.mjs` is the local measuring harness (`node dev/test.mjs <nodes-per-cube>` on the kit's
practice set); `dev/seq.mjs`, `dev/dbg.mjs` check short cases and coordinates.

## Licence

MIT — see LICENSE.
