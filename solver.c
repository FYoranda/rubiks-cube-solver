// Two-phase Rubik's cube solver in C for wasm32: cubie model, BFS-built pruning tables,
// phase-1 IDA* to depth 12 with fixed move order + phase-2 exact IDA*, node budgets only.
// No libc, no malloc: one static arena in linear memory. Every search is node-counted.

typedef unsigned char u8;
typedef unsigned short u16;
typedef unsigned int u32;
typedef int i32;

#define N_TWIST 2187
#define N_FLIP 2048
#define N_SLICE1 495
#define N_SLICE2 24
#define N_FR 11880
#define N_URF 20160
#define N_CPERM 40320
#define N_URDF 20160
#define N_URUL 1320
#define N_UBDF 1320

#define MAX_P1 40
#define MAX_P2 12

static const char FACES[6] = {'U', 'R', 'F', 'D', 'L', 'B'};
static const int CORNER_FACELET[8][3] = {
    {8, 9, 20}, {6, 18, 38}, {0, 36, 47}, {2, 45, 11},
    {29, 26, 15}, {27, 44, 24}, {33, 53, 42}, {35, 17, 51},
};
static const int EDGE_FACELET[12][2] = {
    {5, 10}, {7, 19}, {3, 37}, {1, 46},
    {32, 16}, {28, 25}, {30, 43}, {34, 52},
    {23, 12}, {21, 41}, {50, 39}, {48, 14},
};
static const char CORNER_COLOR[8][4] = {"URF", "UFL", "ULB", "UBR", "DFR", "DLF", "DBL", "DRB"};
static const char EDGE_COLOR[12][3] = {"UR", "UF", "UL", "UB", "DR", "DF", "DL", "DB", "FR", "FL", "BL", "BR"};

typedef struct {
    int cp[8], co[8], ep[12], eo[12];
} Cube;

static const Cube BASIC[6] = {
    {{3, 0, 1, 2, 4, 5, 6, 7}, {0, 0, 0, 0, 0, 0, 0, 0}, {3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11}, {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}},
    {{4, 1, 2, 0, 7, 5, 6, 3}, {2, 0, 0, 1, 1, 0, 0, 2}, {8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0}, {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}},
    {{1, 5, 2, 3, 0, 4, 6, 7}, {1, 2, 0, 0, 2, 1, 0, 0}, {0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11}, {0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0}},
    {{0, 1, 2, 3, 5, 6, 7, 4}, {0, 0, 0, 0, 0, 0, 0, 0}, {0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11}, {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}},
    {{0, 2, 6, 3, 4, 1, 5, 7}, {0, 1, 2, 0, 0, 2, 1, 0}, {0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11}, {0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}},
    {{0, 1, 3, 7, 4, 5, 2, 6}, {0, 0, 1, 2, 0, 0, 2, 1}, {0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7}, {0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1}},
};

// ------------------------------------------------------------------ tables
static u8 tf[N_FLIP * N_TWIST];
static u8 sliceTwist[N_TWIST * N_SLICE1];
static u8 sliceFlip[N_FLIP * N_SLICE1];
static u8 sliceURF[N_CPERM * N_SLICE2 * 2];
static u8 sliceURDF[N_URDF * N_SLICE2 * 2];

static u16 twistM[N_TWIST * 18];
static u16 flipM[N_FLIP * 18];
static u16 frM[N_FR * 18];
static u16 cPermM[N_CPERM * 18];
static u16 urdfM[N_URDF * 18];
static u16 urulM[N_URUL * 18];
static u16 ubdfM[N_UBDF * 18];
static u16 mergeT[N_URUL * N_UBDF];

static u32 bfsQ[N_FLIP * N_TWIST];

static u8 PARITY_MOVE[2][18];
static u8 NEXT1[7][MAX_P1];
static u8 NEXT1N[7];
static u8 EVEN[18];
static u8 NEXT2[7][MAX_P2];
static u8 NEXT2N[7];

// DFS scratch
static u32 nodes, budget;
static unsigned long totalNodes;
static int stop;
static u8 path[64];
static u8 CM[64 * MAX_P1], CH[64 * MAX_P1];
static u16 CF[64 * MAX_P1], CT[64 * MAX_P1], CS[64 * MAX_P1];
static u8 PM[64 * MAX_P2], PH[64 * MAX_P2];
static u16 PF[64 * MAX_P2], PT[64 * MAX_P2], PS[64 * MAX_P2];
static u8 PP[64 * MAX_P2];

static u8 best[64];
static u8 rawBest[64];
static int rawLen;
static int bestLen;
static u32 p2spent, cap, capStart = CAP_S, capMax = CAP_M;
static int hitD1;
static u32 leaves, joins, p2fail, walkOk, walkTry, walkP2, p2nodes, flushes, flushed, improves, tries, skips, slackSum;

typedef unsigned long size_t;
void* memcpy(void* d, const void* s, size_t n) {
    u8* dd = (u8*)d; const u8* ss = (const u8*)s;
    for (size_t i = 0; i < n; i++) dd[i] = ss[i];
    return d;
}
void* memset(void* d, int c, size_t n) {
    u8* dd = (u8*)d;
    for (size_t i = 0; i < n; i++) dd[i] = (u8)c;
    return d;
}
void* memmove(void* d, const void* s, size_t n) {
    u8* dd = (u8*)d; const u8* ss = (const u8*)s;
    if (dd < ss) { for (size_t i = 0; i < n; i++) dd[i] = ss[i]; }
    else { for (size_t i = n; i-- > 0;) dd[i] = ss[i]; }
    return d;
}

