import assert from 'node:assert/strict';
import {createNativeManualQuoteReads,probeNativeManualQuoteReadiness} from '../.work/off-chain/scripts/native-manual-quote-reads.mjs';

const tip='https://preprod.koios.rest/api/v1/tip';
let now=0,calls=0;
const timers=[],observed=[];
const original=AbortSignal.timeout;
AbortSignal.timeout=millis=>{timers.push(millis);return new AbortController().signal;};
try {
 const scope=fetcher=>createNativeManualQuoteReads({fetcher,deadline:35000,now:()=>now,measure:row=>observed.push(row)});
 const cold=scope(async (url,options)=>{
  assert.equal(url,tip);assert.equal(options.method,'GET');assert.equal(options.redirect,'error');
  now+=7645;return Response.json([]);
 });
 assert.deepEqual(await (await cold.fetch(tip)).json(),[]);
 assert.deepEqual(timers,[8000]);assert.equal(observed.at(-1).headersMs,7645);
 cold.close();
 now=0;
 const bodyStall=scope(async ()=>{
  calls++;
  if(calls===1)return new Response(new ReadableStream({start(c){c.error(new DOMException('fixture','TimeoutError'));}}),{headers:{'content-type':'application/json'}});
  return Response.json([]);
 });
 await bodyStall.fetch(tip);assert.equal(calls,2);assert.equal(observed.at(-2).result,'timeout-body');
 now=0;calls=0;
 const malformed=scope(async ()=>{calls++;return new Response('malformed',{headers:{'content-type':'application/json'}});});
 await assert.rejects(malformed.fetch(tip));assert.equal(calls,1);
 assert.equal(observed.at(-1).result,'invalid-body');
 now=0;calls=0;
 const stale=scope(async ()=>{
  calls++;now+=29000;throw new DOMException('fixture','TimeoutError');
 });
 await assert.rejects(stale.fetch(tip));assert.equal(calls,1);
 await assert.rejects(cold.fetch(tip));
} finally {AbortSignal.timeout=original;}
console.log('Native quote read budget: 7.645s cold read, body timeout retry, malformed denial, and downstream time reserve.');

const requests=[];
let nowAt=1655683200000+100_000;
const model=Array(180).fill(1);
const protocol=epoch=>({epoch_no:epoch,min_fee_a:44,min_fee_b:155381,coins_per_utxo_size:4310,max_tx_size:16384,
 max_val_size:5000,cost_models:{PlutusV1:model,PlutusV2:model,PlutusV3:model}});
const base='https://preprod.koios.rest/api/v1/';
const shared=async url=>{
 const path=url.slice(base.length);requests.push(path);
 if(path==='genesis')return Response.json([{networkmagic:1,networkid:'Testnet',systemstart:1654041600}]);
 if(path==='tip')return Response.json([{abs_slot:Math.floor(nowAt/1000)-1655683200,epoch_no:333,
  block_time:Math.floor(nowAt/1000),block_no:1,hash:'aa'.repeat(32)}]);
 if(path.startsWith('epoch_params'))return Response.json([protocol(Number(path.split('=')[1]))]);
 return Response.json([]);
};
assert.equal((await probeNativeManualQuoteReadiness({fetcher:shared,now:()=>nowAt})).ready,true);
const quote=createNativeManualQuoteReads({fetcher:shared,now:()=>nowAt,deadline:nowAt+35000});
async function read(scope,path,body){
 return (await scope.fetch(base+path,body?{method:'POST',body:JSON.stringify(body)}:{})).json();
}
await read(quote,'genesis');
await read(quote,'epoch_params?_epoch_no=333');
await read(quote,'epoch_params?_epoch_no=334');
await read(quote,'tip');
await read(quote,'tip');
const refs={_utxo_refs:['aa'.repeat(32)+'#0'],_extended:false};
await read(quote,'utxo_info',refs);
await read(quote,'utxo_info',refs);
assert.deepEqual(requests,['genesis','tip','epoch_params?_epoch_no=333','epoch_params?_epoch_no=334','tip','tip','utxo_info','utxo_info']);
nowAt+=60001;
const later=createNativeManualQuoteReads({fetcher:shared,now:()=>nowAt,deadline:nowAt+35000});
await read(later,'genesis');
await read(later,'epoch_params?_epoch_no=333');
assert.deepEqual(requests.slice(-2),['utxo_info','epoch_params?_epoch_no=333']);
console.log('Native warmup validates and shares only genesis and exact epoch parameters; fresh tip and UTxOs are read again.');
