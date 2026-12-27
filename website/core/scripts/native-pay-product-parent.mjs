// Native Pay receipt-only parent. No signing, witness, or transaction submit.
// Quote archive, owner reservation, canonical Pay index and terminal proofs share
// the existing versioned catalog CAS. No new storage or ordinary public writer.
import {requirePreviewRowPolicy} from './pay-wallet-v3-pins.mjs';
import {randomBytes} from 'node:crypto';
import {Cardano} from '@cardano-sdk/core';
import {assertNativePayProductQuote,assertPinnedPayWalletV3Terms} from './pay-wallet-v3-guard.mjs';
import {pending as manualPending,validProof,validTerminal} from './native-manual-owner-schema.mjs';
import {isSelf,version,walletIdentity} from './evergreen-policy.mjs';
import {payProductIntent,payProductQuote,payProductStatusQuery} from '../../extras/v2.pay-receipt-wire.mjs';
import {productIdentityKeys as identityKeys,productConsentBytes} from '../../extras/v2.pay-product-transport.mjs';
import {allows,digest,exact,hash,need,owner,productParent,productVersion,same,scopeId,select} from './native-pay-product-rail.mjs';
const purpose=productVersion+':quote',challengePurpose=productVersion+':consent',slot=x=>Number.isSafeInteger(x)&&x>0;
import {pending,terminals,recovery,scopeOK,validRefs,receipt,result,idOK,sealedKeys,digests,linked,validNativeProductRows,nativeProductBlocks} from './native-pay-product-schema.mjs';
export {validNativeProductRows,nativeProductBlocks} from './native-pay-product-schema.mjs';
export function createNativeProductParent({config,walletChain,accounting,read,write,seal,open,verifyProof,proveTerminal,preparationFence,legacyBlocks,snapshot,requestDigest,clock=Date.now}){
 if(!walletChain||!accounting||![config,read,write,seal,open,verifyProof,proveTerminal,preparationFence,legacyBlocks,snapshot,clock,walletChain.clock,walletChain.wallSlot,walletChain.verifyNativeOwnerPreview].every(x=>typeof x==='function'))return null;
 const terms=walletChain.terms;try{assertPinnedPayWalletV3Terms(terms,productParent);}catch{return null;}
 const current=async()=>{const c=await read(true);need(c?.version!=null&&validNativeProductRows(c.state));return c;};
 const rows=c=>c.state.nativeProductIntents??[];
 const identity=(x,scope)=>need(idOK(x)&&same(select(x,identityKeys),select(scope,identityKeys)));
 const funded=s=>{const c=config();need(c?.writes&&c.release===s.release&&scopeId(s.owner)===c.ownerDigest&&allows(c.mode,s.action));return c.capability;};
 const usable=(state,key,member,ownTx)=>!nativeProductBlocks(state,key,ownTx)&&!preparationFence(state,member)&&!(state.nativeManualIntents??[]).some(r=>r.ownerKey===key&&manualPending.has(r.phase));
 const ownerState=(s,m)=>s?.owner===m.payment&&s.refund?.payment===m.payment&&s.refund?.stake===m.stake;
 const guardTime=async(r)=>{const h=await walletChain.clock(),wall=walletChain.wallSlot();need(h.slot>=r.validFromSlot&&wall>=h.slot&&wall-h.slot<=30&&wall+50<r.expiresAtSlot);return h;};
 async function commit(c,updated,old,payRows,guard){
  const state={...c.state,payWallets:payRows,nativeProductIntents:old?rows(c).map(r=>r===old?updated:r):[...rows(c),updated]};
  need(validNativeProductRows(state));await guard();need((await current()).version===c.version);await guard();
  need(await write(c.version,state)===true);await guard(); // Never retry uncertain CAS.
 }
 async function readySource(state,member,i,h,ownTx){
  const key=accounting.ownerKey(member),related=accounting.related(state,member);
  if(i.action==='open'){
   if(!ownTx){need(related.length<12&&(state.payWallets??[]).length<120);const records=await Promise.all(related.map(r=>accounting.inspect(r,h)));need(records.every(r=>!r.pending&&!r.blocking));}
   return {key,source:null,latest:null};
  }
  const source=related.find(r=>r.walletId===i.walletId&&r.key===key);need(source);
  const seen=await accounting.inspect(source,h),latest=seen.latest;
  need((!seen.pending||ownTx&&source.pending?.txHash===ownTx)&&latest?.confirmed&&!latest.closed&&latest.utxo&&ownerState(latest.state,member)&&walletChain.authentic(latest.state)&&await walletChain.verifyUnspent(latest)===true);
  return {key,source,latest};
 }
 function catalog(state,member,i){
  if(i.action!=='mandate')return {catalogTermsDigest:digest([productVersion,i])};
  const shop=state.shops.find(o=>o.id===i.shop&&o.public===true),offer=shop?.payOffers?.find(o=>o.id===i.tier&&o.enabled!==false);
  need(offer&&offer.lovelace===i.lovelace&&shop.address===i.recipientAddress&&!isSelf(member,walletIdentity(shop.address)));
  const revision=digest(['dyad-pay-wallet-v3',shop.id,shop.address,offer.id,offer.lovelace,String(version)]);
  return {shop,offer,revision,catalogTermsDigest:digest([revision,shop.name,offer.perks??'',30])};
 }
 function opened(x){
  need(scopeOK(x.scope)&&x.scope.policy===terms.policy&&x.scopeDigest===digest(x.scope)&&typeof x.ticket==='string'&&x.ticket.length<=206000&&scopeId(x.ticket)===x.scope.ticketDigest);identity(x,x.scope);funded(x.scope);
  const c=open(purpose,x.ticket,productParent);need(c&&c.expires>clock()&&same(c.scope,select(x.scope,sealedKeys))&&digest(c.intent)===x.scope.intentDigest&&c.preview.txHash===x.scope.txHash&&c.preview.expiresAtSlot===x.scope.expiresAtSlot);
  return c;
 }
 async function validate(x,guard,phase){
  const claim=opened(x),s=x.scope,member=walletIdentity(s.owner),c=await current(),key=accounting.ownerKey(member),r=rows(c).find(y=>y.txHash===s.txHash);
  need(r&&r.ownerDigest===scopeId(s.owner)&&r.ownerKey===key&&r.release===s.release&&r.nonce===s.nonce&&r.sealedScopeDigest===digest(claim.scope)&&r.ticketDigest===s.ticketDigest&&r.action===s.action&&r.walletId===s.walletId&&r.refs.expiresAtSlot===s.expiresAtSlot&&r.shop===(claim.intent.shop??null));
  requirePreviewRowPolicy(r,terms);
  const isReserved=['attempt','attempt-check'].includes(phase);
  need(isReserved?pending.has(r.phase)&&r.scopeDigest===x.scopeDigest&&linked(c.state,r):r.phase==='quoted');
  need(usable(c.state,key,member,s.txHash)&&catalog(c.state,member,claim.intent).catalogTermsDigest===s.catalogTermsDigest);
  if(s.action==='mandate')need(!await legacyBlocks(c.state,claim.intent.shop,member,s.walletId));
  const refs=await walletChain.verifyNativeOwnerPreview(claim.preview,claim.unsigned,s.owner);need(validRefs(refs)&&same(refs,r.refs));
  const h=await guardTime(refs),ready=await readySource(c.state,member,claim.intent,h,isReserved?s.txHash:null);
  if(s.action!=='open')need(ready.latest.txHash===r.sourceTx&&refs.normalRefs.includes(ready.latest.utxo.input.txHash+'#'+ready.latest.utxo.input.outputIndex));
  await guard();funded(s);need((await current()).version===c.version);return {claim,member,c,r,key,refs,h,...ready};
 }
 function compatibleQuote(x,cap,q,i){
  need(payProductQuote(q,i,cap,x.owner)&&q.policy===terms.policy&&BigInt(q.feeLovelace)<=1000000n&&BigInt(q.collateralAtRiskLovelace)<=1500000n&&(i.action==='close'||BigInt(q.balanceAfterLovelace)<=50000000n));
 }
 return async (phase,x,guard)=>{
  need(typeof guard==='function'&&idOK(x));await guard();
  if(phase==='quote'){
   need(exact(x,[...identityKeys,'intent'])&&payProductIntent(x.intent));const i=x.intent;need(i.action!=='open'||BigInt(i.lovelace)<=50000000n);
   const cap=funded({...x,action:i.action}),c=await current(),member=walletIdentity(x.owner),key=accounting.ownerKey(member),h=await walletChain.clock();need(hash(requestDigest)&&!rows(c).some(r=>r.requestDigest===requestDigest));
   need(usable(c.state,key,member)&&rows(c).length<64&&(recovery.has(i.action)||rows(c).filter(r=>!recovery.has(r.action)).length<48));
   // Rows are never evicted or overwritten. Quote response loss does not grant
   // consent; existing quote archive is sufficient for later exact status.
   const [{latest,source},live]=await Promise.all([readySource(c.state,member,i,h),snapshot(x.owner)]);
   need(live?.verifiedPreprod===true&&live.network==='preprod'&&live.address===x.owner&&Array.isArray(live.utxos)&&live.utxos.length<=32);
   const details=catalog(c.state,member,i),wallet=live.manualWallet??{networkId:0,changeAddress:x.owner,utxos:live.utxos};
   if(i.action==='mandate')need(!await legacyBlocks(c.state,i.shop,member,i.walletId));
   if(i.action==='cancel')need(latest.state.mandates.some(m=>m.shop===i.shop&&m.nonce===i.nonce&&m.enabled===true&&walletChain.authenticMandate(latest.state,m)));
   if(i.action==='close')need(latest.state.mandates.every(m=>!m.enabled));
   await guard();
   const packet=await walletChain.quote(i.action,{wallet,head:h,nativePayProduct:true,...(latest?{latest}:{}),...(i.action==='open'?{amount:i.lovelace}:{}),...(details.shop?select(details,['shop','offer','revision']):{}),...(i.action==='cancel'?select(i,['shop','nonce']):{})});
   const q={...packet.summary,nativeProduct:{version:productVersion,release:x.release,owner:x.owner,nonce:randomBytes(32).toString('hex'),catalogTermsDigest:details.catalogTermsDigest}};
   const prior=latest?{confirmed:true,unspent:true,address:terms.scriptAddress,assetPolicy:terms.policy,assetName:q.walletId,txHash:latest.utxo.input.txHash,outputIndex:latest.utxo.input.outputIndex,datumCbor:latest.utxo.output.plutusData,lovelace:String(latest.coin)}:null;
   need(assertNativePayProductQuote({quote:q,terms,intent:i,wallet,payerAddress:Cardano.Address.fromBytes(x.owner).toBech32(),priorLedger:prior},productParent)===true);
   if(i.action==='open')q.recoveryReceipt={version:1,network:q.network,scheme:q.scheme,policy:q.policy,scriptAddress:terms.scriptAddress,keeperPayment:terms.keeperPayment,walletId:q.walletId,openTxHash:q.txHash};
   const refs=await walletChain.verifyNativeOwnerPreview(packet.preview,q.unsignedCbor,x.owner);need(validRefs(refs)&&refs.validFromSlot===q.validFromSlot&&refs.expiresAtSlot===q.expiresAtSlot);
   await guardTime(refs);await guard();need(same(funded({...x,action:i.action}),cap));
   const scope={...select(x,identityKeys),network:'preprod',...select(q.nativeProduct,['nonce','catalogTermsDigest']),...select(q,['policy','walletId','action','txHash','expiresAtSlot']),kind:'pay-wallet-v3',quoteDigest:digest(q),intentDigest:digest(i)};
   const expires=clock()+(q.expiresAtSlot-walletChain.wallSlot()-50)*1000;need(expires>clock()&&expires<=clock()+70000);
   const ticket=seal(purpose,{origin:productParent,expires,scope,preview:packet.preview,unsigned:q.unsignedCbor,intent:i});
   const reply={...q,ticket};compatibleQuote(x,cap,reply,i);
   // Exact scope/ref archive is committed before response, but it is not a
   // Pay reservation. No raw address/credential, ticket, CBOR or proof stored.
   const entry={policy:terms.policy,ownerDigest:scopeId(x.owner),ownerKey:key,release:x.release,nonce:scope.nonce,sealedScopeDigest:digest(scope),ticketDigest:scopeId(ticket),txHash:q.txHash,action:i.action,walletId:q.walletId,shop:i.shop??null,refs,sourceTx:latest?.txHash??null,previousPending:source?.pending??null,requestDigest,phase:'quoted',scopeDigest:null,reservationId:null,displayDigest:null,challengeDigest:null,consentDigest:null,witnessDigest:null,signedDigest:null,journalDigest:null,proof:null};
   need(!rows(c).some(r=>r.txHash===q.txHash||r.nonce===scope.nonce));
   await commit(c,entry,null,c.state.payWallets??[],guard);await guardTime(refs);await guard();return reply;
  }
  if(phase==='ticket'){
   need(exact(x,[...identityKeys,'ticket'])&&typeof x.ticket==='string');
   const y=open(purpose,x.ticket,productParent);need(y?.scope&&y.scope.policy===terms.policy);identity(x,y.scope);funded(y.scope);
   const c=await current(),r=rows(c).find(z=>z.txHash===y.scope.txHash);
   need(r&&r.ownerDigest===scopeId(x.owner)&&r.sealedScopeDigest===digest(y.scope)&&r.ticketDigest===scopeId(x.ticket)&&['quoted','reserved','attempted'].includes(r.phase));requirePreviewRowPolicy(r,terms);await guard();return {scope:y.scope,expiresAt:y.expires};
  }
  if(phase==='challenge'){
   need(exact(x,[...identityKeys,'scope','scopeDigest','ticket','displayDigest'])&&hash(x.displayDigest));
   const {claim,refs}=await validate(x,guard,phase);const expires=Math.min(clock()+30000,claim.expires);need(expires>clock());
   const challenge=seal(challengePurpose,{origin:productParent,expires,nonce:randomBytes(32).toString('hex'),scopeDigest:x.scopeDigest,displayDigest:x.displayDigest,ticketDigest:x.scope.ticketDigest,sessionBinding:x.sessionBinding});
   await guardTime(refs);await guard();return {challenge,expiresAt:expires};
  }
  if(phase==='reserve'){
   need(exact(x,[...identityKeys,'scope','scopeDigest','consentDigest','displayDigest','ticket','challenge','proof'])&&hash(x.consentDigest)&&hash(x.displayDigest)&&validProof(x.proof)&&x.consentDigest===digest(x.proof));
   const challenge=open(challengePurpose,x.challenge,productParent);
   need(challenge&&challenge.scopeDigest===x.scopeDigest&&challenge.displayDigest===x.displayDigest&&challenge.ticketDigest===x.scope.ticketDigest&&challenge.sessionBinding===x.sessionBinding&&hash(challenge.nonce));
   const {claim,c,r,key,source,latest,refs}=await validate(x,guard,phase);
   const challengeDigest=scopeId(x.challenge);need(await verifyProof(x.proof,x.owner,Buffer.from(productConsentBytes({scopeDigest:x.scopeDigest,displayDigest:x.displayDigest,challengeDigest})))===true);
   need(clock()<challenge.expires);const payRows=c.state.payWallets??[],reservationId=digest([x.scope.nonce,x.scopeDigest,x.scope.ticketDigest,challengeDigest]);
   if(!source)need(!payRows.some(y=>y.walletId===r.walletId)&&payRows.length<120);
   if(source)need(same(source.pending??null,r.previousPending)&&latest.txHash===r.sourceTx);
   const next={...r,phase:'reserved',scopeDigest:x.scopeDigest,reservationId,displayDigest:x.displayDigest,challengeDigest,consentDigest:x.consentDigest};
   const pay=source?payRows.map(p=>p===source?{...p,pending:{txHash:r.txHash,fromTx:r.sourceTx,until:r.refs.expiresAtSlot,action:r.action,...(r.shop?{shop:r.shop}:{})}}:p):[...payRows,{walletId:r.walletId,key,policy:terms.policy,openTxHash:r.txHash,until:r.refs.expiresAtSlot}];
   need(linked({payWallets:pay},next));await guardTime(refs);await guard();funded(x.scope);need(clock()<challenge.expires);await commit(c,next,r,pay,async()=>{await guard();funded(x.scope);need(clock()<challenge.expires&&walletChain.wallSlot()+50<refs.expiresAtSlot);});await guardTime(refs);await guard();const again=await current();need(rows(again).some(y=>same(y,next))&&linked(again.state,next));return result(next,'reserved',['reservationId','consentDigest']);
  }
  if(phase==='attempt'||phase==='attempt-check'){
   need(exact(x,[...identityKeys,'scope','scopeDigest','ticket',...digests])&&digests.every(k=>hash(x[k])));
   const {r,c,refs}=await validate(x,guard,phase);need(r.reservationId===x.reservationId&&r.consentDigest===x.consentDigest&&x.journalDigest===digest({scopeDigest:x.scopeDigest,...select(x,digests.slice(0,-1))}));
   if(phase==='attempt'){
    need(r.phase==='reserved');await guardTime(refs);funded(x.scope);
    // Attested by current isolated signer service over exact journal digests.
    // Exactly one CAS winner, no retry or replay dispatch permission.
    await commit(c,{...r,phase:'attempted',...select(x,digests)},r,c.state.payWallets??[],async()=>{await guard();funded(x.scope);need(walletChain.wallSlot()+50<refs.expiresAtSlot);});
   }else need(r.phase==='attempted'&&digests.every(k=>x[k]===r[k])&&(await current()).version===c.version);
   await guardTime(refs);await guard();const again=await current(),last=rows(again).find(y=>y.txHash===r.txHash);need(last?.phase==='attempted'&&last.scopeDigest===x.scopeDigest&&digests.every(k=>last[k]===x[k])&&linked(again.state,last)&&usable(again.state,r.ownerKey,walletIdentity(x.owner),r.txHash)&&catalog(again.state,walletIdentity(x.owner),opened(x).intent).catalogTermsDigest===x.scope.catalogTermsDigest&&(phase==='attempt'||again.version===c.version));return result(x,'attempted',digests);
  }
  need(phase==='status'&&exact(x,[...identityKeys,'query'])&&payProductStatusQuery(x.query));
  const q=x.query,c=await current(),key=accounting.ownerKey(walletIdentity(x.owner)),r=rows(c).find(y=>y.txHash===q.txHash);
  if(!r||r.ownerDigest!==scopeId(x.owner)||r.ownerKey!==key||r.action!==q.action||r.refs.expiresAtSlot!==q.expiresAtSlot)return {receipt:receipt(q,'unknown'),proof:null};
  const terminalResult=(row)=>({receipt:receipt(q,row.phase),proof:{...row.proof,state:row.phase,...row.refs,scopeDigest:row.scopeDigest??row.sealedScopeDigest}});
  if(terminals.has(r.phase)){await guard();return terminalResult(r);}
  requirePreviewRowPolicy(r,terms);
  const proof=await proveTerminal({...r.refs,txHash:q.txHash});
  if(!validTerminal(proof)||proof.txHash!==q.txHash||proof.state==='expired-unconfirmed'&&proof.observedAtSlot<=r.refs.expiresAtSlot+120)return {receipt:receipt(q,'pending'),proof:null};
  let payRows=c.state.payWallets??[],nextPhase=proof.state;
  if(r.phase==='quoted'){
   // No witness permission ever issued. Exact original expiry+120, absence,
   // source proof plus atomic tombstone; late reserve cannot win after CAS.
   if(proof.state!=='expired-unconfirmed')return {receipt:receipt(q,'unknown'),proof:null};
   nextPhase='absent-never-reserved';
  }else{
   const pay=linked(c.state,r);need(pay);requirePreviewRowPolicy(pay,terms);
   if(proof.state!=='confirmed'){
    if(r.action==='open')payRows=payRows.filter(y=>y!==pay);
    else {
     const observed=await walletChain.observe(pay.walletId);
     need(observed.latest?.confirmed&&!observed.latest.closed&&observed.latest.txHash===r.sourceTx&&walletChain.authentic(observed.latest.state)&&await walletChain.verifyUnspent(observed.latest)===true);
     payRows=payRows.map(y=>y===pay?{...y,pending:r.previousPending}:y);
    }
   }
  }
  const next={...r,phase:nextPhase,proof};await commit(c,next,r,payRows,guard);return terminalResult(next);
 };
}
