// Simulador de "voz detrás de una puerta": genera casos al azar y mide cuán entendible queda la voz
// después del procesamiento de la página (usa el mismo código de index.html).
// Uso: node sim/puerta.mjs [casos=1000] [entrenamiento=300] [configuraciones=120]
//      node sim/puerta.mjs probar <casos> '<lista JSON de ajustes o "crudo">' [contacto]
// "contacto" simula el celular apoyado en la puerta: capta la vibración de la madera y el ruido del aire llega 15 a 22 dB más bajo.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync,writeFileSync} from 'node:fs';
import {cpus} from 'node:os';
import {fileURLToPath} from 'node:url';
import {dirname,join} from 'node:path';

const here=dirname(fileURLToPath(import.meta.url));
const FS=48000,DUR=3.5;

/* ---------- Código de procesamiento tomado de la página ---------- */
export function loadPage(){
 const html=readFileSync(join(here,'..','index.html'),'utf8');
 const js=html.match(/<script>([\s\S]*?)<\/script>/g).pop().replace(/<\/?script>/g,'');
 const grab=name=>{const i=js.indexOf(name);if(i<0)throw new Error('falta '+name);let d=0;for(let k=js.indexOf('{',i);k<js.length;k++){if(js[k]=='{')d++;else if(js[k]=='}'&&!--d)return js.slice(i,k+1)}};
 const src='const C=343;const fftTw={};'+grab('function fft(')+'\nconst hann=N=>Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));\n'+grab('const PRESETS')+';\n'+js.slice(js.indexOf('const E1'),js.indexOf('\n',js.indexOf('const E1')))+'\n'+grab('function gainRule(')+'\n'+grab('const ltass')+';\n'+grab('function stft(')+'\nreturn {fft,stft,PRESETS};';
 return new Function(src)();
}

/* ---------- Utilidades de señal ---------- */
export const rngOf=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};
export function biquad(x,type,f,q=.707,fs=FS){const w=2*Math.PI*f/fs,al=Math.sin(w)/(2*q),c=Math.cos(w);let b0,b1,b2;const a0=1+al,a1=-2*c,a2=1-al;
 if(type=='pk'){const A=10**(q/40),al2=Math.sin(w)/2.8;b0=1+al2*A;b1=-2*c;b2=1-al2*A;const A0=1+al2/A,A1=-2*c,A2=1-al2/A,y=new Float32Array(x.length);let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<x.length;i++){const v=(b0*x[i]+b1*x1+b2*x2-A1*y1-A2*y2)/A0;x2=x1;x1=x[i];y2=y1;y1=v;y[i]=v}return y} // q = ganancia en dB
 if(type=='lp'){b0=(1-c)/2;b1=1-c;b2=b0}else if(type=='hp'){b0=(1+c)/2;b1=-(1+c);b2=b0}else{b0=al;b1=0;b2=-al}
 const y=new Float32Array(x.length);let x1=0,x2=0,y1=0,y2=0;for(let i=0;i<x.length;i++){const v=(b0*x[i]+b1*x1+b2*x2-a1*y1-a2*y2)/a0;x2=x1;x1=x[i];y2=y1;y1=v;y[i]=v}return y}
export function onePoleLP(x,f){const a=Math.exp(-2*Math.PI*f/FS),y=new Float32Array(x.length);let s=0;for(let i=0;i<x.length;i++){s=(1-a)*x[i]+a*s;y[i]=s}return y}
export const pow=x=>{let s=0;for(const v of x)s+=v*v;return s/x.length};
export function convolve(fft,x,h){let n=1;while(n<x.length+h.length)n<<=1;const ar=new Float64Array(n),ai=new Float64Array(n),br=new Float64Array(n),bi=new Float64Array(n);ar.set(x);br.set(h);fft(ar,ai);fft(br,bi);
 for(let i=0;i<n;i++){const r=ar[i]*br[i]-ai[i]*bi[i],m=ar[i]*bi[i]+ai[i]*br[i];ar[i]=r;ai[i]=m}fft(ar,ai,true);return Float32Array.from(ar.subarray(0,x.length))}

