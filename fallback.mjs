// Rubik's Cube solver, two-phase (Kociemba) in plain JS on the cubie model, half-turn metric.
// Deterministic: every search is bounded by a node count, never the clock. Budget is shared over the set,
// and what a cube leaves unspent goes to the cubes after it.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';


// ---------------------------------------------------------------- cubie model
const FACES = 'URFDLB';
const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

class Cube {
  constructor(o) {
    if (o) { this.cp = o.cp.slice(); this.co = o.co.slice(); this.ep = o.ep.slice(); this.eo = o.eo.slice(); }
    else {
      this.cp = [0, 1, 2, 3, 4, 5, 6, 7]; this.co = [0, 0, 0, 0, 0, 0, 0, 0];
      this.ep = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]; this.eo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    }
  }
  cornerMultiply(m) {
    const cp = new Array(8), co = new Array(8);
    for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = this.cp[from]; co[to] = (this.co[from] + m.co[to]) % 3; }
    this.cp = cp; this.co = co; return this;
  }
  edgeMultiply(m) {
    const ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = this.ep[from]; eo[to] = (this.eo[from] + m.eo[to]) % 2; }
    this.ep = ep; this.eo = eo; return this;
  }
  turn(m) { const f = BASIC[(m / 3) | 0]; for (let k = 0; k <= m % 3; k++) this.cornerMultiply(f).edgeMultiply(f); return this; }
  apply(ms) { for (const m of ms) this.turn(m); return this; }
  clone() { return new Cube(this); }
  isSolved() {
    for (let i = 0; i < 8; i++) if (this.cp[i] !== i || this.co[i] !== 0) return false;
    for (let i = 0; i < 12; i++) if (this.ep[i] !== i || this.eo[i] !== 0) return false;
    return true;
  }
  toFacelets() {
    const out = new Array(54);
    for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
    for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + this.co[i]) % 3]] = CORNER_COLOR[this.cp[i]][n];
    for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + this.eo[i]) % 2]] = EDGE_COLOR[this.ep[i]][n];
    return out.join('');
  }
  static fromFacelets(s) {
    if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
    for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
    const c = new Cube(), seenC = new Set();
    for (let i = 0; i < 8; i++) {
      let ori = 0;
      while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
      if (ori === 3) return null;
      const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]], col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
      const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
      if (j < 0 || seenC.has(j)) return null;
      seenC.add(j); c.cp[i] = j; c.co[i] = ori;
    }
    const seenE = new Set();
    for (let i = 0; i < 12; i++) {
      const a = s[EDGE_FACELET[i][0]], b = s[EDGE_FACELET[i][1]];
      let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b), o = 0;
      if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
      if (j < 0 || seenE.has(j)) return null;
      seenE.add(j); c.ep[i] = j; c.eo[i] = o;
    }
    if (c.toFacelets() !== s) return null;
    return c;
  }
}