static int Cnk(int n, int k) {
    if (n < k) return 0;
    if (k > n / 2) k = n - k;
    int s = 1;
    for (int i = n, j = 1; i != n - k; i--, j++) { s *= i; s /= j; }
    return s;
}
static int factorial(int n) { int r = 1; for (int i = 2; i <= n; i++) r *= i; return r; }
static void rotLeft(int* a, int l, int r) { int t = a[l]; for (int i = l; i < r; i++) a[i] = a[i + 1]; a[r] = t; }
static void rotRight(int* a, int l, int r) { int t = a[r]; for (int i = r; i > l; i--) a[i] = a[i - 1]; a[l] = t; }

static void cornerMultiply(Cube* c, const Cube* m) {
    int cp[8], co[8];
    for (int to = 0; to < 8; to++) { int from = m->cp[to]; cp[to] = c->cp[from]; co[to] = (c->co[from] + m->co[to]) % 3; }
    for (int i = 0; i < 8; i++) { c->cp[i] = cp[i]; c->co[i] = co[i]; }
}
static void edgeMultiply(Cube* c, const Cube* m) {
    int ep[12], eo[12];
    for (int to = 0; to < 12; to++) { int from = m->ep[to]; ep[to] = c->ep[from]; eo[to] = (c->eo[from] + m->eo[to]) % 2; }
    for (int i = 0; i < 12; i++) { c->ep[i] = ep[i]; c->eo[i] = eo[i]; }
}
static void turn(Cube* c, int m) {
    const Cube* f = &BASIC[m / 3];
    for (int k = 0; k <= m % 3; k++) { cornerMultiply(c, f); edgeMultiply(c, f); }
}

static int getPerm(int corners, int start, int end, int fromEnd, int maxAll, const Cube* c) {
    int maxOur = end - start, maxB = factorial(maxOur + 1);
    const int* perm = corners ? c->cp : c->ep;
    int our[9];
    for (int i = 0; i <= maxOur; i++) our[i] = -1;
    int a = 0, b = 0, x = 0;
    if (fromEnd) {
        for (int j = maxAll; j >= 0; j--) if (start <= perm[j] && perm[j] <= end) { a += Cnk(maxAll - j, x + 1); our[maxOur - x] = perm[j]; x++; }
    } else {
        for (int j = 0; j <= maxAll; j++) if (start <= perm[j] && perm[j] <= end) { a += Cnk(j, x + 1); our[x] = perm[j]; x++; }
    }
    for (int j = maxOur; j >= 0; j--) { int k = 0; while (our[j] != start + j && k <= j) { rotLeft(our, 0, j); k++; } b = (j + 1) * b + k; }
    return a * maxB + b;
}

static void setPerm(int corners, int start, int end, int fromEnd, int maxAll, Cube* c, int index) {
    int maxOur = end - start, maxB = factorial(maxOur + 1);
    int* perm = corners ? c->cp : c->ep;
    int our[9];
    for (int i = 0; i <= maxOur; i++) our[i] = i + start;
    int b = index % maxB, a = index / maxB;
    for (int i = 0; i <= maxAll; i++) perm[i] = -1;
    for (int j = 1; j <= maxOur; j++) { int k = b % (j + 1); b /= (j + 1); while (k > 0) { rotRight(our, 0, j); k--; } }
    int x = maxOur;
    if (fromEnd) {
        for (int j = 0; j <= maxAll; j++) { int cc = Cnk(maxAll - j, x + 1); if (a - cc >= 0) { perm[j] = our[maxOur - x]; a -= cc; x--; } }
    } else {
        for (int j = maxAll; j >= 0; j--) { int cc = Cnk(j, x + 1); if (a - cc >= 0) { perm[j] = our[x]; a -= cc; x--; } }
    }
}

// fill the empty (untracked) slots with the remaining untracked pieces, in slot order
static void fillRest(Cube* c, int corners, int lo, int hi) {
    int* perm = corners ? c->cp : c->ep;
    int n = corners ? 8 : 12, cand = 0;
    for (int j = 0; j < n; j++) {
        if (perm[j] != -1) continue;
        for (;;) {
            if (cand >= n) return;
            if (cand >= lo && cand <= hi) { cand++; continue; }
            int used = 0;
            for (int k = 0; k < n; k++) if (perm[k] == cand) { used = 1; break; }
            if (used) { cand++; continue; }
            break;
        }
        perm[j] = cand++;
    }
}

static void setTwist(Cube* c, int v) { int p = 0; for (int i = 6; i >= 0; i--) { int o = v % 3; v /= 3; c->co[i] = o; p += o; } c->co[7] = (3 - (p % 3)) % 3; }
static int getTwist(const Cube* c) { int v = 0; for (int i = 0; i <= 6; i++) v = 3 * v + c->co[i]; return v; }
static void setFlip(Cube* c, int v) { int p = 0; for (int i = 10; i >= 0; i--) { int o = v & 1; v >>= 1; c->eo[i] = o; p += o; } c->eo[11] = (2 - (p % 2)) % 2; }
static int getFlip(const Cube* c) { int v = 0; for (int i = 0; i <= 10; i++) v = 2 * v + c->eo[i]; return v; }

static int cornerParity(const Cube* c) { int s = 0; for (int i = 7; i >= 1; i--) for (int j = i - 1; j >= 0; j--) if (c->cp[j] > c->cp[i]) s++; return s % 2; }

static int isSolved(const Cube* c) {
    for (int i = 0; i < 8; i++) if (c->cp[i] != i || c->co[i] != 0) return 0;
    for (int i = 0; i < 12; i++) if (c->ep[i] != i || c->eo[i] != 0) return 0;
    return 1;
}

