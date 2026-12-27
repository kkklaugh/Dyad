import {originalPreviewPayWalletPin} from './pay-wallet-v3-pins.mjs';
import {validStpProductRow} from './native-stp-product-schema.mjs';
import {firstChargeBlocks} from './native-pay-first-charge.mjs';
// Pure additive catalog schema. No SDK dependency or runtime authority.
import {validNativeInputScope} from './native-owner-terminal.mjs';
import {pending as manualPending,validTerminal} from './native-manual-owner-schema.mjs';
import {productAction} from '../../extras/v2.pay-receipt-wire.mjs';
import {productIdentityKeys as identityKeys} from '../../extras/v2.pay-product-transport.mjs';
import {digest,exact,hash,need,owner,same,select} from './native-pay-product-rail.mjs';
const slot=x=>Number.isSafeInteger(x)&&x>0;
export const pending=new Set(['reserved','attempted']),terminals=new Set(['confirmed','confirmed-invalid','expired-unconfirmed','absent-never-reserved']);
const actions=new Set(['open','mandate','cancel','close']);export const recovery=new Set(['cancel','close']);
export const scopeKeys=[...identityKeys,'network','nonce','catalogTermsDigest','policy','walletId','kind','action','txHash','expiresAtSlot','quoteDigest','intentDigest','envelopeDigest','ticketDigest'];
export const sealedKeys=scopeKeys.filter(k=>!['envelopeDigest','ticketDigest'].includes(k));
const refKeys=['normalRefs','collateralRefs','validFromSlot','expiresAtSlot'];
export const digests=['reservationId','consentDigest','witnessDigest','signedDigest','journalDigest'];
const nullableHash=x=>x===null||hash(x);
export const idOK=x=>owner(x.owner)&&hash(x.sessionBinding)&&hash(x.release)&&/^[A-Za-z0-9_-]{22,1024}$/.test(x.credentialId??'')&&/^[A-Za-z0-9_-]{43}$/.test(x.verificationVersion??'');
export const scopeOK=s=>exact(s,scopeKeys)&&idOK(s)&&s.network==='preprod'&&s.kind==='pay-wallet-v3'&&productAction(s.action)&&/^[a-f0-9]{56}$/.test(s.policy??'')&&slot(s.expiresAtSlot)&&['nonce','catalogTermsDigest','walletId','txHash','quoteDigest','intentDigest','envelopeDigest','ticketDigest'].every(k=>hash(s[k]));
export const validRefs=r=>exact(r,refKeys)&&validNativeInputScope(r)&&r.collateralRefs.length===1&&slot(r.validFromSlot)&&r.expiresAtSlot-r.validFromSlot===120;
export const receipt=(q,status)=>({kind:'pay-wallet-v3',action:q.action,txHash:q.txHash,status});
export const result=(x,phase,k)=>({phase,scopeDigest:x.scopeDigest,...select(x,k)});
const shopId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const priorOK=x=>x===null||hash(x?.txHash)&&hash(x?.fromTx)&&slot(x.until)&&['topup','withdraw','mandate','cancel','prune','close','charge'].includes(x.action)&&(['mandate','cancel','prune','charge'].includes(x.action)?exact(x,['txHash','fromTx','until','action','shop'])&&shopId(x.shop):exact(x,['txHash','fromTx','until','action']));
const rowFields=['ownerDigest','ownerKey','release','nonce','sealedScopeDigest','ticketDigest','txHash','action','walletId','shop','refs','sourceTx','previousPending','requestDigest','phase','scopeDigest','reservationId','displayDigest','challengeDigest','consentDigest','witnessDigest','signedDigest','journalDigest','proof'];
const terminalOK=r=>r.proof!==null&&validTerminal({...r.proof,state:r.phase==='absent-never-reserved'?'expired-unconfirmed':r.phase})&&r.proof.state===(r.phase==='absent-never-reserved'?'expired-unconfirmed':r.phase)&&r.proof.txHash===r.txHash&&(r.proof.state!=='expired-unconfirmed'||r.proof.observedAtSlot>r.refs.expiresAtSlot+120);
export function linked(state,r){
 const p=(state.payWallets??[]).find(y=>y.walletId===r.walletId&&y.key===r.ownerKey);
 return p&&(p.policy??originalPreviewPayWalletPin.policy)===(r.policy??originalPreviewPayWalletPin.policy)&&(r.action==='open'?p.openTxHash===r.txHash&&p.until===r.refs.expiresAtSlot:p.pending?.txHash===r.txHash&&p.pending.fromTx===r.sourceTx&&p.pending.until===r.refs.expiresAtSlot&&p.pending.action===r.action&&(r.shop===null?p.pending.shop===undefined:p.pending.shop===r.shop))?p:null;
}
export function validNativeProductRows(state){
 const rows=state?.nativeProductIntents;if(rows===undefined)return true;
 if(!Array.isArray(rows)||rows.length>64||new Set(rows.map(r=>r?.txHash)).size!==rows.length||new Set(rows.map(r=>r?.nonce)).size!==rows.length||new Set(rows.map(r=>r?.requestDigest)).size!==rows.length)return false;
 for(const r of rows){
  if(r?.kind==='stake-to-perk'){if(!validStpProductRow(r))return false;continue;}
  if(!exact(r,r?.policy===undefined?rowFields:[...rowFields,'policy'])||(r.policy!==undefined&&!/^[a-f0-9]{56}$/.test(r.policy))||!['ownerDigest','ownerKey','release','nonce','sealedScopeDigest','ticketDigest','txHash','walletId','requestDigest'].every(k=>hash(r[k]))||!actions.has(r.action)||!validRefs(r.refs)||!priorOK(r.previousPending)||(['mandate','cancel'].includes(r.action)?!shopId(r.shop):r.shop!==null)||!nullableHash(r.sourceTx)||((r.action==='open')!==(r.sourceTx===null)))return false;
  if(r.action!=='open'&&!r.refs.normalRefs.some(x=>x.startsWith(r.sourceTx+'#')))return false;
  if(r.phase==='quoted'||r.phase==='absent-never-reserved'){
   if(['scopeDigest','reservationId','displayDigest','challengeDigest','consentDigest','witnessDigest','signedDigest','journalDigest'].some(k=>r[k]!==null)||r.phase==='quoted'&&r.proof!==null||r.phase==='absent-never-reserved'&&!terminalOK(r))return false;
  }else if(pending.has(r.phase)||terminals.has(r.phase)){
   if(!['scopeDigest','reservationId','displayDigest','challengeDigest','consentDigest'].every(k=>hash(r[k])))return false;
   const noAttempt=['witnessDigest','signedDigest','journalDigest'].every(k=>r[k]===null),attempted=['witnessDigest','signedDigest','journalDigest'].every(k=>hash(r[k]));
   if(!(noAttempt||attempted)||r.phase==='reserved'&&!noAttempt||r.phase==='attempted'&&!attempted||pending.has(r.phase)&&(r.proof!==null||!linked(state,r))||terminals.has(r.phase)&&!terminalOK(r))return false;
  }else return false;
 }
 const active=rows.filter(r=>pending.has(r.phase));return new Set(active.map(r=>r.ownerKey)).size===active.length&&!active.some(r=>(state.nativeManualIntents??[]).some(m=>manualPending.has(m.phase)&&m.ownerKey===r.ownerKey));
}
export function nativeProductBlocks(state,key,id){return firstChargeBlocks(state,key,id)||(state.nativeProductIntents??[]).some(r=>r.txHash!==id&&r.ownerKey===key&&pending.has(r.phase));}
