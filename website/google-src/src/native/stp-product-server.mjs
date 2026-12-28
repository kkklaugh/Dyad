import {createHash,createPublicKey,verify} from 'node:crypto';
import {stpExact,stpHash,stpIntent,stpScope,stpQuote,stpCanonical,stpConsentBytes,stpModeAllows,stpCapability,stpStatusQuery,stpReceipt} from '../../../extras/v2.stp-product-wire.mjs';
import {checkStpBinding,verifyStpLocalSigned} from './stp-product-policy.mjs';
import {verifyWalletProof} from '../wallet-proof.mjs';
const need=x=>{if(!x)throw Error('native-stp-product-denied');},sha=x=>createHash('sha256').update(x).digest('hex'),D=x=>sha(stpCanonical(x));
const same=(a,b)=>stpCanonical(a)===stpCanonical(b),fields=(x,ks)=>Object.fromEntries(ks.map(k=>[k,x[k]]));
const ids=['owner','credentialId','verificationVersion'],proofs=['reservationId','consentDigest','witnessDigest','signedDigest'];
const phase=(x,p,e={})=>({phase:p,scopeDigest:x.scopeDigest,...e});
const ed=(pub,msg,sig)=>verify(null,msg,createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(pub)]),format:'der',type:'spki'}),sig);
export function createStpProductServer({session,recoverySession,parent,ledger,journal,provider,clock=Date.now}={}){
 if(![session,recoverySession,ledger?.verify,ledger?.terminal,ledger?.protocol,provider?.submitExact].every(f=>typeof f==='function')||!['quote','ticket','challenge','reserve','attempt','attemptCheck','status'].every(k=>typeof parent?.[k]==='function')||!['begin','read','transition','settle'].every(k=>typeof journal?.[k]==='function'))return null;
 const current=async(x,opts={},read=false)=>{need(stpExact(x,ids));opts.signal?.throwIfAborted();const s=await (read?recoverySession:session)(x,opts);need(s&&same(fields(s,ids),x)&&s.network==='preprod'&&s.passkeyVerified===true&&s.stageProductOnly===true&&(read||s.recoveryReady===true)&&stpHash(s.sessionBinding)&&stpCapability(s.capability)&&typeof s.sessionId==='string');opts.signal?.throwIfAborted();return s;};
 const auth=async(x,opt)=>{need(stpScope(x.scope)&&D(x.scope)===x.scopeDigest);const s=await current(fields(x.scope,ids),opt);need(s.sessionBinding===x.scope.sessionBinding&&s.capability.release===x.scope.release&&stpModeAllows(s.capability,x.scope.action));return s;};
 async function fresh(x,row,opt){
  const s=await auth(x,opt),e=row.envelope;
  need(stpExact(e,['kind','quote','ticket'])&&e.kind==='stake-to-perk'&&stpQuote(e.quote,e.quote.intent));
  checkStpBinding({identity:{...fields(s,ids),sessionBinding:s.sessionBinding,release:s.capability.release},scope:x.scope,scopeDigest:x.scopeDigest,quote:e.quote,ticket:e.ticket});
  const ticket=await parent.ticket({scope:x.scope,scopeDigest:x.scopeDigest,ticket:e.ticket},opt);
  need(stpExact(ticket,['scope','expiresAt','markerAttested'])&&same(ticket.scope,x.scope)&&Number.isSafeInteger(ticket.expiresAt)&&clock()<ticket.expiresAt&&ticket.markerAttested===(x.scope.action==='join'));
  const verified=await ledger.verify({scope:x.scope,scopeDigest:x.scopeDigest,envelope:e,markerAttested:ticket.markerAttested},opt);
  need(verified?.txHash===x.scope.txHash&&same(verified.refs,e.quote.refs)&&verified.display?.kind==='stake-to-perk');
  if(row.displayDigest??x.displayDigest)need(D(verified.display)===(row.displayDigest??x.displayDigest));
  await auth(x,opt);return verified;
 }
 async function read(x,expected,opt){
  need(proofs.every(k=>stpHash(x[k])));await auth(x,opt);
  const r=await journal.read(x.scopeDigest);need(r?.phase===expected&&r.scopeDigest===x.scopeDigest&&same(r.scope,x.scope)&&r.reservationId===x.reservationId&&r.consentDigest===x.consentDigest);
  if(expected!=='pre-witness')need([...proofs,'journalDigest'].every(k=>r[k]===x[k]));return r;
 }
 async function signed(x,r,opt){
  const q=r.envelope.quote,verified=await verifyStpLocalSigned({unsigned:q.unsignedCbor,signed:x.signed,owner:x.scope.owner,txHash:x.scope.txHash,verifyEd25519:ed,protocol:await ledger.protocol(opt)});
  need(typeof x.witness==='string'&&x.witness.length<=512&&sha(x.witness)===x.witnessDigest&&verified.witnessDigest===x.witnessDigest&&verified.signedDigest===x.signedDigest);return verified;
 }
 return Object.freeze({
  current:(x,opt)=>current(x,opt),
  async quote(x,opt){
   need(stpExact(x,[...ids,'sessionBinding','intent'])&&stpIntent(x.intent));const s=await current(fields(x,ids),opt);
   need(s.sessionBinding===x.sessionBinding&&stpModeAllows(s.capability,x.intent.action));const p=await parent.quote({intent:x.intent},opt);
   // The authenticated parent has already independently verified the
   // unsigned quote and its display. The browser independently verifies the
   // exact same body/display before consent. No duplicate full proof before
   // review; challenge/reserve/prepare/attempt/dispatch still reverify it.
   need(stpExact(p,['quote','scope','scopeDigest','ticket','display'])&&stpQuote(p.quote,x.intent));
   const after=await auth(p,opt);need(after.sessionBinding===s.sessionBinding);
   checkStpBinding({identity:{...fields(after,ids),sessionBinding:after.sessionBinding,release:after.capability.release},scope:p.scope,scopeDigest:p.scopeDigest,quote:p.quote,ticket:p.ticket});
   const d=p.display;need(stpExact(d,['kind','action','network','owner','merchant','merchantName','hybrid','shop','tier','principalLovelace','activationMode','activationLovelace','feeLovelace','refundLovelace','expiresAtSlot','access'])&&d.kind==='stake-to-perk'&&d.action===p.quote.action&&d.network==='preprod'&&d.principalLovelace===p.quote.intent.principalLovelace&&d.activationLovelace===p.quote.terms.activationLovelace&&d.feeLovelace===p.quote.feeLovelace&&d.expiresAtSlot===p.quote.refs.expiresAtSlot);return p;
  },
  async challenge(x,opt){
   need(stpExact(x,['scope','scopeDigest','displayDigest','envelope'])&&stpHash(x.displayDigest));
   const s=await auth(x,opt),e=x.envelope;
   need(stpExact(e,['kind','quote','ticket'])&&e.kind==='stake-to-perk'&&stpQuote(e.quote,e.quote.intent));
   checkStpBinding({identity:{...fields(s,ids),sessionBinding:s.sessionBinding,release:s.capability.release},scope:x.scope,scopeDigest:x.scopeDigest,quote:e.quote,ticket:e.ticket});
   return parent.challenge({scope:x.scope,scopeDigest:x.scopeDigest,displayDigest:x.displayDigest,ticket:e.ticket},opt);
  },
  async reserve(x,opt){
   need(stpExact(x,['scope','scopeDigest','consentDigest','displayDigest','challenge','consentProof','envelope'])&&stpHash(x.consentDigest)&&stpHash(x.displayDigest)&&typeof x.challenge==='string'&&x.challenge.length<=4096);
   await fresh(x,x,opt);need(D(x.consentProof)===x.consentDigest&&verifyWalletProof(x.consentProof,x.scope.owner,Buffer.from(stpConsentBytes({scopeDigest:x.scopeDigest,displayDigest:x.displayDigest,challengeDigest:sha(x.challenge)}))));
   const {consentProof,challenge,...draft}=x;need(await journal.begin({...draft,phase:'reserving'}));const r=await parent.reserve({scope:x.scope,scopeDigest:x.scopeDigest,displayDigest:x.displayDigest,consentDigest:x.consentDigest,challenge,proof:consentProof,ticket:x.envelope.ticket},opt);
   need(stpExact(r,['phase','scopeDigest','reservationId','consentDigest'])&&r.phase==='reserved'&&r.scopeDigest===x.scopeDigest&&r.consentDigest===x.consentDigest&&stpHash(r.reservationId));await auth(x,opt);need(await journal.transition(x.scopeDigest,'reserving',{phase:'pre-witness',reservationId:r.reservationId}));return phase(x,'pre-witness',fields(r,['reservationId','consentDigest']));
  },
  async prepare(x,opt){
   need(stpExact(x,['scope','scopeDigest',...proofs,'signed','witness']));const r=await read(x,'pre-witness',opt);await signed(x,r,opt);
   const d=fields(x,proofs),journalDigest=D({scopeDigest:x.scopeDigest,...d});need(await journal.transition(x.scopeDigest,'pre-witness',{phase:'prepared',...d,journalDigest}));return phase(x,'prepared',{...d,journalDigest});
  },
  async attempt(x,opt){
   need(stpExact(x,['scope','scopeDigest',...proofs,'journalDigest']));const r=await read(x,'prepared',opt);need(await journal.transition(x.scopeDigest,'prepared',{phase:'attempt-requested'}));
   const a=await parent.attempt({...x,ticket:r.envelope.ticket},opt),d=fields(x,[...proofs,'journalDigest']);need(same(a,phase(x,'attempted',d)));await auth(x,opt);need(await journal.transition(x.scopeDigest,'attempt-requested',{phase:'attempted'}));return phase(x,'attempted',d);
  },
  async dispatch(x,opt={}){
   need(stpExact(x,['scope','scopeDigest',...proofs,'journalDigest','signed','witness']));const r=await read(x,'attempted',opt);await signed(x,r,opt);
   const {signed:bytes,witness,...args}=x,expected=phase(x,'attempted',fields(x,[...proofs,'journalDigest'])),check={...args,ticket:r.envelope.ticket};
   const guard=async()=>{
    const s=await auth(x,opt),e=r.envelope;
    need(stpExact(e,['kind','quote','ticket'])&&e.kind==='stake-to-perk'&&stpQuote(e.quote,e.quote.intent));
    checkStpBinding({identity:{...fields(s,ids),sessionBinding:s.sessionBinding,release:s.capability.release},scope:x.scope,scopeDigest:x.scopeDigest,quote:e.quote,ticket:e.ticket});
    const [ticket,att]=await Promise.all([parent.ticket({scope:x.scope,scopeDigest:x.scopeDigest,ticket:e.ticket},opt),parent.attemptCheck(check,opt)]);
    need(stpExact(ticket,['scope','expiresAt','markerAttested'])&&same(ticket.scope,x.scope)&&Number.isSafeInteger(ticket.expiresAt)&&clock()<ticket.expiresAt&&ticket.markerAttested===(x.scope.action==='join')&&same(att,expected));
    await auth(x,opt);need(await journal.transition(x.scopeDigest,'attempted',{phase:'dispatch-started'}));opt.signal?.throwIfAborted();
   };
   const hash=await provider.submitExact({signed:bytes,hash:x.scope.txHash,expiresAtSlot:x.scope.expiresAtSlot,guard,signal:opt.signal});need(hash===x.scope.txHash&&await journal.transition(x.scopeDigest,'dispatch-started',{phase:'submitted'}));return {kind:'stake-to-perk',action:x.scope.action,txHash:hash,status:'submitted'};
  },
  async status(x,opt){
   need(stpExact(x,[...ids,'sessionBinding','query'])&&stpStatusQuery(x.query));const s=await current(fields(x,ids),opt,true);need(x.sessionBinding===s.sessionBinding);
   const o=await parent.status({query:x.query},opt),r=o?.receipt;need(stpReceipt(r)&&r.action===x.query.action&&r.txHash===x.query.txHash&&!['submitted','declined'].includes(r.status));
   if(!['pending','unknown'].includes(r.status)){const proof=await ledger.terminal({owner:x.owner,query:x.query,receipt:r,proof:o.proof},opt);need(proof?.owner===x.owner&&proof.txHash===r.txHash&&proof.status===r.status&&stpHash(proof.digest)&&same(await current(fields(x,ids),opt,true),s)&&await journal.settle({owner:x.owner,query:x.query,proof}));}
   opt?.signal?.throwIfAborted();return r;
  }
 });
}
