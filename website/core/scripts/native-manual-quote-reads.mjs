// Scope: admitted manual owner unsigned quote and its read-only static warmup;
// never submit or use for terminal/attempt/confirm checks.
import {parseProtocol} from '../worker-beta/unsigned-preprod.ts';
const BASE='https://preprod.koios.rest/api/v1/';
const cacheByFetcher=new WeakMap();
const need=x=>{if(!x)throw Error('native-manual-quote-read-denied');};
const maxResponse=2097152;
const isRecord=x=>x&&typeof x==='object'&&!Array.isArray(x);
const routes=x=>{
 if(x==='tip'||x==='genesis')return {method:'GET',kind:x};
 if(/^epoch_params\?_epoch_no=(0|[1-9][0-9]{0,8})$/.test(x))return {method:'GET',kind:'protocol',epoch:Number(x.split('=')[1])};
 if(['address_info','tx_info','utxo_info','asset_utxos'].includes(x))return {method:'POST',kind:x};
 if(/^address_txs\?order=block_height\.desc,tx_hash\.asc&limit=100&offset=(0|[1-9][0-9]{0,6})$/.test(x))return {method:'POST',kind:'address_txs'};
 if(/^asset_txs\?_asset_policy=[0-9a-f]{56}&_asset_name=[0-9a-f]{64}&_history=true&limit=[1-9][0-9]{0,2}&offset=(0|[1-9][0-9]{0,6})$/.test(x))return {method:'GET',kind:'asset_txs'};
 return null;
};
const retryableStatus=n=>n===503;
const retryableTransport=e=>e instanceof TypeError||e?.name==='TimeoutError'||e?.name==='AbortError';
const downstreamReserveMs=5000;
async function exactJson(r){
 need(r.ok&&r.body&&/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')??''));
 const n=r.headers.get('content-length');need(n===null||/^\d+$/.test(n)&&Number(n)<=maxResponse);
 const reader=r.body.getReader(),parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;need(size<=maxResponse);parts.push(value);}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 const text=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,size)),rows=JSON.parse(text);need(Array.isArray(rows));return {rows,text};
}
function cacheable(route,rows){
 try{
  if(route.kind==='genesis')return rows.length===1&&String(rows[0].networkmagic)==='1'&&rows[0].networkid==='Testnet'&&Number(rows[0].systemstart)===1654041600?3600000:0;
  if(route.kind==='protocol'){
   parseProtocol(rows,route.epoch);const cm=rows[0].cost_models;
   return ['PlutusV1','PlutusV2','PlutusV3'].every(k=>Array.isArray(cm?.[k])&&cm[k].length>=100&&cm[k].length<=400&&cm[k].every(Number.isSafeInteger))?60000:0;
  }
 }catch{return 0;}
 return 0;
}
export function createNativeManualQuoteReads({fetcher=fetch,now=Date.now,deadline,observe=()=>{},measure=()=>{}}={}){
 need(typeof fetcher==='function'&&Number.isSafeInteger(deadline)&&deadline>now()&&deadline-now()<=35000);
 let staticCache=cacheByFetcher.get(fetcher);if(!staticCache){staticCache=new Map();cacheByFetcher.set(fetcher,staticCache);}
 const inflight=new Map();let calls=0,closed=false;
 const live=()=>need(!closed&&now()<deadline);
 async function perform(target,route,body){
  live();need(deadline-now()>downstreamReserveMs&&++calls<=80);const cacheKey=route.kind==='genesis'||route.kind==='protocol'?target:null;
  if(cacheKey){const found=staticCache.get(cacheKey);if(found?.until>now())return found.text;}
  for(let i=0;i<2;i++){
   live();const remaining=deadline-now()-downstreamReserveMs;need(remaining>0);const duration=Math.min(remaining,8000);need(duration>=100);
   let response,headersMs=null;
   const started=now();
   const record=result=>{try{measure({kind:route.kind,attempt:i+1,result,headersMs,elapsedMs:Math.max(0,now()-started)});}catch{}};
   try{response=await fetcher(target,{method:route.method,cache:'no-store',redirect:'error',credentials:'omit',signal:AbortSignal.timeout(duration),headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},...(body?{body}:{} )});headersMs=Math.max(0,now()-started);}
   catch(e){
    record(['TimeoutError','AbortError'].includes(e?.name)?'timeout-before-headers':'transport');
    if(i===0&&retryableTransport(e)&&deadline-now()>downstreamReserveMs+1500){observe('quote-provider-retry');continue;}throw Error('native-manual-quote-provider-unavailable');
   }
   if(!response.ok){
    record(response.status===503?'provider-unavailable':'http');
    if(i===0&&retryableStatus(response.status)&&deadline-now()>downstreamReserveMs+1500){await response.body?.cancel().catch(()=>{});observe('quote-provider-retry');continue;}
    throw Error('native-manual-quote-provider-unavailable');
   }
   // Invalid/malformed provider responses are never retried or cached.
   let result;
   try{result=await exactJson(response);}
   catch(e){
    // A response can stall after headers. Keep one retry for a body abort;
    // malformed JSON, length, UTF-8 and response shape still fail closed.
    const aborted=['TimeoutError','AbortError'].includes(e?.name);
    record(aborted?'timeout-body':'invalid-body');
    if(i===0&&aborted&&deadline-now()>downstreamReserveMs+1500){
     observe('quote-provider-retry');continue;
    }
    throw e;
   }
   record('ok');live();need(deadline-now()>downstreamReserveMs);
   if(cacheKey){const ttl=cacheable(route,result.rows);if(ttl){if(staticCache.size>=3&&!staticCache.has(cacheKey))staticCache.delete(staticCache.keys().next().value);staticCache.set(cacheKey,{text:result.text,until:now()+ttl});}}
   return result.text;
  }
  throw Error('native-manual-quote-provider-unavailable');
 }
 const read=async(target,opt={})=>{
  live();need(typeof target==='string'&&target.startsWith(BASE)&&target.length<=512);
  const route=routes(target.slice(BASE.length));need(route&&(opt.method??'GET')===route.method);
  const body=opt.body??null;need(route.method==='GET'?body===null:typeof body==='string'&&body.length<=16000&&isRecord(JSON.parse(body)));
  // Only internal audited code invokes this scope, with timeout signals it
  // created itself. The quote deadline and two bounded read attempts replace
  // these per-call timeouts; no user/caller abort signal is discarded here.
  const id=target+'\0'+(body??'');let task=inflight.get(id);
  if(!task){task=perform(target,route,body);inflight.set(id,task);}
  try{const text=await task;live();return new Response(text,{status:200,headers:{'content-type':'application/json'}});}
  finally{if(inflight.get(id)===task)inflight.delete(id);}
 };
 return Object.freeze({fetch:read,close:()=>{closed=true;}});
}

