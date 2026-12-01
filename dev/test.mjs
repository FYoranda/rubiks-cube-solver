// dev harness: load solver.wasm, solve practice cubes, verify with the kit's cube model
import { readFileSync } from 'node:fs';
import { Cube } from '/home/ubuntu/makefun/kit79/baselines/two-phase/cube.mjs';

const bytes = readFileSync('/home/ubuntu/bot-wasm/solver.wasm');
const mod = new WebAssembly.Module(bytes);
const inst = new WebAssembly.Instance(mod, {});
const e = inst.exports;

let t0 = Date.now();
e.initTables();
console.log('tables built in', Date.now() - t0, 'ms');

const budget = Number(process.argv[2] ?? 60e6);
console.log('selftest bad:', e.selfTest());
const dir = '/home/ubuntu/makefun/kit79/practice/input';
const par = { i001: 14, i002: 15, i003: 14, i004: 14, i005: 16, i006: 14, i007: 14, i008: 15, i009: 16, i010: 15 };
const names = ['U', 'R', 'F', 'D', 'L', 'B'];
let total = 0, lenSum = 0, nodes = 0, fails = 0;
t0 = Date.now();
for (const id of Object.keys(par).sort()) {
  const s = readFileSync(`${dir}/${id}/cube.txt`, 'utf8').trim();
  const mem = new Uint8Array(e.memory.buffer, e.inbuf(), 54);
  for (let i = 0; i < 54; i++) mem[i] = s.charCodeAt(i);
  const n0 = e.nodeCount();
  const t1 = Date.now();
  const len = e.solve(budget);
  const dt = Date.now() - t1;
  const used = e.nodeCount() - n0;
  nodes += used;
  const mv = new Uint8Array(e.memory.buffer, e.outPtr(), Math.max(len, 1));
  const idx = [...mv.subarray(0, len)];
  const moves = idx.map((m) => names[(m / 3) | 0] + ['', '2', "'"][m % 3]);
  const c = Cube.fromFacelets(s);
  c.apply(idx);
  const ok = c.isSolved();
  const pts = len > 0 ? 200 + 800 * Math.min(1, par[id] / len) ** 2 : 0;
  total += pts; if (len > 0) lenSum += len; else fails++;
  console.log(`${id} par ${par[id]} len ${len} ${ok ? 'OK' : 'FAIL'}` + ` ${dt}ms ${(used / 1e6).toFixed(1)}M nodes ${(used / (dt / 1000) / 1e6).toFixed(1)}M/s pts ${pts.toFixed(0)} | ${moves.join(' ')}`);
}
const wall = (Date.now() - t0) / 1000;
console.log(`avg len ${(lenSum / (10 - fails)).toFixed(2)} score ${(total / 10).toFixed(0)} fails ${fails} wall ${wall.toFixed(2)}s nodes ${(nodes / 1e6).toFixed(0)}M rate ${(nodes / wall / 1e6).toFixed(1)}M/s`);
