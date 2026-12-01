// native probe: one cube string per line, solve with a node budget, verify, print the stage picture.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

void initTables(void);
int solve(unsigned b);
unsigned nodeCount(void);
char *inbuf(void);
unsigned char *outPtr(void);
int verifyPath(const char *facelets, const unsigned char *mv, int len);
int dbgStep(int k);

static double now(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return t.tv_sec + t.tv_nsec / 1e9; }

int main(int argc, char **argv) {
    const char *path = argc > 1 ? argv[1] : "dev/cubes.txt";
    unsigned budget = argc > 2 ? (unsigned)atof(argv[2]) : 200000000u;
    double t0 = now();
    initTables();
    printf("tables %.2fs\n", now() - t0);
    FILE *f = fopen(path, "r");
    if (!f) { perror(path); return 1; }
    static char line[256];
    int n = 0;
    while (fgets(line, sizeof line, f)) {
        char *s = line;
        while (*s && *s != '\n') s++;
        *s = 0;
        if (strlen(line) != 54) continue;
        memcpy(inbuf(), line, 54);
        double a = now();
        int len = solve(budget);
        double dt = now() - a;
        printf("[%d] len %d %s %.2fs nodes %uM aim %d/%d shave %d/%d seed %d walk %d\n", n, len,
               len >= 0 ? (verifyPath(line, outPtr(), len) ? "OK" : "FAIL") : "MISS",
               dt, nodeCount() / 1000000, dbgStep(12), dbgStep(11), dbgStep(10), dbgStep(9), dbgStep(18), dbgStep(19));
        fflush(stdout);
        n++;
    }
    return 0;
}