/* ---------- Voz sintética: pulsos glóticos + formantes, sílabas, consonantes y pausas ---------- */
const VOC=[[800,1200,2500],[450,1900,2550],[300,2300,3000],[500,900,2400],[350,800,2300]];
export function voice(r,n){
 const sc=.85+r()*.35,f0b=85+r()*170,out=new Float32Array(n),fric=new Float32Array(n),env=new Float32Array(n);
 // plan de sílabas
 let t=Math.floor(r()*.3*FS);const segs=[];
 while(t<n){const words=2+Math.floor(r()*4);for(let s=0;s<words&&t<n;s++){const d=Math.floor((.12+r()*.16)*FS);segs.push({t,d,v:Math.floor(r()*5),c:r()});t+=d}t+=Math.floor((.15+r()*.45)*FS)}
 for(const g of segs){const cd=g.c<.45?Math.floor((.03+r()*.05)*FS):g.c<.65?Math.floor(.012*FS):0;
  for(let i=0;i<g.d&&g.t+i<n;i++){const p=i/g.d;env[g.t+i]=i<cd?0:Math.sin(Math.PI*Math.min(1,(i-cd)/(g.d-cd)))**.6;if(i<cd)fric[g.t+i]=(g.c<.45?.35:.8)*(r()*2-1)*Math.sin(Math.PI*i/cd)}}
 // fuente glótica y formantes variables
 let ph=0,seg=0;const st=[0,0,0,0,0,0],fm=[...VOC[0]];
 for(let i=0;i<n;i++){
  while(seg<segs.length-1&&segs[seg+1].t<=i)seg++;
  const tgt=VOC[segs[seg]?segs[seg].v:0];for(let j=0;j<3;j++)fm[j]+=(tgt[j]*sc-fm[j])*.004;
  const f0=f0b*(1+.12*Math.sin(2*Math.PI*.6*i/FS+sc*9)+.02*(r()-.5));ph+=f0/FS;let src=0;if(ph>=1){ph-=1;src=1}
  src+=.02*(r()-.5);let y=0;
  for(let j=0;j<3;j++){const bw=60+j*40,R=Math.exp(-Math.PI*bw/FS),c=2*R*Math.cos(2*Math.PI*fm[j]/FS),v=src+c*st[2*j]-R*R*st[2*j+1];st[2*j+1]=st[2*j];st[2*j]=v;y+=v*(1-R)/(j+1)}
  out[i]=y*env[i];
 }
 const v=onePoleLP(out,900),f=biquad(biquad(fric,'hp',2500),'lp',7500);
 const pv=pow(v)||1;for(let i=0;i<n;i++)v[i]=v[i]/Math.sqrt(pv)*.1+f[i]*.1*.5;
 return v;
}

/* ---------- Escenario: puerta, habitación, ruidos y micrófono ---------- */
export function makeCase(fft,seed,contacto){
 const r=rngOf(seed),n=Math.floor(DUR*FS),clean=voice(r,n),meta={seed};
 // puerta: ley de masa (pasa bajos de 1er orden) + rendija (fuga de agudos)
 meta.fc=150+r()*350;meta.doorDb=-(20+r()*15);meta.gapDb=r()<.3?-99:-(28+r()*20);
 let door=onePoleLP(clean,meta.fc);if(r()<.5)door=onePoleLP(door,1500+r()*2500);
 // caída de coincidencia: cerca de 1,5-4 kHz la placa deja pasar más sonido
 meta.coin=1500+r()*2500;meta.coinDb=6+r()*8;door=biquad(door,'pk',meta.coin,meta.coinDb);
 const gap=biquad(clean,'hp',400+r()*800),gd=10**(meta.doorDb/20)*Math.sqrt(pow(clean)/(pow(door)||1)),gg=10**(meta.gapDb/20);
 let rx=new Float32Array(n);for(let i=0;i<n;i++)rx[i]=door[i]*gd+gap[i]*gg;
 // reverberación del lado del celular
 meta.rt60=.15+r()*.5;const L=Math.floor(meta.rt60*FS),h=new Float32Array(L);h[0]=1;const drr=.3+r()*.7;for(let i=1;i<L;i++)h[i]=(r()*2-1)*Math.exp(-6.9*i/L)*.08*(1-drr+.2);
 if(contacto){rx=onePoleLP(clean,300+r()*600);meta.contacto=1}else rx=convolve(fft,rx,h);
 // ruidos
 const N=new Float32Array(n);let b0=0,b1=0,b2=0,br=0;const wp=r(),wb=r(),wh=r()<.4?r():0,wt=r()<.4?r():0,wbab=r()<.35?r():0;
 const hum=r()<.5?50:60,ha=[1,.5,.3,.2,.1].map(a=>a*r());
 for(let i=0;i<n;i++){const w=r()-.5;b0=.99765*b0+w*.099;b1=.963*b1+w*.2965;b2=.57*b2+w*1.0526;br=.995*br+w*.1;
  let v=wp*(b0+b1+b2+w*.18)*.3+wb*br*1.5;if(wh)for(let k=0;k<5;k++)v+=wh*ha[k]*.15*Math.sin(2*Math.PI*hum*(k+1)*i/FS);N[i]=v}
 if(wt){for(let k=0;k<4;k++){const p=Math.floor(r()*n),d=Math.floor(.05*FS),a=wt*(.5+r());for(let i=0;i<d&&p+i<n;i++)N[p+i]+=a*(r()-.5)*Math.exp(-i/(d/5))}}
 if(wbab){const b=voice(rngOf(seed*7+1),n),pb=Math.sqrt(pow(b)||1),pn=Math.sqrt(pow(N)||1);for(let i=0;i<n;i++)N[i]+=b[i]/pb*pn*wbab*.8}
 meta.snr=-12+r()*18+(contacto?15+r()*7:0);
 let act=0,pa=0;for(let i=0;i<n;i++)if(Math.abs(clean[i])>.02){pa+=rx[i]*rx[i];act++}
 const k=Math.sqrt((pa/Math.max(1,act))/(pow(N)||1e-12))/10**(meta.snr/20);
 const x=new Float32Array(n);for(let i=0;i<n;i++)x[i]=rx[i]+N[i]*k+(r()-.5)*3e-4*Math.sqrt(pa/Math.max(1,act))*20;
 const xm=biquad(biquad(x,'hp',100),'hp',100);let pk=0;for(const v of xm)pk=Math.max(pk,Math.abs(v));for(let i=0;i<n;i++)xm[i]*=.3/(pk||1);
 return{x:xm,ref:down3(clean),meta};
}
export function down3(x){const y=biquad(biquad(x,'lp',6500),'lp',6500),o=new Float32Array(Math.floor(x.length/3));for(let i=0;i<o.length;i++)o[i]=y[i*3];return o}

