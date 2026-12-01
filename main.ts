// Rubik's Cube solver: two-phase (Kociemba) over the cubie model, half-turn metric.
// Phase 1 is enumerated by depth; every phase-1 endpoint carries the phase-2 lower bound, and the
// endpoints are drained shortest-total-first from bins, so the search runs best-first over joins
// instead of over raw DFS order. Deterministic: every search is bounded by a node count, never the
// clock; the set's node pool is shared cube by cube and what a cube leaves unspent goes forward.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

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
  constructor() {
    this.cp = new Uint8Array(8); this.co = new Uint8Array(8);
    this.ep = new Uint8Array(12); this.eo = new Uint8Array(12);
    for (let i = 0; i < 8; i++) this.cp[i] = i;
    for (let i = 0; i < 12; i++) this.ep[i] = i;
  }
  cornerMultiply(m) {
    const cp = new Uint8Array(8), co = new Uint8Array(8), ocp = this.cp, oco = this.co, mcp = m.cp, mco = m.co;
    for (let to = 0; to < 8; to++) { const from = mcp[to]; cp[to] = ocp[from]; co[to] = (oco[from] + mco[to]) % 3; }
    this.cp = cp; this.co = co; return this;
  }
  edgeMultiply(m) {
    const ep = new Uint8Array(12), eo = new Uint8Array(12), oep = this.ep, oeo = this.eo, mep = m.ep, meo = m.eo;
    for (let to = 0; to < 12; to++) { const from = mep[to]; ep[to] = oep[from]; eo[to] = (oeo[from] + meo[to]) % 2; }
    this.ep = ep; this.eo = eo; return this;
  }
  turn(m) { const f = BASIC[(m / 3) | 0]; for (let k = 0; k <= m % 3; k++) this.cornerMultiply(f).edgeMultiply(f); return this; }
  copyFrom(o) { this.cp.set(o.cp); this.co.set(o.co); this.ep.set(o.ep); this.eo.set(o.eo); return this; }
  clone() { return new Cube().copyFrom(this); }
  apply(ms) { for (let i = 0; i < ms.length; i++) this.turn(ms[i]); return this; }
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
  const our = new Int8Array(maxOur + 1);
  return {
    set(cube, index) {
      for (let i = 0; i <= maxOur; i++) our[i] = i + start;
      let b = index % maxB, a = (index / maxB) | 0;
      const perm = cube[name];
      for (let i = 0; i <= maxAll; i++) perm[i] = 255;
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

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_SLICE2 = 24;
const N_FRtoBR = 11880, N_URFtoDLF = 20160, N_URtoDF = 20160, N_URtoUL = 1320, N_UBtoDF = 1320;

const PARITY_MOVE = new Uint8Array([
  1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1, 1, 0, 1,
  0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0,
]);
// parity is carried as a byte index: PARITY_MOVE[par*18+m]
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

// Move ordering classes: a face is never turned twice in a row, and on one axis an opposite pair is
// always written low face first (U then D, R then L, F then B), so every axis product has one form.
const MOVE_FACE = new Uint8Array(18);
for (let m = 0; m < 18; m++) MOVE_FACE[m] = (m / 3) | 0;

function childListP1(last) {
  const out = [];
  for (let f = 0; f < 6; f++) if (last === 6 || (f !== last && f !== last - 3)) for (let p = 0; p < 3; p++) out.push(f * 3 + p);
  return Int8Array.from(out);
}
function childListP2(last) {
  const out = [];
  for (let f = 0; f < 6; f++) if (last === 6 || (f !== last && f !== last - 3)) for (const m of MOVES2) if (((m / 3) | 0) === f) out.push(m);
  return Int8Array.from(out);
}
const P1NEXT = [0, 1, 2, 3, 4, 5, 6].map(childListP1);
const P2NEXT = [0, 1, 2, 3, 4, 5, 6].map(childListP2);

const T = {};

function moveTable(coord, size, corners) {
  const table = new Uint16Array(size * 18);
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

// slice coordinate = FRtoBR / 24
function sliceTable() {
  const table = new Uint16Array(N_SLICE * 18);
  const cube = new Cube();
  for (let i = 0; i < N_SLICE; i++) {
    COORD.FRtoBR.set(cube, i * 24);
    for (let j = 0; j < 6; j++) {
      for (let k = 0; k < 3; k++) { cube.edgeMultiply(BASIC[j]); table[i * 18 + j * 3 + k] = (COORD.FRtoBR.get(cube) / 24) | 0; }
      cube.edgeMultiply(BASIC[j]);
    }
  }
  return table;
}

function pruningTable(size, moves, next) {
  const table = new Uint8Array(size).fill(255);
  table[0] = 0;
  let front = new Int32Array(size), back = new Int32Array(size);
  front[0] = 0;
  const nm = moves.length;
  let n = 1, depth = 0;
  while (n) {
    let m2 = 0;
    for (let q = 0; q < n; q++) {
      const i = front[q];
      for (let q2 = 0; q2 < nm; q2++) { const m = moves[q2]; const j = next(i, m); if (table[j] === 255) { table[j] = depth + 1; back[m2++] = j; } }
    }
    const t = front; front = back; back = t; n = m2; depth++;
  }
  return table;
}

function initTables() {
  T.twist = moveTable('twist', N_TWIST, true);
  T.flip = moveTable('flip', N_FLIP, false);
  T.FRtoBR = moveTable('FRtoBR', N_FRtoBR, false);
  T.URFtoDLF = moveTable('URFtoDLF', N_URFtoDLF, true);
  T.URtoDF = moveTable('URtoDF', N_URtoDF, false);
  T.URtoUL = moveTable('URtoUL', N_URtoUL, false);
  T.UBtoDF = moveTable('UBtoDF', N_UBtoDF, false);
  T.slice = sliceTable();
  T.merge = new Int32Array(336 * 336);
  const a = new Cube(), b = new Cube();
  for (let x = 0; x < 336; x++) {
    for (let y = 0; y < 336; y++) {
      COORD.URtoUL.set(a, x); COORD.UBtoDF.set(b, y);
      let v = 0;
      for (let i = 0; i < 8; i++) { if (a.ep[i] !== 255) { if (b.ep[i] !== 255) { v = -1; break; } b.ep[i] = a.ep[i]; } }
      T.merge[x * 336 + y] = v === -1 ? -1 : COORD.URtoDF.get(b);
    }
  }
  const ALLMOVES = Array.from({ length: 18 }, (_, m) => m);
  T.tf = pruningTable(N_FLIP * N_TWIST, ALLMOVES, (i, m) => T.flip[((i / N_TWIST) | 0) * 18 + m] * N_TWIST + T.twist[(i % N_TWIST) * 18 + m]);
  T.sliceTwist = pruningTable(N_SLICE * N_TWIST, ALLMOVES, (i, m) => T.twist[((i / N_SLICE) | 0) * 18 + m] * N_SLICE + T.slice[(i % N_SLICE) * 18 + m]);
  T.sliceFlip = pruningTable(N_SLICE * N_FLIP, ALLMOVES, (i, m) => T.flip[((i / N_SLICE) | 0) * 18 + m] * N_SLICE + T.slice[(i % N_SLICE) * 18 + m]);
  T.sliceURFtoDLFParity = pruningTable(N_SLICE2 * N_URFtoDLF * 2, MOVES2, (i, m) => {
    const par = i & 1, sl = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URFtoDLF[c * 18 + m] * N_SLICE2 + T.FRtoBR[sl * 18 + m]) * 2 + PARITY_MOVE[par * 18 + m];
  });
  T.sliceURtoDFParity = pruningTable(N_SLICE2 * N_URtoDF * 2, MOVES2, (i, m) => {
    const par = i & 1, sl = ((i / 2) | 0) % N_SLICE2, c = (i / 2 / N_SLICE2) | 0;
    return (T.URtoDF[c * 18 + m] * N_SLICE2 + T.FRtoBR[sl * 18 + m]) * 2 + PARITY_MOVE[par * 18 + m];
  });
}

const TF = () => T.tf, ST = () => T.sliceTwist, SF = () => T.sliceFlip, SUDP = () => T.sliceURtoDFParity, SUFP = () => T.sliceURFtoDLFParity;

const dist1 = (flip, twist, slice) => {
  const a = T.tf[flip * N_TWIST + twist];
  const b = T.sliceTwist[twist * N_SLICE + slice];
  const c = T.sliceFlip[flip * N_SLICE + slice];
  return a > b ? (a > c ? a : c) : (b > c ? b : c);
};
const dist2 = (d, c, s, p) =>
  Math.max(T.sliceURtoDFParity[(N_SLICE2 * d + s) * 2 + p], T.sliceURFtoDLFParity[(N_SLICE2 * c + s) * 2 + p]);

// ---------------------------------------------------------------- search
const MAXD = 14;
const MAXC = 500000;
const PER_BUCKET = Number(process.env.PB ?? 4000);
const path = new Int8Array(96);
const CHW = (MAXD + 1) * 18;
const CHM = new Int32Array(CHW), CHF = new Int32Array(CHW), CHT = new Int32Array(CHW), CHS = new Int32Array(CHW), CHH = new Uint8Array(CHW);
const cPath = new Uint8Array(MAXC * 13);
const STF = new Int32Array(40), STT = new Int32Array(40), STS = new Int32Array(40), STM = new Int8Array(40);
const cUrd = new Uint16Array(MAXC), cUrdl = new Uint16Array(MAXC), cFp = new Uint8Array(MAXC), cH = new Uint8Array(MAXC);
const cNext = new Int32Array(MAXC), cHead = new Int32Array(26);
const orderIdx = new Int32Array(MAXC);

class Search {
  constructor(budget) {
    this.budget = budget; this.spent = 0; this.stop = false;
    this.p2cap = 20000; this.p2spent = 0;
    this.best = 99; this.bestMoves = null; this.quick = false; this.found = false;
    this.collectEnd = Infinity; this.drainEnd = Infinity;
    this.nc = 0; this.curD = 0;
    this.flip0 = 0; this.twist0 = 0; this.slice0 = 0; this.par0 = 0;
    this.urdl0 = 0; this.uur0 = 0; this.ubd0 = 0;
  }

  setCube(cube) {
    this.flip0 = COORD.flip.get(cube); this.twist0 = COORD.twist.get(cube);
    this.slice0 = (COORD.FRtoBR.get(cube) / 24) | 0; this.par0 = cornerParity(cube);
    this.fb0 = COORD.FRtoBR.get(cube);
    this.urdl0 = COORD.URFtoDLF.get(cube);
    const ul = COORD.URtoUL.get(cube), ud = COORD.UBtoDF.get(cube);
    this.uur0 = ul; this.ubd0 = ud;
    this.urd0 = T.merge[ul * 336 + ud];
  }

  // -- phase-1 enumeration at one fixed depth, endpoints binned by total (depth + bound)
  collect(D, bound) {
    const buckets = cHead; buckets.fill(-1);
    this.found = false;
    this.curD = D; this.nc = 0;
    this.p1(0, D, this.flip0, this.twist0, this.slice0, 3, D, bound);
  }

  addCand(D, bound) {
    if (this.nc >= MAXC) return;
    let urdl = this.urdl0, frtobr = this.fb0, par = this.par0, urtoul = this.uur0, ubtodf = this.ubd0;
    for (let i = 0; i < D; i++) {
      const m = path[i];
      urdl = T.URFtoDLF[urdl * 18 + m]; frtobr = T.FRtoBR[frtobr * 18 + m];
      par = PARITY_MOVE[par * 18 + m]; urtoul = T.URtoUL[urtoul * 18 + m]; ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const h = dist2(urtodf, urdl, frtobr, par);
    const t = D + h;
    if (t >= bound || t >= 26) return;
    const i = this.nc++;
    const off = i * D;
    for (let k = 0; k < D; k++) cPath[off + k] = path[k];
    cUrd[i] = urtodf; cUrdl[i] = urdl; cFp[i] = frtobr * 2 + par; cH[i] = h;
    cNext[i] = cHead[t]; cHead[t] = i;
  }

  p1(depth, togo, flip, twist, slice, last, D, bound) {
    if (++this.spent > this.budget) { this.stop = true; return; }
    if (this.spent > this.collectEnd) return;
    if (togo === 0) {
      if (dist1(flip, twist, slice) === 0) {
        if (process.env.D2CHK && this.jq <= 2) {
          let wf = this.flip0, wt = this.twist0, ws = this.slice0; const wl = [];
          for (let i3 = 0; i3 < depth; i3++) { const mm = path[i3]; wf = T.flip[wf * 18 + mm]; wt = T.twist[wt * 18 + mm]; ws = T.slice[ws * 18 + mm]; wl.push(wf); }
          const po = (depth - 1) * 12;
          let pp = '';
          for (let q = 0; q < 15; q++) pp += `${moveName(CHM[po + q])}:${CHF[po + q]}/${T.flip[STF[depth - 1] * 18 + CHM[po + q]]} `;
          console.error(`   PARENTREG parentState ${STF[depth - 1]},${STT[depth - 1]},${STS[depth - 1]} ${pp}`);
          console.error(`   LEAF depth ${depth} state ${flip},${twist},${slice} pathwalk ${wf},${wt},${ws} path ${Array.from(path.subarray(0, depth)).join(',')} stm ${Array.from(STM.subarray(0, depth)).join(',')} stf ${Array.from(STF.subarray(0, depth)).join(',')}`);
        }
        if (this.quick) this.joinQuick(depth); else this.addCand(D, bound);
      }
      return;
    }
    if (dist1(flip, twist, slice) > togo) return;
    const next = P1NEXT[last];
    const n = next.length, off = depth * 18;
    for (let k = 0; k < n; k++) {
      const m = next[k];
      const f2 = T.flip[flip * 18 + m], t2 = T.twist[twist * 18 + m], s2 = T.slice[slice * 18 + m];
      const h = dist1(f2, t2, s2);
      let j = k;
      while (j > 0 && CHH[off + j - 1] > h) {
        CHH[off + j] = CHH[off + j - 1]; CHM[off + j] = CHM[off + j - 1]; CHF[off + j] = CHF[off + j - 1]; CHT[off + j] = CHT[off + j - 1]; CHS[off + j] = CHS[off + j - 1]; j--;
      }
      CHH[off + j] = h; CHM[off + j] = m; CHF[off + j] = f2; CHT[off + j] = t2; CHS[off + j] = s2;
    }
    if (process.env.D2CHK && depth === 1 && this.jq === 0) {
      let pairs = '';
      for (let q = 0; q < n; q++) pairs += `${moveName(CHM[off + q])}:${CHF[off + q]}/${T.flip[flip * 18 + CHM[off + q]]} `;
      console.error(`     SORT d${depth} off${off} n${n} parent ${flip},${twist},${slice} ${pairs}`);
    }
    for (let k = 0; k < n; k++) {
      const m = CHM[off + k];
      if (process.env.D2CHK && depth < 3 && this.jq === 0) console.error(`     d${depth} k${k} m${moveName(m)} f${CHF[off + k]} t${CHT[off + k]} s${CHS[off + k]} | from ${flip},${twist},${slice} -> ${T.flip[flip * 18 + m]},${T.twist[twist * 18 + m]},${T.slice[slice * 18 + m]}`);
      path[depth] = m; STM[depth] = m; STF[depth] = CHF[off + k]; STT[depth] = CHT[off + k]; STS[depth] = CHS[off + k];
      this.p1(depth + 1, togo - 1, CHF[off + k], CHT[off + k], CHS[off + k], MOVE_FACE[m], D, bound);
      if (this.stop || this.found) return;
    }
  }

  // a join found mid-DFS: phase 2 right away, a few depths from its bound, cheap caps
  joinQuick(D) {
    this.jq++;
    let urdl = this.urdl0, frtobr = this.fb0, par = this.par0, urtoul = this.uur0, ubtodf = this.ubd0;
    for (let i = 0; i < D; i++) {
      const m = path[i];
      urdl = T.URFtoDLF[urdl * 18 + m]; frtobr = T.FRtoBR[frtobr * 18 + m];
      par = PARITY_MOVE[par * 18 + m]; urtoul = T.URtoUL[urtoul * 18 + m]; ubtodf = T.UBtoDF[ubtodf * 18 + m];
    }
    const urtodf = T.merge[urtoul * 336 + ubtodf];
    if (urtodf < 0) return;
    const h = dist2(urtodf, urdl, frtobr, par);
    const last = D === 0 ? 6 : MOVE_FACE[path[D - 1]];
    if (process.env.D2CHK && this.jq <= 3) {
      const sq = new Cube();
      for (let i2 = 0; i2 < D; i2++) sq.turn(path[i2]);
      let line = `    jq${this.jq} D${D} h${h} best${this.best} urd${urtodf} ul${urtoul} ud${ubtodf} real ul${COORD.URtoUL.get(sq)} ud${COORD.UBtoDF.get(sq)} dist1 ${dist1(COORD.flip.get(sq), COORD.twist.get(sq), (COORD.FRtoBR.get(sq) / 24) | 0)} dflip ${COORD.flip.get(sq)} dtwist ${COORD.twist.get(sq)} dfslice ${(COORD.FRtoBR.get(sq) / 24) | 0} :`;
      let wf = this.flip0, wt = this.twist0, ws = this.slice0;
      for (let i2 = 0; i2 < D; i2++) { const mm = path[i2]; wf = T.flip[wf * 18 + mm]; wt = T.twist[wt * 18 + mm]; ws = T.slice[ws * 18 + mm]; }
      line += ` root ${this.flip0},${this.twist0},${this.slice0} walked ${wf},${wt},${ws} dist1 ${dist1(wf, wt, ws)} | `;
      console.error(line);
    }
    for (let d2 = h, extra = 0; D + d2 < this.best; d2++, extra++) {
      this.p2spent = 0; this.p2cap = extra === 0 ? 2000 : (extra === 1 ? 8000 : 30000);
      if (this.p2(D, d2, urtodf, urdl, frtobr, par, last)) {
        this.best = D + d2;
        this.bestMoves = Array.from(path.subarray(0, this.best));
        if (process.env.DEBUG) console.error(`    quick ${this.best}`);
        this.found = true;
        return;
      }
      if (this.stop) return;
    }
  }

  // exact phase-2 at depth `togo`
  p2(depth, togo, urtodf, urftodlf, frtobr, par, last) {
    if (++this.spent > this.budget) { this.stop = true; return false; }
    if (++this.p2spent > this.p2cap) return false;
    if (togo === 0) return dist2(urtodf, urftodlf, frtobr, par) === 0;
    if (dist2(urtodf, urftodlf, frtobr, par) > togo) return false;
    const next = P2NEXT[last];
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      path[depth] = m;
      if (this.p2(depth + 1, togo - 1, T.URtoDF[urtodf * 18 + m], T.URFtoDLF[urftodlf * 18 + m], T.FRtoBR[frtobr * 18 + m], PARITY_MOVE[par * 18 + m], MOVE_FACE[m])) return true;
      if (this.stop || this.p2spent > this.p2cap) return false;
    }
    return false;
  }

  // drain the bins shortest total first; a join is tried from its bound downward-room upward
  drain(D) {
    const buckets = cHead;
    for (let t = 0; t < 26; t++) {
      if (t >= this.best || this.spent > this.drainEnd) break;
      let tried = 0;
      for (let i = buckets[t]; i !== -1; i = cNext[i]) {
        if (t >= this.best || this.spent > this.drainEnd) break;
        if (++tried > PER_BUCKET) break;
        const h = cH[i];
        if (D + h >= this.best) continue;
        const urdl = cUrdl[i], fp = cFp[i], frtobr = fp >> 1, par = fp & 1, urtodf = cUrd[i];
        const last = D === 0 ? 6 : MOVE_FACE[cPath[i * D + D - 1]];
        const off = i * D;
        for (let k = 0; k < D; k++) path[k] = cPath[off + k];
        for (let d2 = h, extra = 0; d2 < h + 3 && D + d2 < this.best; d2++, extra++) {
          this.p2spent = 0; this.p2cap = extra === 0 ? 3000 : (extra === 1 ? 12000 : 50000);
          if (this.p2(D, d2, urtodf, urdl, frtobr, par, last)) {
            this.best = D + d2;
            this.bestMoves = Array.from(path.subarray(0, this.best));
            if (process.env.DEBUG) console.error(`    best ${this.best}`);
            break;
          }
          if (this.stop) return true;
        }
      }
    }
    return false;
  }

}

// ---------------------------------------------------------------- seed
// One cheap solution so the bins start with a bound: walk phase 1 downhill by dist1, then finish
// phase 2 optimally.
function seedGreedy(cube, budget, search) {
  let flip = search.flip0, twist = search.twist0, slice = search.slice0, last = 6, d1 = 0;
  let spent = 0;
  while (d1 < 16) {
    const h0 = dist1(flip, twist, slice);
    if (h0 === 0) break;
    const next = P1NEXT[last];
    let bm = -1, bh = 99, bf = 0, bt = 0, bs = 0;
    for (let k = 0; k < next.length; k++) {
      const m = next[k];
      const f2 = T.flip[flip * 18 + m], t2 = T.twist[twist * 18 + m], s2 = T.slice[slice * 18 + m];
      const h = dist1(f2, t2, s2);
      if (h < bh) { bh = h; bm = m; bf = f2; bt = t2; bs = s2; }
      spent++;
    }
    if (bm < 0) return spent;
    path[d1++] = bm; last = MOVE_FACE[bm]; flip = bf; twist = bt; slice = bs;
  }
  if (dist1(flip, twist, slice) !== 0) return spent;
  const c2 = cube.clone();
  for (let i = 0; i < d1; i++) c2.turn(path[i]);
  const urdl = COORD.URFtoDLF.get(c2), frtobr = COORD.FRtoBR.get(c2), par = cornerParity(c2);
  const urtodf = T.merge[COORD.URtoUL.get(c2) * 336 + COORD.UBtoDF.get(c2)];
  if (urtodf < 0) return spent;
  const h2 = dist2(urtodf, urdl, frtobr, par);
  const lastFace = d1 === 0 ? 6 : MOVE_FACE[path[d1 - 1]];
  for (let d2 = h2; d2 < h2 + 6 && d1 + d2 < 30; d2++) {
    search.p2spent = -1e9; search.p2cap = 400000;
    if (search.p2(d1, d2, urtodf, urdl, frtobr, par, lastFace)) { search.best = d1 + d2; search.bestMoves = Array.from(path.subarray(0, search.best)); break; }
  }
  return spent;
}

// ---------------------------------------------------------------- solution cleanup
function cleanup(moves) {
  const out = new Int8Array(64);
  let n = 0;
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i], face = (m / 3) | 0;
    if (n && ((out[n - 1] / 3) | 0) === face) {
      const q = (out[n - 1] % 3) + (m % 3) + 2;   // quarter turns mod 4
      n--;
      if (q % 4 !== 0) out[n++] = face * 3 + (q % 4) - 1;
      continue;
    }
    out[n++] = m;
  }
  return out.subarray(0, n);
}

