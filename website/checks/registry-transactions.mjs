import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {generateKeyPairSync,sign} from 'node:crypto';
import {registryAddress,registryPolicy,registryDatum,metadataHash} from '../../off-chain/scripts/merchant-registry.mjs';
import {gateway} from './protocol-gateway.mjs';
import {canonicalPreprod} from '../core/scripts/autopay-scope.mjs';
const require=createRequire(new URL('../../off-chain/package.json',import.meta.url));
const mesh=require('@meshsdk/core'),{cst,serializeData}=mesh,{Cardano,Serialization}=require('@cardano-sdk/core'),cbor=require('cbor');
const {blake2b}=require('@noble/hashes/blake2b');
function key(){
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const pub=publicKey.export({format:'der',type:'spki'}).subarray(-32);
 return {hash:Buffer.from(blake2b(pub,{dkLen:28})).toString('hex'),witness:hash=>[pub,sign(null,Buffer.from(hash,'hex'),privateKey)]};
}
const admin=key(),stake=key(),member=key();
const pool=Cardano.PoolId.fromKeyHash('23'.repeat(28));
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
const now=Math.floor(Date.now()/1000);
head={epoch_no:10,block_time:now,abs_slot:now-1655683200,block_no:500,hash:'33'.repeat(32)};
const ordinary=cst.serializeAddress({pubKeyHash:admin.hash,stakeCredentialHash:stake.hash},0);
const memberAddr=cst.serializeAddress({pubKeyHash:member.hash,stakeCredentialHash:'aa'.repeat(28)},0);
const dummy='ab'.repeat(32),offerId='ef'.repeat(16),seed='bb'.repeat(32);
const token={policy_id:registryPolicy,asset_name:dummy,quantity:'1'};
const prior={...row(registryAddress,2500000),reference_script:null,asset_list:[token],inline_datum:{bytes:serializeData(registryDatum({
 admin:admin.hash,payment:admin.hash,stake:stake.hash,pool:'23'.repeat(28),metadataHash:dummy,active:false,revision:2,rulesVersion:1,offers:[]}))}};
live=[row(ordinary,4700000,seed),row(ordinary,8722649,'cc'.repeat(32),1),row(ordinary,1384039,seed,2),row(memberAddr,13750000,'dd'.repeat(32),1)];
transactions=new Map();
protocol.cost_models=Object.fromEntries([1,2,3].map(n=>['PlutusV'+n,mesh['DEFAULT_V'+n+'_COST_MODEL_LIST']]));
let scans=0,paramsReads=0;
const provider=async(url,init)=>{
  assert.match(url,/^https:\/\/preprod\.koios\.rest\/api\/v1\//);
  const path=new URL(url).pathname.split('/').at(-1);
  const input=init?.body?JSON.parse(init.body):null;
  if(path==='genesis')return Response.json([{networkmagic:1,networkid:'Testnet'}]);
  if(path==='address_utxos'){scans++;return Response.json([prior]);}
  if(path==='tip')return Response.json([head]);
  if(path==='epoch_params'){paramsReads++;return Response.json([{...protocol,epoch_no:head.epoch_no}]);}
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
  if(path==='tx_info'){
    const rows=structuredClone(input._tx_hashes.map(h=>transactions.get(h)).filter(Boolean));
    if(!input._scripts||!input._bytecode)for(const tx of rows)for(const r of tx.reference_inputs)r.inline_datum.bytes=null;
    return Response.json(rows);
  }
  if(path==='account_info')return Response.json(input._stake_addresses.map(stake_address=>({stake_address,status:'registered',delegated_pool:pool})));
  throw Error(path);
};
const wallet={networkId:0,changeAddress:cstAddress(ordinary),utxos:live.slice(0,3).map(encode)};
import {quoteRegistry,registryRef,registryMenu,assembleRegistry,readRegistry} from '../public/merchant.registry.mjs';
process.env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',DYAD_AUTOPAY_RELEASE_MODE:'monthly',
 DYAD_AUTOPAY_ENABLED:'1',DYAD_AUTOPAY_CATALOG_NAMESPACE:'1'.repeat(32)};
