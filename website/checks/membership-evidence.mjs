import assert from 'node:assert/strict';
import {generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {createRequire} from 'node:module';
import {emptyEvergreen,checkEvergreenState} from '../core/scripts/evergreen-core.mjs';
import {canonicalPreprod,legacyCatalogPath,normalPeriodMs} from '../core/scripts/autopay-scope.mjs';
const require=createRequire(new URL('../google-src/package.json',import.meta.url));
const cbor=require('cbor'),{blake2b}=require('@noble/hashes/blake2b');
function makeWallet(){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const pub=publicKey.export({format:'der',type:'spki'}).subarray(-32);
  const payment=Buffer.from(blake2b(pub,{dkLen:28})).toString('hex');
  const address='00'+payment+randomBytes(28).toString('hex');
  return {address,sign(hex,addressOverride=address){
    const message=Buffer.from(hex,'hex');
    const header=cbor.encode(new Map([[1,-8],['address',Buffer.from(addressOverride,'hex')]]));
    const signature=sign(null,cbor.encode(['Signature1',header,Buffer.alloc(0),message]),privateKey);
    return {signature:cbor.encode([header,new Map([['hashed',false]]),message,signature]).toString('hex'),
      key:cbor.encode(new Map([[1,1],[3,-8],[-1,6],[-2,pub]])).toString('hex')};
  }};
}
const {gateway}=await import('./protocol-gateway.mjs');
const ns='1'.repeat(32),caller='https://shop.example',prefix='/api/protocol/v1/evidence/';
globalThis.location={origin:caller};
const base=canonicalPreprod;
process.env={VERCEL_URL:new URL(base).host,DYAD_CATALOG_STORE_ID:'fixtureCatalog',
  VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',DYAD_AUTOPAY_RELEASE_MODE:'monthly',DYAD_AUTOPAY_ENABLED:'1',
   DYAD_AUTOPAY_CATALOG_NAMESPACE:ns,DYAD_EVERGREEN_SECRET:'a'.repeat(64)};
let state=emptyEvergreen(),version=0,last,conflict=true,txReads=0,tamper=false;
state.releaseMigration={version:1,network:'preprod',namespace:ns,periodMs:normalPeriodMs,sourcePath:legacyCatalogPath,sourceSha256:'a'.repeat(64),sourceETag:'abc'};
globalThis.fixtureStore={read:async()=>({state:structuredClone(state),version}),write:async(v,next)=>{
  if(conflict){conflict=false;return false;}
  if(v!==version)return false;
  state=checkEvergreenState(structuredClone(next));version++;return true;
}};
globalThis.oidcCalls=0;
async function send(path,init={},origin=caller){
  const url=new URL(path,base);
  url.searchParams.append('__dyad_path',url.pathname);
  return gateway.fetch(new Request(url,{...init,headers:{origin,...init.headers}}));
}
const post=(action,body,origin)=>send(prefix+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)},origin);
globalThis.fetch=async(url,init)=>{
  assert.equal(init.credentials,'omit');
  assert.equal(init.referrerPolicy,'no-referrer');
  assert.ok(init.signal instanceof AbortSignal);
  const pre=await send(url,{method:'OPTIONS',headers:{'access-control-request-method':'POST','access-control-request-headers':'content-type'}});
  assert.equal(pre.status,204);
  assert.equal(pre.headers.get('cache-control'),'public, max-age=600');
  assert.equal(pre.headers.get('referrer-policy'),'no-referrer');
  assert.match(pre.headers.get('access-control-allow-methods'),/POST/);
  assert.match(pre.headers.get('access-control-allow-headers'),/content-type/i);
  const res=await send(url,init);
  assert.equal(res.headers.get('access-control-allow-origin'),'*');
  assert.equal(res.headers.get('cache-control'),'no-store, private');
  assert.equal(res.headers.get('referrer-policy'),'no-referrer');
  assert.equal((await res.clone().json()).apiVersion,'1');
  if(url.endsWith('/verify'))last=JSON.parse(init.body);
  if(tamper&&url.endsWith('/verify')){
    const body=await res.json();
    body.positions[0].outputIndex++;
    return Response.json(body);
  }
  return res;
};
import {evergreenChain} from '../.work/off-chain/evergreen-chain.mjs';
import {aggregateEvidence} from '../core/scripts/membership-evidence.mjs';
import {membershipEvidence} from '../extras/v2.evidence.mjs';
const {cst}=createRequire(new URL('../../off-chain/package.json',import.meta.url))('@meshsdk/core');
const pay=makeWallet(),stake=makeWallet(),payment=pay.address.slice(2,58),key=stake.address.slice(2,58);
const address='00'+payment+key, wallet={getNetworkId:async()=>0,
  signData:async(a,msg)=>(a===address?pay:stake).sign(msg,a)};
const at=stakeCredentialHash=>cst.serializeAddress({pubKeyHash:payment,stakeCredentialHash},0);
const [A,B]=state.shops=['1','2'].map((k,i)=>({id:k.repeat(32),address:'00'+k.repeat(56)+(i?'6':'5').repeat(56),
  name:'Studio '+k,public:true,offers:[{id:'sPlus',perks:'Access'}]}));