// Developer-only health probe, never creates quote/nonce/reservation or signs.
export async function probeNativeManualQuoteReadiness({fetcher=fetch,now=Date.now,budgetMs=15000}={}){
 const started=now();
 need(Number.isSafeInteger(budgetMs)&&budgetMs>=6000&&budgetMs<=15000);
 const scope=createNativeManualQuoteReads({fetcher,now,deadline:started+budgetMs});
 try{
  const [g,h]=await Promise.all([scope.fetch(BASE+'genesis').then(r=>r.json()),scope.fetch(BASE+'tip').then(r=>r.json())]);
  need(cacheable({kind:'genesis'},g)>0&&h.length===1);
  const t=h[0],age=now()/1000-t.block_time;
  need(Number.isSafeInteger(t.abs_slot)&&Number.isSafeInteger(t.epoch_no)&&Number.isSafeInteger(t.block_time)&&Number.isSafeInteger(t.block_no)&&typeof t.hash==='string'&&/^[0-9a-f]{64}$/.test(t.hash)&&1655683200+t.abs_slot===t.block_time&&age>=0&&age<=15);
  const params=await scope.fetch(BASE+'epoch_params?_epoch_no='+t.epoch_no).then(r=>r.json());
  need(cacheable({kind:'protocol',epoch:t.epoch_no},params)>0&&now()/1000-t.block_time<=30);
  return Object.freeze({ready:true,elapsedMs:now()-started,tipAgeSeconds:Math.ceil(now()/1000-t.block_time)});
 }catch{return Object.freeze({ready:false,elapsedMs:now()-started});}finally{scope.close();}
}
