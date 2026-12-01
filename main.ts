import{readdirSync,readFileSync,writeFileSync,mkdirSync}from'node:fs';
const I=process.env.MAKEFUN_INPUT_DIR,O=process.env.MAKEFUN_OUTPUT_DIR,F='URFDLB',
C='08091406122600242f022d0b1d1a0f1b2c1821352a231133',
E='050a07130325012e20101c191e2b2234170c15293227300e',
M='30124567000000003012456789ab00000000000041207563200110028123b56749a000000000000015230467120021000923486715ab01000100110001235674000000000123567489ab000000000000026341570120021001a34597826b0000000000000137452600120021012b456a8937000100010011',
K='URFUFLULBUBRDFRDLFDBLDRB',L='URUFULUBDRDFDLDBFRFLBLBR',V='0123456789ab',
D=s=>[...Array(s.length>>1)].map((_,i)=>parseInt(s.substr(2*i,2),16)),
A=D(C),B=D(E),G=[];
for(let f=0;f<6;f++){let s=M.substr(40*f,40);G[f]=[0,8,16,28].map((o,i)=>[...s.substr(o,[8,8,12,12][i])].map(c=>V.indexOf(c)))}
const ap=(s,f)=>{const m=G[f],x=s.slice();for(let i=0;i<8;i++){s[i]=x[m[0][i]];s[8+i]=(x[8+m[0][i]]+m[1][i])%3}for(let i=0;i<12;i++){s[16+i]=x[16+m[2][i]];s[28+i]=(x[28+m[2][i]]+m[3][i])%2}},
N=n=>{const s=new Int8Array(40);for(let i=0;i<8;i++)s[i]=i;for(let i=0;i<12;i++)s[16+i]=i;return s},
P=s=>{const z=N();for(let i=0;i<8;i++){const a=s[A[3*i]],b=s[A[3*i+1]],c=s[A[3*i+2]],q=[a,b,c],r=(a=='U'||a=='D')?0:(b=='U'||b=='D')?1:2,t=q.slice(r).concat(q.slice(0,r)).join('');for(let j=0;j<8;j++)if(K.substr(3*j,3)==t){z[i]=j;z[8+i]=r;break}}for(let i=0;i<12;i++){const a=s[B[2*i]],b=s[B[2*i+1]];for(let j=0;j<12;j++){const t=L.substr(2*j,2);if(t==a+b){z[16+i]=j;break}if(t==b+a){z[16+i]=j;z[28+i]=1;break}}}return z},
B2=(n,k)=>{if(n<k)return 0;if(k>n/2)k=n-k;let s=1;for(let i=n,j=1;i>n-k;i--,j++){s=s*i/j}return s},
X=[1,1,2,6,24,120,720,5040,40320],
rk=(s,o,n)=>{let r=0,f=1;for(let i=n-1;i>=0;i--){let c=0;for(let j=i+1;j<n;j++)if(s[o+j]<s[o+i])c++;r+=c*f;f*=n-i}return r},
un=(r,n)=>{const p=[];for(let i=0;i<n;i++)p[i]=i;const o=[];for(let i=n;i;i--){const f=X[i-1],k=r/f|0;r-=k*f;o.push(p.splice(k,1)[0])}return o},
tw=s=>{let v=0;for(let i=0;i<7;i++)v=v*3+s[8+i];return v},
fl=s=>{let v=0;for(let i=0;i<11;i++)v=v*2+s[28+i];return v},
cs=s=>rk(s,0,8),es=s=>rk(s,16,8),
sl=s=>{let r=0,f=1;for(let i=3;i>=0;i--){let c=0;for(let j=i+1;j<4;j++)if(s[24+j]<s[24+i])c++;r+=c*f;f*=4-i}return r},
cb=s=>{let r=0,k=0;for(let i=0;i<12;i++)if(s[16+i]>7)r+=B2(i,++k);return r},
sT=(s,v)=>{let b=0;for(let i=6;i>=0;i--){s[8+i]=v%3;b+=v%3;v=v/3|0}s[15]=(3-b%3)%3},
sF=(s,v)=>{let b=0;for(let i=10;i>=0;i--){s[28+i]=v%2;b+=v%2;v=v/2|0}s[39]=(2-b%2)%2},
sC=(s,v)=>{const p=un(v,8);for(let i=0;i<8;i++)s[i]=p[i]},
sE=(s,v)=>{const p=un(v,8);for(let i=0;i<8;i++)s[16+i]=p[i];for(let i=0;i<4;i++)s[24+i]=8+i},
sL=(s,v)=>{for(let i=0;i<8;i++)s[i]=i;const p=un(v,4);for(let i=0;i<4;i++)s[24+i]=p[i]+8},
sB=(s,v)=>{const u=new Int8Array(12).fill(-1);let h=12;for(let k=3;k>=0;k--){let p=h-1;while(p>0&&B2(p,k+1)>v)p--;v-=B2(p,k+1);u[p]=8+k;h=p}let z=0;for(let i=0;i<12;i++)s[16+i]=u[i]<0?z++:u[i]},
mt=(g,st,n)=>{const T=new Uint16Array(n*18),s=new Int8Array(40);for(let i=0;i<n;i++){st(s,i);for(let f=0;f<6;f++){ap(s,f);T[i*18+f*3]=g(s);ap(s,f);T[i*18+f*3+1]=g(s);ap(s,f);T[i*18+f*3+2]=g(s);ap(s,f)}}return T},
pt=(n,mv,nx,root=0)=>{const T=new Uint8Array(n).fill(255);T[root]=0;for(let d=0,ad=1;ad;d++){ad=0;for(let i=0;i<n;i++){if(T[i]!==d)continue;for(const m of mv){const j=nx(i,m);if(T[j]===255){T[j]=d+1;ad++}}}}return T},
Q={},W=[0,1,2,4,7,9,10,11,13,16],Y=new Uint8Array(18),U1=[],U2=[];
for(const m of W)Y[m]=1;
for(let l=0;l<7;l++){const o=[];for(let f=0;f<6;f++)if(l==6||(f!=l&&f!=l-3))for(let p=0;p<3;p++)o.push(3*f+p);U1[l]=o;U2[l]=W.filter(m=>l==6||(m/3|0)!=l&&(m/3|0)!=l-3)}
let T1,T2,T3,T4,best,BL,SP,BG,PA=new Int8Array(32),ST,mk,SS=new Int8Array(40),DL=0;
const d1=(f,t,c)=>Math.max(T1[495*t+c],T2[495*f+c]),d2=(e,c,s)=>Math.max(T3[24*c+s],T4[24*e+s]);
function p2(d,n,e,c,s,l){if(++SP>BG||((SP&4095)===0&&Date.now()>DLM)){ST=1;return 0}if(!n)return d2(e,c,s)==0;const x=U2[l];for(let k=0;k<x.length;k++){const m=x[k],a=ES2[18*e+m],b=CS2[18*c+m],u=SL[18*s+m];if(d2(a,b,u)>n-1)continue;PA[d]=m;if(p2(d+1,n-1,a,b,u,m/3|0))return 1;if(ST)return 0}return 0}
function sp(n,m,s){SS.set(s);for(let i=0;i<n;i++){const m=PA[i];for(let k=0;k<=m%3;k++)ap(SS,m/3|0)}s=SS;const c=cs(s),e=es(s),u=sl(s),l=n?PA[n-1]/3|0:6,o=d2(e,c,u);for(let k=Math.max(0,o-1);k<=m&&n+k<BL;k++){if(p2(n,k,e,c,u,l)){best=Array.from(PA.subarray(0,n+k));BL=n+k;return}if(ST)return}}
function p1(d,n,f,t,c,p,q,l){if(++SP>BG||((SP&4095)===0&&Date.now()>DLM)){ST=1;return}if(Math.max(TA[t*2048+f],d1(f,t,c))>n)return;if(!n){if(!d||!Y[PA[d-1]])sp(d,mk,E0);return}const x=U1[l];for(let k=0;k<x.length;k++){const m=x[k],a=FL[18*f+m],b=TW[18*t+m],u=CB[18*c+m],rp=CS2[18*p+m],rq=ES2[18*q+m];if(Math.max(TA[b*2048+a],d1(a,b,u))>n-1)continue;PA[d]=m;p1(d+1,n-1,a,b,u,rp,rq,m/3|0);if(ST)return}}
let E0;
function twophase(s,b,cap){best=null;BL=cap===undefined?23:cap+1;SP=0;BG=b;ST=0;E0=s;const f=fl(s),t=tw(s),c=cb(s),h=Math.max(TA[t*2048+f],CPD[cs(s)],EPD[es(s)],d1(f,t,c));
for(const q of [1e5,1e6]){BG=q;ST=0;mk=99;p1(0,h,f,t,c,cs(s),es(s),6);if(best||q>1e5)break}
BG=b;ST=0;const P0=cs(s),Q0=es(s);for(let a=Math.max(0,h-2);a<=h+9&&!ST&&a<BL-3;a++){mk=99;p1(0,a,f,t,c,P0,Q0,6)}
return best}
let TW,FL,CB,CS2,ES2,SL;
TW=mt(tw,sT,2187);FL=mt(fl,sF,2048);CB=mt(cb,sB,495);CS2=mt(cs,sC,40320);ES2=mt(es,sE,40320);SL=mt(sl,sL,24);
const al=[...Array(18).keys()];
T1=pt(2187*495,al,(i,m)=>{const c=i%495,t=i/495|0;return TW[18*t+m]*495+CB[18*c+m]},494);
T2=pt(2048*495,al,(i,m)=>{const c=i%495,t=i/495|0;return FL[18*t+m]*495+CB[18*c+m]},494);
T3=pt(40320*24,W,(i,m)=>{const s=i%24,c=i/24|0;return CS2[18*c+m]*24+SL[18*s+m]});
T4=pt(40320*24,W,(i,m)=>{const s=i%24,c=i/24|0;return ES2[18*c+m]*24+SL[18*s+m]});

