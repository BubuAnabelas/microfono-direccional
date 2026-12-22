// Experimento: ¿mejor sincronización de relojes (pitidos repetidos) hace que la suma alineada le gane al mejor celular?
// A: como hoy (un pitido por celular, deriva estimada con la voz)
// B: relojes perfectos (oráculo), retardo de la voz estimado por tramos
// C: relojes perfectos y un solo retardo fijo por celular
// D: realista: pitidos al principio y al final; deriva estimada con los dos, retardo fijo por celular
import {loadGroup,makeRoom} from './grupo.mjs';
import {down3,estoi} from './puerta.mjs';
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {cpus} from 'node:os';
import {fileURLToPath} from 'node:url';
import {writeFileSync} from 'node:fs';
const FS=48000,C=343,here=new URL('.',import.meta.url).pathname;
if(!isMainThread){
 const G=loadGroup(),out=[];
 for(const seed of workerData.seeds){
  const R0=makeRoom(G,seed,{end:true}),fs=FS,N=R0.meta.N;
  // grabaciones recortadas antes de la ronda final (para A, B, C, D y el oráculo); E usa las completas y recorta sola
  const Tv=3+G.G_START+G.G_STEP*N+12,cut=R0.mics.map((x,j)=>x.subarray(0,Math.floor((Tv-R0.starts[j]-.3)*(1+R0.drift[j])*fs)));
  const R={...R0,mics:cut};
  const dets=R.mics.map(x=>G.gDetect(x,fs,N)),geo=G.gGeometry(dets);
  if(!dets.every((d,i)=>d.own===i))continue;
  const den=y=>G.stft(y,fs,{auto:true,preset:'voz',nr:80}).y,pre=R.meta.door?'puerta':'voz',proc=x=>G.stft(x,fs,{auto:true,preset:pre,nr:85}).y;
  const fix=(drift)=>R.mics.map((x,j)=>{const k=(1+drift[j])/(1+drift[0]),n=Math.floor(x.length/k),y=new Float32Array(n);for(let i=0;i<n;i++){const p=i*k,q=Math.floor(p),f=p-q;y[i]=(x[q]||0)*(1-f)+(x[q+1]||0)*f}return y});
  const thTrue=R.starts.map(s=>(s-R.starts[0])*(1+R.drift[0]));
  const micsT=fix(R.drift),geoT={...geo,th:thTrue};
  const gauss=()=>{let s=0;for(let i=0;i<6;i++)s+=Math.random();return (s-3)/Math.sqrt(.5)};
  const span=R.mics[0].length/fs-12,errT=.00015;
  const dEst=R.drift.map((d,j)=>j===0?d:d+(gauss()*errT*Math.SQRT2)/span),thEst=thTrue.map((t,j)=>j===0?0:t+gauss()*errT);
  const micsD=fix(dEst),geoD={...geo,th:thEst};
  const A=G.gCombine(R.mics,fs,geo,null,den),B=G.gCombine(micsT,fs,geoT,null,den),Cc=G.gCombine(micsT,fs,geoT,null,den,{constLag:true}),D=G.gCombine(micsD,fs,geoD,null,den,{constLag:true});
  // E: lo que hace la página: detecta la ronda final en las grabaciones completas, corrige la deriva y usa retardo fijo
  const detsF=R0.mics.map(x=>G.gDetect(x,fs,N)),geoF=G.gGeometry(detsF),fx=G.gEndFix(R0.mics,fs,N,detsF,geoF);
  const Ecb=fx?G.gCombine(fx.xs,fs,fx.geo,null,den,{constLag:true}):null;
  const dj=j=>Math.hypot(R.src[0]-R.devs[j][0],R.src[1]-R.devs[j][1]);
  const orc=(j,b,T0,rr,th)=>{const i=(b+.5)*fs,lr=(T0-th[rr])+i/fs,g=R.starts[rr]+lr/(1+R.drift[rr]),e=g-dj(rr)/C,gj=e+dj(j)/C,tj=(gj-R.starts[j])*(1+R.drift[j]);return (tj-(T0-th[j]))*fs-i};
  const O=G.gCombine(R.mics,fs,geo,orc,den);
  const E=(cb,x,th=geo.th)=>{const ref=cb.ref,cl=R.cleanAt(ref),o=Math.round((cb.T0-(th[ref]??0))*fs),rs=cl.subarray(o,o+x.length);return estoi(G.fft,down3(rs),down3(x))};
  // la referencia para A y O usa el reloj real del dispositivo de referencia; para B/C/D la señal está en el reloj del 0 remuestreado: usamos el mismo recorte (error < 1 muestra por la pequeña deriva)
  out.push({door:R.meta.door,N,mejor:E(A,proc(A.best)),A:E(A,proc(A.out)),B:E(B,proc(B.out),thTrue),C:E(Cc,proc(Cc.out),thTrue),D:E(D,proc(D.out),thEst),O:E(O,proc(O.out)),mejorB:E(B,proc(B.best),thTrue),E:Ecb?E(Ecb,proc(Ecb.out),fx.geo.th):null,Emejor:Ecb?E(Ecb,proc(Ecb.best),fx.geo.th):null,rateErr:fx?fx.rate.map((r,j)=>r==null?null:Math.abs(r+(R.drift[j]-R.drift[0]))*1e6):null});
 }
 parentPort.postMessage(out);
}else if(process.argv[1]===fileURLToPath(import.meta.url)){
 const n=+(process.argv[2]||60),nW=cpus().length,seeds=Array.from({length:n},(_,i)=>9000+i),t0=Date.now();
 const parts=await Promise.all(Array.from({length:nW},(_,w)=>new Promise(res=>{const wk=new Worker(fileURLToPath(import.meta.url),{workerData:{ajeno:true,seeds:seeds.filter((_,i)=>i%nW===w)}});wk.once('message',m=>res(m))})));
 const all=parts.flat();if(n<20)console.log(JSON.stringify(all));const _=0,mean=(a,k)=>{const v=a.filter(x=>x[k]!=null);return +(v.reduce((s,x)=>s+x[k],0)/(v.length||1)).toFixed(4)},grp=f=>{const g=all.filter(f);return {casos:g.length,...Object.fromEntries(['mejor','mejorB','A','B','C','D','O','E','Emejor'].map(k=>[k,mean(g,k)])),D_gana_al_mejor:g.filter(x=>x.D>x.mejor).length,E_gana_al_mejor:g.filter(x=>x.E!=null&&x.E>x.mejor).length,E_falla:g.filter(x=>x.E==null).length}};
 const re=all.flatMap(x=>x.rateErr||[]).filter(v=>v!=null).sort((a,b)=>a-b);const res={error_deriva_ppm:{mediana:re[re.length>>1],p90:re[Math.floor(re.length*.9)]},segundos:Math.round((Date.now()-t0)/1000),sin_puerta:grp(x=>!x.door),con_puerta:grp(x=>x.door)};
 console.log(JSON.stringify(res,null,1));if(n>=100)writeFileSync(here+'resultados-sincro.json',JSON.stringify(res,null,1));
}