// ---------------------------------------------------------------- driver
const TOTAL_NODES = Number(process.env.TOTAL ?? 200) * 1e6;

initTables();
if (process.env.CHECK) {
  {
    const c1 = new Cube(), c2 = new Cube();
    const pairs = [['flip', 'eo', N_FLIP, false], ['twist', 'co', N_TWIST, true], ['URtoUL', 'ep', N_URtoUL, false], ['UBtoDF', 'ep', N_UBtoDF, false], ['FRtoBR', 'ep', N_FRtoBR, false]];
    for (const [nm, , size, corners] of pairs) {
      let bad = 0;
      for (let x = 0; x < size; x += Math.max(1, (size / 60) | 0)) {
        for (let m = 0; m < 18; m++) {
          if (nm === 'FRtoBR') COORD.FRtoBR.set(c1, x); else COORD[nm].set(c1, x);
          COORD.FRtoBR.set(c2, x);
          if (corners) { c2.co.set(c1.co); c2.cp.set(c1.cp); }
          c2.ep.set(c1.ep); c2.eo.set(c1.eo);
          c2.turn(m);
          const want = COORD[nm].get(c2);
          if (T[nm === 'twist' ? 'twist' : nm][x * 18 + m] !== want) bad++;
          if (bad > 2) break;
        }
        if (bad > 2) break;
      }
      console.error(`table ${nm}: ${bad ? 'MISMATCH' : 'ok'}`);
    }
    // slice table
    let badS = 0;
    const c3 = new Cube();
    for (let x = 0; x < N_SLICE; x += 5) for (let m = 0; m < 18; m++) {
      COORD.FRtoBR.set(c3, x * 24); c3.turn(m);
      if (T.slice[x * 18 + m] !== (COORD.FRtoBR.get(c3) / 24 | 0)) { badS++; if (badS > 2) break; }
    }
    console.error(`table slice: ${badS ? 'MISMATCH' : 'ok'}`);
  }
  const sc = new Cube();
  console.error('dist1(solved)', dist1(0, 0, 0), 'dist2(solved)', dist2(0, 0, 0, 0));
  const sample = Cube.fromFacelets(readFileSync(join(I, 'i001', 'cube.txt'), 'utf8').trim());
  {
    // coordinate/table consistency: table-applied coords must equal coords of the moved cube
    const base = new Cube().apply([0, 4, 7, 9, 13, 16, 1, 10]);
    console.error('A', base.toFacelets(), Array.from(base.ep).join(','), Array.from(base.eo).join(','));
    const seq = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16, 0, 9];
    let ur = COORD.URtoDF.get(base); console.error('B1', ur);
    let urdl = COORD.URFtoDLF.get(base); console.error('B2', urdl);
    let fb = COORD.FRtoBR.get(base); console.error('B3', fb);
    let pr = cornerParity(base); console.error('B4', pr);
    const walk = base.clone();
    let ok = true;
    for (const m of seq) {
      walk.turn(m);
      ur = T.URtoDF[ur * 18 + m]; urdl = T.URFtoDLF[urdl * 18 + m]; fb = T.FRtoBR[fb * 18 + m]; pr = PARITY_MOVE[pr * 18 + m];
      if (ur !== COORD.URtoDF.get(walk) || urdl !== COORD.URFtoDLF.get(walk) || fb !== COORD.FRtoBR.get(walk) || pr !== cornerParity(walk)) { ok = false; console.error(`  mismatch at ${moveName(m)}: ${ur}/${COORD.URtoDF.get(walk)} ${urdl}/${COORD.URFtoDLF.get(walk)} ${fb}/${COORD.FRtoBR.get(walk)} ${pr}/${cornerParity(walk)}`); break; }
    }
    console.error('coord tables consistent:', ok);
    {
      const w2 = base.clone();
      let u3 = COORD.URtoDF.get(base), d3 = COORD.URFtoDLF.get(base), f3 = COORD.FRtoBR.get(base), p3 = cornerParity(base);
      const inv = [10, 1, 16, 13, 11, 7, 4, 2];
      let line = 'dist2 along inverse: ';
      for (const m of inv) { line += dist2(u3, d3, f3, p3) + ' '; w2.turn(m); u3 = T.URtoDF[u3 * 18 + m]; d3 = T.URFtoDLF[d3 * 18 + m]; f3 = T.FRtoBR[f3 * 18 + m]; p3 = PARITY_MOVE[p3 * 18 + m]; }
      console.error(line + '| end ' + dist2(u3, d3, f3, p3) + ' solved ' + w2.isSolved() + ' coords ' + u3 + ',' + d3 + ',' + f3 + ',' + p3);
    }
    {
      let found = 0, foundReal = 0;
      const walk = base.clone();
      const rec = (dep, u, d, f, p, ax) => {
        if (dep === 8) { if (dist2(u, d, f, p) === 0) { found++; if (walk.isSolved()) foundReal++; } return; }
        const nx = P2NEXT[ax];
        for (let k = 0; k < nx.length; k++) { const m = nx[k]; walk.turn(m); rec(dep + 1, T.URtoDF[u * 18 + m], T.URFtoDLF[d * 18 + m], T.FRtoBR[f * 18 + m], PARITY_MOVE[p * 18 + m], MOVE_FACE[m]); walk.turn(((m / 3) | 0) * 3 + ((m % 3 + 2) % 3)); }
      };
      rec(0, COORD.URtoDF.get(base), COORD.URFtoDLF.get(base), COORD.FRtoBR.get(base), cornerParity(base), 3);
      console.error(`brute 8: coord-solved ${found}, really solved ${foundReal}`);
    }
    const s0 = new Search(4e8);
    s0.setCube(base);
    s0.collect(0, 99);
    console.error(`p2-only nc ${s0.nc} h ${s0.nc ? cH[0] : '-'} urd ${s0.nc ? cUrd[0] : '-'} urdl ${s0.nc ? cUrdl[0] : '-'} fp ${s0.nc ? cFp[0] : '-'}`);
    s0.best = 20; s0.drain(0);
    console.error(`p2-only drain -> ${s0.bestMoves ? s0.bestMoves.length + ' ' + Array.from(s0.bestMoves, moveName).join(' ') : 'NONE'} spent ${s0.spent}`);
    if (s0.bestMoves) {
      const chk = base.clone().apply(s0.bestMoves);
      console.error('  replay solved:', chk.isSolved());
      console.error(`  real coords: urd ${COORD.URtoDF.get(chk)} urdl ${COORD.URFtoDLF.get(chk)} fb ${COORD.FRtoBR.get(chk)} par ${cornerParity(chk)} dist2 ${dist2(COORD.URtoDF.get(chk), COORD.URFtoDLF.get(chk), COORD.FRtoBR.get(chk), cornerParity(chk))} dist1 ${dist1(COORD.flip.get(chk), COORD.twist.get(chk), (COORD.FRtoBR.get(chk) / 24) | 0)}`);
      let u2 = COORD.URtoDF.get(base), d2 = COORD.URFtoDLF.get(base), f2 = COORD.FRtoBR.get(base), p2v = cornerParity(base);
      for (const m of s0.bestMoves) { u2 = T.URtoDF[u2 * 18 + m]; d2 = T.URFtoDLF[d2 * 18 + m]; f2 = T.FRtoBR[f2 * 18 + m]; p2v = PARITY_MOVE[p2v * 18 + m]; }
      console.error(`  table coords: urd ${u2} urdl ${d2} fb ${f2} par ${p2v}`);
    }
  }
  {
    const s1 = new Search(3e8);
    const cb = Cube.fromFacelets(readFileSync(join(I, 'i005', 'cube.txt'), 'utf8').trim());
    s1.setCube(cb);
    s1.collect(Number(process.env.CD ?? 10), 26);
    const hist = new Array(26).fill(0);
    for (let t = 0; t < 26; t++) for (let i = cHead[t]; i !== -1; i = cNext[i]) hist[t]++;
    console.error(`hist ${hist.join(',')} nc ${s1.nc} spent ${s1.spent} lb ${dist1(s1.flip0, s1.twist0, s1.slice0)}`);
    const i0 = cHead.findIndex((x) => x !== -1);
    if (i0 >= 0) {
      let i = cHead[i0];
      for (let k = 0; k < 3 && i !== -1; i = cNext[i], k++) {
        const hh = cH[i];
        let d2 = hh;
        const D0 = Number(process.env.CD ?? 10), sp0 = s1.spent;
        for (; d2 < hh + 8; d2++) { s1.p2spent = 0; s1.p2cap = 1e9; if (s1.p2(D0, d2, cUrd[i], cUrdl[i], cFp[i] >> 1, cFp[i] & 1, MOVE_FACE[cPath[i * D0 + D0 - 1]])) break; }
        console.error(`  cand bucket ${i0} h ${hh} true d2 ${d2} (total ${D0 + d2}) nodes ${s1.spent - sp0}`);
      }
    }
  }
  for (const D of [8, 10, 12]) {
    const s = new Search(4e8);
    s.setCube(sample);
    s.collect(D, 99);
    let minTot = 99;
    for (let t = 0; t < 26; t++) for (let i = cHead[t]; i !== -1; i = cNext[i]) if (t < minTot) minTot = t;
    console.error(`joins at depth ${D}: ${s.nc} candidates, min total ${s.nc ? minTot : '-'}, spent ${s.spent}`);
    if (D === 10 && s.nc) {
      const cw = sample.clone();
      for (let k = 0; k < D; k++) cw.turn(cPath[k]);
      const eu = COORD.URtoDF.get(cw), ed = COORD.URFtoDLF.get(cw), ef = COORD.FRtoBR.get(cw), ep2 = cornerParity(cw);
      console.error(`  cand0 coords stored ${cUrd[0]},${cUrdl[0]},${cFp[0] >> 1},${cFp[0] & 1} h ${cH[0]} | real ${eu},${ed},${ef},${ep2} h ${dist2(eu, ed, ef, ep2)} solved ${cw.isSolved()} dist1 ${dist1(COORD.flip.get(cw), COORD.twist.get(cw), (ef / 24) | 0)} ep ${Array.from(cw.ep).join(',')}`);
      console.error(`  path ${Array.from(cPath.subarray(0, D), moveName).join(' ')}`);
      s.best = 99;
      s.drain(D);
      console.error(`  drained: best ${s.bestMoves ? s.bestMoves.length : 'NONE'} spent ${s.spent} nc ${s.nc}`);
      if (s.bestMoves) console.error('  ' + Array.from(s.bestMoves, moveName).join(' '));
    }
  }
}
const ids = readdirSync(I).sort();
const pool = { left: TOTAL_NODES, cubes: ids.length };

