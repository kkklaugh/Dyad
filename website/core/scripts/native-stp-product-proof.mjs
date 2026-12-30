// Parent-only authenticated catalog and marker proof, separate from Pay.
// No endpoint or archive lifecycle installation. No signed CBOR accepted.
import {createHmac,timingSafeEqual,createHash} from 'node:crypto';
import {fixedStakeMenu,walletIdentity,isSelf,stakeOffer,stakeLovelace,stakeMarkerAmount} from './evergreen-policy.mjs';
import {stpVersion,stpIntent,stpTerms,stpCanonical,stpExact,stpHash} from '../../extras/v2.stp-product-wire.mjs';
const need=x=>{if(!x)throw Error('native-stp-product-parent-proof-denied');};
const digest=x=>createHash('sha256').update(stpCanonical(x)).digest('hex');
export function stpCatalogRevision(state,intent,owner){
 need(stpIntent(intent)&&intent.action==='join'&&walletIdentity(owner)&&Array.isArray(state?.shops));
 const matches=state.shops.filter(s=>s.id===intent.shop&&s.public===true);need(matches.length===1);
 const m=matches[0],member=walletIdentity(owner),merchant=walletIdentity(m.address);
 need(fixedStakeMenu(m.offers));
 const offers=m.offers?.filter(o=>o.id===intent.tier&&o.enabled!==false);need(offers?.length===1&&merchant&&!isSelf(member,merchant)&&m.address===intent.merchantAddress&&stakeLovelace(offers[0])===intent.principalLovelace&&Boolean(m.activationFee)===intent.activationFee);
 const o=offers[0];
 return digest([stpVersion,'catalog',m.id,m.address,m.name??'',Boolean(m.activationFee),o.id,stakeLovelace(o),o.perks??'']);
}
// Must use existing server marker HMAC key, never transmit it to signer.
export function stpMarkerVerifier(secret){
 need((typeof secret==='string'&&secret.length>=32)||Buffer.isBuffer(secret)&&secret.length>=32);
 return (mark,owner)=>{
  if(!walletIdentity(owner)||!Array.isArray(mark)||![10,11].includes(mark.length)||!stakeMarkerAmount(mark)||!stpHash(mark.at(-1)))return false;
  const x=createHmac('sha256',secret).update(JSON.stringify(['instant-v1',walletIdentity(owner).payment,...mark.slice(0,-1)])).digest();
  return timingSafeEqual(x,Buffer.from(mark.at(-1),'hex'));
 };
}
export function stpParentTerms({state,intent,owner,activationLovelace,activationMode}){
 need(stpIntent(intent)&&walletIdentity(owner)&&!isSelf(walletIdentity(owner),walletIdentity(intent.merchantAddress)));
 const terms={intent,activationMode,activationLovelace,catalogRevision:intent.action==='join'?stpCatalogRevision(state,intent,owner):null};
 need(stpTerms(terms,intent));return terms;
}
// Exact receipt-only assertion used before archive CAS or attempt check;
// do not accept arbitrary client signatures or signed transaction data.
export function stpAttemptReceipt(x){
 return stpExact(x,['scopeDigest','reservationId','consentDigest','witnessDigest','signedDigest','journalDigest'])&&Object.values(x).every(stpHash)&&x.journalDigest===digest({scopeDigest:x.scopeDigest,reservationId:x.reservationId,consentDigest:x.consentDigest,witnessDigest:x.witnessDigest,signedDigest:x.signedDigest});
}
