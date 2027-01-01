import {assertRegistryPreview} from './registry-guard.mjs';
import {assertAssembledPreview} from './autopay-assemble-guard.mjs';
export {subscriptionReceipt} from './v2.subscription.mjs';
export {readRegistry} from './merchant.protocol.mjs';
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
export function registryRef({registryId,txHash,outputIndex,depositLovelace,state}){
 return {registryId,txHash,outputIndex,depositLovelace,revision:state.revision,metadataHash:state.metadataHash,state};
}
export async function registryMenu(name,plans){
 const offers=plans.map(({offerId,minimumLovelace,enabled=true})=>({offerId,minimumLovelace,enabled}));
 const manifest=JSON.stringify({name,offers:plans.map(({offerId,name,description=''})=>({offerId,name,description}))});
 const bytes=new TextEncoder().encode(manifest);
 const manifestHash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
 const uri=bytes.length<=168?'data:application/json;base64,'+btoa(String.fromCharCode(...bytes)):'';
 return {offers,manifest,manifestHash,uriHex:hex(new TextEncoder().encode(uri))};
}
async function post(base,phase,data){
 const origin=new URL(base).origin;
 if(!origin.startsWith('https://'))throw Error('HTTPS required');
 const res=await fetch(origin+'/api/protocol/v1/registry/'+phase,{method:'POST',credentials:'omit',redirect:'error',
   referrerPolicy:'no-referrer',cache:'no-store',signal:AbortSignal.timeout(45000),
   headers:{'content-type':'application/json'},body:JSON.stringify(data)});
 const result=await res.json();
 if(!res.ok||result.network!=='preprod'||result.apiVersion!=='1')throw Error(result.code||'registry-unavailable');
 return result;
}
export async function quoteRegistry(wallet,intent,base='https://stake-to-perk-preprod.vercel.app'){
 const request=structuredClone({network:'preprod',wallet:{...wallet,changeAddress:wallet.changeAddress.toLowerCase()},intent});
 const quote=await post(base,'quote',request);
 assertRegistryPreview(quote,request.wallet,request.intent);
 return {...quote,request,base};
}
export async function assembleRegistry(q,witness){
 const {txHash,expiresAtSlot,request,base}=q;
 assertRegistryPreview(q,request.wallet,request.intent);
 const result=await post(base,'assemble',{...request,txHash,expiresAtSlot,witness});
 if(result.txHash!==txHash)throw Error('quote-changed');
 assertAssembledPreview(q.unsignedCbor,result.signedCbor,txHash);
 return result;
}

export async function readRewards(registryId,joinHash,base='https://stake-to-perk-preprod.vercel.app'){
 const evidence=await post(base,'rewards',{network:'preprod',registryId,joinHash});
 if(evidence.registryId!==registryId||evidence.joinHash!==joinHash)throw Error('invalid-enrollment');
 return evidence;
}
export function rewardIntent(action,evidence){
 const {registryId,joinHash,lifecycle,terminal,availableLovelace}=evidence;
 if(!['reward-close','reward-withdraw','reward-exit'].includes(action))throw Error('invalid-action');
 if(action==='reward-withdraw'&&(!availableLovelace||availableLovelace==='0'))throw Error('no-rewards');
 return {action,registryId,joinHash,lifecycleRef:lifecycle.txHash+'#'+lifecycle.outputIndex,terminal,availableLovelace,evidence};
}

export async function rewardReceipt({txHash,expiresAtSlot},base='https://stake-to-perk-preprod.vercel.app'){
 const r=await post(base,'reward-receipt',{network:'preprod',txHash,expiresAtSlot});
 if(r.txHash!==txHash||!['included','failed','expired','awaiting-index'].includes(r.status))throw Error('invalid-receipt');
 return r;
}