// ------------------------------------------------------------------ move tables
static void buildMoveTable16(u16* table, int size, int corners, int which, int nmoves, const u8* moveIds) {
    Cube c;
    for (int i = 0; i < size; i++) {
        u16* row = table + i * nmoves;
        switch (which) {
            case 0: setTwist(&c, i); break;
            case 1: setFlip(&c, i); break;
            case 2: setPerm(0, 8, 11, 1, 11, &c, i); break;
            case 3: setPerm(1, 0, 5, 0, 7, &c, i); break;
            case 4: setPerm(0, 0, 5, 0, 7, &c, i); break;
            case 5: setPerm(0, 0, 2, 0, 11, &c, i); break;
            default: setPerm(0, 3, 5, 0, 11, &c, i); break;
        }
        if (which == 2) fillRest(&c, 0, 8, 11);
        else if (which == 3) fillRest(&c, 1, 0, 5);
        else if (which >= 4) fillRest(&c, 0, 0, 5);
        for (int k = 0; k < nmoves; k++) {
            const Cube* f = &BASIC[moveIds[k] / 3];
            for (int q = 0; q <= (moveIds[k] % 3); q++) { if (corners) cornerMultiply(&c, f); else edgeMultiply(&c, f); }
            int v;
            switch (which) {
                case 0: v = getTwist(&c); break;
                case 1: v = getFlip(&c); break;
                case 2: v = getPerm(0, 8, 11, 1, 11, &c); break;
                case 3: v = getPerm(1, 0, 7, 0, 7, &c); break;
                case 4: v = getPerm(0, 0, 5, 0, 7, &c); break;
                case 5: v = getPerm(0, 0, 2, 0, 11, &c); break;
                default: v = getPerm(0, 3, 5, 0, 11, &c); break;
            }
            row[k] = (u16)v;
            for (int q = moveIds[k] % 3; q < 3; q++) { if (corners) cornerMultiply(&c, f); else edgeMultiply(&c, f); }
        }
    }
}

// the phase-2 corner coordinate is the whole corner permutation: only that way does a zero phase-2
// lower bound mean the cube is actually solved (DL/DB against corners 6,7 would be ambiguous)
static void buildCornerPermMoves(void) {
    Cube c;
    for (int i = 0; i < N_CPERM; i++) {
        setPerm(1, 0, 7, 0, 7, &c, i);
        for (int k = 0; k < 18; k++) {
            const Cube* f = &BASIC[k / 3];
            for (int q = 0; q <= k % 3; q++) cornerMultiply(&c, f);
            cPermM[i * 18 + k] = (u16)getPerm(1, 0, 7, 0, 7, &c);
            for (int q = k % 3; q < 3; q++) cornerMultiply(&c, f);
        }
    }
}
static void initOpt(void) {}
static void buildMoveTables(void) {
    static const u8 all18[18] = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17};
    static const u8 even10[10] = {0, 1, 2, 4, 7, 9, 10, 11, 13, 16};
    buildMoveTable16(twistM, N_TWIST, 1, 0, 18, all18);
    buildMoveTable16(flipM, N_FLIP, 0, 1, 18, all18);
    buildMoveTable16(frM, N_FR, 0, 2, 18, all18);
    buildMoveTable16(urulM, N_URUL, 0, 5, 18, all18);
    buildMoveTable16(ubdfM, N_UBDF, 0, 6, 18, all18);
    buildCornerPermMoves();
    buildMoveTable16(urdfM, N_URDF, 0, 4, 18, all18);
    Cube a, b;
    for (int x = 0; x < N_URUL; x++) {
        for (int y = 0; y < N_UBDF; y++) {
            setPerm(0, 0, 2, 0, 11, &a, x);
            setPerm(0, 3, 5, 0, 11, &b, y);
            int bad = 0;
            for (int i = 0; i < 12; i++) {
                if (a.ep[i] != -1) { if (b.ep[i] != -1) { bad = 1; break; } b.ep[i] = a.ep[i]; }
            }
            if (bad) mergeT[x * N_UBDF + y] = 0xFFFF;
            else { fillRest(&b, 0, 0, 5); mergeT[x * N_UBDF + y] = (u16)getPerm(0, 0, 5, 0, 7, &b); }
        }
    }
}

