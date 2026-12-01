// one cube, big budget, print stage counters (scratch tool)
import { readFileSync } from 'node:fs';
const wasm = process.argv[2], id = process.argv[3] ?? 'i003', budget = Number(process.argv[4] ?? 200e6);
const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync(wasm)), {}).exports;
e.initTables();
const s = readFileSync(`/home/ubuntu/makefun/kit79/practice/input/${id}/cube.txt`, 'utf8').trim();
const m = new Uint8Array(e.memory.buffer, e.inbuf(), 54);
for (let i = 0; i < 54; i++) m[i] = s.charCodeAt(i);
const t = Date.now();
const len = e.solve(budget);
const g = (k) => { try { return e.dbgStep(k); } catch { return '-'; } };
console.log(`${id} len ${len} ${Date.now() - t}ms nodes ${e.nodeCount()}`);
const tn = e.traceCount(); const tp = new Uint8Array(e.memory.buffer, e.tracePtr(), tn);
console.log('trace', [...tp].join(','));
console.log(`aimCalls ${g(11)} aimHits ${g(12)} aimDepths ${g(13)} tries ${g(14)} leaves ${g(15)} shaveTries ${g(9)} shaveHits ${g(10)}`);
