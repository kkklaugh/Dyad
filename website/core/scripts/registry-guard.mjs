import {Cardano,Serialization} from '@cardano-sdk/core';
import {assertAutopayQuoteRisk,assertSubscriptionPreview} from './autopay-assemble-guard.mjs';
const policy='9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993';
const hex=b=>Array.from(b,x=>x.toString(16).padStart(2,'0')).join('');
const ref=i=>i.transactionId()+'#'+i.index();
const point=i=>i.txHash+'#'+i.outputIndex;
const plain=o=>!o.amount().multiasset()?.size&&!o.datum()&&!o.scriptRef();
const check=ok=>{if(!ok)throw Error('registry-preview-mismatch')};
export function assertRegistryPreview(q,wallet,i){
 const tx=Serialization.Transaction.fromCbor(q.unsignedCbor),b=tx.body(),addr=wallet.changeAddress;
 const admin=addr.slice(2,58),stake=addr.slice(58);
 const inputs=b.inputs().values(),[first,...change]=b.outputs();
 const join=i.action==='join',register=i.action==='register',exit=i.action==='exit';
 check((register||i.registryId.startsWith(policy))&&wallet.networkId===0&&/^00[a-f0-9]{112}$/.test(addr)&&tx.isValid()&&q.action===i.action&&
   tx.getId()===q.txHash&&String(b.fee())===q.feeLovelace&&b.fee()>0n&&b.fee()<=1000000n&&
   Number(b.ttl())===q.expiresAtSlot&&(!b.networkId()||b.networkId()===0)&&!b.withdrawals()?.size&&
   !b.certs()?.size()&&!b.update()&&!b.votingProcedures()&&!b.proposalProcedures()?.size()&&!b.donation());
 if(exit){
  check(point(i)===point(q.position)&&q.registry.registryId===i.registryId);
  return assertSubscriptionPreview(q,wallet);
 }
 const known=new Set(wallet.utxos.map(raw=>Serialization.TransactionUnspentOutput.fromCbor(raw))
  .filter(u=>u.output().address().toBytes()===addr&&plain(u.output())).map(u=>ref(u.input())));
 const edit=!register&&!join;
 check(inputs.length&&inputs.every(x=>known.has(ref(x))||edit&&ref(x)===point(i))&&
   change.every(o=>o.address().toBytes()===addr&&plain(o))&&String(first.amount().coin())===q.principalLovelace);
 if(join){
  const refs=b.referenceInputs()?.values();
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
 const unit=q.registryId,assets=first.amount().multiasset(),mint=b.mint();
 check(unit.startsWith(policy)&&unit.length===120&&assets?.size===1&&assets.get(unit)===1n&&
   first.address().toBytes()==='70'+policy&&!first.scriptRef()&&q.depositLovelace===q.principalLovelace&&
   (register?mint?.size===1&&mint.get(unit)===1n&&inputs.some(x=>ref(x)===unit.slice(56)+'#0'):
     !mint?.size&&unit===i.registryId&&inputs.some(x=>ref(x)===point(i))));
 const keys=b.toCore().requiredExtraSignatures;
 check(keys?.includes(admin)&&(!register||keys.includes(stake)));
 const [a,p,s,pool,v,offers,hash,uri,on,rev]=first.toCore().datum.fields.items;
 const off=i.action==='deactivate',rules=off?i.state.offers:i.offers;
 check(hex(a)===admin&&hex(p)===(register?admin:i.state.payment)&&hex(s)===stake&&v===1n&&
   hex(pool)===(off?i.state.pool:Cardano.PoolId.toKeyHash(q.poolId))&&
   hex(hash)===(off?i.metadataHash:i.manifestHash)&&hex(uri)===(off?i.state.uriHex:i.uriHex)&&
   on.constructor===(off?0n:1n)&&rev===BigInt(register?0:i.revision+1)&&
   offers.items.length===rules.length&&offers.items.every((o,n)=>{
     const [id,min,enabled]=o.fields.items,r=rules[n];
     return hex(id)===r.offerId&&String(min)===r.minimumLovelace&&enabled.constructor===(r.enabled?1n:0n);
   }));
}
