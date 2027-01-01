// Preprod enrollment v1 only. Ledger provider must return complete, current rows.
import {Cardano,Serialization} from '@cardano-sdk/core';
import {TxBuilder,cst,applyParamsToScript,resolveScriptHash,mConStr0 as C,mConStr1 as T,
 serializeData,spend,guard,withdrawal,referenceInput,output,validity,collateral,collateralReturn,minCoin} from '@meshsdk/core';
import {binding,registryReference} from './registry-position.mjs';
import scripts from './reward-blueprint.mjs';
import {registryPolicy} from './merchant-registry.mjs';
import {record,verifiedJoinInputs,createKoiosPreprodReads} from '../worker-beta/unsigned-preprod.ts';

const policy='18fe48d060e7b12bfc0dd7958ff944afd3dc4b00f9ce7e50ca69ea9f';
const hex32=/^[a-f0-9]{64}$/;
const decimal=x=>typeof x==='string'&&/^(0|[1-9][0-9]*)$/.test(x);
const addr=h=>cst.Address.fromBytes(h).toBech32();
const hash=s=>resolveScriptHash(s.code,s.version);
function check(ok,reason='reward-unknown'){
 if(!ok)throw Object.assign(Error(reason),{reason});
}
function script(role,args=[]){
 const v=scripts.find(x=>x.title==='terminal.'+role);
 check(v&& (role!=='routing.publish'||v.hash==='e9a53d881e26b1b229cd98ad25f62e5413ecf885cb1ad61182507b62'));
 return {version:'V3',code:applyParamsToScript(v.compiledCode,args)};
}
const ref=u=>({txHash:u.tx_hash,outputIndex:u.tx_index});
const coin=(address,lovelace)=>output({address,value:{lovelace}});
function tagged(rows,p,n){
 const matches=rows.filter(u=>u.asset_list.some(a=>a.policy_id===p&&a.asset_name===n));
 const [u]=matches;
 check(matches.length===1&&u.is_spent===false&&u.address===addr('70'+p)&&u.asset_list.length===1&&
   u.asset_list[0].quantity==='1'&&decimal(u.value)&&hex32.test(u.tx_hash)&&Number.isSafeInteger(u.tx_index)&&!u.reference_script);
 return u;
}
export async function enrollment({registryId,joinHash},chain,head){
 check(typeof registryId==='string'&&registryId.startsWith(registryPolicy)&&hex32.test(registryId.slice(56))&&
   typeof joinHash==='string'&&hex32.test(joinHash),'invalid-enrollment');
 const name=registryId.slice(56),life=script('lifecycle.mint');
 check(hash(life)===policy);
 const rows=await chain.query('utxo_info',{_utxo_refs:[joinHash+'#0',joinHash+'#1'],_extended:true});
 const at=i=>rows.find(x=>x.tx_hash===joinHash&&x.tx_index===i);
 const pos=at(0),original=at(1);
 check(pos&&original&&typeof pos.is_spent==='boolean'&&Number.isSafeInteger(pos.epoch_no)&&decimal(pos.value)&&
    !pos.asset_list.length&&!pos.datum_hash&&!pos.reference_script);
 const raw=Cardano.Address.fromBech32(pos.address).toBytes();
 check(/^20[a-f0-9]{112}$/.test(raw));
 const member=raw.slice(2,58),h=raw.slice(58),account=addr('f0'+h);
 const assets=await chain.query('asset_utxos',{_asset_list:[[policy,name],[h,h]],_extended:true});
 const state=tagged(assets,policy,name),receipt=tagged(assets,h,h);
 check(original.asset_list.length===1&&original.asset_list[0].policy_id===h&&original.asset_list[0].asset_name===h&&
   original.asset_list[0].quantity==='1'&&original.inline_datum.bytes===receipt.inline_datum.bytes);
 const {offer,minimum,admin,merchant,vault,terminal,datum,base,route,poolId}=decodeBinding(state,receipt,name,h,member,pos.value);
 const evidence={network:'preprod',registryId,joinHash,account,poolId,member,baseStake:base,admin:admin.bytes,
   merchant:merchant.bytes,vault:vault.bytes,bps:300,offerId:offer.bytes,minimumLovelace:String(minimum.int),
   lifecycle:{...ref(state),unit:policy+name,lovelace:state.value,datum:state.inline_datum.bytes},
   receipt:{...ref(receipt),unit:h+h,lovelace:receipt.value,datum:receipt.inline_datum.bytes},
   terminal,position:{...ref(pos),address:pos.address,spent:pos.is_spent,principalLovelace:pos.value},
   creationEpoch:pos.epoch_no,epoch:head.epoch,snapshotEpoch:null,snapshotPoolId:null,
   stakeStatus:pos.is_spent?'exited':'unknown',availableLovelace:null};
 return {evidence,life,route,datum,state};
}

