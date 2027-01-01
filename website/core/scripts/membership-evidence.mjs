export const registryUnit=id=>typeof id==='string'&&/^9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993[a-f0-9]{64}$/.test(id);
// Input is a single trusted adapter observation, never client-supplied balances.
export function aggregateEvidence({poolId,merchantId},epoch,positions){
  const unknown={status:'unknown',totals:null};
  if(!Array.isArray(positions)||!positions.length)return unknown;
  let direct=0n,assigned=0n,merchant=0n;
  const seen=new Set();
  for(const p of positions){
    if(!p||p.kind==='assigned'&&(typeof p.merchantId!=='string'||!/^[0-9a-f]{32}$/.test(p.merchantId)&&!registryUnit(p.merchantId)))return unknown;
    const key=p.txHash+'#'+p.outputIndex;
    if(seen.has(key))continue;
    seen.add(key);
    if(p.status==='pending'||p.status==='exited')continue;
    if(p.status!=='active'||p.snapshotEpoch!==epoch||!p.snapshotPoolId||
       !['direct','assigned'].includes(p.kind)||typeof p.principalLovelace!=='string'||
       !/^[1-9][0-9]*$/.test(p.principalLovelace))return unknown;
    if(p.snapshotPoolId!==poolId)continue;
    const value=BigInt(p.principalLovelace);
    if(p.kind==='direct')direct+=value;
    else{
      assigned+=value;
      if(p.merchantId===merchantId&&p.terminal!==true)merchant+=value;
    }
  }
  return {status:'verified',totals:{directLovelace:String(direct),assignedLovelace:String(assigned),
    level1Lovelace:String(direct+assigned),level2Lovelace:String(merchant)}};
}