const OW=[0,1,2,4,7,9,10,11,13,16],OF=[3,4,5,0,1,2],PA2=new Int8Array(19);
const TA=new Uint8Array(2187*2048),TB=new Uint8Array(40320*24),TC=new Uint8Array(40320*24);
const bf=(T,n,nx,r)=>{T.fill(255);T[r]=0;let ad=1;for(let d=0;ad;d++){ad=0;for(let i=0;i<n;i++){if(T[i]!==d)continue;for(const m of al){const j=nx(i,m);if(T[j]===255){T[j]=d+1;ad++}}}}};
const t0=Date.now();
bf(TA,2187*2048,(i,m)=>{const f=i%2048,t=i/2048|0;return TW[18*t+m]*2048+FL[18*f+m]},0);
bf(TB,40320*24,(i,m)=>{const s=i%24,c=i/24|0;return CS2[18*c+m]*24+SL[18*s+m]},0);
bf(TC,40320*24,(i,m)=>{const s=i%24,e=i/24|0;return ES2[18*e+m]*24+SL[18*s+m]},0);

if(process.env.DBG){const n=2187*2048,T=new Uint8Array(n);T.fill(255);T[0]=0;let ad=1,d=0;console.error('OWlen',OW.length,'j3',TW[3]*2048+FL[3]);for(;ad&&d<3;d++){ad=0;for(let i=0;i<n;i++){if(T[i]!==d)continue;for(const m of OW){const j=(TW[18*(i/2048|0)+m])*2048+FL[18*(i%2048)+m];if(T[j]===255){T[j]=d+1;ad++}}}console.error('d',d,'ad',ad)}}