/* ---------- Métrica de inteligibilidad tipo STOI (Taal et al. 2011), a 16 kHz ---------- */
let stoiPre=null;
export function stoi(fft,ref,deg){
 const fs=16000,N=512,H=256,J=30,F=N/2+1,w=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*(i+1)/(N+1)));
 if(!stoiPre){stoiPre=[];for(let b=0;b<15;b++){const cf=150*2**(b/3),lo=Math.round(cf*2**(-1/6)/fs*N),hi=Math.min(F-1,Math.round(cf*2**(1/6)/fs*N));stoiPre.push([lo,hi])}}
 const nF=Math.floor((ref.length-N)/H)+1,E=new Float64Array(nF),re=new Float64Array(N),im=new Float64Array(N);
 for(let f=0;f<nF;f++){let e=0;for(let i=0;i<N;i++)e+=(ref[f*H+i]*w[i])**2;E[f]=10*Math.log10(e+1e-20)}
 const mx=Math.max(...E),keep=[];for(let f=0;f<nF;f++)if(E[f]>mx-40)keep.push(f);
 const bands=(sig)=>keep.map(f=>{for(let i=0;i<N;i++){re[i]=sig[f*H+i]*w[i];im[i]=0}fft(re,im);return stoiPre.map(([a,b])=>{let s=0;for(let k=a;k<=b;k++)s+=re[k]*re[k]+im[k]*im[k];return Math.sqrt(s)})});
 const X=bands(ref),Y=bands(deg),c=1+10**(15/20);let sum=0,cnt=0;
 for(let m=J;m<=X.length;m++)for(let b=0;b<15;b++){
  let nx=0,ny=0;for(let j=m-J;j<m;j++){nx+=X[j][b]**2;ny+=Y[j][b]**2}const a=Math.sqrt(nx/(ny||1e-20));
  const xs=[],ys=[];for(let j=m-J;j<m;j++){xs.push(X[j][b]);ys.push(Math.min(a*Y[j][b],c*X[j][b]))}
  const mx_=xs.reduce((p,q)=>p+q)/J,my=ys.reduce((p,q)=>p+q)/J;let sxy=0,sxx=0,syy=0;for(let j=0;j<J;j++){const dx=xs[j]-mx_,dy=ys[j]-my;sxy+=dx*dy;sxx+=dx*dx;syy+=dy*dy}
  sum+=sxy/(Math.sqrt(sxx*syy)||1e-20);cnt++}
 return cnt?sum/cnt:0;
}


