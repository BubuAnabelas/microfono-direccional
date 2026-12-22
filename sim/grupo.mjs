// Simulador de varios celulares en una habitación: pitidos para medir distancias y sincronizar relojes,
// mapa, ubicación de la fuente y suma alineada. Usa el mismo código de index.html.
// Uso: node sim/grupo.mjs [casos=200]
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {cpus} from 'node:os';
import {fileURLToPath} from 'node:url';
import {rngOf,biquad,onePoleLP,down3,estoi,voice,convolve,pow} from './puerta.mjs';
const here=new URL('.',import.meta.url).pathname,FS=48000,C=343;

function loadGroup(){
 const js=readFileSync(here+'../index.html','utf8').match(/<script>([\s\S]*?)<\/script>/g).pop().replace(/<\/?script>/g,'');
 const grab=name=>{const i=js.indexOf(name);if(i<0)throw new Error('falta '+name);let d=0;for(let k=js.indexOf('{',i);k<js.length;k++){if(js[k]=='{')d++;else if(js[k]=='}'&&!--d)return js.slice(i,k+1)}};
 const line=name=>{const i=js.indexOf(name);return js.slice(i,js.indexOf('\n',i))};
 const src='const C=343;const fftTw={};'+grab('function fft(')+'\nconst hann=N=>Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));\n'+grab('const PRESETS')+';\n'+line('const E1')+'\n'+grab('function gainRule(')+'\n'+line('const ltass')+'\n'+grab('function stft(')+'\n'
  +grab('function chirpRef(')+'\n'+line('const GB=')+'\n'+line('const gChirp')+'\n'+grab('function mfilt(')+'\n'+grab('function gDetect(')+'\n'+line('const G_END')+'\n'+grab('function gEndFix(')+'\n'+grab('function gGeometry(')+'\n'+grab('function biq2(')+'\n'+grab('function gccFn(')+'\n'+grab('function gccLag(')+'\n'+grab('function gCombine(')+'\n'+grab('function gLocate(')
  +'\nreturn {fft,stft,gDetect,gGeometry,gCombine,gLocate,gChirp,gEndFix,G_START,G_STEP,G_T,G_END};';
 return new Function(src)();
}

