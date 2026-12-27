import assert from 'node:assert/strict';
import {bindV3OwnerActions,nativePayProductVersion,historicalV3ReceiptCache,publicHistoricalV3RecoveryReceipt} from '../extras/v2.pay-wallet-actions.mjs';
import {originalPreviewPayWalletPin,reviewedPreviewPayWalletPin,payWalletPreviewOrigin,payWalletTermFields} from '../core/scripts/pay-wallet-v3-pins.mjs';
const owner='00'+'11'.repeat(56),hash='a'.repeat(64),walletId='b'.repeat(64),nonce='c'.repeat(64);
const pin=reviewedPreviewPayWalletPin,cap={version:nativePayProductVersion,release:'d'.repeat(64),mode:'active'};
const terms={...payWalletTermFields,...pin,uiEnabled:true,writesEnabled:true,nativePayProductVersion:cap.version,nativePayProductRelease:cap.release,nativePayProductMode:cap.mode,nativePayProductWritesEnabled:true,nativePayProductStatusEnabled:true};
const quote={action:'open',network:'preprod',scheme:'dyad-pay-wallet-v3',policy:pin.policy,walletId,txHash:hash,validFromSlot:10,expiresAtSlot:130,unsignedCbor:'00',ticket:'ticket'.repeat(8),
 nativeProduct:{version:cap.version,release:cap.release,owner,nonce,catalogTermsDigest:'e'.repeat(64)},feeLovelace:'1',collateralInputLovelace:'5000000',collateralAtRiskLovelace:'1',collateralReturnLovelace:'4999999',
 balanceBeforeLovelace:'0',balanceAfterLovelace:'10000000',minimumStateLovelace:'2000000',spendableLovelace:'8000000',collateralReturnAddress:'test',sourceVaultRef:null,priorDatumCbor:null,
 recoveryReceipt:{version:1,network:'preprod',scheme:'dyad-pay-wallet-v3',policy:pin.policy,scriptAddress:pin.scriptAddress,keeperPayment:pin.keeperPayment,walletId,openTxHash:hash}};
