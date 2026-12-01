// native harness for solver.c: same ABI as the wasm exports, no libc in the solver.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <signal.h>
#include <unistd.h>

void initTables(void);
void initOpt(void);
int solve(unsigned b);
unsigned nodeCount(void);
unsigned long totalNodeCount(void);
char *inbuf(void);
unsigned char *outPtr(void);
unsigned char *rawPtr(void);
int rawCount(void);
int verifyPath(const char *facelets, const unsigned char *mv, int len);
int leafStats(int k);
int trySkips(int k);
int srcOf(void);
int parseFails(void);

static const char *NAMES[6] = {"U", "R", "F", "D", "L", "B"};
int bestLenNow(void); int stopNow(void); int flushCount(void); int cnumNow(void); int stageNow(void); int dbgAt(int); int leafN(void); int p2N(void); int flushN(void);
static void onalrm(int sig) { (void)sig; printf("[alarm nodes %u leaves %d p2nodes %d flushes %d depth? lb1 %d lo %d]\n", nodeCount(), leafN(), p2N(), flushN(), dbgAt(0), dbgAt(1)); fflush(stdout); _exit(9); }
static double now(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return t.tv_sec + t.tv_nsec / 1e9;
}

int main(int argc, char **argv) {
    const char *path = argc > 1 ? argv[1] : "dev/cubes.txt";
    unsigned budget = argc > 2 ? (unsigned)atof(argv[2]) : 130000000u;
    double t0 = now();
    signal(SIGALRM, onalrm); alarm(6);
    initTables();
    if (getenv("OPT")) initOpt();

    printf("tables built in %.2f s\n", now() - t0);
    alarm(10);
    fflush(stdout);

    FILE *f = fopen(path, "r");
    if (!f) { perror(path); return 1; }
    static char line[256];
    int sum = 0, n = 0, fail = 0;
    double wall = 0;
    while (fgets(line, sizeof line, f)) {
        char *s = line;
        while (*s && *s != '\n') s++;
        *s = 0;
        if (strlen(line) != 54) continue;
        memcpy(inbuf(), line, 54);
        printf("[cube %d] ", n); fflush(stdout);
        double a = now();
        int len = solve(budget);
        double dt = now() - a;
        unsigned long used = nodeCount();
        wall += dt;
        int ok = len >= 0 ? verifyPath(line, outPtr(), len) : 0;
        if (len < 0) printf("[raw ok %d len %d] ", verifyPath(line, rawPtr(), rawCount()), rawCount());
        printf("len %2d %s %6.2fs %8.2fM nodes %5.1fM/s | ", len, ok ? "OK" : "FAIL", dt,
               used / 1e6, used / dt / 1e6);
        const unsigned char *src = len >= 0 ? outPtr() : rawPtr();
        int nlet = len >= 0 ? len : rawCount();
        for (int i = 0; i < nlet || i < 22; i++) {
            int m = i < nlet ? src[i] : 0;
            printf("%s%s", NAMES[m / 3], (char *[]){"", "2", "'"}[m % 3]);
        }
        printf("\n");
        fflush(stdout);
        sum += len > 0 ? len : 25;
        if (!ok) fail++;
        n++;
    }
    fclose(f);
    printf("goodLeaf %d badLeaf %d src %d tries %d skips %d\n", leafStats(0), leafStats(1), srcOf(), trySkips(0), trySkips(1));
    printf("mean %.2f  fails %d  search wall %.1fs\n", n ? (double)sum / n : 0, fail, wall);
    return 0;
}