const moveName = (m) => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------- coordinates
const Cnk = (n, k) => { if (n < k) return 0; if (k > n / 2) k = n - k; let s = 1; for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; } return s; };
const factorial = (n) => { let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
const rotateLeft = (a, l, r) => { const t = a[l]; for (let i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; };
const rotateRight = (a, l, r) => { const t = a[r]; for (let i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; };

function permutationIndex(corners, start, end, fromEnd = false) {
  const maxOur = end - start, maxB = factorial(maxOur + 1), maxAll = corners ? 7 : 11, name = corners ? 'cp' : 'ep';
  const our = new Array(maxOur + 1).fill(0);
  return {
    set(cube, index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB, a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = -1;
      for (let j = 1; j <= maxOur; j++) { let k = b % (j + 1); b = (b / (j + 1)) | 0; while (k > 0) { rotateRight(our, 0, j); k--; } }
      let x = maxOur;
      if (fromEnd) {
        for (let j = 0; j <= maxAll; j++) { const c = Cnk(maxAll - j, x + 1); if (a - c >= 0) { perm[j] = our[maxOur - x]; a -= c; x--; } }
      } else {
        for (let j = maxAll; j >= 0; j--) { const c = Cnk(j, x + 1); if (a - c >= 0) { perm[j] = our[x]; a -= c; x--; } }
      }
      return cube;
    },
    get(cube) {
      const perm = cube[name];
      for (let i = 0; i <= maxOur; i++) our[i] = -1;
      let a = 0, b = 0, x = 0;
      if (fromEnd) {
        for (let j = maxAll; j >= 0; j--) if (start <= perm[j] && perm[j] <= end) { a += Cnk(maxAll - j, x + 1); our[maxOur - x] = perm[j]; x++; }
      } else {
        for (let j = 0; j <= maxAll; j++) if (start <= perm[j] && perm[j] <= end) { a += Cnk(j, x + 1); our[x] = perm[j]; x++; }
      }
      for (let j = maxOur; j >= 0; j--) { let k = 0; while (our[j] !== start + j) { rotateLeft(our, 0, j); k++; } b = (j + 1) * b + k; }
      return a * maxB + b;
    },
  };
}

const COORD = {
  twist: {
    set(c, v) { let p = 0; for (let i = 6; i >= 0; i--) { const o = v % 3; v = (v / 3) | 0; c.co[i] = o; p += o; } c.co[7] = (3 - (p % 3)) % 3; return c; },
    get(c) { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + c.co[i]; return v; },
  },
  flip: {
    set(c, v) { let p = 0; for (let i = 10; i >= 0; i--) { const o = v % 2; v = (v / 2) | 0; c.eo[i] = o; p += o; } c.eo[11] = (2 - (p % 2)) % 2; return c; },
    get(c) { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + c.eo[i]; return v; },
  },
  URFtoDLF: permutationIndex(true, 0, 5),
  URtoUL: permutationIndex(false, 0, 2),
  UBtoDF: permutationIndex(false, 3, 5),
  URtoDF: permutationIndex(false, 0, 5),
  FRtoBR: permutationIndex(false, 8, 11, true),
};

const cornerParity = (c) => { let s = 0; for (let i = 7; i >= 1; i--) for (let j = i - 1; j >= 0; j--) if (c.cp[j] > c.cp[i]) s++; return s % 2; };

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE1 = 495, N_SLICE2 = 24;
const N_FRtoBR = 11880, N_URFtoDLF = 20160, N_URtoDF = 20160, N_URtoUL = 1320, N_UBtoDF = 1320;

const PARITY_MOVE = [
  [1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1],
  [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0],
];
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;
const P1_FACES = [0, 1, 2, 3, 4, 5];
const P1_POW = [0, 1, 2];
const NEXT1 = Array.from({ length: 7 }, (_, last) => {
  const out = [];
  for (const face of P1_FACES) if (last === 6 || (face !== last && face !== last - 3)) for (const p of P1_POW) out.push(face * 3 + p);
  return Int8Array.from(out);
});
const NEXT2 = Array.from({ length: 7 }, (_, last) => Int8Array.from(MOVES2.filter((m) => last === 6 || (((m / 3) | 0) !== last && ((m / 3) | 0) !== last - 3))));

const T = {};

function moveTable(corners, coord, size) {
  const table = new Int32Array(size * 18);
  const cube = new Cube();
  const apply = corners ? 'cornerMultiply' : 'edgeMultiply';
  for (let i = 0; i < size; i++) {
    COORD[coord].set(cube, i);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) { cube[apply](BASIC[j]); table[i * 18 + j * 3 + k] = COORD[coord].get(cube); }
      cube[apply](BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let front = new Int32Array(size), back = new Int32Array(size);
  front[0] = 0;
  let n = 1, depth = 0;
  while (n) {
    let m2 = 0;
    for (let q = 0; q < n; q++) {
      const i = front[q];
      for (let m = 0; m < 18; m++) { const j = next(i, m); if (table[j] === 255) { table[j] = depth + 1; back[m2++] = j; } }
    }
    const t = front; front = back; back = t; n = m2; depth++;
  }
  return table;
}

function initTables() {
  T.twist = moveTable(true, 'twist', N_TWIST);
  T.flip = moveTable(false, 'flip', N_FLIP);
  T.FRtoBR = moveTable(false, 'FRtoBR', N_FRtoBR);
  T.URFtoDLF = moveTable(true, 'URFtoDLF', N_URFtoDLF);
  T.URtoDF = moveTable(false, 'URtoDF', N_URtoDF);
  T.URtoUL = moveTable(false, 'URtoUL', N_URtoUL);
  T.UBtoDF = moveTable(false, 'UBtoDF', N_UBtoDF);
  T.merge = new Int32Array(336 * 336);
  const a = new Cube(), b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x); COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) { if (a.ep[i] !== -1) { if (b.ep[i] !== -1) { v = -1; break; } b.ep[i] = a.ep[i]; } }
      T.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  if (process.env.TF !== '0') T.tf = pruningTable(N_FLIP * N_TWIST, (i, m) => T.flip[((i / N_TWIST) | 0) * 18 + m] * N_TWIST + T.twist[(i % N_TWIST) * 18 + m]);
  T.sliceTwist = pruningTable(N_SLICE1 * N_TWIST, (i, m) => T.twist[((i / N_SLICE1) | 0) * 18 + m] * N_SLICE1 + ((T.FRtoBR[(i % N_SLICE1) * 24 * 18 + m] / 24) | 0));
  T.sliceFlip = pruningTable(N_SLICE1 * N_FLIP, (i, m) => T.flip[((i / N_SLICE1) | 0) * 18 + m] * N_SLICE1 + ((T.FRtoBR[(i % N_SLICE1) * 24 * 18 + m] / 24) | 0));
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, (i, m) => {
    const par = i % 2, sl = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[sl * 18 + m]) * 2 + PARITY_MOVE[par][m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, (i, m) => {
    const par = i % 2, sl = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[sl * 18 + m]) * 2 + PARITY_MOVE[par][m];
  });
}

const dist1 = (flip, twist, slice) => {
  const a = T.tf[flip * N_TWIST + twist];
  const b = T.sliceTwist[twist * N_SLICE1 + slice];
  const c = T.sliceFlip[flip * N_SLICE1 + slice];
  return a > b ? (a > c ? a : c) : (b > c ? b : c);
};
const dist2 = (d, c, s, p) =>
  Math.max(T.sliceURtoDFParity[(N_SLICE2 * d + s) * 2 + p], T.sliceURFtoDLFParity[(N_SLICE2 * c + s) * 2 + p]);

// ---------------------------------------------------------------- search
// One phase-1 depth d1 in [d1lo,d1hi] per target length; phase 2 exact (target-d1), capped per join.
// Returns the phase-1/2 nodes spent.
function search(cube, target, budget, d1lo, d1hi, cap, onFound) {
  const flip0 = COORD.flip.get(cube), twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube), slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube), urtoul0 = COORD.URtoUL.get(cube), ubtodf0 = COORD.UBtoDF.get(cube);
  const path = new Int8Array(64);
  const CM = new Int32Array(64 * 27), CH = new Int32Array(64 * 27);
  const CF = new Int32Array(64 * 27), CT = new Int32Array(64 * 27), CS = new Int32Array(64 * 27);
  let spent = 0, stop = false, p2spent = 0;

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > budget) { stop = true; return false; }
    if (++p2spent > cap) return false;
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop || p2spent > cap) return false;
    }
    return false;
  }

  function join(d1) {
    let urftodlf = urftodlf0, frtobr = frtobr0, parity = parity0, urtoul = urtoul0, ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m]; frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m]; urtoul = T.URtoUL[urtoul * 18 + m]; ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    if (T.merge[urtoul * 336 + ubtodf] < 0) return;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2 = target - d1;
    p2spent = 0;
    if (phase2(d1, d2, T.merge[urtoul * 336 + ubtodf], urftodlf, frtobr, parity, last)) {
      onFound(Array.from(path.subarray(0, target)));
      stop = true;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > budget) { stop = true; return; }
    if (togo === 0) { if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) join(depth); return; }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    const n = next.length, off = depth * 27;
    for (let k = 0; k < n; k++) {
      const m = next[k];
      const f2 = T.flip[flip * 18 + m], t2 = T.twist[twist * 18 + m], s2 = (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0;
      const h = dist1(f2, t2, s2);
      let j = k;
      while (j > 0 && CH[off + j - 1] > h) { CH[off + j] = CH[off + j - 1]; CM[off + j] = CM[off + j - 1]; CF[off + j] = CF[off + j - 1]; CT[off + j] = CT[off + j - 1]; CS[off + j] = CS[off + j - 1]; j--; }
      CH[off + j] = h; CM[off + j] = m; CF[off + j] = f2; CT[off + j] = t2; CS[off + j] = s2;
    }
    for (let k = 0; k < n; k++) {
      const m = CM[off + k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, CF[off + k], CT[off + k], CS[off + k], (m / 3) | 0);
      if (stop) return;
    }
  }

  const lb = Math.max(dist1(flip0, twist0, slice0), d1lo);
  for (let d1 = lb; d1 <= Math.min(d1hi, target) && !stop; d1++) phase1(0, d1, flip0, twist0, slice0, 6);
  return spent;
}