const TSA=new Uint8Array(2187*495),FSA=new Uint8Array(2048*495);
const CPD=new Uint8Array(40320),EPD=new Uint8Array(40320);
bf(CPD,40320,(i,m)=>CS2[18*i+m],0);
bf(EPD,40320,(i,m)=>ES2[18*i+m],0);
bf(TSA,2187*495,(i,m)=>{const b=i%495,t=i/495|0;return TW[18*t+m]*495+CB[18*b+m]},0);
bf(FSA,2048*495,(i,m)=>{const b=i%495,f=i/495|0;return FL[18*f+m]*495+CB[18*b+m]},0);
const BMS=Date.now()-t0;
let DLIM=0,AB=0,DLM=1e18;
function dfs(d,lim,t,f,c,e,b,s,pf){
  if((++SP&2047)===0&&Date.now()>DLIM){AB=1;return 0}
  const h=Math.max(CPD[c]+EPD[e],TB[c*24+s],TC[e*24+s],TA[t*2048+f]);
  if(h>lim-d)return 0;
  if(d===lim)return t===0&&f===0&&c===0&&e===0&&s===0&&b===0;
  const r2=lim-d-1,K2=[],LK=[];
  for(let m=0;m<18;m++){const F2=m/3|0;if(F2===pf||(F2===OF[pf]&&F2<pf))continue;
    const nt=TW[18*t+m],nf=FL[18*f+m],nc=CS2[18*c+m],ne=ES2[18*e+m],nb=CB[18*b+m],ns=SL[18*s+m];
    const ch=Math.max(CPD[nc]+EPD[ne],TB[nc*24+ns],TC[ne*24+ns],TA[nt*2048+nf]);
    if(ch>r2)continue;
    let i=LK.length;K2[i]=m;LK[i]=ch*32+m;
    while(i&&LK[i-1]>LK[i]){const a=LK[i];LK[i]=LK[i-1];LK[i-1]=a;const b=K2[i];K2[i]=K2[i-1];K2[i-1]=b;i--}}
  for(const m of K2){const F2=m/3|0;PA2[d]=m;
    if(dfs(d+1,lim,TW[18*t+m],FL[18*f+m],CS2[18*c+m],ES2[18*e+m],CB[18*b+m],SL[18*s+m],F2))return 1;
    if(AB)return 0}
  return 0}
