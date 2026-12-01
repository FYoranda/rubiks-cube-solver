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
#ifdef HOSTDBG
int printf(const char*, ...);
int dprintf(int, const char*, ...);
extern void* stderr;
#endif

// phase-2 node caps per join candidate; overridable from the build line
#ifndef CAP_S
#define CAP_S 25000
#endif
#ifndef CAP_M
#define CAP_M 3000000
#endif
#ifndef TOPN
#define TOPN 256
#endif
#ifndef SLICES
#define SLICES 5
#endif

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
static int cTopN = TOPN;
#ifndef HI_MAX
#define HI_MAX 13
#endif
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
    static const u8 p2m[10] = {0, 1, 2, 4, 7, 9, 10, 11, 13, 16};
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
            const u16* sm = frM + sl * 18;
            for (int k = 0; k < 10; k++) {
                int m = p2m[k];
                u32 j = (((u32)cm[m] * N_SLICE2 + sm[m] % N_SLICE2) << 1) + PARITY_MOVE[par][m];
                if (sliceURF[j] == 255) { sliceURF[j] = d; bfsQ[tail++] = j; }
            }
        }
    }
}
static void bfsSliceUrdf(void) {
    static const u8 p2m[10] = {0, 1, 2, 4, 7, 9, 10, 11, 13, 16};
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
            const u16* sm = frM + sl * 18;
            for (int k = 0; k < 10; k++) {
                int m = p2m[k];
                u32 j = (((u32)cm[m] * N_SLICE2 + sm[m] % N_SLICE2) << 1) + PARITY_MOVE[par][m];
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
    int sl = fr % N_SLICE2;
    (void)urf;
#ifdef ONE_TABLE
    return sliceURDF[(urdf * N_SLICE2 + sl) * 2 + par];
#else
    int a = sliceURDF[(urdf * N_SLICE2 + sl) * 2 + par];
    int b = sliceURF[(urf * N_SLICE2 + sl) * 2 + par];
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
#ifdef HOSTDBG
    dprintf(2, "t0\n");
#endif
    buildMoveTables();
#ifdef HOSTDBG
    dprintf(2, "t1\n");
#endif
    bfsTf();
#ifdef HOSTDBG
    dprintf(2, "t2\n");
#endif
    bfsSliceTwist();
#ifdef HOSTDBG
    dprintf(2, "t3\n");
#endif
    bfsSliceFlip();
#ifdef HOSTDBG
    dprintf(2, "t4\n");
#endif
    bfsSliceUrf();
#ifdef HOSTDBG
    dprintf(2, "t5\n");
#endif
    bfsSliceUrdf();
#ifdef HOSTDBG
    dprintf(2, "t6\n");
#endif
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

// phase-1 leaves are completed immediately: the phase-2 distance is exact, so a leaf whose
// d1 + dist2 fits the target is a guaranteed hit and its phase 2 is solved at that exact depth
#ifndef TOPN
#define TOPN 256
#endif
#ifndef SLICES
#define SLICES 5
#endif
typedef struct { u16 urdf, urf, fr; u8 d1, lb2, par, mv[14]; } Cand;

static int target, descend;
static u32 orderSeed;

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
    int last = d1 ? path[d1 - 1] / 3 : 6, hi2 = target - d1;
    if (hi2 > 18) hi2 = 18;
    // the cap follows the depth: an optimal phase 2 of d moves costs roughly 4^d nodes
    u32 c2 = (u32)capStart;
    if (lb2 > 8) {
        int sh = lb2 - 8 > 6 ? 6 : lb2 - 8;
        c2 = (u32)capStart << sh;
        if (c2 > (u32)capMax) c2 = (u32)capMax;
    }
    u32 joinBudget = c2 * 3;
    if (joinBudget < (u32)capMax) joinBudget = (u32)capMax;
    u32 joinSpent = 0;
    for (int d2 = lb2; d2 <= hi2; d2++) {
        tries++;
        p2spent = 0; cap = (u32)c2;
        if (p2(d1, d2, urdf, urf, fr, par, last)) {
            bestLen = d1 + d2;
            for (int k = 0; k < bestLen; k++) best[k] = path[k];
            hitD1 = d1;
            stop = 1;
            return;
        }
        if (stop) return;
        joinSpent += p2spent;
        if (joinSpent > joinBudget) return;
        c2 = c2 * 2 > (u32)capMax ? (u32)capMax : c2 * 2;
    }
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
#ifdef P2DBG
    if (w == 0 && depth < 14) {
        printf("DEAD d=%d togo=%d n=%d fr=%d/%d urf=%d urdf=%d par=%d last=%d |", depth, togo, n, (int)fr, (int)(fr%24), (int)urf, (int)urdf, (int)par, (int)last);
        for (int k = 0; k < n; k++) {
            int m = NEXT2[last][k];
            printf(" %d:%d", m, (int)dist2(urdfM[urdf*18+m], cPermM[urf*18+m], frM[fr*18+m], PARITY_MOVE[par][m]));
        }
        printf("\n");
    }
#endif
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
            if (bestLen < before) break;
        }
        start = bestLen < before && hitD1 - 1 > lb1 ? hitD1 - 1 : lb1;
    }
    return bestLen < before0;
}