// Same canonical datums and script hash for the original and current outputs.
function decodeBinding(state,receipt,name,h,member,value){
 const [terms,flag]=state.inline_datum.value.fields;
 const [,offer,version,pool,minimum,admin,merchant,bps,vault]=terms.fields;
 const terminal=flag.constructor===1;
 check(version.int===1&&bps.int===300&&Number.isSafeInteger(minimum.int)&&BigInt(value)>=BigInt(minimum.int));
 const data=C([name,offer.bytes,1,pool.bytes,minimum.int,admin.bytes,merchant.bytes,300,vault.bytes]);
 const datum=closed=>C([data,closed?T([]):C([])]);
 check(serializeData(datum(terminal))===state.inline_datum.bytes);
 const fields=receipt.inline_datum.value.fields,seed=fields[2].fields,base=fields[6].fields[0].bytes;
 const input=C([seed[0].bytes,seed[1].int]);
 check(serializeData(C([1,1,input,h,member,member,C([base]),2000000]))===receipt.inline_datum.bytes);
 const route=script('routing.publish',[C([data,member,C([base]),input])]);
 check(hash(route)===h);
 const poolId=Cardano.PoolId.fromKeyHash(pool.bytes);
 return {offer,minimum,admin,merchant,vault,terminal,datum,base,route,poolId,seed};
}

async function rewardAccount(e,chain){
 const args={_stake_addresses:[e.account]};
 const rows=await chain.query('account_info',args),[a]=rows;
 check(rows.length===1&&a.stake_address===e.account&&a.status==='registered'&&a.delegated_pool===e.poolId&&decimal(a.rewards_available));
 return a;
}
export async function balances(e,chain){
 const args={_stake_addresses:[e.account]};
 e.availableLovelace=(await rewardAccount(e,chain)).rewards_available;
 if(e.position.spent)return e;
 if(e.creationEpoch>=e.epoch-1)e.stakeStatus='pending';
 else {
   const history=await chain.query('account_history',{...args,_epoch_no:e.epoch});
   const matches=history.length===1&&history[0].stake_address===e.account&&history[0].history.filter(r=>r.epoch_no===e.epoch);
   if(matches?.length===1&&matches[0].pool_id===e.poolId&&decimal(matches[0].active_stake)&&
      BigInt(matches[0].active_stake)>=BigInt(e.position.principalLovelace)){
     e.stakeStatus='active';e.snapshotEpoch=e.epoch;e.snapshotPoolId=e.poolId;
   }
 }
 return e;
}

