// coordinate/table debug: solved cube, one move, and a practice cube
import { readFileSync } from 'node:fs';
const bytes = readFileSync('/home/ubuntu/bot-wasm/solver.wasm');
const inst = new WebAssembly.Instance(new WebAssembly.Module(bytes), {});
const e = inst.exports;
let t = Date.now(); e.initTables(); console.log('tables', Date.now() - t, 'ms');
const names = ['U', 'R', 'F', 'D', 'L', 'B'];
// solved facelets: U*9 R*9 F*9 D*9 L*9 B*9
const solved = 'U'.repeat(9) + 'R'.repeat(9) + 'F'.repeat(9) + 'D'.repeat(9) + 'L'.repeat(9) + 'B'.repeat(9);
const set = (s) => { const m = new Uint8Array(e.memory.buffer, e.inbuf(), 54); for (let i = 0; i < 54; i++) m[i] = s.charCodeAt(i); };
for (const [label, s] of [['solved', solved], ['practice i001', readFileSync('/home/ubuntu/makefun/kit79/practice/input/i001/cube.txt', 'utf8').trim()]]) {
  set(s);
  const ptr = e.dbg();
  const d = [...new Int32Array(e.memory.buffer, ptr, 14)];
  console.log(label, JSON.stringify(d));
}
console.log('selftest bad', e.selfTest());