globalThis.fetch=async(url,init)=>{
 if(String(url).startsWith('https://preprod.koios.rest/'))return provider(String(url),init);
 const u=new URL(url);
 u.searchParams.append('__dyad_path',u.pathname);
 return gateway.fetch(new Request(u,{...init,headers:{...init.headers,origin:'https://merchant.example'}}));
};
const witness=(q,...keys)=>cbor.encode(new Map([[0,keys.map(k=>k.witness(q.txHash))]])).toString('hex');
const menu=await registryMenu('Lab',[{offerId,name:'Club',minimumLovelace:'10000000'}]);
const options=await fetch(canonicalPreprod+'/api/protocol/v1/registry/quote',{method:'OPTIONS'});
assert.equal(options.status,204);
assert.match(options.headers.get('access-control-allow-methods'),/POST/);
const reg=await quoteRegistry(wallet,{action:'register',...menu});
await assert.rejects(assembleRegistry(reg,witness(reg,admin)),/witness-incomplete/);
async function commit(q,...keys){
 const {signedCbor}=await assembleRegistry(q,witness(q,...keys));
 const tx=Serialization.Transaction.fromCbor(signedCbor);
 assert.equal(tx.witnessSet().vkeys().size(),keys.length);
 console.log(q.action,q.feeLovelace,q.depositLovelace??q.principalLovelace);
 return tx;
}
function apply(q,tx){
 // Carry forward only unspent ordinary change and the independent collateral.
 const body=tx.body(),change=body.outputs()[1];
 assert.equal(change.address().toBech32(),ordinary);
 assert(change.amount().coin()>=BigInt(160+change.toCbor().length/2)*4310n);
 assert.equal(body.collateral().values()[0].transactionId(),'cc'.repeat(32));
 live=live.filter(u=>!body.inputs().values().some(i=>i.transactionId()===u.tx_hash&&Number(i.index())===u.tx_index));
 live.push(row(ordinary,change.amount().coin(),q.txHash,1));
 wallet.utxos=live.filter(u=>u.address===ordinary).map(encode);
 console.log('change',String(change.amount().coin()),'risk',q.collateralAtRiskLovelace);
 prior.tx_hash=q.txHash;
 prior.asset_list[0].asset_name=seed;
 prior.inline_datum.bytes=tx.body().outputs()[0].toCore().datum.cbor;
 prior.value=q.depositLovelace;
 return registryRef({registryId:q.registryId,txHash:q.txHash,outputIndex:0,depositLovelace:q.depositLovelace,state:q.state});
}
const initial=apply(reg,await commit(reg,admin,stake));
assert.equal(scans,0);
assert.equal(paramsReads,1);
import {assertRegistryPreview} from '../public/registry-guard.mjs';
const guard=(q,i=q.request.intent)=>assertRegistryPreview(q,q.request.wallet,i);
assert.throws(()=>guard({...reg,minLovelace:'1'}),/registry-preview/);
assert.throws(()=>guard({...reg,action:'other'},{...reg.request.intent,action:'other'}),/registry-preview/);
function mutateRegister(rewrite){
 const original=Serialization.Transaction.fromCbor(reg.unsignedCbor).body().outputs()[0];
 const unsignedCbor=reg.unsignedCbor.replace(original.toCbor(),rewrite(original.toCbor()));
 assert.notEqual(unsignedCbor,reg.unsignedCbor);
 const tx=Serialization.Transaction.fromCbor(unsignedCbor);
 const amount=String(tx.body().outputs()[0].amount().coin());
 return {...reg,txHash:tx.getId(),unsignedCbor,principalLovelace:amount,depositLovelace:amount};
}
const oversized=mutateRegister(raw=>raw.replace(cbor.encode(Number(reg.depositLovelace)).toString('hex'),cbor.encode(30000000).toString('hex')));
assert.throws(()=>guard(oversized),/registry-preview/);
const malformed=mutateRegister(raw=>raw.replace('d8799f581c','d87a9f581c'));
assert.throws(()=>guard(malformed),/registry-preview/);
assert.equal((await readRegistry(canonicalPreprod,reg.registryId)).entry.metadata.name,'Lab');
const extra=row(ordinary,50000000,'99'.repeat(32));live.push(extra);
const large=await registryMenu('Lab',Array.from({length:24},(_,i)=>({name:'Pass '+i,
  offerId:i.toString(16).padStart(32,'0'),minimumLovelace:'2000000'})));