const poolId='pool1'+'q'.repeat(51),now=Math.floor(Date.now()/1000),amount='5000000000';
const ref=n=>({txHash:String(n).repeat(64),outputIndex:0});
const txs=[null,A,A,B,A,A].map((shop,i)=>{
  const stakeHash=shop?.address.slice(58)??key;
  const marker=['dyad-evergreen-v1','preprod',shop?.address.slice(2,58),stakeHash,'sPlus','instant-v2','7',String(now),'0',amount,'a'.repeat(64)];
  if(i===2){marker.splice(4,2,'ab'.repeat(16),'instant-v4');marker.splice(10,0,'10000000');}
  return {tx_hash:ref(i).txHash,block_height:900,block_hash:'d'.repeat(64),epoch_no:i===4?10:7,
    tx_timestamp:i===4?now:now-600000,inputs:[{payment_addr:{bech32:at(key)}}],assets_minted:[],
    outputs:[{tx_hash:ref(i).txHash,tx_index:0,value:amount,asset_list:[],payment_addr:{bech32:at(stakeHash)}}],
    metadata:shop?{674:{msg:marker}}:{}};
});
let cap='10000000000',fail=false,activeEpoch=10;
const provider=async(url,init)=>{
  const path=new URL(url).pathname.split('/').at(-1),body=JSON.parse(init.body??'{}');
  const stake_address=body._stake_addresses?.[0];
  if(path==='tx_info')txReads++;
  if(fail)return new Response(null,{status:503});
  return Response.json({
    tip:[{block_no:1000,abs_slot:500000,epoch_no:10,block_time:now,hash:'c'.repeat(64)}],
    tx_info:txs.filter(t=>body._tx_hashes?.includes(t.tx_hash)),
    utxo_info:body._utxo_refs?.map(k=>({tx_hash:k.split('#')[0],tx_index:0,is_spent:k.startsWith('5')})),
    account_info:[{stake_address,status:'registered',delegated_pool:poolId}],
    account_history:[{stake_address,history:[{epoch_no:activeEpoch,pool_id:poolId,active_stake:cap}]}],
    epoch_info:[{epoch_no:9,start_time:now-432010,end_time:now-10}],
    blocks:[{epoch_no:10,block_height:990,hash:'e'.repeat(64)}]
  }[path]);
};
globalThis.fixtureChain=evergreenChain(provider);
const run=(ids,options={},w=wallet)=>membershipEvidence(w,{address,poolId,merchantId:A.id,outpoints:ids.map(ref),...options},base);
assert.equal((await post('challenge',{network:'preprod',address,poolId,merchantId:A.id,outpoints:[{...ref(0),principalLovelace:amount}]})).status,400);
const pair=await run([0,1,1]);
assert.equal(pair.positions.length,2);
assert.equal(txReads,1); // One CAS conflict did not repeat the chain observation.
assert.equal(state.consumed.length,0);
assert.equal(state.evidenceConsumed.length,1);
assert.ok(!Object.hasOwn(pair.positions[1],'offerId'));
assert.equal(aggregateEvidence(pair,10,[]).totals,null);
assert.equal(aggregateEvidence(pair,10,[{...pair.positions[1],merchantId:null}]).totals,null);
assert.equal((await post('verify',{challenge:last.challenge,paymentProof:last.paymentProof,extra:true})).status,400);
assert.equal((await post('verify',{...last,extra:'x'.repeat(20000)})).status,400);
assert.deepEqual(pair.totals,{directLovelace:amount,assignedLovelace:amount,level1Lovelace:'10000000000',level2Lovelace:amount});
assert.equal((await post('verify',last)).status,409);
await assert.rejects(run([1],{},{...wallet,signData:(a,m)=>pay.sign(m,a)}),/proof/);
const many=await run([0,1,2,3,4,5]);
assert.deepEqual(many.positions.map(p=>p.status),['active','active','active','active','pending','exited']);
assert.equal(many.totals.level1Lovelace,'20000000000');
assert.equal(many.totals.level2Lovelace,'10000000000');
assert.equal((await run([0,1],{poolId:'pool1'+'p'.repeat(51)})).totals.level1Lovelace,'0');
const extra={payment_addr:{bech32:cst.serializeAddress({pubKeyHash:payment},0)}};
txs[1].inputs.push(extra);
assert.equal((await run([1])).totals.level2Lovelace,amount);
const {Cardano}=createRequire(new URL('../../off-chain/package.json',import.meta.url))('@cardano-sdk/core');
extra.payment_addr.bech32=Cardano.Address.fromBytes('40'+payment+'010000').toBech32();
assert.equal((await run([1])).totals,null);
txs[1].inputs.pop();
tamper=true;
await assert.rejects(run([0]),/evidence-mismatch/);
tamper=false;
activeEpoch=9;
assert.equal((await run([0,1])).totals,null);
activeEpoch=10;
cap=amount;
assert.equal((await run([1,2])).totals,null);
assert.equal((await run([9])).status,'unknown');
fail=true;
await assert.rejects(run([0]),/preprod-unavailable/);
fail=false;
assert.equal((await post('verify',last)).status,409);
console.log('Evidence SDK, production rewrite, dual CIP-8, snapshot aggregation and unavailable provider passed');
