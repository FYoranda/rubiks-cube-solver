import { readFileSync } from 'node:fs';
const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync('/home/ubuntu/bot-wasm/solver.wasm')), {}).exports;
e.initTables();
const { Cube } = await import('/home/ubuntu/makefun/kit79/baselines/two-phase/cube.mjs');
const BASE = 'U'.repeat(9) + 'R'.repeat(9) + 'F'.repeat(9) + 'D'.repeat(9) + 'L'.repeat(9) + 'B'.repeat(9);
const c = Cube.fromFacelets(BASE); c.apply([0]);
const s = c.toFacelets();
const m = new Uint8Array(e.memory.buffer, e.inbuf(), 54); for (let i = 0; i < 54; i++) m[i] = s.charCodeAt(i);
for (let k = 0; k < 9; k++) { try { console.log(k, e.dbgStep(k)); } catch (x) { console.log(k, 'CRASH'); } }
const len = e.solve(1000000);
const idx = [...new Uint8Array(e.memory.buffer, e.outPtr(), Math.max(len, 1))].slice(0, Math.max(len, 0));
console.log('len', len, 'nodes', e.nodeCount(), 'moves', idx);
