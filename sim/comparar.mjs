// Compara métodos de limpieza en los casos simulados de sim/puerta.mjs con STOI y ESTOI.
// Preparación: cd sim && npm install, y bajar gtcrn_simple.onnx de github.com/Xiaobin-Rong/gtcrn (stream/onnx_models) a sim/modelos/.
// Uso: node sim/comparar.mjs <casos> <métodos.json> [contacto]   (SEED0=5000 para usar casos que no se usaron al ajustar)
globalThis.window=globalThis;
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {readFileSync} from 'node:fs';
import {cpus} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
const here=new URL('.',import.meta.url).pathname,req=createRequire(import.meta.url);
const SIM=here+'puerta.mjs';
const {makeCase,down3,stoi,estoi,loadPage}=await import(SIM);
const FS=48000;

function patchedStft(){
 const html=readFileSync(here+'../index.html','utf8');
 const js=html.match(/<script>([\s\S]*?)<\/script>/g).pop().replace(/<\/?script>/g,'');
 const grab=name=>{const i=js.indexOf(name);let d=0;for(let k=js.indexOf('{',i);k<js.length;k++){if(js[k]=='{')d++;else if(js[k]=='}'&&!--d)return js.slice(i,k+1)}};
 let st=grab('function stft(');
 const rep=(a,b)=>{if(!st.includes(a))throw new Error('patch '+a);st=st.replace(a,b)};
 rep(' // Wiener con decisión dirigida',` const f0s=new Float32Array(nFr);
 if(P.comb>0){if(opt.f0track)for(let f=0;f<nFr;f++)f0s[f]=act[f]?opt.f0track[f]||0:0;else{const ar=new Float64Array(N),ai=new Float64Array(N),kMax=Math.floor(1500/fs*N),l0=Math.floor(fs/400),l1=Math.ceil(fs/70);
  for(let f=0;f<nFr;f++){if(!act[f])continue;ar.fill(0);ai.fill(0);for(let k=1;k<=kMax;k++){const v=Math.max(0,mag[f*F+k]**2-lam[k])**.33;ar[k]=v;ar[N-k]=v}
   fft(ar,ai,true);const r0=ar[0]||1e-20;let bl=0,bv=0;for(let l=l0;l<=l1;l++)if(ar[l]>bv){bv=ar[l];bl=l}
   if(bv/r0>(P.voiceThr||.35)&&bl>l0&&bl<l1){const a=ar[bl-1],c=ar[bl+1],d=a-2*bv+c;f0s[f]=fs/(bl+(d?.5*(a-c)/d:0))}}}}
 // Wiener con decisión dirigida`);

 rep('T[f*F+k]=G*band[k]*gate[f];',`let cg=1;if(f0s[f]){const fk=k*fs/N;if(fk<(P.combMax||4000)&&fk>f0s[f]*.5){const d=fk-Math.round(fk/f0s[f])*f0s[f],sg=Math.max(fs/N*.7,f0s[f]*(P.combSig||.12));cg=1-P.comb+P.comb*Math.exp(-d*d/(2*sg*sg))}}
   T[f*F+k]=G*cg*band[k]*gate[f];`);
 rep('const open=e>lamB*P.gateThr;','const open=opt.vadF?opt.vadF[f]>(P.vadThr||.5):e>lamB*P.gateThr;');
 rep('return{y,mag,omag','return{_f0s:f0s,y,mag,omag');
 rep('fft(re,im,true);for(let i=0;i<N;i++)if(f*H+i<y.length)y[f*H+i]+=re[i]*w[i]/2;',`if(P.bwe&&act[f]){const sh=Math.round(P.bweShift/fs*N),a=Math.round(P.bweFrom/fs*N),b=Math.min(N/2-1,Math.round(P.bweTo/fs*N)),g=10**(P.bweDb/20);for(let k=a;k<=b;k++){const fr=k-sh;re[k]+=g*re[fr];im[k]+=g*im[fr];re[N-k]=re[k];im[N-k]=-im[k]}}
  fft(re,im,true);for(let i=0;i<N;i++)if(f*H+i<y.length)y[f*H+i]+=re[i]*w[i]/2;`);
 const src='const C=343;const fftTw={};'+grab('function fft(')+'\nconst hann=N=>Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/N));\n'+grab('const PRESETS')+';\n'+grab('const ltass')+';\n'+`
 const E1=v=>v<=1?-0.57721566-Math.log(v)+v*(0.99999193+v*(-0.24991055+v*(0.05519968+v*(-0.00976004+v*0.00107857)))):Math.exp(-v)/v*(v*v+2.334733*v+0.250621)/(v*v+3.330657*v+1.681534);
 function gainRule(xi,gam,floor,P){if(P.rule!=='omlsa')return Math.max(floor,xi/(1+xi));
  const v=Math.max(1e-6,gam*xi/(1+xi)),gl=xi/(1+xi)*Math.exp(.5*E1(v)),q=P.q??.5,p=1/(1+q/(1-q)*(1+xi)*Math.exp(-v));return Math.min(1,Math.pow(Math.min(1,gl),p)*Math.pow(floor,1-p))}
 `+st+'\nreturn {fft,stft,PRESETS};';
 return new Function(src)();
}