/* ---------- ESTOI (Jensen y Taal 2016): como STOI pero también normaliza entre bandas ---------- */
export function estoi(fft,ref,deg){
 const fs=16000,N=512,H=256,J=30,F=N/2+1,w=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*(i+1)/(N+1)));
 if(!stoiPre){stoi(fft,ref.subarray(0,4096),deg.subarray(0,4096))}
 const nF=Math.floor((ref.length-N)/H)+1,E=new Float64Array(nF),re=new Float64Array(N),im=new Float64Array(N);
 for(let f=0;f<nF;f++){let e=0;for(let i=0;i<N;i++)e+=(ref[f*H+i]*w[i])**2;E[f]=10*Math.log10(e+1e-20)}
 const mx=Math.max(...E),keep=[];for(let f=0;f<nF;f++)if(E[f]>mx-40)keep.push(f);
 const bands=(sig)=>keep.map(f=>{for(let i=0;i<N;i++){re[i]=sig[f*H+i]*w[i];im[i]=0}fft(re,im);return stoiPre.map(([a,b])=>{let s=0;for(let k=a;k<=b;k++)s+=re[k]*re[k]+im[k]*im[k];return Math.sqrt(s)})});
 const X=bands(ref),Y=bands(deg),B=15;let sum=0,cnt=0;
 const norm=(M)=>{ // M: J x B -> filas (bandas) y columnas (cuadros) normalizadas
  const out=M.map(r=>r.slice());
  for(let b=0;b<B;b++){let m=0;for(let j=0;j<out.length;j++)m+=out[j][b];m/=out.length;let n=0;for(let j=0;j<out.length;j++){out[j][b]-=m;n+=out[j][b]**2}n=Math.sqrt(n)||1e-20;for(let j=0;j<out.length;j++)out[j][b]/=n}
  for(let j=0;j<out.length;j++){let m=0;for(let b=0;b<B;b++)m+=out[j][b];m/=B;let n=0;for(let b=0;b<B;b++){out[j][b]-=m;n+=out[j][b]**2}n=Math.sqrt(n)||1e-20;for(let b=0;b<B;b++)out[j][b]/=n}
  return out};
 for(let m=J;m<=X.length;m++){const xs=norm(X.slice(m-J,m)),ys=norm(Y.slice(m-J,m));let d=0;for(let j=0;j<J;j++)for(let b=0;b<B;b++)d+=xs[j][b]*ys[j][b];sum+=d/J;cnt++}
 return cnt?sum/cnt:0;
}

