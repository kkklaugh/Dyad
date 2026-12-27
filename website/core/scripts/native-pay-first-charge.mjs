// Explicitly bounded first-payment route, no scheduler or global charge capability.
// Candidate remains dormant: no runtime key pin. The release resolver and operator
// approval are independently verified; neither a browser nor environment flags alone
// can authorize first payment. Catalog records never contain signer witnesses/CBOR.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {walletIdentity} from './evergreen-policy.mjs';
const purpose='dyad-native-pay-first-charge-v1', network='preprod',scheme='dyad-pay-wallet-v3';
const canonicalOrigin='https://stake-to-perk-preprod.vercel.app';
export const firstChargeOperatorPin='6cab060a99aea09742ff4d88009a0ef224deeebfe8da82a07f1629fcec44f607'; // set only by separately reviewed source release; never env
const hash=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x),hex=(n,x)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0,decimal=x=>typeof x==='string'&&/^(?:0|[1-9][0-9]{0,19})$/.test(x);
const addr=x=>typeof x==='string'&&/^00[0-9a-f]{112}$/.test(x)&&!!walletIdentity(x);
const ref=x=>typeof x==='string'&&/^[0-9a-f]{64}#(?:0|[1-9][0-9]{0,9})$/.test(x);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const digest=x=>createHash('sha256').update(x).digest('hex');
const fields=['version','purpose','network','origin','namespace','release','parentDeploymentId','parentCommitSha','ownerAddress','ownerDigest','ownerKey','walletId','openTxHash','mandateTxHash','mandateIndex','shop','nonce','revision','tier','recipient','lovelace','collateralRef','issuedAt','expires'];
const envelopeFields=['manifest','signature'];
export function firstChargeSigningBytes(m){return Buffer.from(JSON.stringify([purpose,...fields.map(k=>m[k])]),'utf8');}
export function validFirstChargeEnvelope(e){
 const m=e?.manifest;
 return exact(e,envelopeFields)&&hex(128,e.signature)&&exact(m,fields)&&m.version===1&&m.purpose===purpose&&m.network===network&&m.origin===canonicalOrigin&&hex(32,m.namespace)&&hash(m.release)&&/^dpl_[A-Za-z0-9]{12,80}$/.test(m.parentDeploymentId??'')&&hex(40,m.parentCommitSha)&&addr(m.ownerAddress)&&m.ownerDigest===digest(m.ownerAddress)&&hash(m.ownerKey)&&hash(m.walletId)&&hash(m.openTxHash)&&hash(m.mandateTxHash)&&m.openTxHash!==m.mandateTxHash&&int(m.mandateIndex)&&hex(32,m.shop)&&decimal(m.nonce)&&BigInt(m.nonce)<9007199254740991n&&hash(m.revision)&&['sPlus','sPro','sUltra'].includes(m.tier)&&addr(m.recipient)&&walletIdentity(m.recipient).payment!==walletIdentity(m.ownerAddress).payment&&decimal(m.lovelace)&&BigInt(m.lovelace)>0n&&BigInt(m.lovelace)<=1000000000000n&&ref(m.collateralRef)&&m.collateralRef!==m.mandateTxHash+'#'+m.mandateIndex&&int(m.issuedAt)&&int(m.expires)&&m.expires>m.issuedAt&&m.expires-m.issuedAt<=3600000;
}
export const permitId=e=>digest(Buffer.concat([firstChargeSigningBytes(e.manifest),Buffer.from(e.signature,'hex')]));
export function verifyFirstChargePermit(e,c,pin=firstChargeOperatorPin,now=Date.now(),recovery=false){
 if(!hex(64,pin)||!validFirstChargeEnvelope(e)||!c||c.status!==true||!int(now))return null;
 const m=e.manifest;
 if(!['recovery','off'].includes(c.mode)||(!recovery&&(c.mode!=='recovery'||c.writes!==true))||m.release!==c.release||m.ownerDigest!==c.ownerDigest||m.namespace!==c.namespace||m.parentDeploymentId!==c.parentDeploymentId||m.parentCommitSha!==c.parentCommitSha||m.issuedAt>now||!recovery&&m.expires<=now)return null;
 try{const key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(pin,'hex')]),format:'der',type:'spki'});
 return verify(null,firstChargeSigningBytes(m),key,Buffer.from(e.signature,'hex'))?{id:permitId(e),manifest:m,envelope:e}:null;
 }catch{return null;}
}
const useFields=['permit','id','txHash','quoteDigest','validFromSlot','expiresAtSlot','fee','risk','phase','terminal'];
const active=new Set(['reserved','assembled','dispatch-authorized']);
export function firstChargeBlocks(state,key,ownTx){return (state.nativePayFirstChargeUses??[]).some(r=>r?.permit?.manifest?.ownerKey===key&&active.has(r.phase)&&r.txHash!==ownTx);}
export function validFirstChargeState(state){
 const p=state.nativePayFirstChargePermit,rows=state.nativePayFirstChargeUses;
 if(p!==undefined&&p!==null&&!validFirstChargeEnvelope(p))return false;
 if(rows===undefined)return true;
 if(!Array.isArray(rows)||rows.length>24||new Set(rows.map(r=>r?.id)).size!==rows.length||new Set(rows.map(r=>r?.txHash)).size!==rows.length)return false;
 for(const r of rows){
  if(!exact(r,useFields)||!validFirstChargeEnvelope(r.permit)||r.id!==permitId(r.permit)||!hash(r.txHash)||!hash(r.quoteDigest)||!int(r.validFromSlot)||!int(r.expiresAtSlot)||r.expiresAtSlot-r.validFromSlot!==120||!decimal(r.fee)||BigInt(r.fee)<1n||BigInt(r.fee)>1000000n||!decimal(r.risk)||BigInt(r.risk)<1n||BigInt(r.risk)>1500000n||!['reserved','assembled','dispatch-authorized','confirmed','confirmed-invalid','expired-unconfirmed'].includes(r.phase))return false;
  const m=r.permit.manifest;
  if(active.has(r.phase)){
   const row=(state.payWallets??[]).find(x=>x.walletId===m.walletId&&x.key===m.ownerKey);
   if(r.terminal!==null||!row||row.openTxHash!==m.openTxHash||row.pending?.txHash!==r.txHash||row.pending?.fromTx!==m.mandateTxHash||row.pending?.until!==r.expiresAtSlot||row.pending?.action!=='charge'||row.pending?.shop!==m.shop)return false;
  } else if(!exact(r.terminal,['state','observedAtSlot','block','confirmedDepth'])||r.terminal.state!==r.phase||!int(r.terminal.observedAtSlot)||(['confirmed','confirmed-invalid'].includes(r.phase)? !int(r.terminal.block)||!int(r.terminal.confirmedDepth)||r.terminal.confirmedDepth<6:r.terminal.block!==null||r.terminal.confirmedDepth!==null||r.terminal.observedAtSlot<=r.expiresAtSlot+120))return false;
 }
 const ownerRows=rows.filter(r=>active.has(r.phase));
 return new Set(ownerRows.map(r=>r.permit.manifest.ownerKey)).size===ownerRows.length&&new Set(rows.map(r=>r.permit.manifest.walletId+'#'+r.permit.manifest.mandateTxHash+'#'+r.permit.manifest.mandateIndex)).size===rows.length&&!ownerRows.some(r=>(state.nativeProductIntents??[]).some(x=>x.ownerKey===r.permit.manifest.ownerKey&&['reserved','attempted'].includes(x.phase))||(state.nativeManualIntents??[]).some(x=>x.ownerKey===r.permit.manifest.ownerKey&&['reserved','consented','attempted'].includes(x.phase)));
}
export function firstChargeRoute(req,pin=firstChargeOperatorPin){
 const u=new URL(req.url);
 return hex(64,pin)&&u.origin===canonicalOrigin&&!u.search&&req.method==='POST'&&req.headers.get('origin')===canonicalOrigin&&hex(64,req.headers.get('x-dyad-keeper-token'))&&![...req.headers.keys()].some(k=>['cookie','authorization','referer'].includes(k)||k.startsWith('sec-fetch-'))&&/^\/api\/v3\/pay-wallet\/(?:keeper-vaults|charge-quote|charge-check|assemble)$/.test(u.pathname);
}
const ticketPurpose=purpose+':quote';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b),rowFor=(s,id)=>(s.payWallets??[]).find(r=>r.walletId===id);
const must=x=>{if(!x)throw Error('finite-first-charge-denied');};
export function createFiniteFirstChargeApi({runtime,operatorPin=firstChargeOperatorPin,walletChain,accounting,read,write,seal,open,reply,reject,clock=Date.now,keeperNamespace,nativeProductFence,preparationFence,legacyBlocks,ownerLegacyPending}){
 if(!hex(64,operatorPin)||typeof runtime!=='function'||![read,write,seal,open,reply,reject,nativeProductFence,preparationFence,legacyBlocks,ownerLegacyPending].every(x=>typeof x==='function')||!walletChain?.verifyFirstChargeCollateral||!walletChain?.verifyFirstChargeInvalid)return null;
 const get=async(envelope,recovery=false)=>{const c=await runtime();const p=verifyFirstChargePermit(envelope,c,operatorPin,clock(),recovery);must(p&&p.manifest.namespace===keeperNamespace);return p;};
 const fresh=async()=>{const r=await read(true);must(r?.version!=null&&validFirstChargeState(r.state));return r;};
 const getActive=async r=>get(r.state.nativePayFirstChargePermit);
 const rows=r=>r.state.nativePayFirstChargeUses??[];
 async function ready(r,p,knownTx){
  const m=p.manifest,member=walletIdentity(m.ownerAddress),row=rowFor(r.state,m.walletId),h=await walletChain.clock();
  must(member&&accounting.ownerKey(member)===m.ownerKey&&row&&row.key===m.ownerKey&&row.openTxHash===m.openTxHash&&walletChain.terms.confirmationBlocks===6&&!nativeProductFence(r.state,m.ownerKey,knownTx)&&!preparationFence(r.state,member)&&!(r.state.nativeManualIntents??[]).some(x=>x.ownerKey===m.ownerKey&&['reserved','consented','attempted'].includes(x.phase))&&!ownerLegacyPending(r.state,member));
  for(const other of accounting.related(r.state,member)){
   if(other.walletId===m.walletId)continue;
   const x=await accounting.inspect(other,h);must(!x.pending&&!x.blocking);
  }
  // First payment is not a generic legacy vault exception: require the exact
  // real product open and mandate terminal receipts in the same catalog.
  for(const [action,txHash] of [['open',m.openTxHash],['mandate',m.mandateTxHash]]){
   const native=(r.state.nativeProductIntents??[]).find(x=>x.action===action&&x.txHash===txHash&&x.ownerKey===m.ownerKey&&x.ownerDigest===m.ownerDigest&&x.release===m.release&&x.walletId===m.walletId&&x.phase==='confirmed'&&x.proof?.state==='confirmed'&&x.proof?.txHash===txHash&&x.proof?.verified===true&&x.proof?.confirmedDepth>=6);
   must(native&&(action==='open'||native.shop===m.shop));
  }
  const seen=await accounting.inspect(row,h),latest=seen.latest,first=seen.proof.entries[0],mandate=latest?.state.mandates.find(x=>x.shop===m.shop&&x.nonce===m.nonce);
  must((!seen.pending||knownTx&&row.pending?.txHash===knownTx)&&first?.confirmed&&first.txHash===m.openTxHash&&h.height-first.block>=6&&latest?.confirmed&&h.height-latest.block>=6&&latest.txHash===m.mandateTxHash&&latest.utxo?.input.outputIndex===m.mandateIndex&&latest.state.owner===member.payment&&equal(latest.state.refund,member)&&walletChain.authentic(latest.state)&&mandate?.enabled&&mandate.paid===null&&mandate.revision===m.revision&&mandate.amount===m.lovelace&&['sPlus','sPro','sUltra'][mandate.tier]===m.tier&&equal(mandate.recipient,walletIdentity(m.recipient))&&walletChain.authenticMandate(latest.state,mandate)&&h.now>=mandate.nextDue&&!seen.payments.some(p=>p.shop===m.shop));
  const shop=r.state.shops.find(x=>x.id===m.shop&&x.public===true),offer=shop?.payOffers?.find(x=>x.id===m.tier&&x.enabled!==false);
  must(shop?.address===m.recipient&&offer?.lovelace===m.lovelace&&!await legacyBlocks(r.state,m.shop,member)&&!await accounting.blocksLegacy(r.state,m.shop,member,m.walletId)&&await walletChain.verifyUnspent(latest)===true);
  await walletChain.verifyFirstChargeCollateral(m.collateralRef,h);
  must(walletChain.wallSlot()>=h.slot&&walletChain.wallSlot()-h.slot<=30);
  return {row,latest,mandate,h};
 }
 async function timeCheck(r){const h=await walletChain.clock(),w=walletChain.wallSlot();must(h.slot>=r.validFromSlot&&w>=h.slot&&w-h.slot<=30&&Math.max(h.slot,w)+50<r.expiresAtSlot);return h;}
 async function commit(record,p,updated,old,paidRows){
  const state={...record.state,payWallets:paidRows??record.state.payWallets,nativePayFirstChargeUses:old?rows(record).map(x=>x===old?updated:x):[...rows(record),updated]};
  must(validFirstChargeState(state));const x=await getActive(await fresh());must(x.id===p.id&&(await fresh()).version===record.version);await timeCheck(updated);must(await write(record.version,state)===true);const after=await fresh(),current=await getActive(after);must(current.id===p.id&&equal(rows(after).find(x=>x.id===p.id),updated));await timeCheck(updated);
 }
 async function pendingClaim(input,p,r,phase){
  const claim=open(ticketPurpose,input.ticket,canonicalOrigin);const x=rows(r).find(v=>v.id===p.id);
  must(x?.phase===phase&&claim&&claim.id===p.id&&claim.txHash===x.txHash&&claim.expiresAtSlot===x.expiresAtSlot&&claim.validFromSlot===x.validFromSlot&&claim.quoteDigest===x.quoteDigest&&hash(claim.txHash)&&claim.preview?.txHash===x.txHash&&clock()<claim.expires&&digest(JSON.stringify(claim.preview))===x.quoteDigest);
  const live=await ready(r,p,x.txHash);await timeCheck(x);return {claim,x,...live};
 }
 async function settle(r,input){
  must(exact(input,['after','settle'])&&input.after===null&&hash(input.settle));
  const x=rows(r).find(x=>x.txHash===input.settle);must(x);const p=await get(x.permit,true),m=p.manifest;
  if(!active.has(x.phase))return reply({scheme,network,policy:walletChain.terms.policy,txHash:x.txHash,state:x.phase});
  const h=await walletChain.clock(),row=rowFor(r.state,m.walletId);must(row?.key===m.ownerKey&&row.openTxHash===m.openTxHash);
  const proof=await walletChain.observe(m.walletId,h),source=proof.latest,done=proof.entries.find(v=>v.txHash===x.txHash);let phase=null,terminal=null;
  if(!done&&source?.confirmed&&source.txHash===m.mandateTxHash&&source.utxo?.input.outputIndex===m.mandateIndex){
   const invalid=await walletChain.verifyFirstChargeInvalid({txHash:x.txHash,source,collateralRef:m.collateralRef,validFromSlot:x.validFromSlot,expiresAtSlot:x.expiresAtSlot,risk:x.risk,fee:x.fee},h);
   if(invalid){must(x.phase==='dispatch-authorized'&&source.state.owner===walletIdentity(m.ownerAddress).payment&&walletChain.authentic(source.state)&&source.state.mandates.some(v=>v.shop===m.shop&&v.nonce===m.nonce&&v.paid===null)&&!proof.entries.some(v=>v.payment?.shop===m.shop));
    phase='confirmed-invalid';terminal={state:phase,...invalid};}
  }
  if(!phase&&done?.confirmed){
   const q=done.payment;must(q&&q.shop===m.shop&&q.member===walletIdentity(m.ownerAddress).payment&&q.nonce===m.nonce&&q.tier===m.tier&&q.amount===m.lovelace&&q.fee===x.fee&&h.height-done.block>=6);
   phase='confirmed';terminal={state:phase,observedAtSlot:h.slot,block:done.block,confirmedDepth:h.height-done.block};
  } else if(!phase&&!done&&h.slot>x.expiresAtSlot+120&&source?.confirmed&&source.txHash===m.mandateTxHash&&source.utxo?.input.outputIndex===m.mandateIndex){
   // Expiry is not by time alone. Independently re-read both exact
   // original inputs and the exact missing transaction twice. A spent
   // collateral (including a possible failed-script debit) or unavailable/
   // regressing head remains sticky, not falsely classified as absent.
   await walletChain.verifyAbsent(x.txHash);must(await walletChain.verifyUnspent(source)===true&&await walletChain.verifyFirstChargeCollateral(m.collateralRef,h)===true);
   const again=await walletChain.clock(),wall=walletChain.wallSlot();must(again.slot>=h.slot&&again.slot>x.expiresAtSlot+120&&wall>=again.slot&&wall-again.slot<=30);
   const reread=await walletChain.observe(m.walletId,again);must(!reread.entries.some(e=>e.txHash===x.txHash)&&reread.latest?.confirmed&&reread.latest.txHash===m.mandateTxHash&&reread.latest.utxo?.input.outputIndex===m.mandateIndex&&await walletChain.verifyUnspent(reread.latest)===true&&await walletChain.verifyFirstChargeCollateral(m.collateralRef,again)===true);await walletChain.verifyAbsent(x.txHash);
   phase='expired-unconfirmed';terminal={state:phase,observedAtSlot:again.slot,block:null,confirmedDepth:null};
  }
  if(!phase)return reply({scheme,network,policy:walletChain.terms.policy,txHash:x.txHash,state:'pending'});
  must(row.pending?.txHash===x.txHash);const state={...r.state,payWallets:r.state.payWallets.map(v=>v===row?Object.fromEntries(Object.entries(v).filter(([k])=>k!=='pending')):v),nativePayFirstChargeUses:rows(r).map(z=>z===x?{...x,phase,terminal}:z)};must(validFirstChargeState(state));await get(x.permit,true);must((await fresh()).version===r.version&&await write(r.version,state)===true);
  return reply({scheme,network,policy:walletChain.terms.policy,txHash:x.txHash,state:phase});
 }
 return async function firstCharge(action,input,origin,keeper){
  try{
   must(keeper===true&&origin===canonicalOrigin&&['keeper-vaults','charge-quote','charge-check','assemble'].includes(action));
   const r=await fresh();
   if(action==='keeper-vaults'&&Object.hasOwn(input,'settle'))return await settle(r,input);
   if(action==='keeper-vaults'){
    must(exact(input,['after','firstChargePermitId'])&&input.after===null&&hash(input.firstChargePermitId));
    const use=rows(r).find(x=>x.id===input.firstChargePermitId),p=use?await get(use.permit,true):await getActive(r),m=p.manifest;
    must(p.id===input.firstChargePermitId);const row=rowFor(r.state,m.walletId);must(row?.key===m.ownerKey&&row.openTxHash===m.openTxHash);
    // Recovery of a lost response exposes no new signing material. Once a
    // permit is consumed this exact metadata is retained even after expiry.
    const firstChargeUse=use?{txHash:use.txHash,fromTx:m.mandateTxHash,validUntil:use.expiresAtSlot,fee:use.fee,risk:use.risk,phase:use.phase}:null;
    return reply({scheme,policy:walletChain.terms.policy,periodMs:walletChain.terms.periodMs,namespace:keeperNamespace,firstChargePermitId:p.id,release:m.release,firstChargeUse,next:null,wallets:[{walletId:row.walletId,openTxHash:row.openTxHash,expiresAtSlot:row.until}]});
   }
   const p=await getActive(r),m=p.manifest;
   if(action==='charge-quote'){
    must(exact(input,['wallet','walletId','shop','nonce'])&&input.walletId===m.walletId&&input.shop===m.shop&&input.nonce===m.nonce&&rows(r).length<24&&!rows(r).some(v=>v.id===p.id||v.permit.manifest.walletId===m.walletId&&v.permit.manifest.mandateTxHash===m.mandateTxHash&&v.permit.manifest.mandateIndex===m.mandateIndex)&&exact(input.wallet,['networkId','changeAddress','utxos'])&&input.wallet.networkId===0&&input.wallet.changeAddress==='00'+walletChain.terms.keeperPayment.repeat(2)&&Array.isArray(input.wallet.utxos)&&input.wallet.utxos.length===1);
    const {row,latest,h}=await ready(r,p),packet=await walletChain.quote('charge',{wallet:input.wallet,latest,head:h,shop:m.shop,nonce:m.nonce,firstChargeCollateral:m.collateralRef});
    const s=packet.summary,scope=await walletChain.verifyNativeOwnerPreview(packet.preview,s.unsignedCbor,input.wallet.changeAddress);
    must(s.walletId===m.walletId&&s.shop===m.shop&&s.nonce===m.nonce&&s.tier===m.tier&&s.lovelace===m.lovelace&&scope&&equal(scope.normalRefs,[m.mandateTxHash+'#'+m.mandateIndex])&&equal(scope.collateralRefs,[m.collateralRef])&&scope.expiresAtSlot===s.expiresAtSlot&&scope.validFromSlot===s.validFromSlot&&s.collateralInputLovelace==='5000000'&&decimal(s.feeLovelace)&&BigInt(s.feeLovelace)<=1000000n&&decimal(s.collateralAtRiskLovelace)&&BigInt(s.collateralAtRiskLovelace)<=1500000n);
    const x={permit:p.envelope,id:p.id,txHash:s.txHash,quoteDigest:digest(JSON.stringify(packet.preview)),validFromSlot:s.validFromSlot,expiresAtSlot:s.expiresAtSlot,fee:s.feeLovelace,risk:s.collateralAtRiskLovelace,phase:'reserved',terminal:null};
    const ticket=seal(ticketPurpose,{id:p.id,txHash:x.txHash,quoteDigest:x.quoteDigest,validFromSlot:x.validFromSlot,expiresAtSlot:x.expiresAtSlot,origin,expires:Math.min(clock()+120000,m.expires),preview:packet.preview,recipientAddress:s.recipientAddress});must(typeof ticket==='string'&&ticket.length<=206000);
    await commit(r,p,x,null,r.state.payWallets.map(z=>z===row?{...row,pending:{txHash:x.txHash,fromTx:m.mandateTxHash,until:x.expiresAtSlot,action:'charge',shop:m.shop}}:z));
    return reply({...s,ticket,firstChargePermitId:p.id,release:m.release});
   }
   if(action==='assemble'){
    must(exact(input,['ticket','witness'])&&typeof input.ticket==='string'&&typeof input.witness==='string'&&input.witness.length<=16000);
    const {claim,x}=await pendingClaim(input,p,r,'reserved');
    const signed=await walletChain.assemble(claim.preview,input.witness);must(signed?.txHash===x.txHash&&typeof signed.signedCbor==='string');
    await commit(r,p,{...x,phase:'assembled'},x);
    return reply({scheme,action:'charge',walletId:m.walletId,txHash:x.txHash,signedCbor:signed.signedCbor});
   }
   must(action==='charge-check'&&exact(input,['ticket','txHash','phase'])&&['before-sign','before-submit'].includes(input.phase));
   const {claim,x}=await pendingClaim(input,p,r,input.phase==='before-sign'?'reserved':'assembled');must(input.txHash===x.txHash&&hash(input.txHash));
   const h=await timeCheck(x);
   if(input.phase==='before-submit')await commit(r,p,{...x,phase:'dispatch-authorized'},x);
   else {must((await fresh()).version===r.version&&(await getActive(await fresh())).id===p.id);await timeCheck(x);}
   return reply({scheme,network,policy:walletChain.terms.policy,walletId:m.walletId,txHash:x.txHash,shop:m.shop,nonce:m.nonce,tier:m.tier,lovelace:m.lovelace,recipientAddress:claim.recipientAddress,revision:m.revision,sourceVaultRef:{txHash:m.mandateTxHash,outputIndex:m.mandateIndex},expiresAtSlot:x.expiresAtSlot,validFromSlot:x.validFromSlot,observedAtSlot:h.slot,reservation:'reserved'});
  }catch{return reject('finite-first-charge-denied',409);}
 };
}