assert.equal((await quoteRegistry({...wallet,utxos:[...wallet.utxos,encode(extra)]},{action:'update',...initial,...large})).state.offers.length,24);
await assert.rejects(quoteRegistry(wallet,{action:'update',...initial,...large,manifestHash:dummy}),/metadata/);
live.pop();
const edited=await registryMenu('Lab',[{offerId,name:'Club',minimumLovelace:'12000000'}]);
const edit=await quoteRegistry(wallet,{action:'update',...initial,...edited});
const current=apply(edit,await commit(edit,admin));
// Same payment key but another merchant stake. This cannot fund the join.
live.push(row(cst.serializeAddress({pubKeyHash:member.hash,stakeCredentialHash:'cd'.repeat(28)},0),90000000,'11'.repeat(32)));
const customer={networkId:0,changeAddress:cstAddress(memberAddr),utxos:live.map(encode)};
const intent={action:'join',...current,offerId,minimumLovelace:'12000000',principalLovelace:'12345678'};
await assert.rejects(quoteRegistry(customer,{...intent,...initial}),/stale-registry/);
await assert.rejects(quoteRegistry(customer,{...intent,principalLovelace:'11999999'}),/invalid-amount/);
const join=await quoteRegistry(customer,intent),tx=await commit(join,member);
assert.throws(()=>guard(join,{...intent,state:{...intent.state,admin:member.hash}}),/registry-preview/);
assert.equal(tx.body().inputs().size(),1);
assert.equal(tx.body().inputs().values()[0].transactionId(),'dd'.repeat(32));
const out=row(join.hybridAddress,join.principalLovelace,join.txHash);
live.push(out);
const payment_addr=bech32=>({bech32});
transactions.set(join.txHash,{tx_hash:join.txHash,epoch_no:10,block_height:499,tx_timestamp:now,block_hash:head.hash,
 inputs:[{payment_addr:payment_addr(memberAddr)}],outputs:[{...out,payment_addr:payment_addr(out.address)}],
 reference_inputs:[{...structuredClone(prior),payment_addr:payment_addr(registryAddress)}],
 metadata:{674:{msg:tx.toCore().auxiliaryData.blob.get(674n).get('msg')}}});
// Collateral cannot pay the fee, even if it would cover the shortfall.
await assert.rejects(quoteRegistry({...wallet,utxos:live.filter(u=>u.address===ordinary&&u.tx_hash==='cc'.repeat(32)).map(encode)},
 {action:'deactivate',...current}),/no-funds/);
const off=await quoteRegistry(wallet,{action:'deactivate',...current});
assert.equal(off.poolId,null);
const inactive=apply(off,await commit(off,admin));
await assert.rejects(assembleRegistry(join,witness(join,member)),/stale-registry/);
await assert.rejects(quoteRegistry(customer,{...intent,...inactive}),/offer-unavailable/);
const exit=await quoteRegistry({...customer,utxos:[]},{action:'exit',registryId:current.registryId,...join.position});
const returned=await commit(exit,member);
assert.equal(returned.body().inputs().values()[0].transactionId(),join.txHash);
assert.equal(returned.body().outputs()[0].amount().coin()+BigInt(exit.feeLovelace),12345678n);
import {evergreenChain} from '../.work/off-chain/evergreen-chain.mjs';
const evidence=evergreenChain(provider);
const historical=await evidence.publicPosition(join.txHash,0);
assert.equal(historical.registry.registryId,current.registryId);
assert.equal(historical.registry.revision,1);
assert.equal(historical.registry.txHash,edit.txHash);
const proof=await evidence.membershipEvidence({payment:member.hash,stake:'aa'.repeat(28)},[join.position]);
assert.equal(proof.positions[0].registry.registryId,current.registryId);
assert.equal(proof.positions[0].status,'pending');
transactions.get(join.txHash).reference_inputs[0].tx_hash=dummy;
assert.equal(await evidence.publicPosition(join.txHash,0),null);
console.log('Registry historical reference checks passed');

