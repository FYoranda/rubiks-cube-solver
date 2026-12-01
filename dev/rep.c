#include <stdio.h>
#include <string.h>
int initTables(void); int solve(unsigned); int mismatchCount(void); int p2Repro(void); int rootInfoVal(int); int badInfo(int); int zeroCount(void); int zeroCn(void); int riAt(int);
char* inbuf(void);
int main(int argc, char**argv){ initTables(); FILE*f=fopen(argv[1],"r"); char line[128]; fgets(line,128,f);
  char*c=inbuf(); memcpy(c,line,54); int len=solve(40000000);
  printf("len %d mismatch(coords*1000+solved) %d\n", len, mismatchCount());
  if (mismatchCount()) { p2Repro(); printf("zeroD %d at gcp %d gfr %d urul %d\n", badInfo(0), rootInfoVal(13), rootInfoVal(14), rootInfoVal(15)); }
  return 0; }
