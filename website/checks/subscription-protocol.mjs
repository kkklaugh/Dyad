// From website/ after bootstrap, build the worker fixture with:
// ../off-chain/node_modules/.bin/esbuild .work/off-chain/scripts/evergreen-chain.mjs --bundle --platform=node --packages=external --format=esm --outfile=.work/off-chain/evergreen-chain.mjs
// node checks/subscription-protocol.mjs
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {emptyEvergreen,checkEvergreenState} from '../core/scripts/evergreen-core.mjs';
import {canonicalPreprod,legacyCatalogPath,normalPeriodMs} from '../core/scripts/autopay-scope.mjs';
import {evergreenChain} from '../.work/off-chain/evergreen-chain.mjs';
import {quoteSubscription,assembleSubscription,subscriptionReceipt} from '../public/v2.subscription.mjs';
import {assertSubscriptionPreview} from '../public/autopay-assemble-guard.mjs';
import {stpCatalogRevision} from '../core/scripts/native-stp-product-proof.mjs';
import {evaluateAccess,evaluateEligibility,walletIdentity} from '../core/scripts/evergreen-policy.mjs';
import {gateway} from './protocol-gateway.mjs';
const require=createRequire(new URL('../../off-chain/package.json',import.meta.url));
const {cst}=require('@meshsdk/core'),{Serialization,Cardano}=require('@cardano-sdk/core'),cbor=require('cbor');
const memberPayment='44'.repeat(28),base='00'+memberPayment+'33'.repeat(28);
const ordinary=cst.serializeAddress({pubKeyHash:memberPayment,stakeCredentialHash:base.slice(58)},0);
const now=Math.floor(Date.now()/1000),blockHash='56'.repeat(32),pool='pool1'+'q'.repeat(51);
const row=(address,value,tx_hash='45'.repeat(32),tx_index=0)=>({tx_hash,tx_index,value:String(value),address,asset_list:[],is_spent:false});
const encode=u=>cbor.encode([[Buffer.from(u.tx_hash,'hex'),u.tx_index],
  [Buffer.from(cstAddress(u.address),'hex'),Number(u.value)]]).toString('hex');
const cstAddress=address=>Cardano.Address.fromBech32(address).toBytes();
const protocol={epoch_no:10,min_fee_a:44,min_fee_b:155381,coins_per_utxo_size:4310,max_tx_size:16384,max_val_size:5000,
  max_block_size:90112,max_bh_size:1100,key_deposit:'2000000',pool_deposit:'500000000',min_pool_cost:'170000000',
  decentralisation:0,price_mem:0.0577,price_step:0.0000721,max_tx_ex_mem:14000000,max_tx_ex_steps:10000000000,
  max_block_ex_mem:62000000,max_block_ex_steps:20000000000,collateral_percent:150,max_collateral_inputs:3,
  min_fee_ref_script_cost_per_byte:15};