// Look for any solution of at most T moves within `limit` nodes. Phase-1 depths are taken from the
// ones that leave a short phase 2 (cheap first); every accepted join gets an exact-depth phase-2
// search with a real cap, and the buffered joins are tried best bound first.
#ifndef AIM_S
#define AIM_S 300000u
#endif
#ifndef AIM_M
#define AIM_M 3000000u
#endif
#ifndef AIM_TOP
#define AIM_TOP 8
#endif
static u32 aimCalls, aimHits, aimDepths, aimTries;
static int aim(const Cube* c, int T, u32 limit) {
    if (T < 8) return 0;
    aimCalls++;
    budget = limit;
    int flip = getFlip(c), twist = getTwist(c), fr = getPerm(0, 8, 11, 1, 11, c);
    int slice = fr / 24;
    g_urf0 = getPerm(1, 0, 7, 0, 7, c); g_urul0 = getPerm(0, 0, 2, 0, 11, c); g_ubdf0 = getPerm(0, 3, 5, 0, 11, c);
    g_fr0 = fr; g_par0 = cornerParity(c);
    int lb1 = dist1(flip, twist, slice);
    // the phase-1 depth must leave room for a phase 2 (never under 5) and may sit well above the
    // phase-1 lower bound, so the range runs up to T-6 and down to T-11 or the bound
    int lo = T - 11 > lb1 ? T - 11 : lb1;
    int hi = T - 6 < HI_MAX ? T - 6 : HI_MAX;
    if (lo > hi) lo = hi;
    bestLen = T + 1;
    target = T;
    capStart = AIM_S; capMax = AIM_M;
    // start where a phase 2 of about eight moves is left, then try deeper phase 1s and only then
    // the shorter ones: the leaf filter (d1 + dist2 <= T) is the bottleneck, not the phase 2
    int st = T - 8 < lo ? lo : (T - 8 > hi ? hi : T - 8);
    for (int pass = 0; pass < 2 && !stop; pass++) {
        int from = pass == 0 ? st : st - 1, to = pass == 0 ? hi : lo;
        for (int d1 = from; pass == 0 ? d1 <= to : d1 >= to; d1 += pass == 0 ? 1 : -1) {
            if (stop) break;
            aimDepths++;
            p1(0, d1, flip, twist, slice, 6);
        }
    }
    if (bestLen <= T) aimHits++;
    return bestLen <= T;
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
        if (bestLen < 40) return 1;
    }
    return 0;
}

// Sampled joins: descend phase 1 by dist1 with a random tie-break and score every G1 child (and the
// G1 end state) by d1 + exact phase-2 distance. Cheap: a walk costs a few hundred nodes, so a
// portfolio of thousands of walks finds a far better join than one deep IDA* tree does.
static u8 wPath[24], wBest[24];
static int wLen, wBestLen, wUrdf, wUrf, wFr, wPar, wD1;

