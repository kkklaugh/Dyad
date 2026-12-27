// No-wallet transport sample for the authenticated, no-money bootstrap probe.
import https from 'node:https';

const host='preprod.koios.rest';
const url='https://'+host+'/api/v1/tip';
const limit=16384;
const ms=(now,start)=>Math.max(0,Math.round(now()-start));
const isJSON=value=>/^application\/json(?:\s*;|$)/i.test(value??'');
const proxyConfigured=env=>['HTTPS_PROXY','https_proxy','HTTP_PROXY','http_proxy','ALL_PROXY','all_proxy'].some(k=>env[k]);

function tipAge(raw,wall) {
 try {
  const rows=JSON.parse(raw), row=rows[0];
  if(Array.isArray(rows)&&rows.length===1&&Number.isSafeInteger(row?.block_time)&&
      Number.isSafeInteger(row.abs_slot)&&1655683200+row.abs_slot===row.block_time)
   return Math.floor(wall()/1000-row.block_time);
 }catch{}
 return null;
}

async function fetchTip(fetcher,signal,now,wall) {
 const start=now();
 let headersMs=null,status=null;
 try {
  const response=await fetcher(url,{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',
   headers:{accept:'application/json'},signal});
  headersMs=ms(now,start);status=response.status;
  if(!response.ok||!isJSON(response.headers.get('content-type'))||!response.body) {
   await response.body?.cancel().catch(()=>{});
   return {result:'http-or-shape',status,headersMs,totalMs:ms(now,start),tipAgeSeconds:null};
  }
  const reader=response.body.getReader(),chunks=[];
  let size=0;
  try {
   for(;;){
    const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;
    if(size>limit){await reader.cancel();return {result:'too-large',status,headersMs,totalMs:ms(now,start),tipAgeSeconds:null};}
    chunks.push(value);
   }
  }finally{reader.releaseLock();}
  const age=tipAge(Buffer.concat(chunks,size),wall);
  return {result:age===null?'invalid-tip':'ok',status,headersMs,totalMs:ms(now,start),tipAgeSeconds:age};
 } catch {
  return {result:signal.aborted?'timeout':'transport',status,headersMs,totalMs:ms(now,start),tipAgeSeconds:null};
 }
}

function coldSocketTip(request,signal,now) {
 return new Promise(resolve=>{
  const start=now();
  const phase={lookupMs:null,tcpMs:null,tlsMs:null,headersMs:null};
  let result='transport',status=null,finished=false;
  const finish=()=>{
   if(finished)return;
   finished=true;resolve({result,status,...phase,totalMs:ms(now,start)});
  };
  const options={hostname:host,path:'/api/v1/tip',method:'GET',agent:false,signal,headers:{accept:'application/json'}};
  const req=request(options,res=>{
   status=res.statusCode;phase.headersMs=ms(now,start);
   let size=0;
   res.on('data',value=>{
    size+=value.length;
    if(size>limit){result='too-large';finish();res.destroy();}
   });
   res.once('end',()=>{result=status===200&&isJSON(res.headers['content-type'])?'ok':'http-or-shape';finish();});
   res.once('error',()=>{result=signal.aborted?'timeout':'transport';finish();});
   res.once('close',()=>{if(!finished){result=signal.aborted?'timeout':'transport';finish();}});
  });
  req.once('socket',socket=>{
   socket.once('lookup',err=>{if(!err)phase.lookupMs=ms(now,start);});
   socket.once('connect',()=>{phase.tcpMs=ms(now,start);});
   socket.once('secureConnect',()=>{phase.tlsMs=ms(now,start);});
  });
  req.once('error',()=>{result=signal.aborted?'timeout':'transport';finish();});
  req.end();
 });
}

export async function diagnoseNativeKoiosTransport({budgetMs,fetcher=fetch,request=https.request,
 env=process.env,now=()=>performance.now(),wall=Date.now}={}) {
 if(!Number.isSafeInteger(budgetMs)||budgetMs<1000||budgetMs>8000)return {result:'insufficient-budget'};
 const start=now(),signal=AbortSignal.timeout(budgetMs);
 // A separate Node HTTPS sample attributes socket phases only on a direct
 // runtime. It never replaces the application's fetch or bypasses an egress proxy.
 const socketPromise=proxyConfigured(env)?Promise.resolve({result:'proxy-attribution-unavailable'}):
  coldSocketTip(request,signal,now);
 const first=await fetchTip(fetcher,signal,now,wall);
 const repeat=first.result==='ok'&&budgetMs-ms(now,start)>=1000?await fetchTip(fetcher,signal,now,wall):null;
 return {result:'measured',first,repeat,socket:await socketPromise};
}
