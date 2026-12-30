// Copy this module into the merchant's own HTTPS site. No persistent credentials.
export async function merchantOperation(wallet, request, base='https://stake-to-perk-preprod.vercel.app'){
  if(await wallet.getNetworkId()!==0)throw Error('Select Preprod');
  const address=(await wallet.getChangeAddress()).toLowerCase();
  if(!/^00[0-9a-f]{112}$/.test(address))throw Error('Use a testnet base address with payment and stake keys');
  const api=new URL(base);
  if(api.protocol!=='https:')throw Error('HTTPS required');
  async function post(action,body){
    const res=await fetch(api.origin+'/api/protocol/v1/merchant/'+action,{
      method:'POST',signal:AbortSignal.timeout(action==='prove'?55000:24000),credentials:'omit',redirect:'error',headers:{'content-type':'application/json'},body
    });
    const data=await res.json();
    if(!res.ok)throw Object.assign(Error(data.code||'merchant-api'),{status:res.status,code:data.code});
    if(data.network!=='preprod'||data.apiVersion!=='1')throw Error('Wrong network');
    return data;
  }
  const body=JSON.stringify({...request,address});
  const {challenge,message,nonce,expires}=await post('challenge',body);
  // Only sign the exact operation submitted by this site, even if the server changes its reply.
  const expected=JSON.stringify(['Dyad merchant v1 (shared Stake/Pay visibility)','preprod',
    api.origin,location.origin,nonce,expires,JSON.parse(body)]);
  const hex=Array.from(new TextEncoder().encode(expected),b=>b.toString(16).padStart(2,'0')).join('');
  if(message!==hex||!Number.isSafeInteger(expires)||expires<=Date.now()||!/^[\w-]{22}$/.test(nonce))
    throw Error('Unexpected or expired merchant challenge');
  const signature=await wallet.signData(address,message);
  return (await post('prove',JSON.stringify({challenge,signature}))).profile;
}

// Generate once when adding a row. Keep the saved id on every edit.
export function newStakeOfferId(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}