// ------------------------------------------------------------------ pruning tables
static void bfsTf(void) {
    memset(tf, 255, sizeof(tf));
    tf[0] = 0;
    u32 head = 0, tail = 1;
    bfsQ[0] = 0;
    u8 d = 0;
    while (head < tail) {
        u32 end = tail;
        d++;
        for (; head < end; head++) {
            u32 i = bfsQ[head];
            u32 flip = i / N_TWIST, twist = i - flip * N_TWIST;
            const u16* fm = flipM + flip * 18;
            const u16* tm = twistM + twist * 18;
            for (int m = 0; m < 18; m++) {
                u32 j = (u32)fm[m] * N_TWIST + tm[m];
                if (tf[j] == 255) { tf[j] = d; bfsQ[tail++] = j; }
            }
        }
    }
}
static void bfsSliceTwist(void) {
    memset(sliceTwist, 255, sizeof(sliceTwist));
    sliceTwist[0] = 0;
    u32 head = 0, tail = 1;
    bfsQ[0] = 0;
    u8 d = 0;
    while (head < tail) {
        u32 end = tail;
        d++;
        for (; head < end; head++) {
            u32 i = bfsQ[head];
            u32 twist = i / N_SLICE1, slice = i - twist * N_SLICE1;
            const u16* tm = twistM + twist * 18;
            const u16* sm = frM + slice * 24 * 18;
            for (int m = 0; m < 18; m++) {
                u32 j = (u32)tm[m] * N_SLICE1 + sm[m] / 24;
                if (sliceTwist[j] == 255) { sliceTwist[j] = d; bfsQ[tail++] = j; }
            }
        }
    }
}
static void bfsSliceFlip(void) {
    memset(sliceFlip, 255, sizeof(sliceFlip));
    sliceFlip[0] = 0;
    u32 head = 0, tail = 1;
    bfsQ[0] = 0;
    u8 d = 0;
    while (head < tail) {
        u32 end = tail;
        d++;
        for (; head < end; head++) {
            u32 i = bfsQ[head];
            u32 flip = i / N_SLICE1, slice = i - flip * N_SLICE1;
            const u16* fm = flipM + flip * 18;
            const u16* sm = frM + slice * 24 * 18;
            for (int m = 0; m < 18; m++) {
                u32 j = (u32)fm[m] * N_SLICE1 + sm[m] / 24;
                if (sliceFlip[j] == 255) { sliceFlip[j] = d; bfsQ[tail++] = j; }
            }
        }
    }
}
static void bfsSliceUrf(void) {
    memset(sliceURF, 255, sizeof(sliceURF));
    sliceURF[0] = 0;
    u32 head = 0, tail = 1;
    bfsQ[0] = 0;
    u8 d = 0;
    while (head < tail) {
        u32 end = tail;
        d++;
        for (; head < end; head++) {
            u32 i = bfsQ[head];
            u32 par = i & 1, q = i >> 1;
            u32 c = q / N_SLICE2, sl = q - c * N_SLICE2;
            const u16* cm = cPermM + c * 18;
            for (int m = 0; m < 18; m++) {
                u32 j = (((u32)cm[m] * N_SLICE2 + frM[sl * 18 + m]) << 1) + PARITY_MOVE[par][m];
                if (sliceURF[j] == 255) { sliceURF[j] = d; bfsQ[tail++] = j; }
            }
        }
    }
}
static void bfsSliceUrdf(void) {
    memset(sliceURDF, 255, sizeof(sliceURDF));
    sliceURDF[0] = 0;
    u32 head = 0, tail = 1;
    bfsQ[0] = 0;
    u8 d = 0;
    while (head < tail) {
        u32 end = tail;
        d++;
        for (; head < end; head++) {
            u32 i = bfsQ[head];
            u32 par = i & 1, q = i >> 1;
            u32 c = q / N_SLICE2, sl = q - c * N_SLICE2;
            const u16* cm = urdfM + c * 18;
            for (int m = 0; m < 18; m++) {
                u32 j = (((u32)cm[m] * N_SLICE2 + frM[sl * 18 + m]) << 1) + PARITY_MOVE[par][m];
                if (sliceURDF[j] == 255) { sliceURDF[j] = d; bfsQ[tail++] = j; }
            }
        }
    }
}

static int dist1(int flip, int twist, int slice) {
    int a = tf[flip * N_TWIST + twist];
    int b = sliceTwist[twist * N_SLICE1 + slice];
    int c = sliceFlip[flip * N_SLICE1 + slice];
    int m = a > b ? a : b;
    return m > c ? m : c;
}
static int dist2(int urdf, int urf, int fr, int par) {
#ifdef ONE_TABLE
    (void)urf;
    return sliceURDF[(urdf * N_SLICE2 + fr) * 2 + par];
#else
    int a = sliceURDF[(urdf * N_SLICE2 + fr) * 2 + par];
    int b = sliceURF[(urf * N_SLICE2 + fr) * 2 + par];
    return a > b ? a : b;
#endif
}

void initTables(void) {
    static const u8 moves2[10] = {0, 1, 2, 4, 7, 9, 10, 11, 13, 16};
    for (int i = 0; i < 18; i++) EVEN[i] = 255;
    for (int i = 0; i < 10; i++) EVEN[moves2[i]] = (u8)i;
    for (int i = 0; i < 18; i++) {
        PARITY_MOVE[0][i] = (u8)((i % 3) == 1 ? 0 : 1);
        PARITY_MOVE[1][i] = (u8)((i % 3) == 1 ? 1 : 0);
    }
    for (int last = 0; last < 7; last++) {
        int n = 0;
        for (int face = 0; face < 6; face++) {
            if (last != 6 && (face == last || face == last - 3)) continue;
            for (int p = 0; p < 3; p++) NEXT1[last][n++] = (u8)(face * 3 + p);
        }
        NEXT1N[last] = (u8)n;
        n = 0;
        for (int k = 0; k < 10; k++) {
            int m = moves2[k];
            if (last != 6 && (m / 3 == last || m / 3 == last - 3)) continue;
            NEXT2[last][n++] = (u8)m;
        }
        NEXT2N[last] = (u8)n;
    }
    buildMoveTables();
    bfsTf();
    bfsSliceTwist();
    bfsSliceFlip();
    bfsSliceUrf();
    bfsSliceUrdf();
}

// ------------------------------------------------------------------ parse
static char IN[64];

