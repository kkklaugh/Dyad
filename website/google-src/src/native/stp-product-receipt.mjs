// Browser-local (signer origin only). Parent storefront only sees a typed
// action receipt; no quoted CBOR, consent signature or witness is returned.
import {stpSelection,stpSelectionMatches,stpIntent,stpQuote,stpScope,stpModeAllows,stpCapability,stpCanonical,stpConsentBytes,stpStatusQuery,stpReceipt,stpExact,stpHash,stpPending} from '../../../extras/v2.stp-product-wire.mjs';
import {checkStpBinding} from './stp-product-policy.mjs';
import {productDigest} from './v3-pay-product-receipt.mjs';
const need=x=>{if(!x)throw Error('native-stp-product-denied');};
const D=x=>productDigest(stpCanonical(x)),same=(a,b)=>stpCanonical(a)===stpCanonical(b);
const id=a=>({owner:a.owner,credentialId:a.credentialId,verificationVersion:a.verificationVersion});
export function createStpProductReceipt(authority){
 if(!authority||!['current','currentRead','resolve','quote','challenge','reserve','prepare','attempt','dispatch','status','pending'].every(k=>typeof authority[k]==='function'))return null;
 async function current(a,c,reading=false,prequote=false){
  const checked=async(where)=>{
   try{await (reading?a.checkRead():a.check({prequote}));a.signal.throwIfAborted();}
   catch(e){
    if(a.signal.aborted||e?.name==='AbortError')throw Error('native-stp-current-aborted');
    if(e?.message==='native-wallet-identity-hidden')throw Error('native-stp-current-hidden');
    throw Error('native-stp-current-'+where);
   }
  };
  await checked('precheck');
  const s=await (reading?authority.currentRead:authority.current)(id(a),{signal:a.signal});
  if(a.signal.aborted)throw Error('native-stp-current-aborted');
  if(!reading&&!prequote&&globalThis.document?.hidden)throw Error('native-stp-current-hidden');
  if(s?.sessionId!==a.sessionId)throw Error('native-stp-current-session');
  if(!stpHash(s.sessionBinding))throw Error('native-stp-current-binding');
  if(!reading&&s.owner!==a.owner)throw Error('native-stp-current-owner');
  if(!reading&&(!stpCapability(s.capability)||!same(s.capability,c)))throw Error('native-stp-current-capability');
  return s.sessionBinding;
 }
 return Object.freeze({
  async execute(selection,cap,a){
   need(stpSelection(selection)&&stpModeAllows(cap,selection.action));const original=JSON.parse(stpCanonical(selection)),signal=a.signal,bind=await current(a,cap,false,true);
   const fixed=await authority.resolve({...id(a),sessionBinding:bind,selection:original},{signal});need(stpSelectionMatches(fixed,original));signal.throwIfAborted();const p=await authority.quote({...id(a),sessionBinding:bind,intent:fixed},{signal});
   need(stpExact(p,['quote','scope','scopeDigest','ticket','display'])&&stpQuote(p.quote,fixed)&&stpScope(p.scope));
   const identity={...id(a),sessionBinding:bind,release:cap.release};checkStpBinding({identity,scope:p.scope,scopeDigest:p.scopeDigest,quote:p.quote,ticket:p.ticket});
   const {scope,scopeDigest,ticket,quote}=p,envelope={kind:'stake-to-perk',quote,ticket},raw=stpCanonical(envelope),receipt={kind:'stake-to-perk',action:fixed.action,txHash:quote.txHash},args={scope,scopeDigest};
   let reserved=false;
   const guard=async()=>{need(await current(a,cap)===bind&&stpCanonical(envelope)===raw);signal.throwIfAborted();};
   const localGuard=()=>{need(stpCanonical(envelope)===raw);signal.throwIfAborted();if(globalThis.document?.hidden)throw Error('native-stp-current-hidden');};
   const verified=async()=>{await guard();const v=await a.verify({identity,scope,scopeDigest,quote,ticket});need(v?.txHash===receipt.txHash&&same(v.display,p.display)&&same(v.refs,quote.refs));localGuard();return v;};
   try{
    const v=await verified(),approval=await a.review({hash:v.txHash,display:v.display,stakeApproved:false});
    if(approval===false)return {...receipt,status:'declined'};
    await guard();
    need(approval?.approved===true&&approval.hash===scope.txHash&&approval.address===scope.owner);
    const displayDigest=await D(v.display),ch=await authority.challenge({...args,envelope,displayDigest},{signal});
    need(typeof ch?.challenge==='string'&&Number.isSafeInteger(ch.expiresAt));const consentProof=await a.signConsent(stpConsentBytes({scopeDigest,displayDigest,challengeDigest:await productDigest(ch.challenge)})),consentDigest=await D(consentProof);localGuard();
    const phase=(r,n,e)=>stpExact(r,['phase','scopeDigest',...Object.keys(e)])&&r.phase===n&&r.scopeDigest===scopeDigest&&Object.entries(e).every(([k,v])=>r[k]===v);
    reserved=true;const r=await authority.reserve({...args,envelope,displayDigest,consentDigest,challenge:ch.challenge,consentProof},{signal});need(stpHash(r?.reservationId)&&phase(r,'pre-witness',{reservationId:r.reservationId,consentDigest}));
    await guard();const local=await a.sign(envelope);need(local?.hash===scope.txHash&&local.witnessDigest===await productDigest(local.witness)&&local.signedDigest===await productDigest(local.signed));
    const d={reservationId:r.reservationId,consentDigest,witnessDigest:local.witnessDigest,signedDigest:local.signedDigest};
    const rawSigned={signed:local.signed,witness:local.witness};
    localGuard();const prep=await authority.prepare({...args,...d,...rawSigned},{signal});need(stpHash(prep?.journalDigest)&&phase(prep,'prepared',{...d,journalDigest:prep.journalDigest}));
    const att={...args,...d,journalDigest:prep.journalDigest};localGuard();need(phase(await authority.attempt(att,{signal}),'attempted',{...d,journalDigest:prep.journalDigest}));
    localGuard();const sent=await authority.dispatch({...att,...rawSigned},{signal});need(stpReceipt(sent)&&same(sent,{...receipt,status:'submitted'}));return sent;
   }catch(e){if(reserved)return {...receipt,status:'pending'};throw Error('native-stp-product-denied',{cause:e});}
  },
  async status(query,cap,a){need(stpStatusQuery(query));const b=await current(a,cap,true);const r=await authority.status({...id(a),sessionBinding:b,query},{signal:a.signal});a.signal.throwIfAborted();need(stpReceipt(r)&&r.action===query.action&&r.txHash===query.txHash&&!['declined','submitted'].includes(r.status));return r;},
  async pending(a){await a.checkRead();const r=await authority.pending(id(a),{signal:a.signal});a.signal.throwIfAborted();need(stpPending(r));return r;}
 });
}