function solveCube(cube) {
  if (cube.isSolved()) return new Int8Array(0);
  const share = Math.max(40e6, Math.floor(pool.left / Math.max(1, pool.cubes)));
  const search = new Search(share);
  search.setCube(cube);
  const lb0 = dist1(search.flip0, search.twist0, search.slice0);
  const lb = Math.max(lb0, 1);
  if (process.env.DEBUG) console.error(`  share ${share} lb ${lb0}`);

  // a first answer: a plain depth-first sweep with a join tried at every phase-1 end, widening the
  // target until one lands (this is the cheap net the ordered search below starts from)
  const quickPass = (T) => {
    search.best = T; search.quick = true; search.found = false; search.jq = 0;
    for (let D = lb; D <= Math.min(12, T) && !search.stop && !search.found; D++) {
      search.collectEnd = Math.min(search.budget, search.spent + 4e6);
      search.p1(0, D, search.flip0, search.twist0, search.slice0, 6, D, T);
      if (process.env.DEBUG) console.error(`   quick T ${T} D ${D} jq ${search.jq} spent ${search.spent}`);
    }
    search.collectEnd = Infinity; search.quick = false; search.found = false;
  };
  for (let T = Math.max(20, lb + 6); T <= 27 && !search.bestMoves && !search.stop; T++) quickPass(T);

  // then ordered: phase 1 by ascending depth, joins drained shortest total first, bound = best
  while (search.bestMoves && !search.stop) {
    const before = search.best;
    const lim = Math.min(12, before - 1);
    for (let D = lb; D <= lim && !search.stop; D++) {
      const left = search.budget - search.spent;
      if (left < 1e6) { search.stop = true; break; }
      search.collectEnd = Math.min(search.budget, search.spent + Math.max(1e6, left * 0.45));
      search.drainEnd = Math.min(search.budget, search.spent + Math.max(1e6, left * 0.9));
      search.collect(D, before);
      if (search.nc) search.drain(D);
      search.collectEnd = Infinity; search.drainEnd = Infinity;
    }
    if (search.best === before) break;
  }
  if (process.env.DEBUG) console.error(`  spent ${search.spent} best ${search.bestMoves ? search.bestMoves.length : 'NONE'}`);
  pool.left -= search.spent;
  pool.cubes--;
  return search.bestMoves ? Int8Array.from(search.bestMoves) : null;
}

for (const id of ids) {
  const dir = join(I, id);
  const cube = Cube.fromFacelets(readFileSync(join(dir, 'cube.txt'), 'utf8').trim());
  mkdirSync(join(O, id), { recursive: true });
  let text = '\n';
  if (cube) {
    let moves = cleanup(solveCube(cube) ?? new Int8Array(0));
    for (let tries = 0; tries < 2 && !cube.clone().apply(moves).isSolved(); tries++) {
      moves = cleanup(solveCube(cube) ?? new Int8Array(0));
    }
    if (!cube.clone().apply(moves).isSolved() && process.env.DEBUG) console.error(`${id}: NOT SOLVED`);
    text = Array.from(moves, moveName).join(' ') + '\n';
  }
  writeFileSync(join(O, id, 'solution.txt'), text);
}
if (process.env.DEBUG) console.error('pool left', pool.left);