const key='dyad-preprod:pay-wallet-v3:pending:'+owner+':'+pin.policy;
const intent={action:'open',lovelace:'10000000'},state={state:'not-created'};
function fixture(){
 const map=new Map(); let dispatches=0,reads=0,locked=false,deny=false,alterWrite=false,alterRead=false,status='pending',decline=false,remote=null;
 let active={id:'dyad-native',address:owner,api:{nativePayProduct:cap,nativePayProductStatusEnabled:true,payProductPending:async()=>remote,
   quotePayProduct:async()=>quote,executePayProduct:async()=>{dispatches++;return {kind:'pay-wallet-v3',action:'open',txHash:hash,status:decline?'declined':'submitted'};},
   payProductStatus:async q=>{reads++;if(alterRead){const v=JSON.parse(map.get(key));map.set(key,JSON.stringify({...v,nonce:'f'.repeat(64)}));}return {kind:q.kind,action:q.action,txHash:q.txHash,status};}
 }};
 const adapter=bindV3OwnerActions({origin:()=>payWalletPreviewOrigin,
   storage:{get length(){return map.size;},key:i=>[...map.keys()][i]??null,getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,alterWrite?JSON.stringify({...JSON.parse(v),nonce:'f'.repeat(64)}):v),removeItem:k=>map.delete(k)},
   locks:{request:async(k,opt,fn)=>{assert.equal(k,key);assert.equal(opt.ifAvailable,true);if(deny||locked)return fn(null);locked=true;try{return await fn({name:k});}finally{locked=false;}}},
   context:()=>({active,accessPass:'fixture-read-proof',snapshot:async()=>({networkId:0,changeAddress:active.address,utxos:['test']})}),
   guard:{ready:()=>true,assertQuote:async()=>{},assertAssembled:async()=>assert.fail('native legacy assemble'),confirmedReceipt:async()=>assert.fail('native legacy status'),expiredReceipt:async()=>assert.fail('native legacy expiry')},
   request:async()=>assert.fail('native legacy route')
 });
 return {map,adapter,setWriteAlter:()=>alterWrite=true,setReadAlter:()=>alterRead=true,setStatus:s=>status=s,setDeny:x=>deny=x,setDecline:()=>decline=true,setRemote:x=>remote=x,setOwner:()=>active={...active,address:'00'+'22'.repeat(56)},counts:()=>({dispatches,reads})};
}
async function sign(f){const q=await f.adapter.quote(terms,intent,state);return f.adapter.sign(q,terms,state);}
{
 const f=fixture();f.setWriteAlter();await assert.rejects(sign(f),/pending-storage/);assert.equal(f.counts().dispatches,0);assert(f.map.has(key));
}
{
 const f=fixture();f.setDecline();const p=await sign(f);assert.equal(p.nonce,nonce);assert(f.map.has(key));assert.equal(f.counts().dispatches,1);
 await assert.rejects(()=>f.adapter.quote(terms,intent,state),/pending-confirmation/);
 assert.equal((await f.adapter.confirm(owner,terms,state)).txHash,hash);
 f.setStatus('absent-never-reserved');assert.equal(await f.adapter.confirm(owner,terms,state),null);assert(!f.map.has(key));
}
{
 const f=fixture();await sign(f);f.setStatus('confirmed');f.setReadAlter();assert.equal((await f.adapter.confirm(owner,terms,state)).txHash,hash);
 assert.equal(JSON.parse(f.map.get(key)).nonce,'f'.repeat(64));
}
{
 const f=fixture();await sign(f);f.setStatus('confirmed');f.setDeny(true);assert.equal((await f.adapter.confirm(owner,terms,state)).txHash,hash);assert(f.map.has(key));
 f.setDeny(false);assert.equal(await f.adapter.confirm(owner,terms,state),null);assert(!f.map.has(key));
}
{
 const f=fixture();const p=await sign(f);const {nonce:old,...legacyNative}=p;f.map.set(key,JSON.stringify(legacyNative));f.setStatus('confirmed');assert.equal(await f.adapter.confirm(owner,terms,state),null);
}
{
 const f=fixture();await sign(f);f.setOwner();f.setStatus('confirmed');assert.equal(await f.adapter.confirm(owner,terms,state),null);assert(f.map.has(key));assert.equal(f.counts().reads,0);
}
{
 const f=fixture();f.setRemote({kind:'pay-wallet-v3',action:'open',txHash:hash,walletId,expiresAtSlot:130,phase:'attempted',nonce,policy:pin.policy,recoveryReceipt:quote.recoveryReceipt});
 const recovered=await f.adapter.recover(terms);assert.equal(recovered.nonce,nonce);assert.equal(recovered.txHash,hash);assert(f.map.has(key));assert.equal(f.counts().dispatches,0);
 f.setRemote(null);assert.equal((await f.adapter.recover(terms)).txHash,hash);assert(f.map.has(key));
 await assert.rejects(()=>f.adapter.quote(terms,intent,state),/pending-confirmation/);
 f.setStatus('confirmed');assert.equal(await f.adapter.confirm(owner,{...terms,nativePayProductWritesEnabled:false,writesEnabled:false},state),null);
}
{
 const f=fixture();f.setRemote({kind:'pay-wallet-v3',action:'open',txHash:hash,walletId,expiresAtSlot:130,phase:'attempted',nonce,policy:'f'.repeat(56),recoveryReceipt:{...quote.recoveryReceipt,policy:'f'.repeat(56)}});
 await assert.rejects(()=>f.adapter.recover(terms),/invalid-receipt/);assert(!f.map.has(key));assert.equal(f.counts().dispatches,0);
}
{
 const f=fixture();assert(!f.adapter.enabled({...terms,nativePayProductWritesEnabled:false},'close'));assert(!f.adapter.enabled({...terms,nativePayProductWritesEnabled:false},'cancel'));assert(!f.adapter.enabled({...terms,nativePayProductWritesEnabled:undefined},'open'));
 assert(f.adapter.enabled({...terms,writesEnabled:false},'open'));
}
console.log('Native product pending exact serialization/nonce, storage write substitution, declined retention, terminal-only retirement with same lock, cross-tab replacement and original owner PASS');

