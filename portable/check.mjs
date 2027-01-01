import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {registryFetch,observeSelected,evergreenChain,publicPosition,aggregateEvidence} from './stp.mjs';
import {readRegistry,readRewards,quoteRegistry,registryMenu} from './scripts/merchant.registry.mjs';
const origin='https://local.invalid';
const upstream=globalThis.fetch;
let fixture;
const online=process.argv.includes('--live');
globalThis.fetch=(url,init)=>new URL(url).origin===origin
  ?registryFetch(new Request(url,init))
  :online?upstream(url,init):fixture(String(url),init);

if(online){
const registryId = '9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a99931f810d565424b15d1b2735809589525ba59b973458a97ac750392386e229c5d3'
const joinHash = '7b4a89f8f3704f8803bec365e1e45bea6258a27f593fc2895a229268a46cfc25'
const e = await readRewards(registryId, joinHash, origin)
const enrollmentRef={txHash:joinHash,outputIndex:0};
const observed=await observeSelected({network:'preprod',address:'00'+e.member+e.baseStake,poolId:e.poolId,
  merchantId:registryId,outpoints:[enrollmentRef,enrollmentRef]});
assert.equal(observed.ownershipVerified,false);
assert.equal(observed.positions.length,1);
const [reward]=observed.positions;
assert.equal(reward.status,e.stakeStatus);
assert.equal(reward.terminal,e.terminal);
assert.equal(reward.merchantId,registryId);
assert.equal(reward.offerId,e.offerId);
assert.equal(reward.principalLovelace,e.position.principalLovelace);
assert.equal(reward.snapshotEpoch,e.snapshotEpoch);
const txHash='d21740ef43425db056df2129a2177e83fab240324a7f674077c50fbf7298cc4a';
const tx=(await evergreenChain().txInfo([txHash],true)).get(txHash);
const {Cardano}=createRequire(import.meta.url)('@cardano-sdk/core');
const address=Cardano.Address.fromBech32(tx.inputs[0].payment_addr.bech32).toBytes();
const ref={txHash,outputIndex:0};
const history=await observeSelected({network:'preprod',address,poolId:e.poolId,
  merchantId:registryId.slice(0,56)+tx.metadata['674'].msg[3],outpoints:[ref,ref]});
assert.equal(history.ownershipVerified,false);
assert.equal(history.positions.length,1);
assert.equal(history.positions[0].status,'exited');
assert.equal(history.positions[0].principalLovelace,'12345678');
assert.equal(history.totals.level2Lovelace,'0');
const {entry}=await readRegistry(origin,registryId);
const pos=await publicPosition('c211bab8e08eacee8e06feb4c054307299e2e807dfa66b8151f2c06c288b7a6c',0);
assert.equal(pos?.lovelace,'10000000');
assert.equal(pos.live,true);
assert.equal(e.position.principalLovelace,'4000000');
console.log({history:history.positions[0].status,revision:entry.state.revision,legacyLive:pos.live,stakeStatus:e.stakeStatus,
  epoch:e.epoch,terminal:e.terminal,available:e.availableLovelace,receipt:e.receipt.unit});
}else{
const {cases,positions,request,epoch}=JSON.parse(readFileSync(new URL('./vectors.json',import.meta.url)));
for(const {name,refs,expected} of cases)
  assert.deepEqual(aggregateEvidence(request,epoch,refs.map(key=>positions[key])),expected,name);
const require=createRequire(import.meta.url);
const mesh=require('@meshsdk/core'),{cst}=mesh,{Cardano,Serialization}=require('@cardano-sdk/core'),cbor=require('cbor');
const admin={hash:'12'.repeat(28)},stake={hash:'34'.repeat(28)};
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
let head;
const now=Math.floor(Date.now()/1000);
head={epoch_no:10,block_time:now,abs_slot:now-1655683200,block_no:500,hash:'33'.repeat(32)};
const ordinary=cst.serializeAddress({pubKeyHash:admin.hash,stakeCredentialHash:stake.hash},0);
const live=[row(ordinary,4700000),row(ordinary,8722649,'cc'.repeat(32),1)];
protocol.cost_models=Object.fromEntries([1,2,3].map(n=>['PlutusV'+n,mesh['DEFAULT_V'+n+'_COST_MODEL_LIST']]));
fixture=async(url,init)=>{
  assert.ok(url.startsWith(process.env.STP_KOIOS_BASE||'https://preprod.koios.rest/api/v1/'));
  const path=new URL(url).pathname.split('/').at(-1);
  const input=init?.body?JSON.parse(init.body):null;
  if(path==='genesis')return Response.json([{networkmagic:1,networkid:'Testnet'}]);
  if(path==='tip')return Response.json([head]);
  if(path==='epoch_params'){return Response.json([{...protocol,epoch_no:head.epoch_no}]);}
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
  if(path==='account_info')return Response.json(input._stake_addresses.map(stake_address=>({stake_address,status:'registered',delegated_pool:pool})));
  throw Error(path);
};
const wallet={networkId:0,changeAddress:cstAddress(ordinary),utxos:live.map(encode)};
const menu=await registryMenu('Lab',[{offerId:'ef'.repeat(16),name:'Club',minimumLovelace:'10000000'}]);
const q=await quoteRegistry(wallet,{action:'register',...menu},origin);
assert.equal(Serialization.Transaction.fromCbor(q.unsignedCbor).getId(),q.txHash);
console.log(cases.length,'evidence vectors and unsigned Registry SDK quote OK');

// Script stake, synthetic keys and ledger rows only. Exercise the same reader as v1.
const {registryDatum,registryPolicy,registryAddress}=await import('./scripts/merchant-registry.mjs');
const {default:scripts}=await import('./scripts/reward-blueprint.mjs');
const {mConStr0:C,mConStr1:T,serializeData}=mesh;
const member='56'.repeat(28),baseStake='78'.repeat(28),address='00'+member+baseStake;
const seed='ab'.repeat(32),name='bc'.repeat(32),offerId='ef'.repeat(16),join='de'.repeat(32);
const life=scripts.find(v=>v.title==='terminal.lifecycle.mint').hash;
const terms=C([name,offerId,1,'23'.repeat(28),3000000,admin.hash,admin.hash,300,'88'.repeat(28)]);
const base=C([baseStake]),input=C([seed,0]);
const route=mesh.applyParamsToScript(scripts.find(v=>v.title==='terminal.routing.publish').compiledCode,[C([terms,member,base,input])]);
const h=mesh.resolveScriptHash(route,'V3'),addr=x=>Cardano.Address.fromBytes(x).toBech32();
const json=d=>typeof d==='string'?{bytes:d}:typeof d==='number'?{int:d}:{constructor:d.alternative,fields:d.fields.map(json)};
const at=u=>({...u,payment_addr:{bech32:u.address}});
const tag=(id,n,d,hash)=>at({...row(addr('70'+id),3000000,hash,1),
  asset_list:[{asset_name:n,policy_id:id,quantity:'1'}],inline_datum:{bytes:serializeData(d),value:json(d)}});
const receipt=tag(h,h,C([1,1,input,h,member,member,base,2000000]),join);
const pos=at({...row(addr('20'+member+h),4000000,join),epoch_no:9});
const state=closed=>tag(life,name,C([terms,closed?T([]):C([])]),closed?'77'.repeat(32):name);
const shop=at({...row(registryAddress,2500000,name),asset_list:[{policy_id:registryPolicy,asset_name:name,quantity:'1'}],
  inline_datum:{bytes:serializeData(registryDatum({admin:admin.hash,payment:admin.hash,stake:stake.hash,pool:'23'.repeat(28),
    rulesVersion:1,metadataHash:seed,active:true,revision:0,offers:[{offerId,minimumLovelace:'3000000',enabled:true}]}))}});
const fund=at(row(addr(address),10000000,seed));
const tx={tx_hash:join,epoch_no:9,block_height:490,tx_timestamp:now-100,block_hash:seed,inputs:[fund],
  outputs:[pos,receipt],assets_minted:receipt.asset_list,reference_inputs:[shop,state(false)]};
const account=addr('f0'+h);
const data={tip:[head],tx_info:[tx],utxo_info:[pos,receipt],asset_utxos:[state(false),receipt],
  account_info:[{stake_address:account,status:'registered',delegated_pool:pool,rewards_available:'0'}],
  'epoch_info?_epoch_no=10':[{epoch_no:10,start_time:now-50,end_time:now-1}],
  'blocks?epoch_no=eq.11&order=block_height.asc&limit=1':[{epoch_no:11,block_height:498,hash:seed}],
  account_history:[{stake_address:account,history:[{epoch_no:11,active_stake:'4000000',pool_id:pool}]}]};
fixture=async (url,init)=>Response.json(url.endsWith('utxo_info')&&!JSON.parse(init.body)._extended?[pos]:data[url.split('/').at(-1)]);
const ref={txHash:join,outputIndex:0};
const observe=(a=address)=>observeSelected({network:'preprod',address:a,poolId:pool,merchantId:registryPolicy+name,outpoints:[ref,ref]});
assert.equal((await observe()).positions[0].status,'pending');
assert.equal((await observe('00'+stake.hash+baseStake)).totals,null);
assert.equal((await observe('00'+member+stake.hash)).totals,null);
fund.tx_index=1;
assert.equal((await observe()).totals,null);
fund.tx_index=0;
data.asset_utxos[1]={...receipt,inline_datum:{...receipt.inline_datum,bytes:'00'}};
assert.equal((await observe()).totals,null);
data.asset_utxos[1]=receipt;
head.epoch_no=11;
tx.tx_timestamp=now-30;
assert.equal((await observe()).totals,null);
tx.tx_timestamp=now-100;
data.account_history[0].history[0].active_stake='3999999';
assert.equal((await observe()).totals,null);
data.account_history[0].history[0].active_stake='4000000';
assert.equal((await observe()).totals.level2Lovelace,'4000000');
data.asset_utxos[0]=state(true);
const {createProtocolApi}=await import('./scripts/protocol-api.mjs');
const get=createProtocolApi({chain:evergreenChain()});
const readPosition=()=>get(new Request(origin+'/api/protocol/v1/positions/'+join+'/0'));
const provider=fixture;
let extraReads=0;
fixture=async(url,init)=>{
  if(/\/(utxo_info|asset_utxos)$/.test(url)){extraReads++;return new Response(null,{status:503})}
  return provider(url,init);
};
for(const refs of [[],[shop,shop],[shop,{...state(false),reference_script:{}}]]){
  tx.reference_inputs=refs;
  const absent=await readPosition();
  assert.equal(absent.status,404);
  assert.equal((await absent.json()).code,'position-not-found');
}
assert.equal(extraReads,0);
tx.reference_inputs=[shop,state(false)];
const unavailable=await readPosition();
assert.equal(unavailable.status,503);
assert.equal((await unavailable.json()).code,'read-unavailable');
fixture=provider;
const {position}=await (await readPosition()).json();
assert.equal(position.ownershipVerified,false);
assert.equal(position.terminal,true);
assert.equal(position.rewardStatus,'snapshot-verified');
assert.equal(position.merchantId,registryPolicy+name);
const closed=await observe();
assert.equal(closed.totals.level1Lovelace,'4000000');
assert.equal(closed.totals.level2Lovelace,'0');
pos.is_spent=true;
assert.equal((await observe()).positions[0].status,'exited');
assert.equal((await observe()).totals.level1Lovelace,'0');
console.log('Enrollment evidence OK');
}