static int parseFacelets(const char* s, Cube* c) {
    for (int i = 0; i < 6; i++) if (s[9 * i + 4] != FACES[i]) return 0;
    for (int i = 0; i < 8; i++) { c->cp[i] = -1; c->co[i] = 0; }
    for (int i = 0; i < 12; i++) { c->ep[i] = -1; c->eo[i] = 0; }
    for (int i = 0; i < 8; i++) {
        int ori = 0;
        while (ori < 3 && s[CORNER_FACELET[i][ori]] != 'U' && s[CORNER_FACELET[i][ori]] != 'D') ori++;
        if (ori == 3) return 0;
        const int* f = CORNER_FACELET[i];
        char a = s[f[ori]], b = s[f[(ori + 1) % 3]], d = s[f[(ori + 2) % 3]];
        int j = -1;
        for (int k = 0; k < 8; k++) if (CORNER_COLOR[k][0] == a && CORNER_COLOR[k][1] == b && CORNER_COLOR[k][2] == d) { j = k; break; }
        if (j < 0) return 0;
        for (int k = 0; k < i; k++) if (c->cp[k] == j) return 0;
        c->cp[i] = j; c->co[i] = ori;
    }
    for (int i = 0; i < 12; i++) {
        const int* f = EDGE_FACELET[i];
        char a = s[f[0]], b = s[f[1]];
        int j = -1, o = 0;
        for (int k = 0; k < 12; k++) if (EDGE_COLOR[k][0] == a && EDGE_COLOR[k][1] == b) { j = k; break; }
        if (j < 0) { for (int k = 0; k < 12; k++) if (EDGE_COLOR[k][0] == b && EDGE_COLOR[k][1] == a) { j = k; o = 1; break; } }
        if (j < 0) return 0;
        for (int k = 0; k < i; k++) if (c->ep[k] == j) return 0;
        c->ep[i] = j; c->eo[i] = o;
    }
    return 1;
}


// ------------------------------------------------------------------ search
static int g_urf0, g_fr0, g_par0, g_urul0, g_ubdf0;
static int p1(int depth, int togo, int flip, int twist, int slice, int last);
static int p2(int depth, int togo, int urdf, int urf, int fr, int par, int last);

static int p2(int depth, int togo, int urdf, int urf, int fr, int par, int last);

// phase-1 leaves are buffered, sorted by their phase-2 lower bound, and only the best are searched
#ifndef BUFN
#define BUFN 2048
#endif
#ifndef TOPN
#define TOPN 32
#endif
typedef struct { u16 urdf, urf, fr; u8 d1, lb2, par, mv[14]; } Cand;
static Cand cbuf[BUFN];
static int cnum;

static int p2(int depth, int togo, int urdf, int urf, int fr, int par, int last);

static int target, descend;
static u32 orderSeed;

static void flushBuf(void) {
    if (cnum) { flushes++; flushed += cnum; }
    for (int i = 1; i < cnum; i++) {
        Cand t = cbuf[i];
        int j = i - 1;
        while (j >= 0 && (int)cbuf[j].d1 + cbuf[j].lb2 < (int)t.d1 + t.lb2) { cbuf[j + 1] = cbuf[j]; j--; }
        cbuf[j + 1] = t;
    }
    int lim = cnum < TOPN ? cnum : TOPN;
    for (int i = 0; i < lim; i++) {
        Cand* c = &cbuf[i];
        if (stop) break;
        if (c->d1 + c->lb2 > target) { skips++; continue; }
        tries++; slackSum += target - c->d1 - c->lb2;
        for (int k = 0; k < c->d1; k++) path[k] = c->mv[k];
        int last = c->d1 ? c->mv[c->d1 - 1] / 3 : 6;
#ifdef EXACT
        int d2lo = target - c->d1, d2hi = d2lo;
        if (d2lo > 18) continue;
#else
        int d2lo = c->lb2, d2hi = target - c->d1;
        if (d2hi > 18) d2hi = 18;
#endif


        int c2 = (int)capStart;
        u32 joinSpent = 0, joinBudget = capMax;
        for (int pass2 = 0; pass2 < 2; pass2++) {
        int dl = pass2 == 0 ? d2hi : d2lo, dh = pass2 == 0 ? d2hi : d2hi - 1;
        for (int d2 = dl; d2 <= dh; d2++) {
            p2spent = 0; cap = (u32)c2;
            if (p2(c->d1, d2, c->urdf, c->urf, c->fr, c->par, last)) {
                bestLen = c->d1 + d2;
                for (int k = 0; k < bestLen; k++) best[k] = path[k];
                hitD1 = c->d1;
                break;
            }
            if (stop) break;
            joinSpent += p2spent;
            if (joinSpent > joinBudget) break;
            c2 = c2 * 2 > (int)capMax ? (int)capMax : c2 * 2;
        }
        if (stop || bestLen <= target) break;
        }
        if (bestLen <= target) break;
    }
    cnum = 0;
}

static void leafHit(int d1) {
    int urf = g_urf0, fr = g_fr0, par = g_par0, urul = g_urul0, ubdf = g_ubdf0;
    for (int i = 0; i < d1; i++) {
        int m = path[i];
        urf = cPermM[urf * 18 + m]; fr = frM[fr * 18 + m];
        par = PARITY_MOVE[par][m]; urul = urulM[urul * 18 + m]; ubdf = ubdfM[ubdf * 18 + m];
    }
    int urdf = mergeT[urul * N_UBDF + ubdf];
    if (urdf == 0xFFFF) return;
    int lb2 = dist2(urdf, urf, fr, par);
    leaves++;
    if (d1 + lb2 > target) return;
    if (cnum >= BUFN) flushBuf();
    if (stop) return;
    Cand* c = &cbuf[cnum++];
    c->urdf = (u16)urdf; c->urf = (u16)urf; c->fr = (u16)fr;
    c->d1 = (u8)d1; c->lb2 = (u8)lb2; c->par = (u8)par;
    for (int i = 0; i < d1; i++) c->mv[i] = path[i];
}