// Recovery receipt retention is separate and grants no signing/status capability.
{
 const f=fixture();await sign(f);assert.deepEqual(f.adapter.historicalReceipts(owner),[quote.recoveryReceipt]);
 f.setStatus('confirmed');const paused={...terms,nativePayProductStatusEnabled:false,nativePayProductWritesEnabled:false,writesEnabled:false};
 assert.equal((await f.adapter.confirm(owner,paused,state)).txHash,hash);assert(f.map.has(key)); // release pause never clears pending
 assert.deepEqual(f.adapter.historicalReceipts(owner),[quote.recoveryReceipt]);
 assert.equal(await f.adapter.confirm(owner,terms,state),null);assert(!f.map.has(key));
 assert.deepEqual(f.adapter.historicalReceipts(owner),[quote.recoveryReceipt]); // retention survives terminal
 const other='00'+'22'.repeat(56);assert.deepEqual(f.adapter.historicalReceipts(other),[]);
 assert.equal(f.adapter.rememberHistoricalReceipt(owner,{...quote.recoveryReceipt,openTxHash:'d'.repeat(64)}),false); // no rewrite
 assert.equal(publicHistoricalV3RecoveryReceipt({...quote.recoveryReceipt,policy:'3'.repeat(56)},payWalletPreviewOrigin),null);
 assert.deepEqual(publicHistoricalV3RecoveryReceipt(quote.recoveryReceipt,'https://stake-to-perk-preprod.vercel.app'),quote.recoveryReceipt);
 assert.equal(publicHistoricalV3RecoveryReceipt(quote.recoveryReceipt,'https://untrusted.example'),null);
 const fresh=historicalV3ReceiptCache({origin:()=>payWalletPreviewOrigin,storage:{get length(){return f.map.size;},key:i=>[...f.map.keys()][i],getItem:k=>f.map.get(k)??null,setItem:(k,v)=>f.map.set(k,v)}});
 assert.deepEqual(fresh.list(owner),[quote.recoveryReceipt]);
 const archiveKey=[...f.map.keys()].find(k=>k.includes(':recovery:'));f.map.set(archiveKey,JSON.stringify({...quote.recoveryReceipt,keeperPayment:'0'.repeat(56)}));
 assert.deepEqual(fresh.list(owner),[]); // malformed/tampered local metadata never passes pin
}
console.log('Historical Preview recovery receipt retained across release pause, terminal retirement and reload; exact original policy and owner isolation, immutable cache key, malformed/public origins denied; never signing authority.');

// The pre-existing pending record is itself only public recovery metadata;
// it can be exported even if prior app versions never persisted a cache row.
{
 const f=fixture(),oldPin=originalPreviewPayWalletPin,old={...quote.recoveryReceipt,...oldPin};
 const oldKey='dyad-preprod:pay-wallet-v3:pending:'+owner+':'+oldPin.policy;
 const pending={owner,scheme:'dyad-pay-wallet-v3',policy:oldPin.policy,walletId,action:'open',txHash:hash,expiresAtSlot:130,recoveryReceipt:old};
 f.map.set(oldKey,JSON.stringify(pending));
 assert.deepEqual(f.adapter.historicalReceipts(owner),[old]);
 assert.deepEqual(f.adapter.historicalReceipts('00'+'22'.repeat(56)),[]);
 assert.equal(f.adapter.rememberHistoricalReceipt(owner,quote.recoveryReceipt),true);
 assert.equal(f.adapter.historicalReceipts(owner).length,pin.policy===oldPin.policy?1:2);
 await assert.rejects(()=>f.adapter.quote(terms,intent,state),/pending-confirmation/);
 assert(f.map.has(oldKey));assert.equal(f.counts().dispatches,0);
}
console.log('Historical opening receipt fallback from protected local pending metadata, policy-specific cache and old pending new quote denial PASS');