if(!isMainThread){
 const page=patchedStft();
 const {Rnnoise}=await import('@shiguredo/rnnoise-wasm');const rn=await Rnnoise.load();
 const ort=await import('onnxruntime-node');const sess=await ort.InferenceSession.create(req.resolve('@ricky0123/vad-web/dist/silero_vad_v5.onnx'));
 const gt=await ort.InferenceSession.create(here+'modelos/gtcrn_simple.onnx').catch(()=>null),d1=await ort.InferenceSession.create(here+'../modelos/dtln_1.onnx'),d2=await ort.InferenceSession.create(here+'../modelos/dtln_2.onnx');
 const cases=workerData.seeds.map(s=>makeCase(page.fft,s,workerData.contacto));
 const rnnoise=x=>{const st=rn.createDenoiseState(),n=rn.frameSize,out=new Float32Array(x.length),fr=new Float32Array(n),probs=[];
  for(let o=0;o+n<=x.length;o+=n){for(let i=0;i<n;i++)fr[i]=x[o+i]*32768;probs.push(st.processFrame(fr));for(let i=0;i<n;i++)out[o+i]=fr[i]/32768}st.destroy();return{out,probs}};
 const silero=async x16=>{let state=new ort.Tensor('float32',new Float32Array(256),[2,1,128]);const sr=new ort.Tensor('int64',BigInt64Array.from([16000n]),[]);const ctx=new Float32Array(64),out=[];
  for(let o=0;o+512<=x16.length;o+=512){const inp=new Float32Array(576);inp.set(ctx);inp.set(x16.subarray(o,o+512),64);ctx.set(x16.subarray(o+448,o+512));
   const r=await sess.run({input:new ort.Tensor('float32',inp,[1,576]),state,sr});state=r.stateN;out.push(r.output.data[0])}return out};

 const T32=(a,sh)=>new ort.Tensor('float32',a,sh);
 const gtcrn=async x=>{const N=512,H=256,w=Float64Array.from({length:N},(_,i)=>Math.sqrt(.5-.5*Math.cos(2*Math.PI*i/N))),y=new Float32Array(x.length),re=new Float64Array(N),im=new Float64Array(N);
  let cc=T32(new Float32Array(2*16*16*33),[2,1,16,16,33]),tc=T32(new Float32Array(2*3*16),[2,3,1,1,16]),ic=T32(new Float32Array(2*33*16),[2,1,33,16]);
  const xp=new Float32Array(x.length+N);xp.set(x,H);
  for(let o=0;o+N<=xp.length;o+=H){for(let i=0;i<N;i++){re[i]=xp[o+i]*w[i];im[i]=0}page.fft(re,im);const m=new Float32Array(514);for(let k=0;k<257;k++){m[2*k]=re[k];m[2*k+1]=im[k]}
   const r=await gt.run({mix:T32(m,[1,257,1,2]),conv_cache:cc,tra_cache:tc,inter_cache:ic});cc=r.conv_cache_out;tc=r.tra_cache_out;ic=r.inter_cache_out;const e=r.enh.data;
   for(let k=0;k<257;k++){re[k]=e[2*k];im[k]=e[2*k+1];if(k&&k<256){re[N-k]=re[k];im[N-k]=-im[k]}}page.fft(re,im,true);for(let i=0;i<N;i++){const j=o+i-H;if(j>=0&&j<y.length)y[j]+=re[i]*w[i]}}
  return y};
 const dtln=async x=>{const N=512,S=128,y=new Float32Array(x.length+N),inb=new Float32Array(N),outb=new Float32Array(N),re=new Float64Array(N),im=new Float64Array(N);
  let s1=T32(new Float32Array(512),[1,2,128,2]),s2=T32(new Float32Array(512),[1,2,128,2]);
  for(let o=0;o+S<=x.length;o+=S){inb.copyWithin(0,S);inb.set(x.subarray(o,o+S),N-S);for(let i=0;i<N;i++){re[i]=inb[i];im[i]=0}page.fft(re,im);
   const mag=new Float32Array(257);for(let k=0;k<257;k++)mag[k]=Math.hypot(re[k],im[k]);
   const r1=await d1.run({input_2:T32(mag,[1,1,257]),input_3:s1});s1=r1.tf_op_layer_stack_2;const mk=r1.activation_2.data;
   for(let k=0;k<257;k++){re[k]*=mk[k];im[k]*=mk[k];if(k&&k<256){re[N-k]=re[k];im[N-k]=-im[k]}}page.fft(re,im,true);
   const r2=await d2.run({input_4:T32(Float32Array.from(re),[1,1,512]),input_5:s2});s2=r2.tf_op_layer_stack_5;const ob=r2.conv1d_3.data;
   outb.copyWithin(0,S);outb.fill(0,N-S);for(let i=0;i<N;i++)outb[i]+=ob[i];y.set(outb.subarray(0,S),o)}
  return y.subarray(N-S,N-S+x.length)}; // compensa el retardo del bloque
 const f0Clean=(c)=>{ // tono "verdadero": el mismo detector aplicado a la voz limpia (sin puerta ni ruido)
  const up=new Float32Array(c.ref.length*3);for(let i=0;i<up.length;i++)up[i]=c.ref[Math.floor(i/3)];return up};
 parentPort.on('message',async({id,methods})=>{
  const res=[];
  for(const c of cases){const row={};const x=c.x,P=page.PRESETS.puerta;
   const base={auto:true,preset:'puerta',nr:P.nr};
   let rnc=null,vad=null;
   for(const [name,m] of Object.entries(methods)){
    let y;
    if(m.kind==='crudo'||m.kind==='gtcrn'||m.kind==='dtln')y=x;
    else if(m.kind==='rnn'){rnc??=rnnoise(x);y=m.mix?rnc.out.map((v,i)=>v*(1-m.mix)+x[i]*m.mix):rnc.out}
    else if(m.kind==='rnn+dsp'){rnc??=rnnoise(x);y=page.stft(rnc.out,FS,{...base,tune:m.tune||{}}).y}
    else if(m.kind==='dsp'){const opt={...base,tune:m.tune||{}};
     if(m.vad){vad??=await silero(down3(x));const nFr=Math.floor((x.length-1024)/256)+1;opt.vadF=Float32Array.from({length:nFr},(_,f)=>vad[Math.min(vad.length-1,Math.floor((f*256+512)/3/512))]||0)}
     if(m.vadRnn){rnc??=rnnoise(x);const nFr=Math.floor((x.length-1024)/256)+1;opt.vadF=Float32Array.from({length:nFr},(_,f)=>rnc.probs[Math.min(rnc.probs.length-1,Math.floor((f*256+512)/480))]||0)}
     if(m.oracle){const r0=page.stft(x,FS,{...base,tune:{...m.tune,comb:1}});// usar act del ruidoso pero tono de la voz limpia
      const cl=new Float32Array(x.length);const ref48=f0Clean(c);cl.set(ref48.subarray(0,x.length));
      const rc=page.stft(cl,FS,{...base,tune:{...m.tune,comb:1,gate:false}});opt.f0track=rc._f0s}
     y=page.stft(x,FS,opt).y}
    if(m.kind==='gtcrn'){y=null;var d16=await gtcrn(down3(x))}else if(m.kind==='dtln'){y=null;var d16=await dtln(down3(x))}
    const d=y?down3(y):d16;row[name]=[stoi(page.fft,c.ref,d),estoi(page.fft,c.ref,d)];
   }
   res.push({row,meta:c.meta});
  }
  parentPort.postMessage({id,res});
 });
 parentPort.postMessage({ready:1});
}else{
 const n=+process.argv[2],methods=JSON.parse(readFileSync(process.argv[3],'utf8')),contacto=process.argv[4]==='contacto',nW=cpus().length;
 const seeds=Array.from({length:n},(_,i)=>(+process.env.SEED0||1000)+i);
 const ws=await Promise.all(Array.from({length:nW},(_,w)=>{const wk=new Worker(fileURLToPath(import.meta.url),{workerData:{seeds:seeds.filter((_,i)=>i%nW===w),contacto}});return new Promise(r=>wk.once('message',()=>r(wk)))}));
 const t0=Date.now();
 const parts=await Promise.all(ws.map(w=>new Promise(r=>{w.once('message',r);w.postMessage({id:1,methods})})));
 const all=parts.flatMap(p=>p.res);const names=Object.keys(methods);
 const agg=(rows)=>Object.fromEntries(names.map(k=>[k,[0,1].map(j=>+(rows.reduce((a,r)=>a+r.row[k][j],0)/rows.length).toFixed(4))]));
 console.log(`casos ${all.length}${contacto?' (contacto)':''} · ${((Date.now()-t0)/1000).toFixed(0)} s   [STOI, ESTOI]`);
 const A=agg(all),base=A[names[0]];for(const k of names){const w=all.filter(r=>r.row[k][1]>r.row[names[0]][1]).length;console.log(k.padEnd(18),A[k].join('  '),` mejora ESTOI vs ${names[0]} en ${w}/${all.length}`)}
 const bySnr=[['<-6',r=>r.meta.snr<-6],['-6..0',r=>r.meta.snr>=-6&&r.meta.snr<0],['>=0',r=>r.meta.snr>=0]];
 for(const [lab,fn] of bySnr){const s=agg(all.filter(fn));console.log('  SNR '+lab.padEnd(6),names.map(k=>k+' '+s[k][1]).join(' | '))}
 ws.forEach(w=>w.terminate());
}
