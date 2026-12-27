// Variant inside the same owner-global catalog journal, not another lock.
import {stpExact,stpHash,stpRefs,stpKind,stpVersion,stpActions} from '../../extras/v2.stp-product-wire.mjs';
import {validTerminal} from './native-manual-owner-schema.mjs';
export const stpJournalFields=['kind','version','ownerDigest','ownerKey','release','nonce','scopeDigest','ticketDigest','txHash','action','refs','requestDigest','phase','reservationId','displayDigest','challengeDigest','consentDigest','witnessDigest','signedDigest','journalDigest','proof'];
const pending=new Set(['reserved','attempted']),done=new Set(['confirmed','expired-unconfirmed','absent-never-reserved']);
const initial=['reservationId','displayDigest','challengeDigest','consentDigest'],attempt=['witnessDigest','signedDigest','journalDigest'];
function terminal(r){
 const p=r.proof,state=r.phase==='absent-never-reserved'?'expired-unconfirmed':r.phase;
 return !!p&&validTerminal(p)&&p.state===state&&p.txHash===r.txHash&&(state!=='expired-unconfirmed'||p.observedAtSlot>r.refs.expiresAtSlot+120)&&p.collateralSpent===false;
}
export function validStpProductRow(r){
 if(!stpExact(r,stpJournalFields)||r.kind!==stpKind||r.version!==stpVersion||!['ownerDigest','ownerKey','release','nonce','scopeDigest','ticketDigest','txHash','requestDigest'].every(k=>stpHash(r[k]))||!stpActions.includes(r.action)||!stpRefs(r.refs)||r.action==='exit'&&r.refs.normalRefs.length!==1)return false;
 if(r.phase==='quoted'||r.phase==='absent-never-reserved')return [...initial,...attempt].every(k=>r[k]===null)&&(r.phase==='quoted'?r.proof===null:terminal(r));
 if(!pending.has(r.phase)&&!done.has(r.phase)||!initial.every(k=>stpHash(r[k])))return false;
 const a=attempt.every(k=>stpHash(r[k])),none=attempt.every(k=>r[k]===null);
 return (a||none)&&!(r.phase==='reserved'&&!none||r.phase==='attempted'&&!a||r.phase==='confirmed'&&!a)&&(pending.has(r.phase)?r.proof===null:terminal(r));
}
