import { readFileSync } from 'node:fs';
const e = new WebAssembly.Instance(new WebAssembly.Module(readFileSync('/home/ubuntu/bot-wasm/solver.wasm')), {}).exports;
e.initTables();
const s = readFileSync('/home/ubuntu/makefun/kit79/practice/input/i001/cube.txt','utf8').trim();
const m = new Uint8Array(e.memory.buffer, e.inbuf(), 54); for (let i=0;i<54;i++) m[i]=s.charCodeAt(i);
for (let k=0;k<9;k++) { try { console.log(k, e.dbgStep(k)); } catch (x) { console.log(k, 'CRASH', x.message); } }