// Best-first-ish improvement: phase 2 tries every depth from its lower bound, bounded by the current best.
function refine(cube, bestLen, budget, capIn, onFound, seed = 0, rot = 0) {
  let cap = capIn;
  let rs = (seed * 2654435761 + 12345) >>> 0 || 7;
  const rnd = () => { rs ^= rs << 13; rs >>>= 0; rs ^= rs >>> 17; rs ^= rs << 5; rs >>>= 0; return rs; };
  const flip0 = COORD.flip.get(cube), twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube), slice0 = (frtobr0 / 24) | 0;
  const parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube), urtoul0 = COORD.URtoUL.get(cube), ubtodf0 = COORD.UBtoDF.get(cube);
  const path = new Int8Array(64);
  const CM = new Int32Array(64 * 27), CH = new Int32Array(64 * 27);
  const PM = new Int32Array(64 * 27), PH = new Int32Array(64 * 27), PC = new Int32Array(64 * 27), PS = new Int32Array(64 * 27), PP = new Int32Array(64 * 27), PD = new Int32Array(64 * 27);
  const CF = new Int32Array(64 * 27), CT = new Int32Array(64 * 27), CS = new Int32Array(64 * 27);
  let spent = 0, stop = false, p2spent = 0, cur = bestLen, hitD1 = 99, startD1 = 0;

  function phase2(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > budget) { stop = true; return false; }
    if (++p2spent > cap) return false;
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
      if (stop || p2spent > cap) return false;
    }
    return false;
  }

  function join(d1) {
    let urftodlf = urftodlf0, frtobr = frtobr0, parity = parity0, urtoul = urtoul0, ubtodf = ubtodf0;
    for (let i = 0; i < d1; i++) {
      const m = path[i];
      urftodlf = T.URFtoDLF[urftodlf * 18 + m]; frtobr = T.FRtoBR[frtobr * 18 + m];
      parity = PARITY_MOVE[parity][m]; urtoul = T.URtoUL[urtoul * 18 + m]; ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const last = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(urtodf, urftodlf, frtobr, parity);
    if (d1 + d2min >= cur) return;
    let c2 = 3000;
    for (let d2 = d2min; d1 + d2 < cur; d2++) {
      p2spent = 0; cap = c2;
      if (phase2(d1, d2, urtodf, urftodlf, frtobr, parity, last)) {
        cur = d1 + d2;
        hitD1 = d1;
        onFound(Array.from(path.subarray(0, cur)));
        return;
      }
      if (stop) return;
      c2 = c2 * 4 > 40000 ? 40000 : c2 * 4;
    }
  }

  function phase1(depth, togo, flip, twist, slice, last) {
    if (++spent > budget) { stop = true; return; }
    if (togo === 0) { if (dist1(flip, twist, slice) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) join(depth); return; }
    if (dist1(flip, twist, slice) > togo) return;
    const next = NEXT1[last];
    // children in ascending order of dist1: joins that can finish short come first
    const n = next.length, off = depth * 27;
    for (let k = 0; k < n; k++) CM[off + k] = next[k];
    if (rot && depth === 0) { const r = rot % n; for (let k = 0; k < r; k++) CM[off + n + k] = CM[off + k]; for (let k = 0; k < n - r; k++) CM[off + k] = CM[off + r + k]; for (let k = 0; k < r; k++) CM[off + n - r + k] = CM[off + n + k]; }
    if (seed) for (let k = n - 1; k > 0; k--) { const j = rnd() % (k + 1); const t = CM[off + k]; CM[off + k] = CM[off + j]; CM[off + j] = t; }
    for (let k = 0; k < n; k++) {
      const m = CM[off + k];
      const f2 = T.flip[flip * 18 + m], t2 = T.twist[twist * 18 + m], s2 = (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0;
      const h = dist1(f2, t2, s2);
      let j = k;
      while (j > 0 && CH[off + j - 1] > h) { CH[off + j] = CH[off + j - 1]; CM[off + j] = CM[off + j - 1]; CF[off + j] = CF[off + j - 1]; CT[off + j] = CT[off + j - 1]; CS[off + j] = CS[off + j - 1]; j--; }
      CH[off + j] = h; CM[off + j] = m; CF[off + j] = f2; CT[off + j] = t2; CS[off + j] = s2;
    }
    for (let k = 0; k < n; k++) {
      const m = CM[off + k];
      path[depth] = m;
      phase1(depth + 1, togo - 1, CF[off + k], CT[off + k], CS[off + k], (m / 3) | 0);
      if (stop) return;
    }
  }

  const lb = Math.max(dist1(flip0, twist0, slice0), Number(process.env.START ?? 0));
  while (!stop) {
    const before = cur, from = startD1;
    for (let d1 = from; d1 < cur && !stop; d1++) { phase1(0, d1, flip0, twist0, slice0, 6); if (cur < before) break; }
    if (cur === before) break;
    startD1 = Math.max(lb, hitD1 - 1);
  }
  return spent;
}

// A cheap seed: walk phase 1 downhill by dist1, then finish phase 2 optimally.
function seedGreedy(cube, budget, onFound) {
  const flip0 = COORD.flip.get(cube), twist0 = COORD.twist.get(cube);
  const frtobr0 = COORD.FRtoBR.get(cube), slice0 = (frtobr0 / 24) | 0;
  let flip = flip0, twist = twist0, slice = slice0, last = 6, d1 = 0;
  const path = new Int8Array(64);
  while (d1 < 15 && dist1(flip, twist, slice) > 0) {
    const next = NEXT1[last];
    let bm = -1, bh = 99, bf = 0, bt = 0, bs = 0;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const f2 = T.flip[flip * 18 + m], t2 = T.twist[twist * 18 + m], s2 = (T.FRtoBR[slice * 24 * 18 + m] / 24) | 0;
      const h = dist1(f2, t2, s2);
      if (h < bh) { bh = h; bm = m; bf = f2; bt = t2; bs = s2; }
    }
    if (bm < 0) return;
    path[d1++] = bm; last = (bm / 3) | 0; flip = bf; twist = bt; slice = bs;
  }
  if (dist1(flip, twist, slice) !== 0) return;
  const c2 = cube.clone();
  for (let i = 0; i < d1; i++) c2.turn(path[i]);
  const tail = phase2Only(c2, budget);
  if (!tail) return;
  onFound([...Array.from(path.subarray(0, d1)), ...tail]);
}