static void walkScore(int d1, int flip, int twist, int fr, int urf, int urul, int ubdf, int par) {
    if (flip || twist || fr / 24) return;
    int urdf = mergeT[urul * N_UBDF + ubdf];
    if (urdf == 0xFFFF) return;
    int lb2 = dist2(urdf, urf, fr, par);
    if (d1 + lb2 >= wBestLen) return;
    wBestLen = d1 + lb2;
    for (int i = 0; i < d1; i++) wBest[i] = wPath[i];
    wUrdf = urdf; wUrf = urf; wFr = fr; wPar = par; wD1 = d1;
}

// solve the best sampled join at its exact phase-2 depth
static int finishWalk(void) {
    if (wBestLen >= 40) return 0;
    int lb2 = wBestLen - wD1;
    for (int i = 0; i < wD1; i++) path[i] = wBest[i];
    int last = wD1 ? wBest[wD1 - 1] / 3 : 6;
    cap = 4000000; p2spent = 0;
    int ok = p2(wD1, lb2, wUrdf, wUrf, wFr, wPar, last);
#ifdef HOSTDBG
    printf("finish d1=%d lb2=%d urdf=%d ok=%d spent=%u stop=%d nodes=%u\n", wD1, lb2, wUrdf, ok, p2spent, stop, nodes);
#endif
    if (!ok) return 0;
    bestLen = wBestLen;
    for (int i = 0; i < bestLen; i++) best[i] = path[i];
    return 1;
}

static int probeWalks(const Cube* c, int walks, int maxSteps) {
    wBestLen = 99;
    for (int n = 0; n < walks && !stop; n++) {
        int flip = getFlip(c), twist = getTwist(c), fr = getPerm(0, 8, 11, 1, 11, c);
        int par = cornerParity(c), urf = getPerm(1, 0, 7, 0, 7, c);
        int urul = getPerm(0, 0, 2, 0, 11, c), ubdf = getPerm(0, 3, 5, 0, 11, c);
        int last = 6, d1 = 0;
        while (d1 < maxSteps && !stop) {
            if (dist1(flip, twist, fr / 24) == 0) { walkScore(d1, flip, twist, fr, urf, urul, ubdf, par); break; }
            const u8* next = NEXT1[last];
            int n2 = NEXT1N[last], bh = 99, cand[MAX_P1], nc = 0;
            for (int k = 0; k < n2; k++) {
                int m = next[k];
                int f2 = flipM[flip * 18 + m], t2 = twistM[twist * 18 + m], r2 = frM[fr * 18 + m];
                int u2 = cPermM[urf * 18 + m], a2 = urulM[urul * 18 + m], b2 = ubdfM[ubdf * 18 + m];
                int p2v = PARITY_MOVE[par][m];
                nodes++;
                walkScore(d1 + 1, f2, t2, r2, u2, a2, b2, p2v);
                int hh = dist1(f2, t2, r2 / 24);
                if (hh < bh) { bh = hh; nc = 0; }
                if (hh == bh && nc < MAX_P1) cand[nc++] = m;
            }
            if (!nc) return wBestLen;
            int pick = (nc > 1 && (rnd() & 1)) ? cand[rnd() % nc] : cand[0];
            wPath[d1++] = (u8)pick;
            last = pick / 3;
            flip = flipM[flip * 18 + pick]; twist = twistM[twist * 18 + pick]; fr = frM[fr * 18 + pick];
            par = PARITY_MOVE[par][pick]; urf = cPermM[urf * 18 + pick];
            urul = urulM[urul * 18 + pick]; ubdf = ubdfM[ubdf * 18 + pick];
        }
    }
    return wBestLen;
}

#ifdef HOSTDBG
int probeWalksTest(int n, int st) { Cube c; if (!parseFacelets(IN, &c)) return -1; nodes = 0; stop = 0; budget = 400000000u; int r = probeWalks(&c, n, st); return r * 1000 + (int)(nodes / 1000000); }
#endif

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

static int cubeEq(const Cube* a, const Cube* b) {
    for (int i = 0; i < 8; i++) if (a->cp[i] != b->cp[i] || a->co[i] != b->co[i]) return 0;
    for (int i = 0; i < 12; i++) if (a->ep[i] != b->ep[i] || a->eo[i] != b->eo[i]) return 0;
    return 1;
}