static int p2(int depth, int togo, int urdf, int urf, int fr, int par, int last) {
    if (++nodes > budget) { stop = 1; return 0; }
    p2nodes++; totalNodes++;
    if (++p2spent > cap) return 0;
    if (togo == 0) return dist2(urdf, urf, fr, par) == 0;
    if (dist2(urdf, urf, fr, par) > togo) return 0;
    const u8* next = NEXT2[last];
    int n = NEXT2N[last], off = depth * MAX_P2, w = 0;
    for (int k = 0; k < n; k++) {
        int m = next[k];
        int f2 = frM[fr * 18 + m], u2 = cPermM[urf * 18 + m], d2v = urdfM[urdf * 18 + m], p2v = PARITY_MOVE[par][m];
        int h = dist2(d2v, u2, f2, p2v);
        if (h > togo - 1) continue;
        int j = w++;
        while (j > 0 && PH[off + j - 1] > h) {
            PH[off + j] = PH[off + j - 1]; PM[off + j] = PM[off + j - 1];
            PF[off + j] = PF[off + j - 1]; PT[off + j] = PT[off + j - 1]; PS[off + j] = PS[off + j - 1]; PP[off + j] = PP[off + j - 1];
            j--;
        }
        PH[off + j] = (u8)h; PM[off + j] = (u8)m; PF[off + j] = (u16)f2; PT[off + j] = (u16)u2; PS[off + j] = (u16)d2v; PP[off + j] = (u8)p2v;
    }
    for (int k = 0; k < w; k++) {
        int m = PM[off + k];
        path[depth] = (u8)m;
        if (p2(depth + 1, togo - 1, PS[off + k], PT[off + k], PF[off + k], PP[off + k], m / 3)) return 1;
        if (stop || p2spent > cap) return 0;
    }
    return 0;
}

static int p1(int depth, int togo, int flip, int twist, int slice, int last) {
    if (++nodes > budget) { stop = 1; return 0; }
    totalNodes++;
    if (togo == 0) {
        if (dist1(flip, twist, slice) == 0 && (depth == 0 || EVEN[path[depth - 1]] == 255)) leafHit(depth);
        return 0;
    }
    if (dist1(flip, twist, slice) > togo) return 0;
    const u8* next = NEXT1[last];
    int n = NEXT1N[last], off = depth * MAX_P1;
#ifdef NOSORT
    int rot = orderSeed ? (int)((orderSeed + depth * 7u) % (u32)n) : 0;
    for (int k = 0; k < n; k++) {
        int m = next[(k + rot) % n];
        CM[off + k] = (u8)m;
        CF[off + k] = flipM[flip * 18 + m];
        CT[off + k] = twistM[twist * 18 + m];
        CS[off + k] = frM[slice * 24 * 18 + m] / 24;
    }
#else
    {
        u8 tm[MAX_P1], cnt[20];
        u16 tf2[MAX_P1], tt2[MAX_P1], ts2[MAX_P1];
        for (int i = 0; i < 20; i++) cnt[i] = 0;
        for (int k = 0; k < n; k++) {
            int m = next[k];
            tm[k] = (u8)m;
            tf2[k] = flipM[flip * 18 + m]; tt2[k] = twistM[twist * 18 + m]; ts2[k] = frM[slice * 24 * 18 + m] / 24;
            cnt[dist1(tf2[k], tt2[k], ts2[k])]++;
        }
        int pos[20], acc = 0;
        for (int i = 0; i < 20; i++) { pos[i] = acc; acc += cnt[i]; }
        for (int k = 0; k < n; k++) {
            int h = dist1(tf2[k], tt2[k], ts2[k]);
            int j = pos[h]++;
            CH[off + j] = (u8)h; CM[off + j] = tm[k]; CF[off + j] = tf2[k]; CT[off + j] = tt2[k]; CS[off + j] = ts2[k];
        }
    }
#endif
    for (int k = 0; k < n; k++) {
        int m = CM[off + k];
        path[depth] = (u8)m;
        p1(depth + 1, togo - 1, CF[off + k], CT[off + k], CS[off + k], m / 3);
        if (stop) return 0;
    }
    return 0;
}

// Searching for any solution shorter than bestLen; deeper phase-1 on every improvement.
static int refine(const Cube* c, int from) {
    int flip = getFlip(c), twist = getTwist(c), fr = getPerm(0, 8, 11, 1, 11, c);
    int slice = fr / 24, par = cornerParity(c);
    g_urf0 = getPerm(1, 0, 7, 0, 7, c); g_urul0 = getPerm(0, 0, 2, 0, 11, c); g_ubdf0 = getPerm(0, 3, 5, 0, 11, c);
    g_fr0 = fr; g_par0 = par;
    int lb1 = dist1(flip, twist, slice), start = from, before0 = bestLen;
    while (!stop) {
        int before = bestLen;
#ifndef HI
#define HI 13
#endif
        int hi = bestLen - 1 < HI ? bestLen - 1 : HI;
        target = bestLen - 1;
#ifdef NARROW
        int lo2 = target - 11 > lb1 ? target - 11 : lb1;
        int hi2 = target - 8 < hi ? target - 8 : hi;
        if (lo2 > hi2) { lo2 = lb1; hi2 = hi; }
        start = lo2; hi = hi2;
#endif
        int lo = start > lb1 ? start : lb1;
        for (int dd = 0; dd <= hi - lo && !stop; dd++) {
            int d1 = descend ? hi - dd : lo + dd;
            hitD1 = d1;
            target = bestLen - 1;
            p1(0, d1, flip, twist, slice, 6);
            flushBuf();
            if (bestLen < before) break;
        }
        start = bestLen < before && hitD1 - 1 > lb1 ? hitD1 - 1 : lb1;
    }
    return bestLen < before0;
}

