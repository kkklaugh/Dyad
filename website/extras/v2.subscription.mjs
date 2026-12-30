import {assertAssembledPreview,assertSubscriptionPreview} from './autopay-assemble-guard.mjs';

const preprod='https://stake-to-perk-preprod.vercel.app';
async function request(base,path,data){
 const res=await fetch(new URL('/api/protocol/v1/subscriptions/'+path,base),{
   credentials:'omit',redirect:'error',signal:AbortSignal.timeout(24000),cache:data?'no-store':'default',referrerPolicy:'no-referrer',
   ...(data?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...data,network:'preprod'})}:{})
 });
 const result=await res.json();
 if(!res.ok)throw Object.assign(Error(result.code),{code:result.code,status:res.status});
 if(result.apiVersion!=='1'||result.network!=='preprod')throw Error('Invalid subscription response');
 return result;
}
const same=(a,b)=>a?.txHash===b?.txHash&&a?.outputIndex===b?.outputIndex;

export async function quoteSubscription(wallet,intent,base=preprod){
 const {networkId,changeAddress,utxos}=wallet;
 const {action,merchantId,offerId,lovelace,principalLovelace=lovelace,txHash,outputIndex}=intent;
 const join=action==='join';
 const q=await request(base,'quote',{action,merchantId,wallet:{networkId,changeAddress,...(join?{utxos}:{})},
   ...(join?{offerId,lovelace,principalLovelace}:{txHash,outputIndex})});
 if(q.action!==action||merchantId!==undefined&&q.merchantId!==merchantId||
   !same(q.position,join?q:intent)||join&&(q.offerId!==offerId||q.minimumLovelace!==lovelace||q.principalLovelace!==principalLovelace))
   throw Error('Invalid subscription quote');
 assertSubscriptionPreview(q,wallet);
 return q;
}
export async function assembleSubscription(q,witness,base=preprod){
 const {ticket,merchantId,position,txHash}=q;
 const result=await request(base,'assemble',{ticket,merchantId,position,txHash,witness});
 if(result.txHash!==txHash||result.merchantId!==merchantId||!same(result.position,position))throw Error('Invalid assembly');
 assertAssembledPreview(q.unsignedCbor,result.signedCbor,txHash);
 return result;
}
export async function subscriptionReceipt({txHash,expiresAtSlot},base=preprod){
 if(!/^[a-f0-9]{64}$/.test(txHash)||!Number.isSafeInteger(expiresAtSlot))throw Error('Invalid receipt');
 const result=await request(base,'receipts/'+txHash+'/'+expiresAtSlot);
 if(result.txHash!==txHash||!['included','awaiting-index','expired'].includes(result.status))throw Error('Invalid receipt');
 return result;
}
