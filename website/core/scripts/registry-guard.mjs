import {Cardano,Serialization} from '@cardano-sdk/core';
import {assertAutopayQuoteRisk,assertSubscriptionPreview} from './autopay-assemble-guard.mjs';
const policy='9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993';
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const ref=i=>i.transactionId()+'#'+i.index();
const point=i=>i.txHash+'#'+i.outputIndex;
const plain=o=>!o.amount().multiasset()?.size&&!o.datum()&&!o.scriptRef();
const check=ok=>{if(!ok)throw Error('registry-preview-mismatch')};
export function assertRegistryPreview(q,wallet,i){
 const tx=Serialization.Transaction.fromCbor(q.unsignedCbor),b=tx.body(),addr=wallet.changeAddress.toLowerCase();
 const admin=addr.slice(2,58),stake=addr.slice(58);
 const inputs=b.inputs().values(),[first,...change]=b.outputs();
 const join=i.action==='join',register=i.action==='register',exit=i.action==='exit';
 const reward=['reward-close','reward-exit','reward-withdraw'].includes(i.action);
 check((reward||['register','update','deactivate','join','exit'].includes(i.action))&&b.validityStartInterval()===undefined);
 check((register||i.registryId?.startsWith(policy))&&wallet.networkId===0&&/^00[a-f0-9]{112}$/.test(addr)&&tx.isValid()&&q.action===i.action&&
   tx.getId()===q.txHash&&String(b.fee())===q.feeLovelace&&b.fee()>0n&&b.fee()<=1000000n&&
   Number(b.ttl())===q.expiresAtSlot&&(!b.networkId()||b.networkId()===0)&&(reward||!b.withdrawals()?.size)&&
   !b.certs()?.size()&&!b.update()&&!b.votingProcedures()&&!b.proposalProcedures()?.size()&&!b.donation());
 if(reward)return rewardPreview(q,wallet,i,b,addr);
 if(join||exit)check(!b.collateralReturn()&&b.totalCollateral()===undefined&&!b.requiredSigners()?.size());
 if(exit){
  check(point(i)===point(q.position)&&q.registry.registryId===i.registryId);
  return assertSubscriptionPreview(q,wallet);
 }
 const known=new Map(wallet.utxos.map(raw=>Serialization.TransactionUnspentOutput.fromCbor(raw))
  .filter(u=>u.output().address().toBytes()===addr&&plain(u.output())).map(u=>[ref(u.input()),u.output().amount().coin()]));
 const edit=!register&&!join;
 check(inputs.length&&inputs.every(x=>known.has(ref(x))||edit&&ref(x)===point(i))&&
   change.every(o=>o.address().toBytes()===addr&&plain(o))&&String(first.amount().coin())===q.principalLovelace);
 if(join){
  const refs=b.referenceInputs()?.values();
  check(i.state.admin!==admin&&i.state.payment!==admin&&BigInt(i.principalLovelace)<=1000000000000n);
  check(i.state.active&&i.state.offers.some(o=>o.enabled&&o.offerId===i.offerId&&o.minimumLovelace===i.minimumLovelace)&&
    refs?.length===1&&ref(refs[0])===point(i)&&!b.mint()?.size&&!b.collateral()?.size()&&plain(first)&&
    first.address().toBytes()==='00'+admin+i.state.stake&&i.state.stake!==stake&&
    q.principalLovelace===i.principalLovelace&&BigInt(i.principalLovelace)>=BigInt(i.minimumLovelace)&&
    q.position.txHash===q.txHash&&q.position.outputIndex===0&&q.offerId===i.offerId&&q.minimumLovelace===i.minimumLovelace&&
    Cardano.PoolId.toKeyHash(q.poolId)===i.state.pool&&q.registry.registryId===i.registryId);
  check(JSON.stringify(tx.toCore().auxiliaryData?.blob?.get(674n)?.get('msg'))===JSON.stringify([
   'registry-v1','preprod',policy,i.registryId.slice(56),i.txHash,String(i.outputIndex),String(i.revision),
   i.metadataHash,i.offerId,i.minimumLovelace,i.principalLovelace]));
  return;
 }
 assertAutopayQuoteRisk(q,Cardano.Address.fromBytes(addr).toBech32(),wallet.utxos);
 check(!b.referenceInputs()?.size()&&!b.auxiliaryDataHash());
 // Pinned Preprod coinsPerUTxOByte. The lock has no withdrawal path.
 const coin=x=>{check(typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x));return BigInt(x)};
 const previous=register?0n:coin(i.depositLovelace),deposit=coin(q.depositLovelace),minimum=coin(q.minLovelace);
 // Mesh sizes the minimum with a 32-bit coin even for a larger retained deposit.
 const size=first.toCbor().length/2-(deposit>0xffffffffn?4:0);
 const funded=inputs.reduce((sum,x)=>sum+(known.get(ref(x))??0n),0n);
 const returned=change.reduce((sum,o)=>sum+o.amount().coin(),0n);
 check(funded-returned===deposit-previous+b.fee());
 check(minimum===4310n*BigInt(160+size)&&minimum<=25000000n&&
   deposit===(previous>minimum?previous:minimum));
 const unit=q.registryId,assets=first.amount().multiasset(),mint=b.mint();
 check(unit.startsWith(policy)&&unit.length===120&&assets?.size===1&&assets.get(unit)===1n&&
   first.address().toBytes()==='70'+policy&&!first.scriptRef()&&q.depositLovelace===q.principalLovelace&&
   (register?mint?.size===1&&mint.get(unit)===1n&&inputs.some(x=>ref(x)===unit.slice(56)+'#0'):
     !mint?.size&&unit===i.registryId&&inputs.some(x=>ref(x)===point(i))));
 const keys=b.toCore().requiredExtraSignatures;
 check(keys?.length===(register?2:1)&&keys.includes(admin)&&(!register||keys.includes(stake)));
 const fields=(data,tag,count)=>{
   check(data?.constructor===tag&&data.fields?.items?.length===count);
   return data.fields.items;
 };
 const [a,p,s,pool,v,offers,hash,uri,on,rev]=fields(first.toCore().datum,0n,10);
 const off=i.action==='deactivate',rules=off?i.state.offers:i.offers;
 fields(on,off?0n:1n,0);
 check(hex(a)===admin&&hex(p)===(register?admin:i.state.payment)&&hex(s)===stake&&v===1n&&
   hex(pool)===(off?i.state.pool:Cardano.PoolId.toKeyHash(q.poolId))&&
   hex(hash)===(off?i.metadataHash:i.manifestHash)&&hex(uri)===(off?i.state.uriHex:i.uriHex)&&
   rev===BigInt(register?0:i.revision+1)&&
   offers.items.length===rules.length&&offers.items.every((o,n)=>{
     const [id,min,enabled]=fields(o,0n,3),r=rules[n];
     fields(enabled,r.enabled?1n:0n,0);
     return hex(id)===r.offerId&&String(min)===r.minimumLovelace;
   }));
}

