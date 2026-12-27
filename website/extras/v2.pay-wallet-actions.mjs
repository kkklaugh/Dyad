// Owner-side Pay Smart Wallet V3 transaction orchestration.
// No operation is permitted without exact isolated-host gating and a separate
// reviewed CBOR/state guard. It never creates a signer or bypasses wallet consent.
import {pinnedV3Terms,reviewedPayWalletPin,historicalPreviewPayWalletPins} from './v2.pay-wallet-ledger.mjs';
import {nativePayProductVersion,productCapability,permitsProductMode,payProductEnvelope,payProductReceipt,payProductPendingRecord} from './v2.pay-receipt-wire.mjs';
export {nativePayProductVersion};
const HOST='stake-to-perk-preprod-git-staging-pay-wallet-v3-uni-ser-vity.vercel.app',PUBLIC_HOST='stake-to-perk-preprod.vercel.app';
const API='/api/v3/pay-wallet',SCHEME='dyad-pay-wallet-v3';
const actions=new Set(['open','topup','withdraw','mandate','cancel','close']);
const capabilityFrom=terms=>({version:terms?.nativePayProductVersion,release:terms?.nativePayProductRelease,mode:terms?.nativePayProductMode});
export function nativePayProductTerms(terms,action,origin=globalThis.location?.href) {
 const cap=capabilityFrom(terms);
 return stagedPayWalletOrigin(origin)&&pinnedV3Terms(terms,origin)&&terms?.nativePayProductStatusEnabled===true&&productCapability(cap)&&permitsProductMode(cap.mode,action)&&
  terms.nativePayProductWritesEnabled===true;
}
export function nativePayProductStatusTerms(terms,origin=globalThis.location?.href) {
 return stagedPayWalletOrigin(origin)&&pinnedV3Terms(terms,origin)&&terms?.nativePayProductStatusEnabled===true;
}
export function permitsNativePay(context,terms,action,origin) {
 if(context?.active?.api?.nativeHandoffReadOnly)return false;
 if(context?.active?.id!=='dyad-native')return true;
 const api=context.active.api;
 const cap=api?.nativePayProduct;
 return !api?.nativeHandoffReadOnly&&productCapability(cap)&&cap.release===terms?.nativePayProductRelease&&cap.mode===terms?.nativePayProductMode&&
  typeof api.quotePayProduct==='function'&&typeof api.executePayProduct==='function'&&api.nativePayProductStatusEnabled===true&&typeof api.payProductStatus==='function'&&typeof api.payProductPending==='function'&&nativePayProductStatusTerms(terms,origin)&&nativePayProductTerms(terms,action,origin);
}
export function sameNativePayOwner(active,owner,{statusOnly=false}={}) {
 return active?.id==='dyad-native'&&address(owner)&&active.address===owner&&!active.api?.nativeHandoffReadOnly&&
  (active.api?.nativePayProductStatusEnabled===true&&typeof active.api?.payProductPending==='function'&&typeof active.api?.payProductStatus==='function'&&(statusOnly||productCapability(active.api?.nativePayProduct)));
}
const hex64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const hex56=v=>typeof v==='string'&&/^[a-f0-9]{56}$/.test(v);
const bytes=v=>typeof v==='string'&&v.length>0&&v.length<=4000000&&v.length%2===0&&/^[a-f0-9]+$/i.test(v);
const integer=v=>typeof v==='string'&&/^(0|[1-9][0-9]{0,15})$/.test(v);
const address=v=>typeof v==='string'&&/^00[0-9a-f]{112}$/.test(v);
const qty=v=>{if(typeof v!=='string'||!/^\d{1,7}(?:\.\d{1,6})?$/.test(v.trim()))throw Error('invalid-amount');const[a,b='']=v.trim().split('.');const n=BigInt(a)*1000000n+BigInt(b.padEnd(6,'0'));if(n<=0n||n>1000000000000n)throw Error('invalid-amount');return n.toString();};
export const approvedPayWalletOrigin=url=>typeof url==='string'&&!!reviewedPayWalletPin(url);
export function stagedPayWalletOrigin(url=globalThis.location?.href){
 try{const u=new URL(url);return u.protocol==='https:'&&[HOST,PUBLIC_HOST].includes(u.hostname)&&!u.port&&!u.username&&!u.password;}catch{return false;}
}
const recoveryFields=['version','network','scheme','policy','scriptAddress','keeperPayment','walletId','openTxHash'];
export function validV3RecoveryReceipt(v,terms,walletId,openTxHash=null){return pinnedV3Terms(terms)&&v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===recoveryFields.length&&recoveryFields.every(k=>Object.hasOwn(v,k))&&v.version===1&&v.network==='preprod'&&v.scheme===SCHEME&&v.policy===terms.policy&&v.scriptAddress===terms.scriptAddress&&v.keeperPayment===terms.keeperPayment&&hex64(v.walletId)&&v.walletId===walletId&&hex64(v.openTxHash)&&(!openTxHash||v.openTxHash===openTxHash);}
export function publicV3RecoveryReceipt(v,terms,walletId,openTxHash=null){return validV3RecoveryReceipt(v,terms,walletId,openTxHash)?Object.fromEntries(recoveryFields.map(k=>[k,v[k]])):null;}
// Public historical identifiers only, never an authorization or evidence of
// an opening. Independently verify exact original owner/NFT using recovery CLI.
export function publicHistoricalV3RecoveryReceipt(v,url=globalThis.location?.href){
 const pin=historicalPreviewPayWalletPins(url).find(p=>p.policy===v?.policy);
 return pin&&v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===recoveryFields.length&&recoveryFields.every(k=>Object.hasOwn(v,k))&&v.version===1&&v.network==='preprod'&&v.scheme===SCHEME&&v.policy===pin.policy&&v.scriptAddress===pin.scriptAddress&&v.keeperPayment===pin.keeperPayment&&hex64(v.walletId)&&hex64(v.openTxHash)?Object.fromEntries(recoveryFields.map(k=>[k,v[k]])):null;
}
export function historicalV3ReceiptCache({storage=globalThis.localStorage,origin=()=>globalThis.location?.href}={}){
 const prefix=(owner,policy)=>historicalPreviewPayWalletPins(origin()).some(p=>p.policy===policy)&&address(owner)?'dyad-preprod:pay-wallet-v3:recovery:'+owner+':'+policy+':':null;
 function list(owner){
  try{
   const prefixes=historicalPreviewPayWalletPins(origin()).map(p=>prefix(owner,p.policy)).filter(Boolean);if(!prefixes.length||!Number.isSafeInteger(storage?.length)||storage.length<0||storage.length>5000||typeof storage.key!=='function')return [];
   const found=[];
   for(let i=0;i<storage.length;i++){const key=storage.key(i),pre=typeof key==='string'&&prefixes.find(p=>key.startsWith(p));if(!pre||!hex64(key.slice(pre.length)))continue;
    const raw=storage.getItem(key);if(typeof raw!=='string'||raw.length>1024)continue;
    try{const v=publicHistoricalV3RecoveryReceipt(JSON.parse(raw),origin());if(v&&key===prefix(owner,v.policy)+v.walletId)found.push(v);}catch{}
   }
   // Earlier browser versions could retain an opening receipt only in
   // the pending record. Do not require the old policy's live terms to export it.
   for(const pin of historicalPreviewPayWalletPins(origin())){
    const raw=storage.getItem(pendingKey(owner,pin.policy));if(typeof raw!=='string'||raw.length>2048)continue;
    try{const pending=pendingReceipt(JSON.parse(raw),owner,pin.policy),v=publicHistoricalV3RecoveryReceipt(pending?.recoveryReceipt,origin());
     if(v&&pending.action==='open'&&v.walletId===pending.walletId&&v.openTxHash===pending.txHash&&!found.some(w=>w.policy===v.policy&&w.walletId===v.walletId))found.push(v);
    }catch{}
   }
   return found.slice(0,12);
  }catch{return [];}
 }
 function remember(owner,value){
  try{
   const v=publicHistoricalV3RecoveryReceipt(value,origin()),pre=prefix(owner,v?.policy);if(!pre||!v||!Number.isSafeInteger(storage?.length)||storage.length<0||storage.length>5000||typeof storage.key!=='function')return false;
   const key=pre+v.walletId,raw=JSON.stringify(v),prior=storage.getItem(key);
   if(prior!==null)return prior===raw; // never replace an old recovery identifier
   if(list(owner).length>=12)return false;
   storage.setItem(key,raw);
   return storage.getItem(key)===raw;
  }catch{return false;} // cache failure never changes a pending transaction fence
 }
 return {list,remember};
}
export function payWalletIntent(action,draft,state){
 if(!actions.has(action))throw Error('invalid-action');
 const selected=draft?.selection,body={action};
 if(action!=='open'){
  if(state?.state!=='open'||state.confirmed!==true||!hex64(state.walletId))throw Error('wallet-not-ready');
  body.walletId=state.walletId;
 } else if(!['not-created','closed'].includes(state?.state))throw Error('wallet-exists');
 if(['open','topup','withdraw'].includes(action))body.lovelace=qty(draft.value);
 if(action==='withdraw'&&(!integer(state.spendableLovelace)||BigInt(body.lovelace)>BigInt(state.spendableLovelace)))throw Error('insufficient-balance');
 if(action==='mandate'||action==='cancel'){
  if(!selected||typeof selected.shop!=='string'||!/^[a-f0-9]{32}$/.test(selected.shop))throw Error('invalid-merchant');
  body.shop=selected.shop;
  if(action==='mandate'){
   if(!['sPlus','sPro','sUltra'].includes(selected.tier)||!integer(selected.lovelace)||BigInt(selected.lovelace)<1n)throw Error('invalid-price');
   if(!address(selected.recipientAddress))throw Error('invalid-recipient');body.tier=selected.tier;body.lovelace=selected.lovelace;body.recipientAddress=selected.recipientAddress;
   if(state.mandates.some(m=>m.shop===body.shop&&(m.enabled||m.paidUntil>Date.now())))throw Error('authorization-exists');
   if(!integer(state.spendableLovelace)||BigInt(state.spendableLovelace)<BigInt(body.lovelace)+1000000n)throw Error('insufficient-balance');
  }else{
   if(!integer(selected.nonce)||!state.mandates.some(m=>m.shop===body.shop&&m.nonce===selected.nonce&&m.enabled))throw Error('state-changed');
   body.nonce=selected.nonce;
  }
 }
 return body;
}
export function v3QuoteEnvelope(q,terms,intent){
 if(q?.network!=='preprod'||q.scheme!==SCHEME||q.policy!==terms.policy||q.action!==intent.action||(!hex64(q.walletId))||(intent.walletId&&q.walletId!==intent.walletId)||!hex64(q.txHash)||!bytes(q.unsignedCbor)||typeof q.ticket!=='string'||q.ticket.length<16||q.ticket.length>250000||!Number.isSafeInteger(q.expiresAtSlot)||!Number.isSafeInteger(q.validFromSlot)||q.validFromSlot<0||q.expiresAtSlot<=q.validFromSlot)throw Error('quote-envelope');
 const fields=['feeLovelace','collateralInputLovelace','collateralAtRiskLovelace','collateralReturnLovelace','balanceBeforeLovelace','balanceAfterLovelace','minimumStateLovelace','spendableLovelace'];if(!fields.every(k=>integer(q[k])))throw Error('quote-envelope');
 const fee=BigInt(q.feeLovelace),risk=BigInt(q.collateralAtRiskLovelace),coll=BigInt(q.collateralInputLovelace),ret=BigInt(q.collateralReturnLovelace);
 if(fee<=0n||fee>1000000n||risk>2000000n||coll-risk!==ret||risk>0n&&coll<5000000n)throw Error('quote-risk');
 if(intent.action==='mandate'&&(q.shop!==intent.shop||q.tier!==intent.tier||q.lovelace!==intent.lovelace)||intent.action==='cancel'&&(q.shop!==intent.shop||q.nonce!==intent.nonce))throw Error('quote-intent');
 return q;
}
const pendingKey=(owner,policy)=>'dyad-preprod:pay-wallet-v3:pending:'+owner+':'+policy;
function pendingReceipt(v,owner,policy){
 if(!v||Array.isArray(v)||v.owner!==owner||v.policy!==policy||v.scheme!==SCHEME||!actions.has(v.action)||!hex64(v.txHash)||!hex64(v.walletId)||!Number.isSafeInteger(v.expiresAtSlot)||v.expiresAtSlot<=0)return null;
 const keys=['owner','scheme','policy','walletId','action','txHash','expiresAtSlot'];
 if(Object.hasOwn(v,'nativeReceiptVersion')){
  if(v.nativeReceiptVersion!==1||!['open','mandate','cancel','close'].includes(v.action))return null;
  keys.push('nativeReceiptVersion');
  // Previously stored receipts have no nonce. Never discard them on upgrade:
  // status proof still binds the owner and exact transaction hash and validity.
  if(Object.hasOwn(v,'nonce')){if(!hex64(v.nonce))return null;keys.push('nonce');}
 }else if(Object.hasOwn(v,'nonce'))return null;
 if(Object.hasOwn(v,'recoveryReceipt')){
  if(v.action!=='open')return null;
  keys.push('recoveryReceipt');
 }
 return Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k))?v:null;
}
export function bindV3OwnerActions({request,context,guard,storage=globalThis.localStorage,locks=globalThis.navigator?.locks,origin=()=>globalThis.location?.href}){
 let flight=null,prepared=null;
 const historical=historicalV3ReceiptCache({storage,origin});
 const kid=()=>context()?.active??null;
 const enabled=(terms,action='open')=>approvedPayWalletOrigin(origin())&&pinnedV3Terms(terms,origin())&&actions.has(action)&&permitsNativePay(context(),terms,action,origin())&&terms.uiEnabled===true&&(context()?.active?.id==='dyad-native'||['cancel','withdraw','close'].includes(action)||terms.writesEnabled===true)&&hex56(terms.policy)&&guard?.ready?.()===true&&typeof guard?.assertQuote==='function'&&typeof guard?.assertAssembled==='function'&&typeof guard?.confirmedReceipt==='function'&&typeof guard?.expiredReceipt==='function';
 const assertCurrent=async captured=>{const now=context();if(!now?.accessPass||now.active!==captured.active||typeof now.snapshot!=='function'||now.active.id!=='dyad-native'&&(typeof now.sign!=='function'||typeof now.submit!=='function'))throw Error('wallet-changed');const snap=await now.snapshot({identityOnly:true});if(kid()!==captured.active||snap.networkId!==0||snap.changeAddress!==captured.owner)throw Error('wallet-changed');return now;};
 async function capture(){const ctx=context();if(!ctx?.accessPass||!ctx.active||typeof ctx.snapshot!=='function')throw Error('wallet-changed');const wallet=await ctx.snapshot({identityOnly:true});if(kid()!==ctx.active||wallet.networkId!==0||!address(wallet.changeAddress))throw Error('wallet-changed');return {active:ctx.active,owner:wallet.changeAddress};}
 function pendingRecord(owner,terms){
  if(!address(owner)||!hex56(terms?.policy))return null;
  const key=pendingKey(owner,terms.policy),raw=storage.getItem(key);
  if(raw===null)return null;
  const value=pendingReceipt(JSON.parse(raw),owner,terms.policy);
  if(!value)throw Error('pending-storage');
  return {key,raw,value};
 }
 function pending(owner,terms){return pendingRecord(owner,terms)?.value??null;}
 // Never hide a prior-policy browser record behind the new policy's key.
 // It is not safe to pass this old hash to the new ledger/status handler.
 function assertNoOtherPolicyPending(owner,terms){
  for(const p of historicalPreviewPayWalletPins(origin()))if(p.policy!==terms.policy&&storage.getItem(pendingKey(owner,p.policy))!==null)throw Error('pending-confirmation');
 }
 function writePending(v){
  const key=pendingKey(v.owner,v.policy),raw=JSON.stringify(v);
  if(!pendingReceipt(v,v.owner,v.policy)||storage.getItem(key)!==null)throw Error('pending-confirmation');
  storage.setItem(key,raw);
  // Compare the complete serialized record, not merely a valid shape or hash.
  if(storage.getItem(key)!==raw)throw Error('pending-storage');
  if(v.action==='open'&&v.recoveryReceipt?.walletId===v.walletId&&v.recoveryReceipt?.openTxHash===v.txHash)historical.remember(v.owner,v.recoveryReceipt);
 }
 async function retire(record,captured,requireLock){
  const exact=async lock=>{
   if(!lock)return false;
   await assertCurrent(captured);
   if(storage.getItem(record.key)!==record.raw)return false;
   storage.removeItem(record.key);
   return storage.getItem(record.key)===null;
  };
  if(typeof locks?.request==='function')return locks.request(record.key,{ifAvailable:true},exact);
  return requireLock?false:exact(true);
 }
 // Restore a missing local receipt only via the currently verified owner-bound
 // signer RPC. Null is never proof of a terminal state; it cannot clear storage.
 async function recoverLocked(captured,terms){
  const existing=pending(captured.owner,terms);if(existing)return existing;
  const ctx=await assertCurrent(captured);
  if(!nativePayProductStatusTerms(terms,origin())||ctx.active.api?.nativePayProductStatusEnabled!==true||typeof ctx.active.api?.payProductPending!=='function')throw Error('native-receipt-paused');
  const remote=await ctx.active.api.payProductPending();
  await assertCurrent(captured);
  if(!payProductPendingRecord(remote)||remote!==null&&remote.policy!==terms.policy)throw Error('invalid-receipt');
  const concurrent=pending(captured.owner,terms);if(concurrent)return concurrent;
  if(remote===null)return null;
  const recoveryReceipt=remote.action==='open'?publicV3RecoveryReceipt(remote.recoveryReceipt,terms,remote.walletId,remote.txHash):null;
  if(remote.action==='open'&&!recoveryReceipt)throw Error('recovery-receipt-mismatch');
  const local={nativeReceiptVersion:1,owner:captured.owner,scheme:SCHEME,policy:terms.policy,walletId:remote.walletId,action:remote.action,txHash:remote.txHash,expiresAtSlot:remote.expiresAtSlot,nonce:remote.nonce,...(recoveryReceipt?{recoveryReceipt}:{})};
  writePending(local);return local;
 }
 async function recover(terms,captured=null){
  captured??=await capture();
  const existing=pending(captured.owner,terms);if(existing)return existing;
  if(captured.active.id!=='dyad-native'||captured.active.api?.nativeHandoffReadOnly)return null;
  if(typeof locks?.request!=='function')throw Error('native-receipt-paused');
  return locks.request(pendingKey(captured.owner,terms.policy),{ifAvailable:true},async lock=>{
   if(!lock)throw Error('pending-confirmation');
   return recoverLocked(captured,terms);
  });
 }
 const clear=()=>{prepared=null;};
 async function quote(terms,intent,state){
  if(!enabled(terms,intent.action)||flight)throw Error('unavailable');prepared=null;const token=flight={};
  try{const captured=await capture();assertNoOtherPolicyPending(captured.owner,terms);if(await recover(terms,captured))throw Error('pending-confirmation');const ctx=await assertCurrent(captured);const wallet=await ctx.snapshot({allowEmpty:false});if(wallet.changeAddress!==captured.owner||wallet.networkId!==0||!Array.isArray(wallet.utxos)||!wallet.utxos.length||kid()!==captured.active)throw Error('wallet-changed');
   const {action,recipientAddress:expectedRecipient,...body}=intent;
   const native=ctx.active.id==='dyad-native';
   const result=v3QuoteEnvelope(await (native?
    ctx.active.api.quotePayProduct(intent,captured.owner):
    request(API+'/'+action+'-quote',{...body,wallet,accessPass:ctx.accessPass})),terms,intent);
   await assertCurrent(captured);
   if(native&&!payProductEnvelope({kind:'pay-wallet-v3',quote:result,terms,intent,state},ctx.active.api.nativePayProduct,captured.owner))throw Error('quote-envelope');
   await guard.assertQuote(result,terms,intent,wallet,state);await assertCurrent(captured);
   if(!enabled(terms,intent.action))throw Error('unavailable');
   prepared={captured,terms,intent,state,result};return result;
  }finally{if(token===flight)flight=null;}
 }
 async function sign(expected,terms,currentState){
  if(!enabled(terms,expected?.action)||flight||prepared?.result!==expected||prepared.terms.policy!==terms.policy)throw Error('quote-stale');
  const p=prepared,token=flight={};prepared=null;
  try{
   const ctx=await assertCurrent(p.captured);assertNoOtherPolicyPending(p.captured.owner,p.terms);if(pending(p.captured.owner,p.terms))throw Error('pending-confirmation');
   const wallet=await ctx.snapshot({allowEmpty:false});await assertCurrent(p.captured);
   // Repeat independent validation with latest owner UTxOs and current state.
   await guard.assertQuote(p.result,terms,p.intent,wallet,currentState);await assertCurrent(p.captured);
   if(!enabled(terms,p.intent.action))throw Error('unavailable');
   const envelope={kind:'pay-wallet-v3',quote:p.result,terms,intent:p.intent,state:currentState};
   if(ctx.active.id==='dyad-native'){
    if(!payProductEnvelope(envelope,ctx.active.api.nativePayProduct,p.captured.owner))throw Error('quote-envelope');
    const q=p.result,recoveryReceipt=q.action==='open'?publicV3RecoveryReceipt(q.recoveryReceipt,p.terms,q.walletId,q.txHash):null;
    if(q.action==='open'&&!recoveryReceipt)throw Error('recovery-receipt-mismatch');
    const local={nativeReceiptVersion:1,owner:p.captured.owner,scheme:SCHEME,policy:p.terms.policy,
     walletId:q.walletId,action:q.action,txHash:q.txHash,expiresAtSlot:q.expiresAtSlot,nonce:q.nativeProduct.nonce,...(recoveryReceipt?{recoveryReceipt}:{})};
    if(typeof locks?.request!=='function')throw Error('native-receipt-paused');
    return await locks.request(pendingKey(local.owner,local.policy),{ifAvailable:true},async lock=>{
     if(!lock||await recoverLocked(p.captured,terms))throw Error('pending-confirmation');
     const current=await assertCurrent(p.captured);
     if(!enabled(terms,p.intent.action))throw Error('unavailable');
     writePending(local);
     let result;
     try{result=await current.active.api.executePayProduct(envelope);}
     catch{return local; /* the signer or provider may already have accepted */ }
     if(!payProductReceipt(result,{kind:envelope.kind,action:local.action,txHash:local.txHash}))return local;
     // A declined receipt is not an authenticated server terminal proof. Keep
     // the exact record until status independently verifies a terminal state.
     return local;
    });
   }
   const witness=await ctx.sign(p.result.unsignedCbor,{identityOnly:true,intentEnvelope:envelope});if(!bytes(witness))throw Error('invalid-witness');
   await assertCurrent(p.captured);
   if(!enabled(terms,p.intent.action))throw Error('unavailable');
   const a=await request(API+'/assemble',{ticket:p.result.ticket,witness});
   if(a?.scheme!==SCHEME||a.action!==p.result.action||a.walletId!==p.result.walletId||a.txHash!==p.result.txHash||!bytes(a.signedCbor))throw Error('assembly-mismatch');
   await guard.assertAssembled(p.result.unsignedCbor,a.signedCbor,p.result.txHash);
   const current=await assertCurrent(p.captured);
   const recoveryReceipt=a.action==='open'?publicV3RecoveryReceipt(a.recoveryReceipt,p.terms,a.walletId,a.txHash):null;
   if(a.action==='open'&&!recoveryReceipt)throw Error('recovery-receipt-mismatch');
   const receipt={owner:p.captured.owner,scheme:SCHEME,policy:p.terms.policy,walletId:a.walletId,action:a.action,txHash:a.txHash,expiresAtSlot:p.result.expiresAtSlot,...(a.action==='open'?{recoveryReceipt}:{})};writePending(receipt);
   try{if(enabled(terms,p.intent.action))await current.submit(a.signedCbor);}catch{/* The transaction may have reached Preprod. The receipt remains pending. */}
   return receipt;
  }finally{if(token===flight)flight=null;}
 }
 async function confirm(owner,terms,status){
  // A read-only proof from the reviewed receipt guard is mandatory even if
  // the wallet returned a tx ID. Never clear an ambiguous submission locally.
  const record=pendingRecord(owner,terms),p=record?.value;if(!p||!approvedPayWalletOrigin(origin()))return null;
  const captured=await capture();if(captured.owner!==owner)return null;
  const ctx=await assertCurrent(captured),wallet=await ctx.snapshot({identityOnly:true});
  if(p.nativeReceiptVersion===1){
   // A reconnect can use a newer reviewed release for original-owner status.
   // Independent proof is supplied by the signer authority; ordinary status
   // or time passing alone cannot settle the signer journal.
   if(ctx.active.id!=='dyad-native'||!nativePayProductStatusTerms(terms,origin())||ctx.active.api?.nativePayProductStatusEnabled!==true||typeof ctx.active.api?.payProductStatus!=='function')return p;
   const query={kind:'pay-wallet-v3',action:p.action,txHash:p.txHash,expiresAtSlot:p.expiresAtSlot};
   let result;
   try{result=await ctx.active.api.payProductStatus(query);await assertCurrent(captured);}catch{return p;}
   if(payProductReceipt(result,query,true)&&['confirmed','confirmed-invalid','expired-unconfirmed','absent-never-reserved'].includes(result.status)&&await retire(record,captured,true))return null;
   return p;
  }
  if(typeof guard?.confirmedReceipt!=='function'||typeof guard?.expiredReceipt!=='function')return p;
  const result=await request(API+'/status',{wallet,accessPass:ctx.accessPass,walletId:p.walletId,txHash:p.txHash,expiresAtSlot:p.expiresAtSlot});
  await assertCurrent(captured);
  if(await guard.confirmedReceipt(p,result,status)===true||await guard.expiredReceipt(p,result,status)===true){
   if(await retire(record,captured,false))return null;
  }
  return p;
 }
 return {enabled,quote,sign,pending,recover,confirm,clear,historicalReceipts:historical.list,rememberHistoricalReceipt:historical.remember,busy:()=>Boolean(flight)};
}