// An enrollment is a mint, never a legacy hybrid. Bind the original CIP-31
// references and funding input to the live receipt before looking at Set stake.
function enrollmentReference(tx,out,member){
 const [fund]=tx.inputs??[],refs=tx.reference_inputs;
 if(!fund||tx.inputs.length!==1||refs?.length!==2||tx.assets_minted?.length!==1||
    tx.valid_contract===false||out.tx_index!==0||out.tx_hash!==tx.tx_hash||
    out.inline_datum||out.datum_hash||out.reference_script||out.asset_list?.length!==0)return null;
 const shop=refs.find(r=>r?.asset_list?.some(a=>a.policy_id===registryPolicy));
 const life=refs.find(r=>r!==shop),proof=tx.outputs.find(o=>o.tx_index===1);
 if(!shop||!life||life.reference_script||!proof||proof.reference_script)return null;
 const name=shop.asset_list.find(a=>a.policy_id===registryPolicy).asset_name;
 const entry=registryReference(shop,registryPolicy+name),s=entry.state;
 const raw=Cardano.Address.fromBech32(out.payment_addr.bech32).toBytes();
 if(!/^20[a-f0-9]{112}$/.test(raw))return null;
 const payment=raw.slice(2,58),h=raw.slice(58);
 const token=a=>a.policy_id===h&&a.asset_name===h&&a.quantity==='1';
 if(!token(tx.assets_minted[0])||proof.tx_hash!==tx.tx_hash||proof.asset_list.length!==1||
    !token(proof.asset_list[0])||proof.payment_addr.bech32!==addr('70'+h)||
    life.payment_addr.bech32!==addr('70'+policy)||life.asset_list.length!==1||
    life.asset_list[0].policy_id+life.asset_list[0].asset_name!==policy+name||
    life.asset_list[0].quantity!=='1'||!s.active)return null;
 const t=decodeBinding(life,proof,name,h,payment,out.value);
 check(!t.terminal&&s.admin===t.admin.bytes&&s.payment===t.merchant.bytes&&
   Cardano.PoolId.fromKeyHash(s.pool)===t.poolId&&s.offers.some(o=>o.enabled&&o.offerId===t.offer.bytes&&o.minimumLovelace===String(t.minimum.int)));
 check((!member||member.payment===payment&&member.stake===t.base)&&
   !fund.asset_list.length&&!fund.datum_hash&&!fund.inline_datum&&!fund.reference_script&&
   fund.payment_addr.bech32===addr('00'+payment+t.base)&&fund.tx_hash===t.seed[0].bytes&&fund.tx_index===t.seed[1].int);
 return {entry,h,proof};
}

export async function rewardPosition(tx,out,chain,head,member){
 // Only failures in the local structural check are non-matches. Never swallow provider errors.
 let match;
 try{match=enrollmentReference(tx,out,member)}catch{return null}
 if(!match)return null;
 if(tx.block_height>head.height||tx.epoch_no>head.epoch)throw Error('chain changed');
 const {entry,h,proof}=match;
 const {evidence:e}=await enrollment({registryId:entry.registryId,joinHash:tx.tx_hash},chain,head);
 check(proof.inline_datum.bytes===e.receipt.datum&&e.position.address===out.payment_addr.bech32&&
   e.position.principalLovelace===out.value&&e.creationEpoch===tx.epoch_no);
 if(!e.position.spent){
   const account=await rewardAccount(e,chain);
   if(head.height-tx.block_height<2||e.creationEpoch>=head.epoch-1)e.stakeStatus='pending';
   else{
     const position={epoch:e.creationEpoch,createdAt:tx.tx_timestamp};
     const dist=await chain.snapshot({scriptAccount:e.account},[position],head,account.delegated_pool);
     if(dist.rewardWindow&&dist.activeEpoch===head.epoch&&dist.activePool===e.poolId&&
        position.confirmed!==false&&BigInt(dist.activeStake)>=BigInt(out.value)){
       e.stakeStatus='active';e.snapshotEpoch=head.epoch;e.snapshotPoolId=e.poolId;
     }
   }
 }
 return {txHash:tx.tx_hash,outputIndex:0,kind:'assigned',registry:binding(entry),offerId:e.offerId,
   minimumLovelace:e.minimumLovelace,stakeCredential:h,principalLovelace:out.value,creationEpoch:e.creationEpoch,
   confirmedBlock:tx.block_height,terminal:e.terminal,poolId:e.poolId,
   status:e.stakeStatus,snapshotEpoch:e.snapshotEpoch,snapshotPoolId:e.snapshotPoolId};
}

