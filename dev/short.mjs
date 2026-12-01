import { readFileSync } from 'node:fs';
const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync('/home/ubuntu/bot-wasm/solver.wasm')), {}).exports;
e.initTables();
const names = ['U', 'R', 'F', 'D', 'L', 'B'];
const BASE = 'U'.repeat(9) + 'R'.repeat(9) + 'F'.repeat(9) + 'D'.repeat(9) + 'L'.repeat(9) + 'B'.repeat(9);
// use kit model to produce facelets after a move
const { Cube } = await import('/home/ubuntu/makefun/kit79/baselines/two-phase/cube.mjs');
for (const seq of [[], ['U'], ['U', 'R'], ['R', 'U', 'F'], ['U', 'R', 'F', 'D', 'L', 'B']]) {
  const c = Cube.fromFacelets(BASE);
  c.apply(seq.map((n) => names.indexOf(n[0]) * 3));
  const s = c.toFacelets();
  const m = new Uint8Array(e.memory.buffer, e.inbuf(), 54);
  for (let i = 0; i < 54; i++) m[i] = s.charCodeAt(i);
  console.log('  facelets', s, 'flip', e.dbgStep(0), 'dist1', e.dbgStep(5));
  const len = e.solve(2000000);
  const mv = new Uint8Array(e.memory.buffer, e.outPtr(), Math.max(len, 1));
  const idx = [...mv.subarray(0, len)];
  const moves = idx.map((x) => names[(x / 3) | 0] + ['', '2', "'"][x % 3]);
  console.log(seq.join(' ') || '(solved)', '->', len, moves.join(' '), 'nodes', e.nodeCount());
}
