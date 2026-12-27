// Dormant receipt-only lifecycle. Mount only with a separately verified
// STP release, signer S2S discriminator and independent fresh proof adapters.
import {createHash,randomBytes} from 'node:crypto';
import {stpExact,stpHash,stpId,stpIntent,stpScope,stpQuote,stpCanonical,stpConsentBytes,stpKind,stpVersion,stpIdentityKeys,stpActions,stpProductValiditySlots} from '../../extras/v2.stp-product-wire.mjs';
import {validNativeProductRows,nativeProductBlocks} from './native-pay-product-schema.mjs';
import {validStpProductRow} from './native-stp-product-schema.mjs';
import {validProof,validTerminal,pending as manualPending} from './native-manual-owner-schema.mjs';
import {walletIdentity} from './evergreen-policy.mjs';
import {stpAttemptReceipt} from './native-stp-product-proof.mjs';
const need=x=>{if(!x)throw Error('native-stp-product-parent-denied');};
const sha=x=>createHash('sha256').update(x).digest('hex'),digest=x=>sha(stpCanonical(x));
const same=(a,b)=>stpCanonical(a)===stpCanonical(b),select=(x,k)=>Object.fromEntries(k.map(y=>[y,x[y]]));
const purpose=stpVersion+':quote',consentPurpose=stpVersion+':consent';
const attempt=['reservationId','consentDigest','witnessDigest','signedDigest','journalDigest'];
const pending=new Set(['reserved','attempted']),terminal=new Set(['confirmed','expired-unconfirmed','absent-never-reserved']);
const result=(r,phase,keys)=>({phase,scopeDigest:r.scopeDigest,...select(r,keys)});
const status=(q,state)=>({kind:stpKind,action:q.action,txHash:q.txHash,status:state});
const isQuery=x=>stpExact(x,['kind','action','txHash','expiresAtSlot'])&&x.kind===stpKind&&stpActions.includes(x.action)&&stpHash(x.txHash)&&Number.isSafeInteger(x.expiresAtSlot)&&x.expiresAtSlot>0;
export function createNativeStpProductParent({config,origin,read,write,ownerKey,preparationFence,legacyPending,buildQuote,verifyFresh,seal,open,verifyProof,proveTerminal,clock=Date.now,requestDigest}){
 if(typeof origin!=='string'||![config,read,write,ownerKey,preparationFence,legacyPending,buildQuote,verifyFresh,seal,open,verifyProof,proveTerminal,clock].every(f=>typeof f==='function'))return null;
 const rows=c=>c.state.nativeProductIntents??[];
 async function current(){const c=await read(true);need(c?.version!=null&&validNativeProductRows(c.state));return c;}
 async function funded(x,action,readOnly=false){
  const z=await config();need(z?.status===true&&z.release===x.release&&z.ownerDigest===sha(x.owner)&&(readOnly||z.writes===true&&(z.mode==='active'||z.mode==='recovery'&&action==='exit')));return z;
 }
 const key=x=>{const member=walletIdentity(x.owner),k=member&&ownerKey(member);need(stpHash(k));return {member,k};};
 const usable=async(state,member,k,tx)=>!nativeProductBlocks(state,k,tx)&&!preparationFence(state,member)&&!await legacyPending(state,member)&&!(state.nativeManualIntents??[]).some(r=>r.ownerKey===k&&manualPending.has(r.phase));
 async function commit(c,next,old,g){
  need(validStpProductRow(next));const state={...c.state,nativeProductIntents:old?rows(c).map(r=>r===old?next:r):[...rows(c),next]};
  need(validNativeProductRows(state));await g();need((await current()).version===c.version);await g();
  need(await write(c.version,state)===true);await g();need(rows(await current()).some(r=>same(r,next)));
 }
 const link=(q,x,nonce,ticket)=>({...select(x,stpIdentityKeys),version:stpVersion,network:'preprod',kind:stpKind,action:q.action,nonce,intentDigest:digest(q.intent),termsDigest:digest(q.terms),quoteDigest:digest(q),txHash:q.txHash,expiresAtSlot:q.refs.expiresAtSlot,ticketDigest:sha(ticket)});
 const wall=()=>Math.floor(clock()/1000)-1655683200;
 function time(q){need(wall()>=q.issuedAtSlot-10&&wall()+50<q.refs.expiresAtSlot);}
 async function validate(x,g,phase){
  need(stpScope(x.scope)&&x.scopeDigest===digest(x.scope)&&same(select(x,stpIdentityKeys),select(x.scope,stpIdentityKeys))&&typeof x.ticket==='string'&&sha(x.ticket)===x.scope.ticketDigest);
  const c0=open(purpose,x.ticket,origin),s=x.scope,q=c0?.quote;
  need(c0&&q&&stpQuote(q,q.intent)&&q.owner===x.owner&&same(s,link(q,x,c0.nonce,x.ticket)));await funded(x,q.action);
  const {member,k}=key(x),c=await current(),r=rows(c).find(y=>y.txHash===s.txHash);
  need(r?.kind===stpKind&&r.ownerDigest===sha(x.owner)&&r.ownerKey===k&&r.release===s.release&&r.nonce===s.nonce&&r.scopeDigest===x.scopeDigest&&r.ticketDigest===s.ticketDigest&&same(r.refs,q.refs)&&r.action===q.action&&(phase==='ticket'?r.phase==='quoted'||pending.has(r.phase):phase.startsWith('attempt')?pending.has(r.phase):r.phase==='quoted'));
  need(await usable(c.state,member,k,s.txHash));time(q);
  let checked=null;
  if(phase!=='ticket'){
   checked=await verifyFresh({state:c.state,identity:select(x,stpIdentityKeys),scope:s,scopeDigest:x.scopeDigest,quote:q,ticket:x.ticket});
   need(checked?.txHash===q.txHash&&same(checked.refs,q.refs)&&checked.display?.kind===stpKind);
  }
  await g();await funded(x,q.action);time(q);need((await current()).version===c.version);return {r,c,q,checked,member,k};
 }
 return async(phase,x,g)=>{
  need(stpId(x)&&typeof g==='function');await g();
  if(phase==='quote'){
   need(stpExact(x,[...stpIdentityKeys,'intent'])&&stpIntent(x.intent));await funded(x,x.intent.action);
   const {member,k}=key(x),c=await current();need(await usable(c.state,member,k)&&stpHash(requestDigest)&&!rows(c).some(r=>r.requestDigest===requestDigest)&&rows(c).length<64&&(x.intent.action==='exit'||rows(c).filter(r=>!['exit','close','cancel'].includes(r.action)).length<48));
   const q=await buildQuote({state:c.state,identity:select(x,stpIdentityKeys),intent:x.intent});need(stpQuote(q,x.intent)&&q.owner===x.owner);time(q);
   const nonce=randomBytes(32).toString('hex'),expires=clock()+(q.refs.expiresAtSlot-wall()-50)*1000;need(expires>clock()&&expires<=clock()+(stpProductValiditySlots-40)*1000);
   const ticket=seal(purpose,{origin,expires,nonce,quote:q}),scope=link(q,x,nonce,ticket),scopeDigest=digest(scope);
   const checked=await verifyFresh({state:c.state,identity:select(x,stpIdentityKeys),scope,scopeDigest,quote:q,ticket});
   need(checked?.txHash===q.txHash&&same(checked.refs,q.refs)&&checked.display?.kind===stpKind&&!rows(c).some(r=>r.txHash===q.txHash||r.nonce===nonce));
   const r={kind:stpKind,version:stpVersion,ownerDigest:sha(x.owner),ownerKey:k,release:x.release,nonce,scopeDigest,ticketDigest:sha(ticket),txHash:q.txHash,action:q.action,refs:q.refs,requestDigest,phase:'quoted',reservationId:null,displayDigest:null,challengeDigest:null,consentDigest:null,witnessDigest:null,signedDigest:null,journalDigest:null,proof:null};
   await commit(c,r,null,async()=>{await g();await funded(x,q.action);time(q);});return {quote:q,scope,scopeDigest,ticket,display:checked.display};
  }
  if(phase==='ticket'){
   need(stpExact(x,[...stpIdentityKeys,'scope','scopeDigest','ticket']));
   const {q}=await validate(x,g,phase),claim=open(purpose,x.ticket,origin);
   need(claim);await g();return {scope:x.scope,expiresAt:claim.expires,markerAttested:q.action==='join'};
  }
  if(phase==='challenge'){
   need(stpExact(x,[...stpIdentityKeys,'scope','scopeDigest','ticket','displayDigest'])&&stpHash(x.displayDigest));
   const {q,checked}=await validate(x,g,phase);need(x.displayDigest===digest(checked.display));
   const expires=Math.min(clock()+30000,clock()+(q.refs.expiresAtSlot-wall()-50)*1000);need(expires>clock());
   const challenge=seal(consentPurpose,{origin,expires,nonce:randomBytes(32).toString('hex'),scopeDigest:x.scopeDigest,displayDigest:x.displayDigest,ticketDigest:x.scope.ticketDigest,sessionBinding:x.sessionBinding});await g();return {challenge,expiresAt:expires};
  }
  if(phase==='reserve'){
   need(stpExact(x,[...stpIdentityKeys,'scope','scopeDigest','ticket','displayDigest','consentDigest','challenge','proof'])&&validProof(x.proof)&&x.consentDigest===digest(x.proof));
   const {r,c,q,checked}=await validate(x,g,phase);need(x.displayDigest===digest(checked.display));
   const ch=open(consentPurpose,x.challenge,origin);need(ch&&ch.scopeDigest===x.scopeDigest&&ch.displayDigest===x.displayDigest&&ch.ticketDigest===x.scope.ticketDigest&&ch.sessionBinding===x.sessionBinding&&stpHash(ch.nonce));
   const challengeDigest=sha(x.challenge),reservationId=digest([q.txHash,x.scope.nonce,x.scopeDigest,challengeDigest]);
   need(await verifyProof(x.proof,x.owner,Buffer.from(stpConsentBytes({scopeDigest:x.scopeDigest,displayDigest:x.displayDigest,challengeDigest})))===true);
   const next={...r,phase:'reserved',displayDigest:x.displayDigest,challengeDigest,consentDigest:x.consentDigest,reservationId};
   await commit(c,next,r,async()=>{await g();await funded(x,q.action);time(q);need(clock()<ch.expires);});return result(next,'reserved',['reservationId','consentDigest']);
  }
  if(phase==='attempt'||phase==='attempt-check'){
   need(stpExact(x,[...stpIdentityKeys,'scope','scopeDigest','ticket',...attempt])&&stpAttemptReceipt(select(x,['scopeDigest',...attempt])));
   const {r,c,q}=await validate(x,g,phase);need(r.reservationId===x.reservationId&&r.consentDigest===x.consentDigest);
   if(phase==='attempt'){need(r.phase==='reserved');await commit(c,{...r,phase:'attempted',...select(x,attempt)},r,async()=>{await g();await funded(x,q.action);time(q);});}
   else need(r.phase==='attempted'&&attempt.every(k=>x[k]===r[k])&&(await current()).version===c.version);
   await g();await funded(x,q.action);time(q);const again=await current(),last=rows(again).find(y=>y.txHash===r.txHash);need(last?.phase==='attempted'&&last.scopeDigest===x.scopeDigest&&attempt.every(k=>last[k]===x[k])&&await usable(again.state,walletIdentity(x.owner),r.ownerKey,r.txHash)&&(phase==='attempt'||again.version===c.version));return result(x,'attempted',attempt);
  }
  need(phase==='status'&&stpExact(x,[...stpIdentityKeys,'query'])&&isQuery(x.query));await funded(x,x.query.action,true);
  const q=x.query,c=await current(),{k}=key(x),r=rows(c).find(y=>y.txHash===q.txHash);
  if(r?.kind!==stpKind||r.ownerDigest!==sha(x.owner)||r.ownerKey!==k||r.action!==q.action||r.refs.expiresAtSlot!==q.expiresAtSlot)return {receipt:status(q,'unknown'),proof:null};
  const done=t=>({receipt:status(q,t.phase),proof:{...t.proof,state:t.phase,...t.refs,scopeDigest:t.scopeDigest}});
  if(terminal.has(r.phase)){await g();return done(r);}
  const proof=await proveTerminal({...r.refs,txHash:q.txHash});
  if(!validTerminal(proof)||!['confirmed','expired-unconfirmed'].includes(proof.state)||proof.collateralSpent!==false||proof.txHash!==q.txHash||proof.state==='expired-unconfirmed'&&proof.observedAtSlot<=r.refs.expiresAtSlot+120)return {receipt:status(q,'pending'),proof:null};
  if(proof.state==='confirmed'&&r.phase!=='attempted')return {receipt:status(q,'unknown'),proof:null};
  const next={...r,phase:r.phase==='quoted'?'absent-never-reserved':proof.state,proof};await commit(c,next,r,async()=>{await g();await funded(x,q.action,true);});return done(next);
 };
}
