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
let T1,T2,T3,T4,best,BL,SP,BG,PA=new Int8Array(32),ST,mk,SS=new Int8Array(40);
const d1=(f,t,c)=>Math.max(T1[495*t+c],T2[495*f+c]),d2=(e,c,s)=>Math.max(T3[24*c+s],T4[24*e+s]);
function p2(d,n,e,c,s,l){if(++SP>BG){ST=1;return 0}if(!n)return d2(e,c,s)==0;const x=U2[l];for(let k=0;k<x.length;k++){const m=x[k],a=ES2[18*e+m],b=CS2[18*c+m],u=SL[18*s+m];if(d2(a,b,u)>n-1)continue;PA[d]=m;if(p2(d+1,n-1,a,b,u,m/3|0))return 1;if(ST)return 0}return 0}
function sp(n,m,s){SS.set(s);for(let i=0;i<n;i++){const m=PA[i];for(let k=0;k<=m%3;k++)ap(SS,m/3|0)}s=SS;const c=cs(s),e=es(s),u=sl(s),l=n?PA[n-1]/3|0:6,o=d2(e,c,u);for(let k=Math.max(0,o-1);k<=m&&n+k<BL;k++){if(p2(n,k,e,c,u,l)){best=Array.from(PA.subarray(0,n+k));BL=n+k;return}if(ST)return}}
function p1(d,n,f,t,c,l){if(++SP>BG){ST=1;return}if(d1(f,t,c)>n)return;if(!n){if(!d||!Y[PA[d-1]])sp(d,mk,E0);return}const x=U1[l];for(let k=0;k<x.length;k++){const m=x[k],a=FL[18*f+m],b=TW[18*t+m],u=CB[18*c+m];if(d1(a,b,u)>n-1)continue;PA[d]=m;p1(d+1,n-1,a,b,u,m/3|0);if(ST)return}}
let E0;
function solve(s,b){best=null;BL=23;SP=0;BG=b;ST=0;E0=s;const f=fl(s),t=tw(s),c=cb(s),h=d1(f,t,c);
for(const q of [1e5,1e6,+(process.env.Q2||2e7)]){BG=q;ST=0;mk=99;p1(0,h,f,t,c,6);if(best||q>1e6)break}
BG=b;ST=0;for(let a=h+1;a<=h+8&&!ST;a++){mk=99;p1(0,a,f,t,c,6)}
return best}
let TW,FL,CB,CS2,ES2,SL;
TW=mt(tw,sT,2187);FL=mt(fl,sF,2048);CB=mt(cb,sB,495);CS2=mt(cs,sC,40320);ES2=mt(es,sE,40320);SL=mt(sl,sL,24);
const al=[...Array(18).keys()];
T1=pt(2187*495,al,(i,m)=>{const c=i%495,t=i/495|0;return TW[18*t+m]*495+CB[18*c+m]},494);
T2=pt(2048*495,al,(i,m)=>{const c=i%495,t=i/495|0;return FL[18*t+m]*495+CB[18*c+m]},494);
T3=pt(40320*24,W,(i,m)=>{const s=i%24,c=i/24|0;return CS2[18*c+m]*24+SL[18*s+m]});
T4=pt(40320*24,W,(i,m)=>{const s=i%24,c=i/24|0;return ES2[18*c+m]*24+SL[18*s+m]});
for(const id of readdirSync(I).sort()){const r=solve(P(readFileSync(I+'/'+id+'/cube.txt','utf8').trim()),+process.env.BG||3e6);mkdirSync(O+'/'+id,{recursive:true});writeFileSync(O+'/'+id+'/solution.txt',(r||[]).map(m=>F[m/3|0]+['','2',"'"][m%3]).join(' ')+'\n')}
