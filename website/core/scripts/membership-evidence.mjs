// Input is a single trusted adapter observation, never client-supplied balances.
export function aggregateEvidence({poolId,merchantId},epoch,positions){
  let direct=0n,assigned=0n,merchant=0n;
  const seen=new Set();
  for(const p of positions){
    const key=p.txHash+'#'+p.outputIndex;
    if(seen.has(key))continue;
    seen.add(key);
    if(p.status==='pending'||p.status==='exited')continue;
    if(p.status!=='active'||p.snapshotEpoch!==epoch||!p.snapshotPoolId||
       !['direct','assigned'].includes(p.kind)||typeof p.principalLovelace!=='string'||
       !/^[1-9][0-9]*$/.test(p.principalLovelace))return {status:'unknown',totals:null};
    if(p.snapshotPoolId!==poolId)continue;
    const value=BigInt(p.principalLovelace);
    if(p.kind==='direct')direct+=value;
    else{
      assigned+=value;
      if(p.merchantId===merchantId)merchant+=value;
    }
  }
  return {status:'verified',totals:{directLovelace:String(direct),assignedLovelace:String(assigned),
    level1Lovelace:String(direct+assigned),level2Lovelace:String(merchant)}};
}