export async function buildReward(i,chain,head,payer,expires,parameters){
 const {evidence:e,state,datum,route,life}=await enrollment(i,chain,head);
 const {action}=i,exit=action==='reward-exit',close=action==='reward-close';
 const memberAddress=addr('00'+e.member+e.baseStake);
 const {params,costModels}=await parameters(head.epoch);
 const builder=new TxBuilder({network:'preprod',params,costModels});
 const actions=[validity({invalidHereafter:expires})],redeemer={data:C([])};
 const {position:p,lifecycle:l}=e;
 let reserve,feeInput,cut=0n,gross=0n;
 if(exit){
   check(!p.spent&&payer.address===memberAddress,'wrong-or-spent-position');
   actions.push(spend.pubKey({utxo:{txHash:p.txHash,outputIndex:0,address:p.address,value:{lovelace:BigInt(p.principalLovelace)}}}));
 }else{
   check(i.lifecycleRef===l.txHash+'#'+l.outputIndex&&i.terminal===e.terminal,'stale-lifecycle');
   check(close?!e.terminal:action==='reward-withdraw','invalid-action');
   check(e.terminal?payer.address===memberAddress:payer.paymentHash===e.admin,'wrong-owner');
   const utxo={...ref(state),address:state.address,value:{lovelace:BigInt(state.value),[l.unit]:1n},
      datum:{type:'inline',data:{type:'CBOR',content:l.datum}}};
   if(close){
     actions.push(spend.plutus({utxo,script:life,redeemer}),guard.pubKey({keyHash:e.admin}),
       output({address:state.address,value:utxo.value,datum:{type:'inline',data:datum(true)}}));
   }else{
     await balances(e,chain);
     check(i.availableLovelace===e.availableLovelace,'reward-changed');
     gross=BigInt(e.availableLovelace);
     check(gross>0n,'no-rewards');
     cut=e.terminal?0n:gross*300n/10000n;
     actions.push(referenceInput({utxo}),withdrawal.plutus({script:route,redeemer,amount:gross}));
     if(!e.terminal)actions.push(guard.pubKey({keyHash:e.admin}));
     const payouts=[coin(e.terminal?memberAddress:addr('60'+e.merchant),gross-cut)];
     if(cut)payouts.push(coin(addr('60'+e.vault),cut));
     check(payouts.every((x,j)=>(j?cut:gross-cut)>=minCoin(x,params)),'accumulate-rewards');
     actions.push(...payouts);
   }
   const funds=await verifiedJoinInputs(createKoiosPreprodReads(),{...payer,utxos:payer.utxos.filter(u=>u.address===payer.address)},'');
   const coins=funds.map(u=>({...u.input,address:payer.address,value:{lovelace:BigInt(u.output.amount[0].quantity)}}))
     .sort((a,b)=>Number(a.value.lovelace-b.value.lovelace));
   reserve=coins.find(u=>u.value.lovelace>=2000000n);
   feeInput=coins.filter(x=>x!==reserve).at(-1);
   check(reserve&&feeInput,'separate-collateral-required');
   actions.push(spend.pubKey({utxo:feeInput}),collateral({utxo:reserve}),collateralReturn({address:payer.address}));
 }
 let built,fee=BigInt(params.minFeeB);
 for(let round=0;round<5;round++){
   try{built=await builder.build(actions,{payer:{changeAddress:payer.address,utxos:[]},topUpCollateral:false,fee});break}
   catch(error){if(error.code!=='FEE_TOO_LOW'||round===4)throw error;fee=error.details.minFee;}
 }
 const body=Serialization.Transaction.fromCbor(built.tx).body(),back=body.outputs().at(-1);
 check(back.address().toBech32()===payer.address&&body.fee()<=1000000n&&
   back.amount().coin()+body.fee()===(exit?BigInt(p.principalLovelace):feeInput.value.lovelace),'unexpected-change');
 if(!exit)check(body.totalCollateral()<=1500000n&&body.collateralReturn()?.address().toBech32()===payer.address&&
   body.totalCollateral()+body.collateralReturn().amount().coin()===reserve.value.lovelace,'collateral-required');
 return {...record(action,built,p.principalLovelace,payer.paymentHash,p.address,expires),registryId:e.registryId,
   position:p,reward:e,poolId:e.poolId,protocolLovelace:String(cut),payoutLovelace:String(gross-cut),
   collateralAtRiskLovelace:String(body.totalCollateral()??0n)};
}