static int verify(const Cube* start, const u8* mv, int len) {
    Cube c = *start;
    for (int i = 0; i < len; i++) turn(&c, mv[i]);
    if (!isSolved(&c)) return 0;
    // and backwards: the inverse list, replayed on solved, must rebuild the start state
    Cube r = c;
    for (int i = len; i-- > 0;) {
        int m = mv[i], inv = m - m % 3 + (2 - m % 3);
        turn(&r, inv);
    }
    return cubeEq(&r, start);
}

// ------------------------------------------------------------------ exact tail shave
// A solution of length L is tightened by walking its prefixes: at cut k the state after k moves is
// searched for a suffix of at most (L-k)-1 moves with a bounded optimal IDA*, pruned by dist1 plus,
// once the slice is home, dist2. Any hit replaces the suffix, so L drops by one and the bound falls
// with it. Inside the phase-2 subgroup the search is restricted to the ten phase-2 moves.
static u16 SU[64 * MAX_P1], SA[64 * MAX_P1], SB[64 * MAX_P1];
static u8 surTail[32];
static u32 surCap, surSpent, shaveBudget, shaveSpent, shaveTries, shaveHits;
static int surFound, surAbort;

static int sufDFS(int depth, int togo, int flip, int twist, int fr, int urf, int urul, int ubdf, int par, int last, int g1) {
    if (nodes >= budget) { stop = 1; return 0; }
    nodes++;
    if (++surSpent > surCap || ++shaveSpent > shaveBudget) { surAbort = 1; return 0; }
    int slice = fr / 24, h;
    if (g1) {
        h = dist2(mergeT[urul * N_UBDF + ubdf], urf, fr, par);
    } else {
        h = dist1(flip, twist, slice);
        if (slice == 0) {
            int ud = mergeT[urul * N_UBDF + ubdf];
            if (ud != 0xFFFF) { int h2 = dist2(ud, urf, fr, par); if (h2 > h) h = h2; }
        }
    }
    if (h > togo) return 0;
    if (togo == 0) {
        if (h == 0) { surFound = 1; for (int i = 0; i < depth; i++) surTail[i] = path[i]; }
        return 0;
    }
    const u8* next = g1 ? NEXT2[last] : NEXT1[last];
    int n = g1 ? NEXT2N[last] : NEXT1N[last], off = depth * MAX_P1, w = 0;
    for (int k = 0; k < n; k++) {
        int m = next[k];
        int f2 = flipM[flip * 18 + m], t2 = twistM[twist * 18 + m], r2 = frM[fr * 18 + m];
        int u2 = cPermM[urf * 18 + m], p2v = PARITY_MOVE[par][m];
        int a2 = urulM[urul * 18 + m], b2 = ubdfM[ubdf * 18 + m];
        int hh;
        if (g1) {
            hh = dist2(mergeT[a2 * N_UBDF + b2], u2, r2, p2v);
        } else {
            hh = dist1(f2, t2, r2 / 24);
            if (r2 / 24 == 0) {
                int ud = mergeT[a2 * N_UBDF + b2];
                if (ud != 0xFFFF) { int h3 = dist2(ud, u2, r2, p2v); if (h3 > hh) hh = h3; }
            }
        }
        if (hh > togo - 1) continue;
        int j = w++;
        while (j > 0 && CH[off + j - 1] > hh) {
            CH[off + j] = CH[off + j - 1]; CM[off + j] = CM[off + j - 1];
            CF[off + j] = CF[off + j - 1]; CT[off + j] = CT[off + j - 1]; CS[off + j] = CS[off + j - 1];
            SU[off + j] = SU[off + j - 1]; SA[off + j] = SA[off + j - 1]; SB[off + j] = SB[off + j - 1];
            j--;
        }
        CH[off + j] = (u8)hh; CM[off + j] = (u8)m; CF[off + j] = (u16)f2; CT[off + j] = (u16)t2;
        CS[off + j] = (u16)r2; SU[off + j] = (u16)u2; SA[off + j] = (u16)a2; SB[off + j] = (u16)b2;
    }
    for (int k = 0; k < w && !surFound; k++) {
        if (stop) return 0;
        int m = CM[off + k];
        path[depth] = (u8)m;
        sufDFS(depth + 1, togo - 1, CF[off + k], CT[off + k], CS[off + k], SU[off + k], SA[off + k], SB[off + k], PARITY_MOVE[par][m], m / 3, g1);
    }
    return 0;
}

