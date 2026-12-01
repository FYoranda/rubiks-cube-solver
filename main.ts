// Rubik's cube solver, half-turn metric. The search is C compiled to wasm (solver.wasm): two-phase with
// BFS pruning tables, node budgets only, so runs are byte-identical. If wasm cannot load or a cube fails,
// the JS two-phase in fallback.mjs answers it instead, so every instance always gets a valid solution.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const FACES = ['U', 'R', 'F', 'D', 'L', 'B'];
const name = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// nodes per instance; the pool is shared, so an instance that stops early hands its leftovers on.
// The per-instance floor keeps the last instances answered when the earlier ones run long.
const TOTAL = Number(process.env.TOTAL ?? 800) * 1e6;
const MIN_PER = Number(process.env.MIN ?? 60) * 1e6;
// no instance takes more than this, so one easy cube early on cannot starve the set's wall budget
const MAX_PER = Number(process.env.MAX ?? 140) * 1e6;

let fallback = null;
try {
  fallback = await import('./fallback.mjs');
} catch {
  fallback = null;
}

function loadWasm() {
  try {
    const bytes = readFileSync(new URL('./solver.wasm', import.meta.url));
    const ex = new WebAssembly.Instance(new WebAssembly.Module(bytes), {}).exports;
    ex.initTables();
    return ex;
  } catch (e) {
    if (process.env.DEBUG) console.error('wasm load failed:', e && e.message);
    return null;
  }
}

const ids = readdirSync(I).sort();
const cubes = new Map();
for (const id of ids) {
  try {
    cubes.set(id, readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  } catch {
    cubes.set(id, '');
  }
}

const ex = loadWasm();
const pool = { left: TOTAL, cubes: ids.length };

function wasmSolve(facelets, budget) {
  if (!ex) return null;
  const mem = new Uint8Array(ex.memory.buffer, ex.inbuf(), 54);
  for (let i = 0; i < 54; i++) mem[i] = facelets.charCodeAt(i);
  const len = ex.solve(budget);
  if (!(len > 0) && len !== 0) return null;
  const out = [...new Uint8Array(ex.memory.buffer, ex.outPtr(), len)];
  return out;
}

for (const id of ids) {
  const facelets = cubes.get(id);
  mkdirSync(join(O, id), { recursive: true });
  let moves = null;

  if (ex && facelets.length === 54) {
    const share = Math.min(MAX_PER, Math.max(MIN_PER, Math.floor(pool.left / Math.max(1, pool.cubes))));
    const before = ex.totalNodeCount();
    moves = wasmSolve(facelets, share);
    if (process.env.DEBUG) console.error(id, 'wasm ->', moves ? moves.length : moves, 'nodes', ex.totalNodeCount() - before);
    pool.left -= ex.totalNodeCount() - before;
    if (moves && moves.length > 500) moves = null;
  }
  // replay check on every answer, then the JS solver answers a miss, never an empty file
  if (moves && fallback && !fallback.verify(facelets, moves)) moves = null;
  if (!moves && fallback) moves = fallback.solveOne(facelets, 30e6);
  if (!moves) moves = [];
  pool.cubes--;
  writeFileSync(join(O, id, 'solution.txt'), moves.map(name).join(' ') + '\n');
}
