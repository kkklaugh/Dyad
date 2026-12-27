// Dormant STP receipt-only discriminated wire. No route, signing or submission.
export const stpVersion='dyad-native-stp-product-v1';
export const stpKind='stake-to-perk';
export const stpProductValiditySlots=240;
export const stpActions=Object.freeze(['join','exit']);
export const stpHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const stpAddress=x=>typeof x==='string'&&/^00[a-f0-9]{112}$/.test(x);
export const stpIndex=x=>Number.isSafeInteger(x)&&x>=0&&x<=65535;
export const stpExact=(x,keys)=>!!x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const amount=x=>typeof x==='string'&&/^(0|[1-9][0-9]{0,15})$/.test(x);
export const principal=x=>amount(x)&&BigInt(x)>=2000000n&&BigInt(x)<=1000000000000n;
const tier=x=>['sPlus','sPro','sUltra'].includes(x);
const shop=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const hex=x=>typeof x==='string'&&x.length>0&&x.length<=90000&&/^(?:[a-f0-9]{2})+$/.test(x);
export const stpSameRole=(a,b)=>a.slice(2,58)===b.slice(2,58)||a.slice(58)===b.slice(58);
export function stpIntent(x){
 if(x?.kind!==stpKind||!stpAddress(x.merchantAddress)||!principal(x.principalLovelace))return false;
 const base=['kind','action','merchantAddress','principalLovelace'];
 return x.action==='join'?stpExact(x,[...base,'shop','tier','activationFee'])&&shop(x.shop)&&tier(x.tier)&&typeof x.activationFee==='boolean':
 x.action==='exit'&&stpExact(x,[...base,'position'])&&stpExact(x.position,['txHash','outputIndex'])&&stpHash(x.position.txHash)&&stpIndex(x.position.outputIndex);
}
// Exact terms are authoritative only when authenticated/verified by the
// respective backend and signer. No local capability is implied by shape.
export function stpTerms(t,i){
 if(!stpIntent(i)||!stpExact(t,['intent','activationMode','activationLovelace','catalogRevision'])||!stpIntent(t.intent)||stpCanonical(t.intent)!==stpCanonical(i)||!amount(t.activationLovelace)||BigInt(t.activationLovelace)>BigInt(i.principalLovelace))return false;
 if(i.action==='exit')return t.activationMode==='none'&&t.activationLovelace==='0'&&t.catalogRevision===null;
 if(!stpHash(t.catalogRevision))return false;
 if(!i.activationFee)return t.activationMode==='disabled'&&t.activationLovelace==='0';
 return t.activationMode==='waived'&&t.activationLovelace==='0'||t.activationMode==='charged'&&BigInt(t.activationLovelace)>0n;
}
export const stpRef=x=>typeof x==='string'&&/^[a-f0-9]{64}#(?:0|[1-9][0-9]{0,4})$/.test(x)&&stpIndex(Number(x.split('#')[1]));
export const stpRefs=r=>stpExact(r,['normalRefs','collateralRefs','validFromSlot','expiresAtSlot'])&&Array.isArray(r.normalRefs)&&r.normalRefs.length>0&&r.normalRefs.length<=32&&r.normalRefs.every(stpRef)&&new Set(r.normalRefs).size===r.normalRefs.length&&r.normalRefs.slice().sort().every((v,n)=>v===r.normalRefs[n])&&Array.isArray(r.collateralRefs)&&r.collateralRefs.length===0&&(r.validFromSlot===null||Number.isSafeInteger(r.validFromSlot)&&r.validFromSlot>=0)&&Number.isSafeInteger(r.expiresAtSlot)&&r.expiresAtSlot>0&&(r.validFromSlot===null||r.validFromSlot<r.expiresAtSlot);
export const stpIdentityKeys=Object.freeze(['owner','credentialId','verificationVersion','sessionBinding','release']);
export const stpId=x=>stpAddress(x?.owner)&&stpHash(x.sessionBinding)&&stpHash(x.release)&&/^[A-Za-z0-9_-]{22,1024}$/.test(x.credentialId??'')&&/^[A-Za-z0-9_-]{43}$/.test(x.verificationVersion??'');
export const stpScopeKeys=Object.freeze([...stpIdentityKeys,'version','network','kind','action','nonce','intentDigest','termsDigest','quoteDigest','txHash','expiresAtSlot','ticketDigest']);
export function stpScope(x){return stpExact(x,stpScopeKeys)&&stpId(x)&&x.version===stpVersion&&x.network==='preprod'&&x.kind===stpKind&&stpActions.includes(x.action)&&['nonce','intentDigest','termsDigest','quoteDigest','txHash','ticketDigest'].every(k=>stpHash(x[k]))&&Number.isSafeInteger(x.expiresAtSlot)&&x.expiresAtSlot>0;}
export function stpQuote(q,i){
 return stpExact(q,['version','network','kind','action','owner','intent','terms','unsignedCbor','txHash','refs','feeLovelace','hybridAddress','outputIndex','issuedAtSlot'])&&q.version===stpVersion&&q.network==='preprod'&&q.kind===stpKind&&q.action===i?.action&&stpAddress(q.owner)&&stpIntent(q.intent)&&stpIntent(i)&&stpCanonical(q.intent)===stpCanonical(i)&&!stpSameRole(q.owner,i.merchantAddress)&&stpTerms(q.terms,i)&&hex(q.unsignedCbor)&&stpHash(q.txHash)&&stpRefs(q.refs)&&Number.isSafeInteger(q.issuedAtSlot)&&q.issuedAtSlot>=0&&[120,stpProductValiditySlots].includes(q.refs.expiresAtSlot-q.issuedAtSlot)&&(q.refs.validFromSlot===null||q.refs.validFromSlot<=q.issuedAtSlot)&&amount(q.feeLovelace)&&BigInt(q.feeLovelace)>0n&&BigInt(q.feeLovelace)<=1000000n&&q.hybridAddress==='00'+q.owner.slice(2,58)+i.merchantAddress.slice(58)&&(q.action==='join'?stpIndex(q.outputIndex):q.outputIndex===null&&q.refs.normalRefs.length===1&&q.refs.normalRefs[0]===i.position.txHash+'#'+i.position.outputIndex);
}
export function stpCanonical(x,depth=0){
 if(depth>=24)throw Error('stp-product-wire-denied');
 if(x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x))return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(v=>stpCanonical(v,depth+1)).join(',')+']';
 if(!x||Object.getPrototypeOf(x)!==Object.prototype)throw Error('stp-product-wire-denied');
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+stpCanonical(x[k],depth+1)).join(',')+'}';
}
export function stpReceipt(x){return stpExact(x,['kind','action','txHash','status'])&&x.kind===stpKind&&stpActions.includes(x.action)&&stpHash(x.txHash)&&['unknown','pending','confirmed','expired-unconfirmed','absent-never-reserved','declined','submitted'].includes(x.status);}
export function stpConsentBytes({scopeDigest,displayDigest,challengeDigest}){if(![scopeDigest,displayDigest,challengeDigest].every(stpHash))throw Error('stp-product-wire-denied');return new TextEncoder().encode(stpCanonical([stpVersion,'consent','preprod',scopeDigest,displayDigest,challengeDigest]));}
export const stpCapability=x=>stpExact(x,['version','release','mode'])&&x.version===stpVersion&&stpHash(x.release)&&['active','recovery','off'].includes(x.mode);
export const stpModeAllows=(c,a)=>stpCapability(c)&&stpActions.includes(a)&&(c.mode==='active'||c.mode==='recovery'&&a==='exit');
export const stpStatusQuery=x=>stpExact(x,['kind','action','txHash','expiresAtSlot'])&&x.kind===stpKind&&stpActions.includes(x.action)&&stpHash(x.txHash)&&Number.isSafeInteger(x.expiresAtSlot)&&x.expiresAtSlot>0;
export const stpPending=x=>x===null||stpExact(x,['kind','action','txHash','expiresAtSlot','phase','nonce'])&&stpStatusQuery({kind:x.kind,action:x.action,txHash:x.txHash,expiresAtSlot:x.expiresAtSlot})&&stpHash(x.nonce)&&['reserving','pre-witness','prepared','attempt-requested','attempted','dispatch-started','submitted'].includes(x.phase);
// Public storefront selection contains no arbitrary destination or unsigned body.
export function stpSelection(x){
 if(x?.kind!==stpKind)return false;
 return x.action==='join'?stpExact(x,['kind','action','shop','tier','principalLovelace','activationFee'])&&shop(x.shop)&&tier(x.tier)&&principal(x.principalLovelace)&&typeof x.activationFee==='boolean':
 x.action==='exit'&&stpExact(x,['kind','action','position','principalLovelace'])&&stpExact(x.position,['txHash','outputIndex'])&&stpHash(x.position.txHash)&&stpIndex(x.position.outputIndex)&&(x.principalLovelace===null||principal(x.principalLovelace));
}
export function stpSelectionMatches(i,s){
 return stpIntent(i)&&stpSelection(s)&&i.action===s.action&&(s.principalLovelace===null||i.principalLovelace===s.principalLovelace)&&(s.action==='join'?i.shop===s.shop&&i.tier===s.tier&&i.activationFee===s.activationFee:stpCanonical(i.position)===stpCanonical(s.position));
}
