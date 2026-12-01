// wasm measuring harness: solve the practice set in the real engine, verify, score, time it.
import { readFileSync } from 'node:fs';
import { Cube } from '/home/ubuntu/makefun/kit79/baselines/two-phase/cube.mjs';

const wasm = process.argv[2] ?? '/tmp/w1.wasm';
const budget = Number(process.argv[3] ?? 30e6);
const out = process.argv[4] ?? '/tmp/wtest.txt';
const par = { i001: 14, i002: 15, i003: 14, i004: 14, i005: 16, i006: 14, i007: 14, i008: 15, i009: 16, i010: 15 };
const names = ['U', 'R', 'F', 'D', 'L', 'B'];
const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm)), {}).exports;
const t0 = Date.now();
e.initTables();
if (!process.env.NOOPT) { if (e.initEp) e.initEp(); if (e.initOpt) e.initOpt(); }
const init = Date.now() - t0;
let lines = [`init ${init} ms`];
let pts = 0, sum = 0, fails = 0, nodes = 0;
const tStart = Date.now();
const only = process.env.ONLY;
for (const id of Object.keys(par).sort().filter((x) => !only || x === only)) {
  const s = readFileSync(`/home/ubuntu/makefun/kit79/practice/input/${id}/cube.txt`, 'utf8').trim();
  const mem = new Uint8Array(e.memory.buffer, e.inbuf(), 54);
  for (let i = 0; i < 54; i++) mem[i] = s.charCodeAt(i);
  const n0 = e.nodeCount();
  const a = Date.now();
  const len = e.solve(budget);
  const dt = Date.now() - a;
  const used = e.nodeCount() - n0;
  nodes += used;
  const mv = [...new Uint8Array(e.memory.buffer, e.outPtr(), Math.max(len, 0))];
  const c = Cube.fromFacelets(s);
  if (len > 0) c.apply(mv);
  const ok = len >= 0 && c.isSolved();
  const p = par[id];
  const score = ok && len > 0 ? 200 + 800 * Math.min(1, p / len) ** 2 : 0;
  pts += score;
  if (ok) sum += len; else fails++;
  lines.push(`${id} par ${p} len ${len} ${ok ? 'OK' : 'FAIL'} ${dt}ms ${(used / 1e6).toFixed(1)}M ${(used / dt / 1e3).toFixed(1)}M/s ${mv.map((m) => names[(m / 3) | 0] + ['', '2', "'"][m % 3]).join(' ')}`);
  console.log(lines[lines.length - 1]);
}
const wall = Date.now() - tStart;
if (e.leafCount && !e.leafStats) console.log('HEAD leaves ' + e.leafCount() + ' tries ' + e.tryCount() + ' skips ' + e.skipCount());
if (e.leafStats) console.log('leaves ' + e.leafStats(0) + ' bad ' + e.leafStats(1) + ' tries ' + e.trySkips(0) + ' skips ' + e.trySkips(1));

lines.push(`score ${Math.round(pts * 100)} mean ${(sum / Math.max(1, 10 - fails)).toFixed(2)} fails ${fails} wall ${wall}ms init ${init}ms nodes ${nodes}`);
console.log(lines[lines.length - 1]);
const fs = await import('node:fs');
fs.writeFileSync(out, lines.join('\n') + '\n');