// Separate synthetic enrollment, signed only with this run's ephemeral keys.
import scripts from '../.work/off-chain/scripts/reward-blueprint.mjs';
import {readRewards,rewardIntent,rewardReceipt} from '../public/merchant.registry.mjs';
{
 const {mConStr0:C,mConStr1:T}=mesh;
 const life=scripts.find(v=>v.title==='terminal.lifecycle.mint').hash;
 const terms=C([seed,offerId,1,'23'.repeat(28),3000000,admin.hash,admin.hash,300,'88'.repeat(28)]);
 const base=C(['aa'.repeat(28)]),input=C([dummy,0]);
 const route=mesh.applyParamsToScript(scripts.find(v=>v.title==='terminal.routing.publish').compiledCode,[C([terms,member.hash,base,input])]);
 const h=mesh.resolveScriptHash(route,'V3'),addr=x=>Cardano.Address.fromBytes(x).toBech32();
 const json=d=>typeof d==='string'?{bytes:d}:typeof d==='number'?{int:d}:{constructor:d.alternative,fields:d.fields.map(json)};
 const tagged=(id,n,d,hash,index)=>({...row(addr('70'+id),3000000,hash,index),
   asset_list:[{asset_name:n,policy_id:id,quantity:'1'}],inline_datum:{bytes:serializeData(d),value:json(d)}});
 const joinHash='56'.repeat(32),unit=registryPolicy+seed;
 const receipt=tagged(h,h,C([1,1,input,h,member.hash,member.hash,base,2000000]),joinHash,1);
 const principal={...row(addr('20'+member.hash+h),4000000,joinHash),epoch_no:9};
 const state=closed=>tagged(life,seed,C([terms,closed?T([]):C([])]),closed?'77'.repeat(32):seed,1);
 let current=state(false),amount='0';
 let included,disagree=false;
 const original=globalThis.fetch;
 globalThis.fetch=(url,init)=>{
   const path=new URL(url).pathname.split('/').at(-1);
   if(path==='tx_info')return Response.json([{tx_hash:included.getId(),block_height:555,valid_contract:disagree?!included.isValid():included.isValid()}]);
   if(path==='tx_cbor')return Response.json([{block_height:555,cbor:included.toCbor()}]);
   if(path==='utxo_info')return Response.json([principal,receipt]);
   if(path==='asset_utxos')return Response.json([current,receipt]);
   if(path==='account_info')return Response.json([{stake_address:addr('f0'+h),status:'registered',delegated_pool:pool,rewards_available:amount}]);
   if(path==='account_history')return Response.json([{stake_address:addr('f0'+h),history:[{epoch_no:10,active_stake:'4000000',pool_id:pool}]}]);
   return original(url,init);
 };
 const funds=(address,k)=>[row(address,4000000,k.repeat(32),0),row(address,2354505,k.repeat(32),1)];
 live=[...funds(ordinary,'21'),...funds(memberAddr,'32')];
 const walletFor=address=>({networkId:0,changeAddress:cstAddress(address),utxos:live.filter(u=>u.address===address).map(encode)});
 const seller=walletFor(ordinary),buyer=walletFor(memberAddr);
 const inspect=()=>readRewards(unit,joinHash);
 const preview=async(w,action)=>quoteRegistry(w,rewardIntent('reward-'+action,await inspect()));
 assert.equal((await inspect()).stakeStatus,'pending');
 await assert.rejects(preview(seller,'withdraw'),/no-rewards/);
 principal.epoch_no=8;
 assert.equal((await inspect()).stakeStatus,'active');
 amount='100000';
 await assert.rejects(preview(seller,'withdraw'),/accumulate-rewards/);
 amount='100000000';
 const normal=await preview(seller,'withdraw');
 assert.equal(normal.protocolLovelace,'3000000');
 included=await commit(normal,admin);
 assert.equal((await rewardReceipt(normal)).status,'included');
 included=Serialization.Transaction.fromCbor(included.toCbor().replace(/f5f6$/,'f4f6'));
 assert.equal((await rewardReceipt(normal)).status,'failed');
 assert.equal((await fetch(canonicalPreprod+'/api/protocol/v1/subscriptions/receipts/'+normal.txHash+'/'+normal.expiresAtSlot,{method:'GET'})).status,503);
 disagree=true;
 await assert.rejects(rewardReceipt(normal),/registry-unavailable/);
 disagree=false;
 await assert.rejects(preview(buyer,'close'),/wrong-owner/);
 await commit(await preview(seller,'close'),admin);
 current=state(true);
 await assert.rejects(assembleRegistry(normal,witness(normal,admin)),/stale-lifecycle/);
 const final=await preview(buyer,'withdraw');
 assert.equal(final.payoutLovelace,amount);
 await commit(final,member);
 amount=null;
 assert.equal((await inspect()).availableLovelace,null);
 await assert.rejects(preview(seller,'exit'),/wrong-or-spent-position/);
 const result=await commit(await preview(buyer,'exit'),member);
 assert.equal(result.body().inputs().values()[0].transactionId(),joinHash);
 assert.equal(result.body().fee()+result.body().outputs()[0].amount().coin(),4000000n);
 current.asset_list[0].quantity='2';
 await assert.rejects(inspect(),/reward-unknown/);
}
