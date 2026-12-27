export const nativePayProductVersion='dyad-native-pay-product-v1';
const SCHEME='dyad-pay-wallet-v3';
const supported=new Set(['open','mandate','cancel','close']);
const recovery=new Set(['cancel','close']);
const states=new Set(['pending','submitted','declined']);
const observedStates=new Set(['unknown','pending','confirmed','confirmed-invalid','expired-unconfirmed','absent-never-reserved']);
export const productHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const productOwner=x=>typeof x==='string'&&/^00[a-f0-9]{112}$/.test(x);
export const productAction=x=>supported.has(x);
export const permitsProductMode=(mode,action)=>productAction(action)&&(mode==='active'||mode==='recovery'&&recovery.has(action));
const coin=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,15})$/.test(x);
const positive=x=>coin(x)&&x!=='0';
const shopId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const policyId=x=>typeof x==='string'&&/^[a-f0-9]{56}$/.test(x);
const cbor=x=>typeof x==='string'&&x.length<=90000&&/^(?:[a-f0-9]{2})+$/.test(x);
const slot=x=>Number.isSafeInteger(x)&&x>0;
const ticket=x=>typeof x==='string'&&x.length>=16&&x.length<=206000;
export const productExact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export function productCapability(x){
 return productExact(x,['version','release','mode'])&&x.version===nativePayProductVersion&&productHash(x.release)&&['active','recovery'].includes(x.mode);
}
export function payProductIntent(x){
 if(!productAction(x?.action))return false;
 switch(x.action){
 case 'open':return productExact(x,['action','lovelace'])&&positive(x.lovelace);
 case 'mandate':return productExact(x,['action','walletId','shop','tier','lovelace','recipientAddress'])&&productHash(x.walletId)&&shopId(x.shop)&&['sPlus','sPro','sUltra'].includes(x.tier)&&positive(x.lovelace)&&productOwner(x.recipientAddress);
 case 'cancel':return productExact(x,['action','walletId','shop','nonce'])&&productHash(x.walletId)&&shopId(x.shop)&&coin(x.nonce);
 case 'close':return productExact(x,['action','walletId'])&&productHash(x.walletId);
 }
}
export function payProductBinding(x){
 return productExact(x,['version','release','owner','nonce','catalogTermsDigest'])&&x.version===nativePayProductVersion&&productHash(x.release)&&productOwner(x.owner)&&productHash(x.nonce)&&productHash(x.catalogTermsDigest);
}
const quoteFields=['action','network','scheme','policy','walletId','txHash','validFromSlot','expiresAtSlot','unsignedCbor','ticket','nativeProduct','feeLovelace','collateralInputLovelace','collateralAtRiskLovelace','collateralReturnLovelace','balanceBeforeLovelace','balanceAfterLovelace','minimumStateLovelace','spendableLovelace','collateralReturnAddress','sourceVaultRef','priorDatumCbor'];
export function payProductQuote(q,intent,capability,owner){
 if(!q||!payProductIntent(intent)||!productCapability(capability)||!permitsProductMode(capability.mode,intent.action))return false;
 const fields=[...quoteFields,...(intent.action==='open'?['recoveryReceipt']:['mandate','cancel'].includes(intent.action)?['shop','tier','lovelace','nonce','nextDue','recipientAddress']:['refundLovelace'])];
 return productExact(q,fields)&&payProductBinding(q.nativeProduct)&&q.nativeProduct.owner===owner&&q.nativeProduct.release===capability.release&&
 q.network==='preprod'&&q.scheme===SCHEME&&policyId(q.policy)&&q.action===intent.action&&productHash(q.walletId)&&(!intent.walletId||q.walletId===intent.walletId)&&
 productHash(q.txHash)&&typeof q.collateralReturnAddress==='string'&&q.collateralReturnAddress.length<=120&&
 (intent.action==='open'?q.sourceVaultRef===null&&q.priorDatumCbor===null:
 productExact(q.sourceVaultRef,['txHash','outputIndex'])&&productHash(q.sourceVaultRef.txHash)&&Number.isSafeInteger(q.sourceVaultRef.outputIndex)&&q.sourceVaultRef.outputIndex>=0&&cbor(q.priorDatumCbor))&&
 (intent.action!=='close'||coin(q.refundLovelace))&&
 (!['mandate','cancel'].includes(intent.action)||coin(q.nonce)&&positive(q.lovelace)&&Number.isSafeInteger(q.nextDue)&&q.nextDue>0&&typeof q.recipientAddress==='string'&&q.recipientAddress.length<=120)&&
 slot(q.validFromSlot)&&slot(q.expiresAtSlot)&&q.expiresAtSlot-q.validFromSlot===120&&cbor(q.unsignedCbor)&&ticket(q.ticket)&&
 ['feeLovelace','collateralInputLovelace','collateralAtRiskLovelace','collateralReturnLovelace','balanceBeforeLovelace','balanceAfterLovelace','minimumStateLovelace','spendableLovelace'].every(k=>coin(q[k]))&&
 (intent.action!=='open'||productExact(q.recoveryReceipt,['version','network','scheme','policy','scriptAddress','keeperPayment','walletId','openTxHash'])&&q.recoveryReceipt.version===1&&
 q.recoveryReceipt.network==='preprod'&&q.recoveryReceipt.scheme===SCHEME&&q.recoveryReceipt.policy===q.policy&&typeof q.recoveryReceipt.scriptAddress==='string'&&
 policyId(q.recoveryReceipt.keeperPayment)&&q.recoveryReceipt.walletId===q.walletId&&q.recoveryReceipt.openTxHash===q.txHash)&&
 (intent.action!=='mandate'||q.shop===intent.shop&&q.tier===intent.tier&&q.lovelace===intent.lovelace)&&(intent.action!=='cancel'||q.shop===intent.shop&&q.nonce===intent.nonce);
}
export function payProductEnvelope(x,capability,owner){
 if(!productCapability(capability)||!productExact(x,['kind','quote','terms','intent','state'])||x.kind!=='pay-wallet-v3'||!payProductIntent(x.intent))return false;
 const {quote:q,terms:t,intent:i}=x;
 return !!t&&!!x.state&&payProductQuote(q,i,capability,owner)&&q.policy===t.policy&&t.nativePayProductVersion===capability.version&&
  t.nativePayProductRelease===capability.release&&t.nativePayProductMode===capability.mode;
}
export function payProductStatusQuery(x){
 return productExact(x,['kind','action','txHash','expiresAtSlot'])&&x.kind==='pay-wallet-v3'&&productAction(x.action)&&productHash(x.txHash)&&slot(x.expiresAtSlot);
}
export function payProductReceipt(x,query,observed=false){
 return productExact(x,['kind','action','txHash','status'])&&x.kind===query.kind&&x.action===query.action&&x.txHash===query.txHash&&(observed?observedStates:states).has(x.status);
}

// Read-only durable owner journal projection. No unsigned or signed bytes,
// bearer, session, credential, or ticket may cross into the parent window.
const pendingPhases=new Set(['reserving','pre-witness','prepared','attempt-requested','attempted','dispatch-started','submitted']);
export function payProductPendingRecord(x){
 if(x===null)return true;
 if(!productExact(x,['kind','action','txHash','walletId','expiresAtSlot','phase','nonce','policy','recoveryReceipt'])||x.kind!=='pay-wallet-v3'||!productAction(x.action)||!productHash(x.txHash)||!productHash(x.walletId)||!slot(x.expiresAtSlot)||!pendingPhases.has(x.phase)||!productHash(x.nonce)||!policyId(x.policy))return false;
 const r=x.recoveryReceipt;
 return x.action==='open'?productExact(r,['version','network','scheme','policy','scriptAddress','keeperPayment','walletId','openTxHash'])&&r.version===1&&r.network==='preprod'&&r.scheme===SCHEME&&r.policy===x.policy&&typeof r.scriptAddress==='string'&&r.scriptAddress.length<=120&&policyId(r.keeperPayment)&&r.walletId===x.walletId&&r.openTxHash===x.txHash:r===null;
}