// optimal phase-2-only solve of a cube already in <U,D,R2,F2,L2,B2>
function phase2Only(cube, budget) {
  const frtobr0 = COORD.FRtoBR.get(cube), parity0 = cornerParity(cube);
  const urftodlf0 = COORD.URFtoDLF.get(cube), urtoul0 = COORD.URtoUL.get(cube), ubtodf0 = COORD.UBtoDF.get(cube);
  const urtodf0 = T.merge[urtoul0 * 336 + ubtodf0];
  if (urtodf0 < 0) return null;
  const path = new Int8Array(32);
  let spent = 0, found = null;
  const dmin = dist2(urtodf0, urftodlf0, frtobr0, parity0);
  function dfs(depth, togo, urtodf, urftodlf, frtobr, parity, last) {
    if (++spent > budget) return false;
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, parity) === 0;
    if (dist2(urtodf, urftodlf, frtobr, parity) > togo) return false;
    const next = NEXT2[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (dfs(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[parity][m], (m / 3) | 0)) return true;
    }
    return false;
  }
  for (let d2 = dmin; d2 < 18; d2++) if (dfs(0, d2, urtodf0, urftodlf0, frtobr0, parity0, 6)) { found = Array.from(path.subarray(0, d2)); break; }
  return found;
}

// ---------------------------------------------------------------- solution cleanup
function cleanup(cube, moves) {
  const out = [];
  for (const m of moves) {
    const face = (m / 3) | 0;
    if (out.length) {
      const lastM = out[out.length - 1];
      if (((lastM / 3) | 0) === face) {
        out.pop();
        const q = (lastM % 3 + 1 + m % 3 + 1) % 4;   // quarter turns, mod 4
        if (q !== 0) out.push(face * 3 + q - 1);
        continue;
      }
    }
    out.push(m);
  }
  return out;
}

