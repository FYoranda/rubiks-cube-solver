// score a host run: reads "len NN OK|FAIL" lines, applies the practice par table, prints the score
import { readFileSync } from 'node:fs';
const par = { i001: 14, i002: 15, i003: 14, i004: 14, i005: 16, i006: 14, i007: 14, i008: 15, i009: 16, i010: 15 };
const ids = Object.keys(par).sort();
const txt = readFileSync(process.argv[2], 'utf8');
const lens = [];
for (const line of txt.split('\n')) {
  const m = line.match(/^len\s+(-?\d+)\s+(OK|FAIL)/);
  if (m) lens.push([Number(m[1]), m[2] === 'OK']);
}
let sum = 0, pts = 0, fails = 0, ok = 0;
lens.forEach(([len, good], i) => {
  const p = par[ids[i]];
  if (!good || len <= 0) { fails++; return; }
  ok++;
  sum += len;
  pts += 200 + 800 * Math.min(1, p / len) ** 2;
});
const score = Math.round(1000 * pts / 10) / 1;
console.log(`cubes ${lens.length} ok ${ok} fails ${fails} mean ${(sum / Math.max(ok, 1)).toFixed(2)} score ${Math.round(pts * 100)}`);
console.log('lens ' + lens.map((l) => l[0]).join(' '));