// Validate every input and destination against the inspected enrollment before CIP-30.
function rewardPreview(q,wallet,i,b,addr){
 const e=i.evidence,l=e.lifecycle,exit=i.action==='reward-exit',close=i.action==='reward-close';
 const inputs=b.inputs().values().map(ref),outs=b.outputs(),refs=b.referenceInputs()?.values().map(ref)??[];
 const member='00'+e.member+e.baseStake,back=outs.at(-1),withdrawals=b.toCore().withdrawals??[];
 const id='18fe48d060e7b12bfc0dd7958ff944afd3dc4b00f9ce7e50ca69ea9f';
 check(e.registryId===i.registryId&&e.joinHash===i.joinHash&&q.registryId===i.registryId&&
   q.principalLovelace===e.position.principalLovelace&&q.reward.account===e.account&&
   q.reward.terminal===e.terminal&&point(l)===i.lifecycleRef&&l.unit===id+i.registryId.slice(56)&&
   e.terminal===i.terminal&&!b.mint()?.size&&!b.auxiliaryDataHash()&&plain(back)&&back.address().toBytes()===addr);
 const keys=b.toCore().requiredExtraSignatures??[];
 if(exit){
   check(addr===member&&!e.position.spent&&inputs.length===1&&inputs[0]===i.joinHash+'#0'&&!refs.length&&
     !withdrawals.length&&!keys.length&&!b.collateral()?.size()&&!b.collateralReturn()&&b.totalCollateral()===undefined&&
     outs.length===1&&back.amount().coin()+b.fee()===BigInt(q.principalLovelace));
   return;
 }
 const known=new Map(wallet.utxos.map(raw=>Serialization.TransactionUnspentOutput.fromCbor(raw))
   .filter(u=>u.output().address().toBytes()===addr&&plain(u.output())).map(u=>[ref(u.input()),u.output().amount().coin()]));
 const reserves=b.collateral().values().map(ref),ret=b.collateralReturn(),risk=b.totalCollateral();
 const payment=inputs.filter(x=>known.has(x));
 check((e.terminal?addr===member:addr.slice(2,58)===e.admin)&&keys.length===(e.terminal?0:1)&&
   keys.every(k=>k===e.admin)&&reserves.length===1&&!inputs.includes(reserves[0])&&plain(ret)&&
   ret.address().toBytes()===addr&&risk>0n&&risk<=1500000n&&String(risk)===q.collateralAtRiskLovelace&&
   known.get(reserves[0])===ret.amount().coin()+risk&&payment.length===1&&
   known.get(payment[0])===back.amount().coin()+b.fee());
 if(close){
   const first=outs[0];
   check(!e.terminal&&!withdrawals.length&&!refs.length&&inputs.length===2&&inputs.includes(point(l))&&
     outs.length===2&&first.address().toBytes()==='70'+id&&!first.scriptRef()&&
     first.amount().multiasset()?.size===1&&first.amount().multiasset().get(l.unit)===1n&&
     String(first.amount().coin())===l.lovelace&&l.datum.endsWith('d87980ff')&&
     first.datum().asInlineData().toCbor()===l.datum.slice(0,-8)+'d87a80ff');
   return;
 }
 const gross=BigInt(e.availableLovelace),cut=e.terminal?0n:gross*300n/10000n;
 check(gross>0n&&withdrawals.length===1&&withdrawals[0].stakeAddress===e.account&&withdrawals[0].quantity===gross&&
   refs.length===1&&refs[0]===point(l)&&inputs.length===1&&outs.length===(cut?3:2)&&
   plain(outs[0])&&outs[0].address().toBytes()===(e.terminal?member:'60'+e.merchant)&&outs[0].amount().coin()===gross-cut&&
   String(cut)===q.protocolLovelace&&String(gross-cut)===q.payoutLovelace&&
   (!cut||plain(outs[1])&&outs[1].address().toBytes()==='60'+e.vault&&outs[1].amount().coin()===cut));
}