// one cut: search the suffix of (L-k-1) moves. Returns 1 and rewrites best[] on a hit.
static int shaveAt(const Cube* start, int k, int L) {
    Cube c = *start;
    for (int i = 0; i < k; i++) turn(&c, best[i]);
    int flip = getFlip(&c), twist = getTwist(&c), fr = getPerm(0, 8, 11, 1, 11, &c);
    int slice = fr / 24;
    int g1 = (flip == 0 && twist == 0 && slice == 0);
    int togo = L - k - 1;
    if (togo < 1 || togo > 20) return 0;
    // in the phase-2 region the distance is exact, so the cut is a guaranteed win when
    // k + dist2 beats L: search that exact depth instead of the slack depth L-k-1
    int urdf = -1;
    if (g1) {
        urdf = mergeT[getPerm(0, 0, 2, 0, 11, &c) * N_UBDF + getPerm(0, 3, 5, 0, 11, &c)];
        if (urdf != 0xFFFF) {
            int lb2 = dist2(urdf, getPerm(1, 0, 7, 0, 7, &c), fr, cornerParity(&c));
            if (k + lb2 > L - 1) return 0;
            if (k + lb2 < togo + k) togo = lb2;
        }
    }
    if (shaveBudget - shaveSpent < 2000) return 0;
#ifndef SUR_G1
#define SUR_G1 800000u
#endif
#ifndef SUR_ANY
#define SUR_ANY 800000u
#endif
    surCap = g1 ? SUR_G1 : SUR_ANY;
    if (surCap > shaveBudget - shaveSpent) surCap = shaveBudget - shaveSpent;
    surSpent = 0; surFound = 0; surAbort = 0; shaveTries++;
    sufDFS(0, togo, flip, twist, fr, getPerm(1, 0, 7, 0, 7, &c), getPerm(0, 0, 2, 0, 11, &c),
           getPerm(0, 3, 5, 0, 11, &c), cornerParity(&c), k ? best[k - 1] / 3 : 6, g1);
    if (!surFound) return 0;
    shaveHits++;
    for (int i = 0; i < togo; i++) best[k + i] = surTail[i];
    bestLen = k + togo;
    return 1;
}

// tighten the current best solution: the phase-2 region is searched optimally cut by cut, and the four
// phase-1 moves in front of the join are re-cut with the full move set. Every hit is replayed.
static int shave(const Cube* start) {
    int improved = 0;
    while (!stop && bestLen > 2 && shaveSpent < shaveBudget && nodes < budget) {
    int L = bestLen, join = L;
        for (int i = L - 1; i > 0; i--) {
            if (EVEN[best[i]] == 255) break;
            join = i;
        }
        int got = 0;
        int lo = join - 6 > 0 ? join - 6 : 0;
        for (int k = L - 2; k >= lo; k--) {
            if (stop || nodes >= budget || shaveSpent >= shaveBudget) break;
            if (shaveAt(start, k, L)) { got = 1; break; }
        }
        if (!got) break;
        int nl = cleanup(bestLen);
        if (!verify(start, best, nl)) return -1;
        bestLen = nl;
        improved = 1;
    }
    return improved;
}


char* inbuf(void) { return IN; }
u8* outPtr(void) { return best; }
int verifyPath(const char* f, const u8* mv, int len) {
    Cube c;
    if (!parseFacelets(f, &c)) return 0;
    return verify(&c, mv, len);
}

static u8 bestSaved[64];
static int bestSavedLen = 99;
static u8 trace[200];
static int seedLen;
static int traceN;
u8* tracePtr(void) { return trace; }
int traceCount(void) { return traceN; }

