// Stateless. Both phases reconstruct the same transaction from fresh ledger data.
import {Cardano,Serialization} from '@cardano-sdk/core';
import {TxBuilder,collateral,collateralReturn,referenceInput,validity,message,output,minCoin,cst} from '@meshsdk/core';
import {enrollment,balances,buildReward} from './reward-tx.mjs';
import blueprint from './registry-blueprint.mjs';
import {merchantRegistry,registryPolicy,registryAddress,koiosRegistrySnapshot,registryDirectory,metadataHash,presentation} from './merchant-registry.mjs';
import {assembleWalletWitness,decodeWallet,verifiedJoinInputs,createKoiosPreprodReads,record,parseProtocol} from '../worker-beta/unsigned-preprod.ts';
import {buildEvergreenExit} from '../worker-beta/evergreen-preprod.ts';
import {evergreenChain} from './evergreen-chain.mjs';
import {assignedRegistry,binding,marker} from './registry-position.mjs';
import {walletIdentity,hash32} from './evergreen-policy.mjs';
import {merchantReject,jsonBody,registryAction,protocolPrecheck,registryResponse,receiptResponse,lookupReceipt} from './protocol-api.mjs';

function check(ok,code='invalid-request'){
 if(!ok)throw Object.assign(Error(code),{reason:code});
}
let epochCache;
function parameters(epoch){
 if(epochCache?.epoch===epoch)return epochCache.result;
 const result=loadParameters(epoch).catch(error=>{
   if(epochCache?.result===result)epochCache=undefined;
   throw error;
 });
 epochCache={epoch,result};
 return result;
}
async function loadParameters(epoch){
 const response=await fetch('https://preprod.koios.rest/api/v1/epoch_params?_epoch_no='+epoch,
   {signal:AbortSignal.timeout(8000),redirect:'error',cache:'no-store'});
 if(!response.ok)throw Error('provider');
 const rows=await response.json(),params=parseProtocol(rows,epoch);
 const costModels=['PlutusV1','PlutusV2','PlutusV3'].map(k=>rows[0].cost_models[k]);
 if(!costModels.every(m=>Array.isArray(m)&&m.length>=100&&m.length<=400&&m.every(Number.isSafeInteger)))throw Error('cost models');
 return {params,costModels};
}
export async function buildRegistry({intent:i,wallet,network,expiresAtSlot},chain=evergreenChain()){
 const action=i?.action,register=action==='register',join=action==='join',exit=action==='exit';
 const member=walletIdentity(wallet?.changeAddress);
 check(network==='preprod'&&member&&['register','update','deactivate','join','exit','reward-close','reward-withdraw','reward-exit'].includes(action));
 if(!register)check(typeof i.registryId==='string'&&i.registryId.startsWith(registryPolicy)&&/^[a-f0-9]{120}$/.test(i.registryId));
 const payer=await decodeWallet(wallet,!exit&&action!=='reward-exit');
 const head=await chain.stakeTip(),expires=expiresAtSlot??head.slot+180;
 check(Number.isSafeInteger(expires)&&expires>head.slot+5&&expires<=head.slot+180,'expired');
 if(action.startsWith('reward-'))return buildReward(i,chain,head,payer,expires,parameters);
 const reads=createKoiosPreprodReads();
 if(exit){
  check(typeof i.txHash==='string'&&hash32.test(i.txHash)&&Number.isSafeInteger(i.outputIndex));
  const tx=(await chain.txInfo([i.txHash],true)).get(i.txHash);
  const p=assignedRegistry(tx,i.outputIndex,member);
  check(p&&p.registry.registryId===i.registryId,'invalid-position');
  const q=await buildEvergreenExit({...reads,tip:async()=>({...head,slot:expires-120})},wallet,p.owner.stake,i);
  check(q.principalLovelace===p.lovelace,'invalid-position');
  return {...q,registry:p.registry,offerId:p.tier,position:{txHash:i.txHash,outputIndex:i.outputIndex}};
 }
 let entry,prior;
 if(!register){
   const snap=await koiosRegistrySnapshot(registryAddress);
   const {entries}=await registryDirectory(()=>snap);
   entry=entries.find(e=>e.registryId===i.registryId);
   check(entry&&Object.entries(binding(entry)).every(([k,v])=>i[k]===v),'stale-registry');
   prior=snap.utxos.find(u=>u.input.txHash===entry.txHash&&u.input.outputIndex===entry.outputIndex);
   if(!join)check(i.depositLovelace===entry.depositLovelace,'stale-registry');
 }
 const funds=await verifiedJoinInputs(reads,{...payer,utxos:payer.utxos.filter(u=>u.address===payer.address)},'');
 const {params,costModels}=await parameters(head.epoch);
 const builder=new TxBuilder({network:'preprod',params,costModels});
 const pool=action==='deactivate'?null:await chain.delegatedPool(join?entry.state.stake:member.stake);
 check(action==='deactivate'||pool,'not-delegated');
 const poolHash=pool&&Cardano.PoolId.toKeyHash(Cardano.PoolId(pool));
 let built,extra,amount;
 const ttl=validity({invalidHereafter:expires});
 if(join){
  const s=entry.state,o=s.offers.find(o=>o.enabled&&o.offerId===i.offerId);
  amount=i.principalLovelace;
  check(s.active&&o&&o.minimumLovelace===i.minimumLovelace&&poolHash===s.pool,'offer-unavailable');
  check(member.payment!==s.admin&&member.payment!==s.payment&&member.stake!==s.stake,'same-role');
  check(typeof amount==='string'&&/^[1-9][0-9]{0,12}$/.test(amount)&&BigInt(amount)>=BigInt(o.minimumLovelace)&&BigInt(amount)<=1000000000000n,'invalid-amount');
  const hybridAddress=cst.serializeAddress({pubKeyHash:member.payment,stakeCredentialHash:s.stake},0);
  built=await builder.build([ttl,referenceInput({utxo:prior}),message({text:marker(entry,o,amount)}),
    output({address:hybridAddress,value:{lovelace:BigInt(amount)}})],{payer:{changeAddress:payer.address,utxos:funds}});
  extra={registry:binding(entry),offerId:o.offerId,minimumLovelace:o.minimumLovelace,hybridAddress,poolId:pool,
    position:{txHash:built.txHash,outputIndex:0}};
 }else{
  const api=merchantRegistry(blueprint,{fetchAddressUTxOs:async()=>[prior]});
  check(api?.policyId===registryPolicy&&api.address===registryAddress,'registry-unavailable');
  check(!register||member.payment!==member.stake,'distinct-keys-required');
  check(register||entry.state.admin===member.payment&&entry.state.stake===member.stake,'wrong-owner');
  const seed=register&&funds.filter(u=>u.input.outputIndex===0).sort((a,b)=>Number(BigInt(b.output.amount[0].quantity)-BigInt(a.output.amount[0].quantity)))[0];
  check(!register||seed,'seed-required');
  const reserve=funds.filter(u=>u!==seed&&BigInt(u.output.amount[0].quantity)>=5000000n)
    .sort((a,b)=>Number(BigInt(a.output.amount[0].quantity)-BigInt(b.output.amount[0].quantity)))[0];
  check(reserve,'collateral-required');
  const patch=action==='deactivate'?{active:false}:{active:true,pool:poolHash,offers:i.offers,
    metadataHash:i.manifestHash,uriHex:i.uriHex};
  if(action!=='deactivate'){
    check(Array.isArray(i.offers)&&i.offers.length>0&&i.offers.length<=24,'invalid-rules');
    check(typeof i.manifest==='string'&&metadataHash(Buffer.from(i.manifest))===patch.metadataHash&&typeof patch.uriHex==='string','metadata');
    const labels=await presentation(patch,()=>Buffer.from(i.manifest));
    check(labels.status==='verified'&&labels.offers.length===i.offers?.length,'metadata');
  }
  const state=register?{admin:member.payment,payment:member.payment,stake:member.stake,rulesVersion:1,revision:0,...patch}:null;
  const planFor=deposit=>register?api.register(seed,state,deposit):api.update(i.registryId.slice(56),i.revision,patch,deposit);
  let plan;
  const previous=register?0n:BigInt(entry.depositLovelace);
  try{plan=await planFor(previous||2000000n)}catch{check(false,'invalid-rules')}
  const minimum=minCoin(plan.actions.at(-1),params);
  const deposit=previous>minimum?previous:minimum;
  plan=await planFor(deposit);
  const actions=[ttl,...plan.actions,collateral({utxo:reserve}),collateralReturn({address:payer.address})];
  const options={payer:{changeAddress:payer.address,utxos:funds.filter(u=>u!==seed&&u!==reserve)},topUpCollateral:false};
  try{built=await builder.build(actions,options)}
  catch(error){
    // Mesh initially reserves the full Plutus budget. Let it evaluate with
    // the fee floor, then rebalance against its enforced minimum fee.
    if(error.code!=='INSUFFICIENT_FUNDS')throw error;
    let fee=BigInt(params.minFeeB);
    for(let round=0;round<4;round++){
      try{built=await builder.build(actions,{...options,fee});break}
      catch(e){
        if(e.code!=='FEE_TOO_LOW'||round===3)throw e;
        fee=e.details.minFee;
      }
    }
  }
  const body=Serialization.Transaction.fromCbor(built.tx).body();
  amount=String(deposit);
  extra={registryId:plan.unit,state:plan.state,depositLovelace:amount,minLovelace:String(minimum),poolId:pool,
   collateralAtRiskLovelace:String(body.totalCollateral()),collateralInputLovelace:reserve.output.amount[0].quantity,
   collateralReturnLovelace:String(body.collateralReturn()?.amount().coin()),collateralReturnAddress:payer.address};
 }
 const main=Serialization.Transaction.fromCbor(built.tx).body().outputs()[0];
 check(main.address().toBech32()===(extra.hybridAddress??registryAddress)&&String(main.amount().coin())===amount,'unexpected-output');
 return {...record(action,built,amount,member.payment,extra.hybridAddress??registryAddress,expires),...extra};
}
// Fetch adapter for an independent HTTPS host. No server signing or catalog dependency.
export async function registryFetch(req){
 const path=new URL(req.url).pathname;
 if(path.startsWith('/api/protocol/v1/registry/merchants'))
   return registryResponse(req,()=>registryDirectory(koiosRegistrySnapshot),registryPolicy);
 const {response,receipt,action}=protocolPrecheck(req);
 if(response)return response;
 if(receipt)return receiptResponse(receipt);
 if(!registryAction.test(path))return merchantReject('invalid-registry-path',404);
 return registryTransaction(req,action);
}
export async function registryTransaction(req,phase){
 try{
  let data;
  try{data=await jsonBody(req,400000)}catch{return merchantReject('invalid-json')}
  if(phase==='reward-receipt'){
    const {network,txHash,expiresAtSlot}=data??{};
    check(network==='preprod'&&typeof txHash==='string'&&hash32.test(txHash)&&Number.isSafeInteger(expiresAtSlot)&&expiresAtSlot>0);
    const result=await lookupReceipt(txHash,expiresAtSlot,Date.now,async block=>{
      const [row,extra]=await evergreenChain().query('tx_cbor',{_tx_hashes:[txHash]});
      if(extra||!row?.cbor||row.block_height!==block)throw Error('missing receipt evidence');
      const tx=Serialization.Transaction.fromCbor(row.cbor);
      if(tx.getId()!==txHash||Number(tx.body().ttl())!==expiresAtSlot)throw Error('receipt mismatch');
      return tx.isValid();
    });
    return Response.json({...result,network,apiVersion:'1'},{headers:{'cache-control':'no-store','access-control-allow-origin':'*'}});
  }
  if(phase==='rewards'){
    check(data?.network==='preprod');
    const chain=evergreenChain();
    const {evidence}=await enrollment(data,chain,await chain.stakeTip());
    try{await balances(evidence,chain)}catch{evidence.availableLovelace=null}
    return Response.json({...evidence,apiVersion:'1'},{headers:{'cache-control':'no-store','access-control-allow-origin':'*'}});
  }
  check(data?.intent&&(phase==='assemble'?Number.isSafeInteger(data.expiresAtSlot)&&typeof data.txHash==='string'&&hash32.test(data.txHash)&&typeof data.witness==='string':data.expiresAtSlot===undefined));
  const {previewRecord,...q}=await buildRegistry(data);
  let result=q;
  if(phase==='assemble'){
    check(q.txHash===data.txHash&&q.expiresAtSlot===data.expiresAtSlot,'quote-changed');
    result=await assembleWalletWitness({...q,previewRecord},data.witness);
  }
  return Response.json({...result,apiVersion:'1'},{headers:{'cache-control':'no-store, private','access-control-allow-origin':'*','referrer-policy':'no-referrer','x-content-type-options':'nosniff'}});
 }catch(e){
  const reason=e.reason??(phase==='rewards'?'reward-unknown':null)??(e.code==='INSUFFICIENT_FUNDS'?'no-funds':/^(wallet-|witness-|no-funds|unverified-wallet|no-stake)/.test(e.code)?e.code:null);
  return merchantReject(reason||'registry-unavailable',!reason||reason==='registry-unavailable'||reason==='reward-unknown'?503:['quote-changed','expired','stale-registry','stale-lifecycle','reward-changed'].includes(reason)?409:400);
 }
}
