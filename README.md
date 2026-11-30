# Rubik's cube solver — two-phase, half-turn metric

`solution.txt` per instance, written by `main.ts` (Node 22, plain JavaScript, no dependencies).

    MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=/tmp/out node main.ts

## How it works

Herbert Kociemba's two-phase algorithm on the cubie model (corner/edge permutation and orientation),
with its own tables: corner twist, edge flip, the FR-to-BR slice, and the phase-2 coordinates, each
built once at startup by breadth-first search — nothing is read from disk, so every run builds the
same tables.

Phase 1 is an IDA* into the subgroup `<U, D, R2, F2, L2, B2>` with three admissible pruning tables
(twist×flip, slice×twist, slice×flip), children ordered by their remaining distance; every endpoint
runs a phase-2 IDA* with its own two pruning tables and a fixed cap on the nodes one endpoint may
spend, ascending from its lower bound, so a bad endpoint fails fast and the sweep moves on. The
shortest solution found is kept, then every adjacent pair of same-face moves is merged.

The search is bounded by nodes, never by the clock: the set's node pool is shared out one cube at a
time, and what a cube leaves unspent goes to the cubes after it. Two runs answer byte for byte alike.

If a search fails, a slower retry with larger caps runs; a solution is replayed before it is written,
and a cube that is already solved gets an empty answer.

## Licence

MIT — see LICENSE.