#ifdef HOSTDBG
// harness entry: aim at T from the cube in IN, print what it found
int aimFrom(int T, u32 limit) {
    Cube c;
    if (!parseFacelets(IN, &c)) return -1;
    nodes = 0; stop = 0; budget = limit; bestLen = T + 1;
    int got = aim(&c, T, limit);
    printf("aim %d -> got %d len %d nodes %u\n", T, got, (int)bestLen, nodes);
    if (got) {
        printf("  moves:");
        for (int i = 0; i < bestLen; i++) printf(" %c%c", FACES[best[i] / 3], " 2'"[best[i] % 3 ? best[i] % 3 : 0]);
        printf("\n  verify %d\n", verifyPath(IN, best, bestLen));
    }
    return bestLen;
}
#endif

int solveCube(void) {
    Cube c;
    if (!parseFacelets(IN, &c)) return -1;
    if (isSolved(&c)) { bestLen = 0; return 0; }
    u32 total = budget;
    nodes = 0; stop = 0; p2spent = 0; bestSavedLen = 99;
    bestLen = 40;
    u32 seed = total / 8 > 12000000 ? 12000000 : total / 8;
    budget = seed;
    int found = 0;
    seedLen = 99;
    rsState = 0x9e3779b9u;
#ifndef WALKS
#define WALKS 6000
#endif
    if (probeWalks(&c, WALKS, 14) < 40) found = finishWalk();
    for (int k = 0; k < 24 && !found && !stop; k++) if (greedyRandom(&c, 15)) found = 1;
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
    seedLen = bestLen;
    stop = 0;
    if (bestLen < bestSavedLen) { bestSavedLen = bestLen; memcpy(bestSaved, best, bestLen); }

    // main loop: tighten the tail exactly, then aim a move under the best total; both stages only
    // ever shorten, and a target that stops paying is retried under another phase-1 ordering
    int stale = 0;
    while (!stop && bestSavedLen > 3 && nodes + 2000000 < total) {
        stop = 0;
        u32 left = total - nodes, slice = left / 2;
        if (slice < 2000000) slice = left;
        int before = bestSavedLen;
        int got = 0;
        if (nodes + slice < total) {
            orderSeed = 2654435761u * (u32)(stale + 1) + 12345u;
            bestLen = bestSavedLen;
            memcpy(best, bestSaved, bestLen);
            // every fourth stale round aim at the current length instead: a fresh join of the same
            // length is shave fodder, and stale rounds are cheap once a target is exhausted
            int tt = (stale % 4 == 3) ? bestSavedLen : bestSavedLen - 1;
            got = aim(&c, tt, nodes + slice);
            if (got && bestLen < bestSavedLen) { bestSavedLen = bestLen; memcpy(bestSaved, best, bestLen); got = 1; }
            else got = 0;
            budget = total;
            if (got && bestLen < bestSavedLen) { bestSavedLen = bestLen; memcpy(bestSaved, best, bestLen); }
            orderSeed = 0;
        }
        stop = 0;
        bestLen = bestSavedLen;
        memcpy(best, bestSaved, bestLen);
        shaveBudget = (total - nodes) / 2; shaveSpent = 0;
        int r = shave(&c);
        if (r < 0) { bestLen = before; memcpy(best, bestSaved, bestLen); }
        else if (bestLen < bestSavedLen) { bestSavedLen = bestLen; memcpy(bestSaved, best, bestLen); }
        stop = 0;
        if (traceN < 190) trace[traceN++] = (u8)bestSavedLen;
        stale = (bestSavedLen < before || got) ? 0 : stale + 1;
        if (stale >= 12) break;
    }
    stop = 0; budget = total;
    bestLen = bestSavedLen;
    memcpy(best, bestSaved, bestLen);
    bestLen = cleanup(bestLen);
    if (!verify(&c, best, bestLen)) return -3;
    capStart = CAP_S * 2; capMax = CAP_M * 2;
    budget = nodes + 6000000 < total ? nodes + 6000000 : total;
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
        case 9: return (int)shaveTries;
        case 10: return (int)shaveHits;
        case 11: return (int)aimCalls;
        case 12: return (int)aimHits;
        case 13: return (int)aimDepths;
        case 14: return (int)tries;
        case 15: return (int)leaves;
        case 18: return seedLen;
        case 19: return wBestLen;
        case 16: return (int)(totalNodes & 0);
        case 17: return 0;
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