// ---------------------------------------------------------------- driver
const TOTAL_NODES = Number(process.env.TOTAL ?? 80) * 1e6;
const CAP = Number(process.env.CAP ?? 20000);

const pool = { left: 0, cubes: 1 };

function solveCube(cube) {
  if (cube.isSolved()) return [];
  let best = null;
  const take = (moves) => { if (!best || moves.length < best.length) { best = moves; if (process.env.DEBUG) console.error(`    best ${moves.length}`); } };
  const share = Math.max(2e6, Math.floor(pool.left / Math.max(1, pool.cubes)));
  const cap = CAP;
  let used = 0;
  const dbg = (tag, n) => { used += n; if (process.env.DEBUG) console.error(`  ${tag} ${n}`); };

  // a first solution: cheap greedy walk, then (only if that fails) a real search
  const seedB = Math.floor(share * Number(process.env.SEEDF ?? 1));
  dbg('seed', refine(cube, 22, Math.min(seedB, share - used), cap, take));
  // shorten: aim one move under the best, then refine freely
  for (let round = 0; round < Number(process.env.ROUNDS ?? 0) && best && best.length > 14; round++) {
    const room = share - used;
    if (room < 400e3) break;
    const target = best.length - 1;
    let got = null;
    dbg('target', search(cube, target, Math.floor(room * (Number(process.env.TFRAC ?? 50) / 100)), target - Number(process.env.WLO ?? 8), target - Number(process.env.WHI ?? 6), cap, (mv) => { got = mv; }));
    if (process.env.DEBUG) console.error(`    target ${target} -> ${got ? got.length : 'NONE'} (room ${room})`);
    if (got) take(got); else break;
  }
  if (!best) { dbg('retry', refine(cube, 24, 8e6, 200000, take)); }
  if (!best) { dbg('retry2', refine(cube, 26, 30e6, 1e6, take)); }
  const passes = Number(process.env.PASSES ?? 1);
  for (let pass = 0; pass < passes; pass++) {
    const room = share - used;
    if (!best || room < 300e3) break;
    dbg('refine', refine(cube, best.length, Math.floor(room / (passes - pass)), cap, take, 0, pass));
  }
  if (!best) seedGreedy(cube, 3e5, take);
  if (!best) dbg('last', refine(cube, 26, Math.max(30e6, share - used), 1e6, take));
  pool.left -= used;
  return best;
}


// ---------------------------------------------------------------- exported API
let tablesReady = false;
export function ready() { if (!tablesReady) { initTables(); tablesReady = true; } }

// solve one facelet string with its own node budget; move indices or null
export function solveOne(facelets, budget) {
  ready();
  const cube = Cube.fromFacelets(facelets);
  if (!cube) return null;
  const prev = { left: pool.left, cubes: pool.cubes };
  pool.left = budget; pool.cubes = 1;
  let out = null;
  try { out = solveCube(cube); } finally { pool.left = prev.left; pool.cubes = prev.cubes; }
  if (!out) return null;
  out = cleanup(cube, out);
  return cube.clone().apply(out).isSolved() ? out : null;
}

export function verify(facelets, moves) {
  const cube = Cube.fromFacelets(facelets);
  if (!cube) return false;
  for (const m of moves) cube.turn(m);
  return cube.isSolved();
}

export { moveName };