let head,live,transactions;
const provider=async(url,init)=>{
  assert.match(url,/^https:\/\/preprod\.koios\.rest\/api\/v1\//);
  const path=new URL(url).pathname.split('/').at(-1);
  const input=init?.body?JSON.parse(init.body):null;
  if(path==='tip')return Response.json([head]);
  if(path==='epoch_params')return Response.json([{...protocol,epoch_no:head.epoch_no}]);
  if(path==='address_info'){
   return Response.json(input._addresses.map(address=>{
     const utxo_set=live.filter(u=>u.address===address);
     return {address,utxo_set,script_address:false,balance:String(utxo_set.reduce((sum,u)=>sum+Number(u.value),0))};
   }));
  }
  if(path==='utxo_info')return Response.json(input._utxo_refs.map(ref=>{
    const [tx_hash,i]=ref.split('#'),tx_index=Number(i);
    return {tx_hash,tx_index,is_spent:!live.some(u=>u.tx_hash===tx_hash&&u.tx_index===tx_index)};
  }));
  if(path==='address_utxos')return Response.json(live.filter(u=>input._addresses.includes(u.address)));
  if(path==='tx_info')return Response.json(input._tx_hashes.map(h=>transactions.get(h)).filter(Boolean));
  if(path==='account_info')return Response.json(input._stake_addresses.map(stake_address=>({stake_address,status:'registered',delegated_pool:pool})));
  throw Error(path);
};
const ns='1'.repeat(32),caller='https://shop.example',prefix='/api/protocol/v1/subscriptions/';
globalThis.oidcCalls=0;
for(const production of [true,false]){
  const host=production?canonicalPreprod:'https://fixture.invalid';
  process.env={VERCEL_URL:new URL(host).host,DYAD_CATALOG_STORE_ID:'fixtureCatalog',...(production?
    {VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',DYAD_AUTOPAY_RELEASE_MODE:'monthly',DYAD_AUTOPAY_ENABLED:'1',
     DYAD_AUTOPAY_CATALOG_NAMESPACE:ns,DYAD_EVERGREEN_SECRET:'a'.repeat(64)}:
    {VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'staging',DYAD_EVERGREEN_PREVIEW_SECRET:'b'.repeat(64),DYAD_EVERGREEN_PREVIEW_STORE_ID:'fixturePreview'})};
  let state=emptyEvergreen(),version=0;
  if(production)state.releaseMigration={version:1,network:'preprod',namespace:ns,periodMs:normalPeriodMs,sourcePath:legacyCatalogPath,sourceSha256:'a'.repeat(64),sourceETag:'abc'};
  globalThis.fixtureStore={read:async()=>({state:structuredClone(state),version}),write:async(v,next)=>{
    if(v!==version)return false;
    state=checkEvergreenState(structuredClone(next));version++;return true;
  }};
  const [A,B]=state.shops=['1','2'].map((k,i)=>({id:k.repeat(32),address:'00'+k.repeat(56)+(i?'6':'5').repeat(56),
    name:'Studio '+k,public:true,offers:[{id:'sPlus',perks:'Access'}]}));
  head={block_no:1000,epoch_no:10,abs_slot:500000,block_time:now,hash:blockHash};
  live=[row(ordinary,30000000)],transactions=new Map();
  const chain=globalThis.fixtureChain=evergreenChain(provider,()=>now*1000,Buffer.alloc(32,1));
  const send=(url,init={},origin=caller)=>{
    const target=new URL(url,host);
    target.searchParams.append('__dyad_path',target.pathname);
    return gateway.fetch(new Request(target,{...init,headers:{origin,...init.headers}}));
  };
  globalThis.fetch=async(url,init)=>{
    if(String(url).startsWith('https://preprod.koios.rest/'))return provider(url,init);
    const before=globalThis.oidcCalls;
    const res=await send(url,init);
    if(String(url).includes('/receipts/'))assert.equal(globalThis.oidcCalls,before);
    assert.equal(res.headers.get('access-control-allow-origin'),'*');
    const included=(await res.clone().json()).status==='included';
    assert.match(res.headers.get('cache-control'),included?/public, max-age=5/:/no-store/);
    return res;
  };
  for(const path of ['quote','assemble']){
    const res=await send(prefix+path,{method:'OPTIONS'});
    assert.equal(res.status,204);
    assert.match(res.headers.get('access-control-allow-methods'),/POST/);
  }
  for(const ref of ['bad/1','f'.repeat(64)+'/0','missing']){
    const res=await send(prefix+'receipts/'+ref);
    assert.equal(res.status,400);
    assert.equal((await res.json()).code,'invalid-receipt-ref');
  }
  const wallet=rows=>({changeAddress:base,networkId:0,utxos:rows.map(encode)});
  const join=(shop,rows,principalLovelace)=>quoteSubscription(wallet(rows),{action:'join',principalLovelace,merchantId:shop.id,offerId:'sPlus',lovelace:'10000000'},host);
  const decode=q=>Serialization.Transaction.fromCbor(q.unsignedCbor);
  function confirm(q){
    const tx=decode(q),body=tx.body();
    const inputs=body.inputs().values().map(i=>{
      const index=live.findIndex(u=>u.tx_hash===i.transactionId()&&u.tx_index===Number(i.index()));
      assert.ok(index>=0);
      return live.splice(index,1)[0];
    });
    const outputs=body.outputs().map((o,i)=>row(o.address().toBech32(),o.amount().coin(),q.txHash,i));
    const sum=rows=>rows.reduce((n,u)=>n+BigInt(u.value),0n);
    assert.equal(sum(inputs)-sum(outputs),BigInt(q.feeLovelace));
    const expand=u=>({...u,payment_addr:{bech32:u.address}});
    transactions.set(q.txHash,{tx_hash:q.txHash,block_height:999,epoch_no:10,block_hash:blockHash,tx_timestamp:now,
      inputs:inputs.map(expand),outputs:outputs.map(expand),metadata:{674:{msg:tx.toCore().auxiliaryData?.blob?.get(674n)?.get('msg')}}});
    live.push(...outputs);
    return outputs[q.outputIndex];
  }
  await assert.rejects(join(A,[]),{code:'no-funds'});
  const a=await join(A,live),positionA=confirm(a);
  const change=live.find(u=>u.address===ordinary);
  await assert.rejects(join(B,[positionA]),{code:'no-funds'});
  const enterprise=row(cst.serializeAddress({pubKeyHash:memberPayment},0),10000001,'87'.repeat(32));
  live.push(enterprise);
  await assert.rejects(join(B,[positionA,enterprise]),{code:'no-funds'});
  enterprise.value='20000000';
  await join(B,[enterprise]);
  live.pop();
  B.offers.push({id:'sPro',perks:'Higher',lovelace:'12000000'});
  const legacy=await send('/api/v2/evergreen/quote',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({wallet:wallet(live),action:'join',shop:B.id,tier:'sPlus',lovelace:'10000000'})},host);
  assert.equal((await legacy.json()).principalLovelace,'10000000');
  const fixed=await join(B,live);
  assert.equal(fixed.principalLovelace,'10000000');
  for(const bad of ['10000000.1','01','1e7',10000000,null,'1000000000001'])
    await assert.rejects(join(B,live,bad),{code:'invalid-principal'});
  await assert.rejects(join(B,live,'9999999'),{code:'below-minimum'});
  await assert.rejects(join(B,live,'20000000'),{code:'no-funds'});
  assert.equal(fixed.expiresAtSlot,head.abs_slot+120);
  // Reproduce the rejected Preprod join. The latest block was 145 slots behind.
  head.abs_slot=142949435;
  head.block_time=now-145;
  assert.equal(head.abs_slot+120,142949555);
  const b=await join(B,live,'12345678');
  assert.equal(b.expiresAtSlot,142949700);
  assert.equal(Number(decode(b).body().ttl()),b.expiresAtSlot);
  assert.equal(b.minimumLovelace,'10000000');
  assert.equal(b.principalLovelace,'12345678');
  // Exercise the browser guard with altered label 674 fields on real builder CBOR.
  function altered(q,edit){
    const core=decode(q).toCore();
    edit(core.auxiliaryData.blob.get(674n).get('msg'));
    const tx=Serialization.Transaction.fromCore(core);
    return {...q,unsignedCbor:tx.toCbor(),txHash:tx.getId()};
  }
  const refused=q=>assert.throws(()=>assertSubscriptionPreview(q,wallet(live)),/differs from preview/);
  for(const field of ['principalLovelace','minimumLovelace','activationLovelace','feeLovelace'])
    refused({...fixed,[field]:'0'+fixed[field]});
  refused(altered(fixed,m=>{m[5]='instant-v3';m.splice(9,0,fixed.principalLovelace,fixed.minimumLovelace);}));
  refused(altered(fixed,m=>{m[5]='instant-v2';m.splice(9,0,'10000001');}));
  for(const [index,value] of [[5,'instant-v2'],[8,'1'],[9,'12345679'],[10,'9999999'],[11,'X'.repeat(64)]])
    refused(altered(b,m=>{m[index]=value;}));
  const withDatum=cbor.decodeFirstSync(encode(change));
  withDatum[1].push(Buffer.alloc(32));
  assert.throws(()=>assertSubscriptionPreview(b,{...wallet([]),utxos:[cbor.encode(withDatum).toString('hex')]}),/differs from preview/);
  const selected=decode(b).body().inputs().values();
  assert.equal(selected.length,1);
  assert.equal(selected[0].transactionId(),a.txHash);
  assert.equal(Number(selected[0].index()),change.tx_index);
  assert.notEqual(change.tx_index,a.outputIndex);
  const witness=cbor.encode(new Map([[0,[[Buffer.alloc(32,1),Buffer.alloc(64,2)]]]])).toString('hex');
  const assemble=q=>assembleSubscription(q,witness,host);
  await assert.rejects(assemble({...b,merchantId:A.id}),{code:'quote-mismatch'});
  await assert.rejects(assemble({...b,txHash:a.txHash}),{code:'quote-mismatch'});
  await assert.rejects(assemble({...b,position:a.position}),{code:'quote-mismatch'});
  const otherOrigin=await send(prefix+'assemble',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({...b,witness})},'https://other.example');
  assert.equal((await otherOrigin.json()).code,'quote-mismatch');
  await assert.rejects(assemble(b),{code:'witness-mismatch'});
  // Positive wallet transport only. No key material, valid signatures or broadcast.
  const quotes=new Map();
  chain.assemble=async({txHash},w)=>{
    const tx=decode(quotes.get(txHash));
    tx.setWitnessSet(Serialization.TransactionWitnessSet.fromCbor(w));
    return {signedCbor:tx.toCbor(),txHash};
  };
  const simulate=async q=>{
    quotes.set(q.txHash,q);
    const result=await assemble(q);
    assert.equal((await subscriptionReceipt(q,host)).status,'awaiting-index');
    confirm(q);
    assert.equal((await subscriptionReceipt(q,host)).status,'included');
    assert.ok(live.includes(positionA));
    return result;
  };
  quotes.set(b.txHash,b);
  state.shops[1].offers[0].lovelace='11000000';
  await assert.rejects(assemble(b),{code:'price-changed'});
  delete state.shops[1].offers[0].lovelace;
  await simulate(b);
  head.block_no++;
  const evidence=await chain.observe(walletIdentity(B.address),walletIdentity(base));
  const args={...evidence,offers:B.offers};
  assert.equal(evaluateAccess(args).tier,'sPlus');
  assert.equal(evaluateEligibility(args).state,'pending');
  assert.equal(evaluateEligibility({...args,activeEpoch:12,activeStake:'12345678'}).tier,'sPlus');
  assert.equal(evaluateAccess({...args,offers:B.offers.slice(1)}).tier,null);
  assert.equal(evaluateAccess({...args,offers:[{id:'sPlus',lovelace:'12345679'}]}).tier,null);
  const readPosition=async()=> (await (await send('/api/protocol/v1/positions/'+b.txHash+'/'+b.outputIndex)).json()).position;
  const position=await readPosition();
  assert.equal(position.merchantId,B.id);
  assert.equal(position.currentOfferId,'sPlus');
  assert.equal(position.rewardStatus,'pending');
  assert.equal(position.principalLovelace,b.principalLovelace);
  const exit=(merchantId,position)=>quoteSubscription(wallet([]),{action:'exit',merchantId,...position},host);
  await assert.rejects(exit(A.id,b.position),{code:'exit-output'});
  assert.equal((await exit(undefined,b.position)).merchantId,B.id);
  state.shops[1].public=false;
  const recovery=await exit(undefined,b.position);
  assert.equal(recovery.merchantId,null);
  assert.equal(JSON.parse(Buffer.from(recovery.ticket.split('.')[0],'base64url')).shop,null);
  const e=await exit(B.id,b.position);
  assert.equal(e.expiresAtSlot,142949700);
  assert.equal(Number(decode(e).body().ttl()),e.expiresAtSlot);
  assert.equal(e.merchantId,B.id);
  assert.deepEqual(e.position,b.position);
  assert.equal(e.principalLovelace,b.principalLovelace);
  await simulate(e);
  assert.equal((await readPosition()).status,'spent');
  assert.ok(!live.some(u=>u.tx_hash===b.txHash&&u.tx_index===b.outputIndex));
  // The indexed block still precedes expiry, but the current slot has reached it.
  head.abs_slot=e.expiresAtSlot-120;
  head.block_time=now-120;
  await assert.rejects(assemble(e),{code:'preview-expired'});
  head.block_time=now;
  head.abs_slot=e.expiresAtSlot+120;
  await assert.rejects(assemble(e),{code:'preview-expired'});
  assert.equal((await subscriptionReceipt({...e,txHash:'f'.repeat(64)},host)).status,'expired');
  const id='ab'.repeat(16);
  const dynamic={id,name:'Studio',perks:'',lovelace:'10000000'};
  state.shops[1].public=true;
  const intent={kind:'stake-to-perk',action:'join',shop:B.id,merchantAddress:B.address,
    tier:'sPro',principalLovelace:'10000000',activationFee:false};
  const pro={id:'sPro',perks:'',lovelace:'10000000'};
  state.shops[1].offers=[pro];
  assert.ok(stpCatalogRevision(state,intent,base));
  for(const menu of [[{id:pro.id,name:'Studio',perks:'',lovelace:pro.lovelace}],[{id:'sPlus',perks:'',lovelace:'50000000'},pro,{id:'sUltra',perks:'',lovelace:'20000000'}]]){
    state.shops[1].offers=menu;
    assert.throws(()=>stpCatalogRevision(state,intent,base),/parent-proof-denied/);
    const q=await quoteSubscription(wallet(live),{action:'join',merchantId:B.id,offerId:pro.id,lovelace:pro.lovelace},host);
    assert.equal(decode(q).toCore().auxiliaryData.blob.get(674n).get('msg')[5],'instant-v4');
  }
  state.shops[1].offers=[dynamic,{...dynamic,id:'cd'.repeat(16),name:'Other',lovelace:'12000000'}];
  const custom=principalLovelace=>quoteSubscription(wallet(live),{action:'join',merchantId:B.id,offerId:id,
    lovelace:dynamic.lovelace,principalLovelace},host);
  const minimum=await custom();
  assert.equal(minimum.principalLovelace,dynamic.lovelace);
  const marker=decode(minimum).toCore().auxiliaryData.blob.get(674n).get('msg');
  assert.deepEqual([marker[5],marker[9],marker[10]],['instant-v4','10000000','10000000']);
  const flex=await custom('12345678');
  assert.equal(decode(flex).toCore().auxiliaryData.blob.get(674n).get('msg')[5],'instant-v4');
  refused(altered(flex,m=>{m[10]='9000000'}));
  refused(altered(flex,m=>{m[4]='cd'.repeat(16)}));
  await simulate(flex);
  head.block_no++;
  const positionV4=async()=> (await (await send('/api/protocol/v1/positions/'+flex.txHash+'/0')).json()).position;
  const liveShop=state.shops[1];
  liveShop.offers[0].name='Renamed';
  assert.equal((await positionV4()).currentOfferId,id);
  const observed=await chain.observe(walletIdentity(B.address),walletIdentity(base));
  assert.equal(evaluateAccess({...observed,offers:liveShop.offers}).tier,id);
  const mixed={...observed,activeEpoch:12,activeStake:'12345678',offers:[dynamic,{id:'sPlus'}],
    positions:[{...observed.positions[0],confirmed:true,epoch:10},{tier:'sPlus',live:true,confirmed:false,lovelace:'10000000'}]};
  for(const evaluate of [evaluateAccess,evaluateEligibility]){
    assert.equal(evaluate(mixed).tier,id);
    assert.equal(evaluate(mixed).pendingTier,null);
  }
  liveShop.offers[0].lovelace='13000000';
  assert.equal((await positionV4()).currentOfferId,null);
  liveShop.offers[0].enabled=false;
  assert.equal(evaluateAccess({...observed,offers:liveShop.offers}).tier,null);
  assert.equal((await positionV4()).declaredMinimumLovelace,'10000000');
  const refund=await exit(B.id,flex.position);
  assert.deepEqual(refund.position,flex.position);
  assert.equal(refund.principalLovelace,'12345678');
  await simulate(refund);
  assert.equal((await positionV4()).status,'spent');
  if(production){
    process.env.DYAD_AUTOPAY_RELEASE_MODE='freeze';
    delete process.env.DYAD_AUTOPAY_ENABLED;
    delete process.env.DYAD_AUTOPAY_CATALOG_NAMESPACE;
    await assert.rejects(join(B,live),{code:'maintenance',status:503});
  }
  console.log({production,joinFee:b.feeLovelace,exitFee:e.feeLovelace,retained:a.outputIndex,spent:change.tx_index});
}