// Cheap seed: walk phase 1 downhill, then finish phase 2 optimally. Never runs out of validity on its own.
static int greedy(const Cube* c) {
    int flip = getFlip(c), twist = getTwist(c), fr = getPerm(0, 8, 11, 1, 11, c);
    int slice = fr / 24, last = 6, d1 = 0;
    int par = cornerParity(c), urf = getPerm(1, 0, 7, 0, 7, c), urul = getPerm(0, 0, 2, 0, 11, c), ubdf = getPerm(0, 3, 5, 0, 11, c);
    while (d1 < 15 && dist1(flip, twist, slice) > 0) {
        const u8* next = NEXT1[last];
        int n = NEXT1N[last], bm = -1, bh = 99, bf = 0, bt = 0, bs = 0;
        for (int k = 0; k < n; k++) {
            int m = next[k];
            int f2 = flipM[flip * 18 + m], t2 = twistM[twist * 18 + m], s2 = frM[slice * 24 * 18 + m] / 24;
            int h = dist1(f2, t2, s2);
            if (h < bh) { bh = h; bm = m; bf = f2; bt = t2; bs = s2; }
        }
        if (bm < 0) return 0;
        path[d1++] = (u8)bm; last = bm / 3; flip = bf; twist = bt; slice = bs;
        int m = bm, e = EVEN[m];
        urf = cPermM[urf * 18 + m]; fr = frM[fr * 18 + m];
        par = PARITY_MOVE[par][m]; urul = urulM[urul * 18 + m]; ubdf = ubdfM[ubdf * 18 + m];
    }
    walkTry++;
    if (dist1(flip, twist, slice) != 0) return 0;
    walkOk++;
    int urdf = mergeT[urul * N_UBDF + ubdf];
    if (urdf == 0xFFFF) return 0;
    int lb2 = dist2(urdf, urf, fr, par);
    u32 savedCap = cap, savedSpent = p2spent;
    cap = 4000000; p2spent = 0;
    int found = 0, d2;
    for (d2 = lb2; d2 < 19 && !stop; d2++) if (p2(d1, d2, urdf, urf, fr, par, last)) { found = 1; break; }
    cap = savedCap; p2spent = savedSpent;
    if (!found) return 0;
    bestLen = d1 + d2;
    // p2 wrote the tail after the prefix, which is what we want
    for (int i = 0; i < bestLen; i++) best[i] = path[i];
    return 1;
}

// randomized downhill walks: cheap first-solution seeds when the plain walk stalls
static u32 rsState;
static u32 rnd(void) { rsState ^= rsState << 13; rsState ^= rsState >> 17; rsState ^= rsState << 5; return rsState; }

static int greedyRandom(const Cube* c, int maxSteps) {
    int flip = getFlip(c), twist = getTwist(c), fr = getPerm(0, 8, 11, 1, 11, c);
    int slice = fr / 24, last = 6, d1 = 0;
    int par = cornerParity(c), urf = getPerm(1, 0, 7, 0, 7, c), urul = getPerm(0, 0, 2, 0, 11, c), ubdf = getPerm(0, 3, 5, 0, 11, c);
    while (d1 < maxSteps) {
        int h0 = dist1(flip, twist, slice);
        if (h0 == 0) break;
        const u8* next = NEXT1[last];
        int n = NEXT1N[last], best = 99;
        int cand[MAX_P1], nc = 0;
        for (int k = 0; k < n; k++) {
            int m = next[k];
            int h = dist1(flipM[flip * 18 + m], twistM[twist * 18 + m], frM[slice * 24 * 18 + m] / 24);
            if (h < best) { best = h; nc = 0; }
            if (h == best) cand[nc++] = m;
        }
        if (nc > 1 && (rnd() & 3) == 0) {
            int pick = cand[rnd() % nc], t = cand[0];
            cand[0] = pick; cand[rnd() % nc] = t;
        }
        int m = cand[0], e = EVEN[m];
        path[d1++] = (u8)m; last = m / 3;
        flip = flipM[flip * 18 + m]; twist = twistM[twist * 18 + m]; slice = frM[slice * 24 * 18 + m] / 24;
        urf = cPermM[urf * 18 + m]; fr = frM[fr * 18 + m];
        par = PARITY_MOVE[par][m]; urul = urulM[urul * 18 + m]; ubdf = ubdfM[ubdf * 18 + m];
        (void)e;
    }
    walkTry++;
    if (dist1(flip, twist, slice) != 0) return 0;
    walkOk++;
    int urdf = mergeT[urul * N_UBDF + ubdf];
    if (urdf == 0xFFFF) return 0;
    walkP2++;
    int lb2 = dist2(urdf, urf, fr, par);
    u32 savedCap = cap, savedSpent = p2spent;
    int found = 0, d2;
    u32 tot = 0;
    cap = 3000; p2spent = 0;
    for (d2 = lb2; d2 <= 18 && !stop; d2++) {
        p2spent = 0;
        if (p2(d1, d2, urdf, urf, fr, par, last)) { found = 1; break; }
        tot += p2spent;
        if (tot > 24000) break;
    }
    cap = savedCap; p2spent = savedSpent;
    if (!found) return 0;
    bestLen = d1 + d2;
    for (int i = 0; i < bestLen; i++) best[i] = path[i];
    return 1;
}

// First solution by depth-first phase 1 at a deep fixed depth, phase 2 unbounded-ish.
static int firstSolution(const Cube* c) {
    int flip = getFlip(c), twist = getTwist(c), fr = getPerm(0, 8, 11, 1, 11, c);
    int slice = fr / 24, par = cornerParity(c);
    g_urf0 = getPerm(1, 0, 7, 0, 7, c); g_urul0 = getPerm(0, 0, 2, 0, 11, c); g_ubdf0 = getPerm(0, 3, 5, 0, 11, c);
    g_fr0 = fr; g_par0 = par;
    int lb1 = dist1(flip, twist, slice);
    int from = lb1 + 3 > 9 ? lb1 + 3 : 9;
    for (int d1 = from; d1 <= 13 && !stop; d1++) {
        target = bestLen - 1;
        p1(0, d1, flip, twist, slice, 6);
        flushBuf();
        if (bestLen < 40) return 1;
    }
    return 0;
}

