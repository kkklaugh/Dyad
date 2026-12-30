// CIP-30 wallet adapter. No transaction, session or partner key.
export async function membershipEvidence(wallet,{address,poolId,merchantId,outpoints},base){
  const origin=new URL(base).origin;
  if(!origin.startsWith('https://')||await wallet.getNetworkId()!==0||!/^00[a-f0-9]{112}$/.test(address))throw Error('network or address');
  async function post(action,data){
    const r=await fetch(origin+'/api/protocol/v1/evidence/'+action,{method:'POST',redirect:'error',credentials:'omit',
      referrerPolicy:'no-referrer',signal:AbortSignal.timeout(24000),
      cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify(data)});
    const result=await r.json();
    if(!r.ok||result.network!=='preprod'||result.apiVersion!=='1')throw Error(result.code??'invalid-response');
    return result;
  }
  const request={network:'preprod',address,poolId,merchantId,outpoints};
  const {challenge,message,nonce,expires}=await post('challenge',request);
  const unique=new Map(outpoints.map(({txHash,outputIndex})=>[txHash+'#'+outputIndex,{txHash,outputIndex}]));
  const claim={origin,caller:globalThis.location?.origin??null,...request,outpoints:[...unique.values()],nonce,expires};
  const bytes=new TextEncoder().encode(JSON.stringify(['membership-evidence-v1',claim]));
  if(!/^[\w-]{22}$/.test(nonce)||!Number.isSafeInteger(expires)||expires<=Date.now()||
     message!==Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join(''))throw Error('challenge-mismatch');
  const paymentProof=await wallet.signData(address,message);
  const stakeProof=await wallet.signData('e0'+address.slice(58),message);
  const result=await post('verify',{challenge,paymentProof,stakeProof});
  if(result.scope!=='selected-outpoints'||!Array.isArray(result.positions)||result.positions.length!==claim.outpoints.length||
     !claim.outpoints.every(({txHash,outputIndex},i)=>result.positions[i]?.txHash===txHash&&result.positions[i].outputIndex===outputIndex)||
     result.nonce!==nonce||result.poolId!==poolId||result.merchantId!==merchantId||
     result.subject?.payment!==address.slice(2,58)||result.subject.stake!==address.slice(58)||
     result.ownershipVerified!==true)throw Error('evidence-mismatch');
  return result;
}
