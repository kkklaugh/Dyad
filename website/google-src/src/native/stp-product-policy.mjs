// STP-specific proof adapter. Runs independently on signer and on parent with
// independently reconstructed UTxOs, not browser-provided data. No signing,
// persistence, S2S endpoint, or submission here.
import {Cardano,Serialization} from '@cardano-sdk/core';
import {blake2b} from '@noble/hashes/blake2b';
import {sha256} from '@noble/hashes/sha256';
import cbor from 'cbor';
import {createNativeStpPolicy} from './stp-policy.mjs';
import {stpVersion,stpKind,stpScope,stpHash,stpAddress,stpCanonical,stpQuote,stpTerms,stpExact} from '../../../extras/v2.stp-product-wire.mjs';
const need=x=>{if(!x)throw Error('native-stp-product-proof-denied');};
const bytes=x=>new Uint8Array(x.match(/../g).map(v=>parseInt(v,16)));
const hex=x=>Array.from(x,v=>v.toString(16).padStart(2,'0')).join('');
export const stpDigest=x=>hex(sha256(new TextEncoder().encode(stpCanonical(x))));
const bech=x=>Cardano.Address.fromBytes(x).toBech32();
const rawAddress=x=>Cardano.Address.fromBech32(x).toBytes();
const ref=x=>String(x.transactionId())+'#'+Number(x.index());
const same=(a,b)=>stpCanonical(a)===stpCanonical(b);
export const stpWireScope=({identity,quote,nonce,ticket})=>({...identity,version:stpVersion,network:'preprod',kind:stpKind,action:quote.action,nonce,intentDigest:stpDigest(quote.intent),termsDigest:stpDigest(quote.terms),quoteDigest:stpDigest(quote),txHash:quote.txHash,expiresAtSlot:quote.refs.expiresAtSlot,ticketDigest:hex(sha256(new TextEncoder().encode(ticket)))});
export function checkStpBinding({identity,scope,scopeDigest,quote,ticket}){
 need(stpScope(scope)&&stpQuote(quote,quote.intent)&&quote.owner===identity.owner&&typeof ticket==='string'&&ticket.length>0&&ticket.length<=206000&&stpHash(scopeDigest)&&stpDigest(scope)===scopeDigest&&same(scope,stpWireScope({identity,quote,nonce:scope.nonce,ticket})));
}
// Normalize a result from the existing Mesh builder. The caller's independent
// policy must subsequently verify body, current authorized terms and UTxOs.
export function stpQuoteFromBuilder({built,intent,terms,owner}){
 const tx=Serialization.Transaction.fromCbor(built.unsignedCbor),b=tx.body();
 const q={version:stpVersion,network:'preprod',kind:stpKind,action:intent.action,owner,intent,terms,unsignedCbor:built.unsignedCbor,txHash:built.txHash,refs:{normalRefs:b.inputs().values().map(ref).sort(),collateralRefs:[],validFromSlot:b.validityStartInterval()??null,expiresAtSlot:b.ttl()},feeLovelace:String(built.feeLovelace),hybridAddress:rawAddress(built.hybridAddress),outputIndex:intent.action==='join'?built.outputIndex:null,issuedAtSlot:built.issuedAtSlot??built.expiresAtSlot-120};
 need(built.network==='preprod'&&built.action===intent.action&&built.principalLovelace===intent.principalLovelace&&built.expiresAtSlot===q.refs.expiresAtSlot&&stpQuote(q,intent));
 return q;
}
// The trusted verifiedHead MUST check network magic/genesis and tip wall-time
// mapping. Also enforce wall slot ourselves before/after every awaited proof.
export function createStpProductVerifier({ledger,merchantLookup,positionLookup,termsLookup,verifiedHead,clock=Date.now,verifyMarker}={}){
 need([ledger?.tip,ledger?.protocol,ledger?.proof,merchantLookup,positionLookup,termsLookup,verifiedHead,clock,verifyMarker].every(f=>typeof f==='function'));
 const wall=()=>Math.floor(clock()/1000)-1655683200;
 async function fresh(q){
  const h=await verifiedHead();
  need(h?.network==='preprod'&&Number.isSafeInteger(h.slot)&&h.slot>=q.issuedAtSlot&&h.slot<=wall()+10&&wall()-h.slot<=120&&Math.max(h.slot,wall())+50<q.refs.expiresAtSlot);
  return h;
 }
 async function verify({identity,scope,scopeDigest,quote:q,ticket,snapshot}){
  checkStpBinding({identity,scope,scopeDigest,quote:q,ticket});
  need(snapshot?.verifiedPreprod===true&&snapshot.network==='preprod'&&snapshot.address===identity.owner&&Array.isArray(snapshot.utxos)&&snapshot.utxos.length<=32);
  const i=q.intent,tx=Serialization.Transaction.fromCbor(q.unsignedCbor),b=tx.body(),refs={normalRefs:b.inputs().values().map(ref).sort(),collateralRefs:[],validFromSlot:b.validityStartInterval()??null,expiresAtSlot:b.ttl()};
  need(tx.getId()===q.txHash&&String(b.fee())===q.feeLovelace&&same(refs,q.refs));
  const mark=tx.auxiliaryData()?.toCore()?.blob?.get(674n)?.get('msg');
  const [,observed]=await Promise.all([fresh(q),termsLookup(i,mark)]);
  need(stpTerms(observed,i)&&same(observed,q.terms));
  let fetchedMerchant=false,fetchedPosition=false;
  const policy=createNativeStpPolicy({ledger,clock,exactProductOneKey:true,
   merchantLookup:async(s,t,m,h,p)=>{need(i.action==='join'&&s===i.shop&&t===i.tier&&same(m,mark));const v=await merchantLookup(s,t,m,h,p);need(v?.merchantAddress===i.merchantAddress&&v.principalLovelace===i.principalLovelace&&v.activationLovelace===q.terms.activationLovelace&&await verifyMarker(m,identity.owner)===true);fetchedMerchant=true;return v;},
   positionLookup:async(p,a,h)=>{need(i.action==='exit'&&a===identity.owner&&p.txHash===i.position.txHash&&p.outputIndex===i.position.outputIndex&&p.principalLovelace===i.principalLovelace);const v=await positionLookup(p,a,h);need(v?.merchantAddress===i.merchantAddress);fetchedPosition=true;return v;}});
  const envelope={kind:stpKind,action:i.action,txHash:q.txHash,merchantAddress:i.merchantAddress,principalLovelace:i.principalLovelace,activationLovelace:q.terms.activationLovelace,...(i.action==='join'?{shop:i.shop,tier:i.tier}:{position:{...i.position,principalLovelace:i.principalLovelace}})};
  const p=await policy({cbor:q.unsignedCbor,hash:q.txHash,address:identity.owner,snapshot,intentEnvelope:envelope});
  need(p.hash===q.txHash&&p.stakeApproved===false&&p.display.owner===bech(identity.owner)&&rawAddress(p.display.merchant)===i.merchantAddress&&rawAddress(p.display.hybrid)===q.hybridAddress&&p.display.principalLovelace===i.principalLovelace&&p.display.activationLovelace===q.terms.activationLovelace&&p.display.feeLovelace===q.feeLovelace&&p.display.expiresAtSlot===q.refs.expiresAtSlot&&(i.action==='join'?fetchedMerchant&&!fetchedPosition:fetchedPosition&&!fetchedMerchant));
  if(i.action==='join')need(b.outputs()[q.outputIndex]?.address().toBytes()===q.hybridAddress);
  const [again]=await Promise.all([termsLookup(i,mark),fresh(q)]);need(stpTerms(again,i)&&same(again,q.terms));
  return Object.freeze({txHash:q.txHash,refs,display:{kind:stpKind,action:i.action,network:'preprod',owner:p.display.owner,merchant:p.display.merchant,merchantName:p.display.merchantName??null,hybrid:p.display.hybrid,shop:i.shop??null,tier:i.tier??null,principalLovelace:i.principalLovelace,activationMode:q.terms.activationMode,activationLovelace:q.terms.activationLovelace,feeLovelace:q.feeLovelace,refundLovelace:i.action==='exit'?String(BigInt(i.principalLovelace)-BigInt(q.feeLovelace)):null,expiresAtSlot:q.refs.expiresAtSlot,access:i.action==='join'?'conditional-after-confirmation-or-snapshot':'inactive-after-confirmed-spend'}});
 }
 return Object.freeze({verify,fresh});
}
function parts(raw){
 need(typeof raw==='string'&&raw.length>0&&raw.length<=90000&&/^(?:[a-f0-9]{2})+$/.test(raw));cbor.decodeFirstSync(raw,{encoding:'hex',preferMap:true,preventDuplicateKeys:true,max_depth:16});
 const r=new Serialization.CborReader(raw);need(r.readStartArray()===4);const p=Array.from({length:4},()=>hex(r.readEncodedValue()));r.readEndArray();need(!r.getBytesRemaining()&&p[2]==='f5');return p;
}
// Signer-private exact signed witness verification. Caller MUST verify quote,
// obtain genuine passkey proof and consent, then reserve shared owner journal
// before signing. This does not release the assembled bytes, only digests.
export async function verifyStpLocalSigned({unsigned,signed,owner,txHash,verifyEd25519,protocol}){
 need(typeof verifyEd25519==='function'&&stpAddress(owner)&&stpHash(txHash));
 const p=parts(unsigned),q=parts(signed);need(p[1]==='a0'&&p[0]===q[0]&&p[2]===q[2]&&p[3]===q[3]);
 const tx=Serialization.Transaction.fromCbor(signed),w=cbor.decodeFirstSync(q[1],{encoding:'hex',preferMap:true,preventDuplicateKeys:true,max_depth:10});need(tx.isValid()&&tx.getId()===txHash&&w instanceof Map&&w.size===1&&w.has(0));
 const sigs=Serialization.TransactionWitnessSet.fromCbor(q[1]).toCore().signatures;need(sigs?.size===1);
 const [[pub,sig]]=[...sigs];need(Number.isSafeInteger(protocol?.minFeeA)&&protocol.minFeeA>0&&Number.isSafeInteger(protocol.minFeeB)&&protocol.minFeeB>0&&Number.isSafeInteger(protocol.maxTxSize)&&signed.length/2<=protocol.maxTxSize&&signed.length===unsigned.length+212&&q[1]==='a100d9010281825820'+pub+'5840'+sig&&tx.body().fee()>=BigInt(protocol.minFeeA)*BigInt(signed.length/2)+BigInt(protocol.minFeeB)&&tx.body().fee()<=1000000n);need(stpHash(pub)&&/^[a-f0-9]{128}$/.test(sig)&&hex(blake2b(bytes(pub),{dkLen:28}))===owner.slice(2,58)&&await verifyEd25519(bytes(pub),bytes(txHash),bytes(sig))===true);
 return Object.freeze({txHash,witnessDigest:hex(sha256(new TextEncoder().encode(q[1]))),signedDigest:hex(sha256(new TextEncoder().encode(signed)))});
}
// Mesh computes its one-key fee with the canonical Conway set tag (258).
// The existing generic mergeWitness intentionally preserves raw browser map
// encoding, which can omit this tag. Product assembly must produce the exact
// quoted witness length/shape; never alter the body or auxiliary bytes.
export function assembleStpOneKey(unsigned,rawWitness,txHash){
 const p=parts(unsigned);need(p[1]==='a0'&&Serialization.Transaction.fromCbor(unsigned).getId()===txHash);
 const raw=cbor.decodeFirstSync(rawWitness,{encoding:'hex',preferMap:true,preventDuplicateKeys:true,max_depth:10});
 need(raw instanceof Map&&raw.size===1&&raw.has(0));
 const s=Serialization.TransactionWitnessSet.fromCbor(rawWitness).toCore().signatures;need(s?.size===1);
 const [[pub,sig]]=[...s];need(stpHash(pub)&&/^[a-f0-9]{128}$/.test(sig));
 const witness='a100d9010281825820'+pub+'5840'+sig;
 need(rawWitness===witness||rawWitness==='a10081825820'+pub+'5840'+sig);
 const signed='84'+p[0]+witness+p[2]+p[3],q=parts(signed);need(q[0]===p[0]&&q[3]===p[3]&&Serialization.Transaction.fromCbor(signed).getId()===txHash);
 return {signed,witness};
}