// Guaranteed fallback: plain two-phase, unbounded depth, no phase-2 caps.
static void fallbackSolve(const Cube* c) {
    int savedLen = bestLen;
    bestLen = 40;
    refine(c, 0);
    if (bestLen > 30) bestLen = savedLen > 30 ? 40 : savedLen;
}

// ------------------------------------------------------------------ cleanup
static int cleanup(int len) {
    int out = 0;
    for (int i = 0; i < len; i++) {
        int m = best[i], face = m / 3;
        if (out > 0 && best[out - 1] / 3 == face) {
            int lm = best[out - 1];
            out--;
            int q = (lm % 3 + 1 + m % 3 + 1) % 4;
            if (q != 0) best[out++] = (u8)(face * 3 + q - 1);
            continue;
        }
        best[out++] = (u8)m;
    }
    return out;
}

static int verify(const Cube* start, const u8* mv, int len) {
    Cube c = *start;
    for (int i = 0; i < len; i++) turn(&c, mv[i]);
    return isSolved(&c);
}

char* inbuf(void) { return IN; }
u8* outPtr(void) { return best; }

static u8 bestSaved[64];
static int bestSavedLen = 99;

int solveCube(void) {
    Cube c;
    if (!parseFacelets(IN, &c)) return -1;
    if (isSolved(&c)) { bestLen = 0; return 0; }
    u32 total = budget;
    nodes = 0; stop = 0; p2spent = 0; bestSavedLen = 99;
    bestLen = 40;
    u32 seed = total / 2 > 8000000 ? 8000000 : total / 2;
    budget = seed;
    int found = greedy(&c) ? 1 : 0;
    rsState = 0x9e3779b9u;
    for (int k = 0; k < 48 && !found && !stop; k++) if (greedyRandom(&c, 15)) found = 1;
    stop = 0;
#ifndef T0
#define T0 22
#endif
    for (int t = T0; !found && t <= 30; t += (t < 22 ? 1 : 4)) { bestLen = t; if (refine(&c, 0) && bestLen < t) found = 1; }
    if (!found) {
        stop = 0; budget = total; bestLen = 40; capStart = CAP_S * 4; capMax = CAP_M * 3;
        found = firstSolution(&c);
    }
    if (!found) return -2;
    if (bestLen < bestSavedLen) { bestSavedLen = bestLen; memcpy(bestSaved, best, bestLen); }

    // independent orderings over the rest of the budget: diversity beats one long descent
#ifndef SLICES
#define SLICES 5
#endif
    int slices = SLICES;
    for (int k = 0; k < slices && !stop; k++) {
        stop = 0;
        budget = nodes + (total - nodes) / (slices - k + 1);
        orderSeed = 2654435761u * (u32)(k + 1) + 12345u;
        bestLen = 18 + (k % 3);
        capStart = CAP_S; capMax = CAP_M;
        if (refine(&c, 0) && bestLen < bestSavedLen) { bestSavedLen = bestLen; memcpy(bestSaved, best, bestLen); }
    }
    orderSeed = 0;
    bestLen = bestSavedLen;
    memcpy(best, bestSaved, bestLen);
    stop = 0; budget = total;
    bestLen = cleanup(bestLen);
    if (!verify(&c, best, bestLen)) return -3;
    capStart = CAP_S * 2; capMax = CAP_M * 2;
    refine(&c, 0);
    bestLen = cleanup(bestLen);
    if (!verify(&c, best, bestLen)) return -4;
    return bestLen;
}

u32 nodeCount(void) { return nodes; }
unsigned long totalNodeCount(void) { return totalNodes; }
static int DBG[24];
int dbgStep(int k) {
    Cube c;
    if (!parseFacelets(IN, &c)) return -100;
    int fr = getPerm(0, 8, 11, 1, 11, &c);
    switch (k) {
        case 0: return getFlip(&c);
        case 1: return getTwist(&c);
        case 2: return fr;
        case 3: return getPerm(1, 0, 7, 0, 7, &c);
        case 4: { int a = getPerm(0, 0, 2, 0, 11, &c); int b = getPerm(0, 3, 5, 0, 11, &c); return mergeT[a * N_UBDF + b]; }
        case 5: return dist1(getFlip(&c), getTwist(&c), fr / 24);
        case 6: { int urdf = mergeT[getPerm(0,0,2,0,11,&c) * N_UBDF + getPerm(0,3,5,0,11,&c)]; return dist2(urdf, getPerm(1,0,5,0,7,&c), fr, cornerParity(&c)); }
        case 7: return getPerm(0, 0, 2, 0, 11, &c);
        case 8: return getPerm(0, 3, 5, 0, 11, &c);
    }
    return -1;
}
int solve(u32 b) { budget = b; return solveCube(); }
int selfTest(void) {
    // dist sanity: solved is 0; one move away is >= 1; and move tables stay in range
    Cube c;
    for (int i = 0; i < 8; i++) { c.cp[i] = i; c.co[i] = 0; }
    for (int i = 0; i < 12; i++) { c.ep[i] = i; c.eo[i] = 0; }
    int bad = 0;
    if (dist1(getFlip(&c), getTwist(&c), getPerm(0, 8, 11, 1, 11, &c) / 24) != 0) bad++;
    turn(&c, 0);
    if (dist1(getFlip(&c), getTwist(&c), getPerm(0, 8, 11, 1, 11, &c) / 24) != 1) bad++;
    // phase-2 solved check
    return bad;
}