function optimal(s,ms){
  DLIM=Date.now()+ms;AB=0;SP=0;
  const t=tw(s),f=fl(s),c=cs(s),e=es(s),b=cb(s),l=sl(s);
  const h=Math.max(CPD[c]+EPD[e],TB[c*24+l],TC[e*24+l],TA[t*2048+f]);
  console.error('H',h,TB[c*24+l],TC[e*24+l],TA[t*2048+f],TSA[t*495+b],FSA[f*495+b]);for(let lim=Math.max(h,15);lim<=18;lim++){if(process.env.DBG)console.error('at',lim,h);if(dfs(0,lim,t,f,c,e,b,l,6)){console.error('found',lim,'nodes',SP);return Array.from(PA2.subarray(0,lim))}if(AB){console.error('abort nodes',SP,'lim',lim);return null}}
  return null}
function solveT(s,cap,ms){const t0=Date.now();const r=twophase(s,ms);return Date.now()-t0>ms*0.8&&!r?null:r}
let SEED=1;const rnd=()=>{SEED^=SEED<<13;SEED^=SEED>>>17;SEED^=SEED<<5;return (SEED>>>0)/4294967296};
const sh=()=>{for(const a of U1)for(let i=a.length-1;i>0;i--){const j=(rnd()*(i+1))|0;const x=a[i];a[i]=a[j];a[j]=x}};
const OUT=[];const AA=+(process.env.A||2);
for(const id of readdirSync(I).sort()){const st=P(readFileSync(I+'/'+id+'/cube.txt','utf8').trim());let r=null;
  SEED=(id.charCodeAt(2)*7919+id.charCodeAt(3)*31+7)|1;
  for(let k=0;k<AA;k++){sh();const x=twophase(st,+(process.env.BG||1.2e6));if(x&&(!r||x.length<r.length))r=x;if(r&&r.length<=+(process.env.ST||17))break}
  mkdirSync(O+'/'+id,{recursive:true});writeFileSync(O+'/'+id+'/solution.txt',(r||[]).map(m=>F[m/3|0]+['','2',"'"][m%3]).join(' ')+'\n')}