/* ---------- Trabajadores ---------- */
const esPrincipal=process.argv[1]===fileURLToPath(import.meta.url);
if(!isMainThread&&workerData&&workerData.sim){
 const page=loadPage(),cases=workerData.seeds.map(s=>makeCase(page.fft,s,workerData.contacto));
 parentPort.on('message',({id,cfg})=>{
  const out=cases.map(c=>{
   if(cfg==='crudo')return stoi(page.fft,c.ref,down3(c.x));
   const r=page.stft(c.x,FS,{auto:true,preset:'puerta',nr:page.PRESETS.puerta.nr,tune:cfg});return stoi(page.fft,c.ref,down3(r.y))});
  parentPort.postMessage({id,out,meta:cases.map(c=>c.meta)});
 });
 parentPort.postMessage({ready:true});
}else if(isMainThread&&esPrincipal){
 if(process.argv[2]==='probar'){const n=+process.argv[3],cfgs=JSON.parse(process.argv[4]),nW=cpus().length,seeds=Array.from({length:n},(_,i)=>1000+i);
  const ws=await Promise.all(Array.from({length:nW},(_,w)=>{const wk=new Worker(fileURLToPath(import.meta.url),{workerData:{sim:1,seeds:seeds.filter((_,i)=>i%nW===w),contacto:process.argv[5]==='contacto'}});return new Promise(res=>wk.once('message',()=>res(wk)))}));
  let id=0;for(const cfg of cfgs){const j=++id;const parts=await Promise.all(ws.map(w=>new Promise(res=>{const h=m=>{if(m.id===j){w.off('message',h);res(m)}};w.on('message',h);w.postMessage({id:j,cfg})})));const v=parts.flatMap(p=>p.out);console.log((v.reduce((a,b)=>a+b)/v.length).toFixed(4),JSON.stringify(cfg))}
  ws.forEach(w=>w.terminate());process.exit(0)}
 const total=+(process.argv[2]||1000),train=+(process.argv[3]||300),tries=+(process.argv[4]||120),nW=Math.max(1,cpus().length);
 const seeds=Array.from({length:total},(_,i)=>1000+i),trainSeeds=seeds.slice(0,train),testSeeds=seeds.slice(train);
 const pool=(list)=>Array.from({length:nW},(_,w)=>{const wk=new Worker(fileURLToPath(import.meta.url),{workerData:{sim:1,seeds:list.filter((_,i)=>i%nW===w)}});return new Promise(res=>wk.once('message',()=>res(wk)))});
 let jid=0;
 const evalOn=async(ws,cfg)=>{const id=++jid;const parts=await Promise.all(ws.map(w=>new Promise(res=>{const h=m=>{if(m.id===id){w.off('message',h);res(m)}};w.on('message',h);w.postMessage({id,cfg})})));
  const vals=parts.flatMap(p=>p.out),meta=parts.flatMap(p=>p.meta);return{mean:vals.reduce((a,b)=>a+b,0)/vals.length,vals,meta}};
 const t0=Date.now(),log=m=>console.log(`[${((Date.now()-t0)/1000).toFixed(0)}s] ${m}`);
 const base=loadPage().PRESETS.puerta;
 const SPACE={beta:[1,2.5],floorDb:[4,35],gateDb:[0,30],gateThr:[1.3,4],hold:[4,40],dd:[.8,.99],lamMul:[.8,3],lo0:[60,250],hi0:[1500,4500],hi1:[3000,7000]};
 const toCfg=p=>({beta:p.beta,floorDb:p.floorDb,gateDb:p.gateDb,gateThr:p.gateThr,hold:Math.round(p.hold),dd:p.dd,lamMul:p.lamMul,lo:[Math.round(p.lo0),Math.round(Math.max(p.lo0,250))],hi:[Math.round(p.hi0),Math.round(Math.max(p.hi1,p.hi0+200))],eqMax:10,eqAuto:true,eqFixed:0});
 const r=rngOf(42),rand=()=>Object.fromEntries(Object.entries(SPACE).map(([k,[a,b]])=>[k,a+r()*(b-a)]));
 const nudge=(p,sc)=>Object.fromEntries(Object.entries(SPACE).map(([k,[a,b]])=>[k,Math.min(b,Math.max(a,p[k]+(r()*2-1)*sc*(b-a)))]));
 const tw=await Promise.all(pool(trainSeeds));log(`${train} casos de entrenamiento generados`);
 const raw=await evalOn(tw,'crudo'),cur=await evalOn(tw,{});log(`sin procesar ${raw.mean.toFixed(3)} · ajustes actuales ${cur.mean.toFixed(3)}`);
 const cur0={beta:base.beta,floorDb:base.floorDb,gateDb:base.gateDb,gateThr:base.gateThr,hold:base.hold,dd:base.dd,lamMul:base.lamMul,lo0:base.lo[0],hi0:base.hi[0],hi1:base.hi[1]};
 let best={p:cur0,s:(await evalOn(tw,toCfg(cur0))).mean};log(`actuales + ecualización automática ${best.s.toFixed(3)}`);
 for(let i=0;i<tries;i++){const p=i<tries*.5?rand():nudge(best.p,.25*(1-i/tries)+.03);const s=(await evalOn(tw,toCfg(p))).mean;if(s>best.s){best={p,s};log(`#${i} mejor ${s.toFixed(4)} ${JSON.stringify(toCfg(p))}`)}}
 tw.forEach(w=>w.terminate());
 const vw=await Promise.all(pool(testSeeds));log(`${testSeeds.length} casos de validación generados`);
 const vr=await evalOn(vw,'crudo'),vc=await evalOn(vw,{}),vb=await evalOn(vw,toCfg(best.p));vw.forEach(w=>w.terminate());
 const by=(fn)=>{const g={};vb.meta.forEach((m,i)=>{const k=fn(m);(g[k]??={n:0,r:0,c:0,b:0});g[k].n++;g[k].r+=vr.vals[i];g[k].c+=vc.vals[i];g[k].b+=vb.vals[i]});return Object.fromEntries(Object.entries(g).sort().map(([k,v])=>[k,{casos:v.n,crudo:+(v.r/v.n).toFixed(3),antes:+(v.c/v.n).toFixed(3),ahora:+(v.b/v.n).toFixed(3)}]))};
 const better=vb.vals.filter((v,i)=>v>vc.vals[i]).length;
 const res={casos:total,entrenamiento:train,validacion:testSeeds.length,configuraciones:tries,
  validacion_stoi:{sin_procesar:+vr.mean.toFixed(4),ajustes_anteriores:+vc.mean.toFixed(4),ajustes_nuevos:+vb.mean.toFixed(4),casos_que_mejoran:better},
  por_snr:by(m=>m.snr<-6?'a: menos de -6 dB':m.snr<0?'b: -6 a 0 dB':'c: 0 a 6 dB'),
  por_rendija:by(m=>m.gapDb<-90?'sin rendija':'con rendija'),
  mejores_ajustes:toCfg(best.p)};
 writeFileSync(join(here,'resultados.json'),JSON.stringify(res,null,1));
 console.log(JSON.stringify(res,null,1));
}