function makeRoom(G,seed,opts={}){
 const r=rngOf(seed),N=3+Math.floor(r()*4),W=6+r()*4,Hh=4+r()*3,door=r()<.5,devs=[];
 while(devs.length<N){const p=[.5+r()*(W-1),.5+r()*(Hh-1)];if(devs.every(q=>Math.hypot(p[0]-q[0],p[1]-q[1])>1.2))devs.push(p)}
 const src=door?[0,.8+r()*(Hh-1.6)]:[.5+r()*(W-1),.5+r()*(Hh-1)]; // con puerta, el sonido entra por la puerta (pared x=0)
 const noisePos=[W*(.3+r()*.6),Hh*(.2+r()*.6)],starts=devs.map(()=>r()*3),drift=devs.map(()=>(r()*2-1)*40e-6);
 const Tv=3+G.G_START+G.G_STEP*N+12,Tsec=Tv+(opts.end?G.G_END+G.G_STEP*N+2:0),n=Math.floor(Tsec*FS);
 // voz desde el segundo (3+G_START+G_STEP*N+1)
 const v0=Math.floor((3+G.G_START+G.G_STEP*N+1)*FS),clean=new Float32Array(n);clean.set(voice(r,n-v0),v0);
 let srcSig=clean;if(door){let d=onePoleLP(clean,150+r()*350);if(r()<.5)d=onePoleLP(d,1500+r()*2500);const k=Math.sqrt(pow(clean)/(pow(d)||1))*10**(-(20+r()*15)/20);srcSig=d.map(v=>v*k)}
 const noiseSig=(()=>{const y=new Float32Array(n);let b0=0,b1=0,b2=0;for(let i=0;i<n;i++){const w=r()-.5;b0=.99765*b0+w*.099;b1=.963*b1+w*.2965;b2=.57*b2+w*1.0526;y[i]=(b0+b1+b2)*.3}return y})();
 const snr=-6+r()*14,meta={N,door,snr};
 // pitidos en tiempo global: el dispositivo k pita a los G_START+G_STEP*k segundos de su propio reloj
 const beepT=devs.map((_,k)=>starts[k]+(G.G_START+G.G_STEP*k)/(1+drift[k])),beep=devs.map((_,k)=>G.gChirp(k,FS));
 // ronda final: el anfitrión manda “detener” en Tv; cada celular lo recibe con 0 a 80 ms de demora y pita en su turno
 const net=devs.map(()=>opts.end?r()*.08:0),endT=devs.map((_,k)=>Tv+net[k]+(G.G_END+G.G_STEP*k)/(1+drift[k])),allBeeps=opts.end?[...beepT.map((t,k)=>[t,k]),...endT.map((t,k)=>[t,k])]:beepT.map((t,k)=>[t,k]);
 const dist=(a,b)=>Math.max(.05,Math.hypot(a[0]-b[0],a[1]-b[1]));
 // nivel del ruido respecto de la voz en el centro de los dispositivos
 const ctr=[devs.reduce((p,q)=>p+q[0],0)/N,devs.reduce((p,q)=>p+q[1],0)/N];
 let pv=0,cnt=0;for(let i=v0;i<n;i++){pv+=srcSig[i]**2;cnt++}pv=pv/cnt/dist(src,ctr)**2;const pn=pow(noiseSig)/dist(noisePos,ctr)**2;const nk=Math.sqrt(pv/pn)/10**(snr/20);
 const mics=devs.map((p,j)=>{
  const g=new Float32Array(n),add=(sig,pos,gain,ir)=>{const d=dist(pos,p),del=d/C*FS,a=gain/Math.max(d,.3);let s=sig;if(ir)s=convolve(G.fft,sig,ir);for(let i=0;i<n;i++){const q=i-del,k=Math.floor(q),f=q-k;if(k>=0&&k+1<n)g[i]+=a*(s[k]*(1-f)+s[k+1]*f)}};
  // reverberación: cola exponencial con relación directo/reverberado entre -4 y +6 dB, también para el ruido
  const mkIR=()=>{const rt=.25+r()*.35,L=Math.floor(rt*FS),ir=new Float32Array(L);ir[0]=1;let e=0;for(let i=1;i<L;i++){ir[i]=(r()*2-1)*Math.exp(-6.9*i/L);e+=ir[i]**2}const k=Math.sqrt(10**(-(-4+r()*10)/10)/e);for(let i=1;i<L;i++)ir[i]*=k;return ir};
  add(srcSig,src,1,mkIR());add(noiseSig,noisePos,nk,mkIR());
  for(const [bt,k] of allBeeps){const bs=Math.floor(bt*FS),bk=beep[k],d=k===j?.05:dist(devs[k],p),del=d/C*FS,a=1/Math.max(d,.3)*(k===j?3:1);for(let i=0;i<bk.length;i++){const q=bs+i+del,qi=Math.floor(q);if(qi>=0&&qi<n)g[qi]+=a*bk[i]}}
  for(let i=0;i<n;i++)g[i]+=(r()-.5)*2e-3*Math.sqrt(pv)/.0016*0+(r()-.5)*1e-4; // ruido propio del micrófono
  // reloj propio: muestra m del dispositivo = tiempo global starts[j]+m/(FS(1+drift))
  const len=Math.floor((Tsec-starts[j]-.2)*FS),y=new Float32Array(len);for(let m=0;m<len;m++){const t=(starts[j]+m/(FS*(1+drift[j])))*FS,k=Math.floor(t),f=t-k;y[m]=(g[k]||0)*(1-f)+(g[k+1]||0)*f}
  return y});
 // voz limpia tal como llegaría (camino directo) al dispositivo j, en su reloj: para medir inteligibilidad
 const cleanAt=j=>{const d=dist(src,devs[j]),len=mics[j].length,y=new Float32Array(len);for(let m=0;m<len;m++){const t=(starts[j]+m/(FS*(1+drift[j])))*FS-d/C*FS,k=Math.floor(t),f=t-k;y[m]=(clean[k]||0)*(1-f)+(clean[k+1]||0)*f}return y};
 return{noisePos,starts,drift,devs,src,mics,cleanAt,meta,trueD:devs.map(a=>devs.map(b=>Math.hypot(a[0]-b[0],a[1]-b[1])))};
}
function procrustes(P,Q){ // alinea P a Q (rotación, traslación y espejo) y devuelve el error RMS
 const n=P.length,mp=[0,1].map(k=>P.reduce((s,p)=>s+p[k],0)/n),mq=[0,1].map(k=>Q.reduce((s,p)=>s+p[k],0)/n);let best=1e9;
 for(const sgn of [1,-1]){const A=P.map(p=>[p[0]-mp[0],sgn*(p[1]-mp[1])]),B=Q.map(q=>[q[0]-mq[0],q[1]-mq[1]]);let sxx=0,sxy=0;A.forEach((a,i)=>{sxx+=a[0]*B[i][0]+a[1]*B[i][1];sxy+=a[0]*B[i][1]-a[1]*B[i][0]});const th=Math.atan2(sxy,sxx),c=Math.cos(th),s=Math.sin(th);
  let e=0;A.forEach((a,i)=>{e+=(a[0]*c-a[1]*s-B[i][0])**2+(a[0]*s+a[1]*c-B[i][1])**2});best=Math.min(best,Math.sqrt(e/n))}
 return best;
}
export {loadGroup,makeRoom,procrustes};
if(!isMainThread&&!(workerData&&workerData.ajeno)){
 const G=loadGroup(),out=[];
 for(const seed of workerData.seeds){
  const R=makeRoom(G,seed),fs=FS,dets=R.mics.map(x=>G.gDetect(x,fs,R.meta.N)),geo=G.gGeometry(dets);
  const idsOk=dets.every((d,i)=>d.own===i);
  const dErr=[];for(let i=0;i<R.meta.N;i++)for(let j=i+1;j<R.meta.N;j++)if(geo.D[i][j]!=null)dErr.push(Math.abs(geo.D[i][j]-R.trueD[i][j]));
  const pk=geo.pos?geo.pos.map((p,i)=>p?i:-1).filter(i=>i>=0):[],posErr=pk.length>=3?procrustes(pk.map(i=>geo.pos[i]),pk.map(i=>R.devs[i])):null;
  const den=y=>G.stft(y,fs,{auto:true,preset:'voz',nr:80}).y;
  const cb=G.gCombine(R.mics,fs,geo,null,den);
  const dj=j=>Math.hypot(R.src[0]-R.devs[j][0],R.src[1]-R.devs[j][1]);
  const orc=(j,b,T0,r,th)=>{const i=(b+.5)*fs,lr=(T0-th[r])+i/fs,g=R.starts[r]+lr/(1+R.drift[r]),e=g-dj(r)/C,gj=e+dj(j)/C,tj=(gj-R.starts[j])*(1+R.drift[j]);return (tj-(T0-th[j]))*fs-i};
  const co=G.gCombine(R.mics,fs,geo,orc,den);
  let srcErr=null;if(pk.length>=3&&cb.loc){const L=cb.loc,gp=pk.map(i=>geo.pos[i]),rd=pk.map(i=>R.devs[i]);// comparar en el marco real: alinear posiciones estimadas con las reales
   const n=gp.length,mp=[0,1].map(k=>gp.reduce((s,p)=>s+p[k],0)/n),mq=[0,1].map(k=>rd.reduce((s,p)=>s+p[k],0)/n);let best=1e9;
   for(const sgn of [1,-1]){const A=gp.map(p=>[p[0]-mp[0],sgn*(p[1]-mp[1])]),B=rd.map(q=>[q[0]-mq[0],q[1]-mq[1]]);let sxx=0,sxy=0;A.forEach((a,i)=>{sxx+=a[0]*B[i][0]+a[1]*B[i][1];sxy+=a[0]*B[i][1]-a[1]*B[i][0]});const th=Math.atan2(sxy,sxx),c=Math.cos(th),s=Math.sin(th);
    const e=Math.sqrt(A.reduce((acc,a,i)=>acc+(a[0]*c-a[1]*s-B[i][0])**2+(a[0]*s+a[1]*c-B[i][1])**2,0)/n);const sp=[L.x-mp[0],sgn*(L.y-mp[1])],sx=sp[0]*c-sp[1]*s+mq[0],sy=sp[0]*s+sp[1]*c+mq[1];if(e<best){best=e;srcErr=Math.hypot(sx-R.src[0],sy-R.src[1])}}}
  // inteligibilidad: referencia = voz limpia en el reloj del dispositivo de referencia, recortada igual que la salida
  const ref=cb.ref,cl=R.cleanAt(ref),o=Math.round((cb.T0-(geo.th[ref]??0))*fs),refSig=cl.subarray(o,o+cb.out.length);
  const P=G.stft,pre=R.meta.door?'puerta':'voz',proc=x=>P(x,fs,{auto:true,preset:pre,nr:85}).y;
  const r16=down3(refSig),E=x=>estoi(G.fft,r16,down3(x));
  const ratio=y=>{const B=fs/2,e=[];for(let i=0;i+B<=y.length;i+=B){let s=0;for(let k=0;k<B;k++)s+=y[i+k]**2;e.push(s)}e.sort((a,b)=>a-b);return (e[Math.floor(e.length*.8)]||0)/((e[Math.floor(e.length*.2)]||0)+1e-20)};
  const pb=proc(cb.best),ps=proc(cb.out),auto=ratio(ps)>=ratio(pb)?ps:pb;
  out.push({meta:R.meta,auto:E(auto),idsOk,dErr,posErr,srcErr,mejor:E(cb.best),suma:E(cb.out),oraculo:E(co.out),oraculoProc:E(proc(co.out)),mejorProc:E(proc(cb.best)),sumaProc:E(proc(cb.out))});
 }
 parentPort.postMessage(out);
}else if(process.argv[1]===fileURLToPath(import.meta.url)){
 const n=+(process.argv[2]||200),nW=cpus().length,seeds=Array.from({length:n},(_,i)=>7000+i),t0=Date.now();
 const parts=await Promise.all(Array.from({length:nW},(_,w)=>new Promise(res=>{const wk=new Worker(fileURLToPath(import.meta.url),{workerData:{seeds:seeds.filter((_,i)=>i%nW===w)}});wk.once('message',m=>{res(m);wk.terminate()})})));
 const all=parts.flat(),q=(a,p)=>{const s=a.filter(v=>v!=null).sort((x,y)=>x-y);return s.length?+s[Math.floor((s.length-1)*p)].toFixed(3):null},mean=a=>+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(4);
 const grp=(f)=>{const g=all.filter(f);return g.length?{casos:g.length,mejor_dispositivo:mean(g.map(x=>x.mejor)),suma_alineada:mean(g.map(x=>x.suma)),mejor_procesado:mean(g.map(x=>x.mejorProc)),suma_procesada:mean(g.map(x=>x.sumaProc)),eleccion_automatica:mean(g.map(x=>x.auto)),suma_oraculo:mean(g.map(x=>x.oraculo)),suma_oraculo_procesada:mean(g.map(x=>x.oraculoProc)),mejora_en:g.filter(x=>x.sumaProc>x.mejorProc).length}:null};
 const res={casos:all.length,segundos:Math.round((Date.now()-t0)/1000),identificacion_correcta:all.filter(x=>x.idsOk).length,
  error_distancias_m:{mediana:q(all.flatMap(x=>x.dErr),.5),p90:q(all.flatMap(x=>x.dErr),.9)},
  error_posiciones_m:{mediana:q(all.map(x=>x.posErr),.5),p90:q(all.map(x=>x.posErr),.9)},
  error_fuente_m:{mediana:q(all.map(x=>x.srcErr),.5),p90:q(all.map(x=>x.srcErr),.9)},
  estoi_sin_puerta:grp(x=>!x.meta.door),estoi_con_puerta:grp(x=>x.meta.door),
  por_cantidad:Object.fromEntries([3,4,5,6].map(k=>[k+' dispositivos',grp(x=>x.meta.N===k)]))};
 console.log(JSON.stringify(res,null,1));if(n>=100)writeFileSync(here+'resultados-grupo.json',JSON.stringify(res,null,1));
}
