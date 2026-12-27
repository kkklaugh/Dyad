import {assembleStpOneKey} from './stp-product-policy.mjs';
import {createStpProductReceipt} from './stp-product-receipt.mjs';
import {stpCapability,stpSelection,stpStatusQuery} from '../../../extras/v2.stp-product-wire.mjs';
import {productCapability,payProductEnvelope} from '../../../extras/v2.pay-receipt-wire.mjs';
import {createV3PayProductReceipt,productDigest} from './v3-pay-product-receipt.mjs';
import {mergeWitness} from '../../../core/scripts/merge-witness.mjs';
// Isolated origin signer. Only an explicitly pinned runtime can instantiate
// a reviewed action policy + persistent journal; never mount this on dApp.
import {unlockRecovery,signProof,signWitness} from './vault.mjs';
import {unlockPasskeyRecovery} from './passkey-vault.mjs';
import {journalIntent,reservationMessage,messageHex} from './reservation-proof.mjs';
import {createManualOwnerLocal,manualOwnerIntent,manualQuoteConsentBytes,manualCancelUnreservedBytes,manualOwnerSessionBinding,manualOwnerQuote} from './manual-owner-local.mjs';
import {nativePin,publicReadPin} from './pins.mjs';
import {readHandoffFlow,readHandoffMessage,handoffHex,handoffSha,handoffSessionInput,handoffCredentialInput} from './read-handoff-protocol.mjs';
import {Serialization} from '@cardano-sdk/core';
import {assertAssembledPreview} from '../../../core/scripts/autopay-assemble-guard.mjs';
const addr=/^00[0-9a-f]{112}$/;
const hash=/^[0-9a-f]{64}$/;
// Only preserve a native device prompt while no unlocked wallet key exists.
// Hidden manual signing or review always locks, and pagehide always locks.
export function nativeVisibilityAction({manualMode=false,manualBusy=false,devicePromptOpen=false,hasHandle=false,passkeyActive=false}){
 if(devicePromptOpen&&!hasHandle&&passkeyActive)return 'device-prompt';
 if(manualBusy||manualMode&&hasHandle)return 'lock';
 if(devicePromptOpen)return 'clear-private';
 if(passkeyActive||!hasHandle)return 'lock';
 return 'clear-private';
}

export function nativeWalletProvider({identity,chain,review,policy,journal,manualOwner=null,payProductAuthority=null,stpProductAuthority=null,stpVerify=null,origin=nativePin.signer,clock=()=>Date.now(),idleMs=120000,onLock=()=>{},onAuthenticated=()=>{}}){
 for(const method of ['current','unlockInput'])if(typeof identity?.[method]!=='function')throw Error('missing-identity');
 for(const method of ['snapshot','submit'])if(typeof chain?.[method]!=='function')throw Error('missing-chain');
 for(const method of ['transaction','message'])if(typeof review?.[method]!=='function'||typeof policy?.[method]!=='function')throw Error('missing-reviewed-policy');
 for(const method of ['reserve','read','markAttempt'])if(typeof journal?.[method]!=='function')throw Error('missing-persistent-journal');
 let key=null,account=null,version=0,last=0,busy=false,approvedPending=null,idleTimer=null,verificationTimer=null,controller=null;
 function clear(notify=true){version++;clearTimeout(idleTimer);idleTimer=null;clearTimeout(verificationTimer);verificationTimer=null;controller?.abort();controller=null;key?.close();key=null;account=null;last=0;approvedPending=null;if(notify)onLock();}
 function assertLive(v,expected){if(v!==version||!key||account!==expected)throw Error('stale-wallet-api');if(clock()-last>=idleMs){clear();throw Error('native-wallet-locked');}}
 function touch(){last=clock();clearTimeout(idleTimer);idleTimer=setTimeout(clear,idleMs);idleTimer.unref?.();}
 async function checked(v,expected,identityOnly=false){
  assertLive(v,expected);
  const found=await identity.current({identityOnly});
  assertLive(v,expected);
  if(!found?.bound||found.subject!==account.subject||found.address!==account.address||found.sessionId!==account.sessionId){
   clear();throw Error('native-wallet-locked');
  }
  return found;
 }
 async function run(f){if(busy)throw Error('signer-busy');busy=true;try{return await f();}finally{busy=false;}}
 function verifiedSession(found,credentialId,verificationVersion){
  return found?.passkeyRecoveryManagementEnabled===true&&found.passkeySessionVerified===true&&found.passkeyVerifiedCredentialId===credentialId&&typeof verificationVersion==='string'&&verificationVersion.length>0&&found.passkeyVerificationVersion===verificationVersion;
 }
 const payProduct=createV3PayProductReceipt(payProductAuthority),stpProduct=createStpProductReceipt(stpProductAuthority);
 const provider={
  name:'Dyad wallet',
  async enable(){
   clear(false);const v=version;
   const found=await identity.current({identityOnly:true});
   if(!found?.bound||!addr.test(found.address)||!found.subject||!found.sessionId)throw Error('backup-and-wallet-binding-required');
   const supplied=await identity.unlockInput(found);
   if(v!==version){supplied.prf?.fill(0);throw Error('native-wallet-changed');}
   const viaPasskey=supplied.passkey===true;const credentialId=viaPasskey?supplied.credentialId:null,verificationVersion=found.passkeyVerificationVersion;let unlocked;
   try{
    if(viaPasskey){
     if(found.passkeysEnabled!==true||found.passkeyRecoveryManagementEnabled===true&&!verifiedSession(found,credentialId,verificationVersion))throw Error('native-passkey-paused');
     unlocked=await unlockPasskeyRecovery({envelope:supplied.envelope,prf:supplied.prf,credentialId:supplied.credentialId,prfSalt:supplied.prfSalt,subject:found.subject,expectedAddress:found.address});
    }else unlocked=await unlockRecovery({envelope:supplied.envelope,subject:found.subject,password:supplied.password,expectedAddress:found.address});
   }finally{supplied.prf?.fill(0);if(typeof supplied.password==='string')supplied.password='';}
   let after;
   try{after=await identity.current();
   if(v!==version||after?.sessionId!==found.sessionId||after.subject!==found.subject||after.address!==found.address||!after.bound||viaPasskey&&(after.passkeysEnabled!==true||found.passkeyRecoveryManagementEnabled===true&&!verifiedSession(after,credentialId,verificationVersion)))throw Error('native-wallet-changed');
   }catch(e){unlocked.close();throw e;}
   key=unlocked;account=after;const active=after;controller=new AbortController();const signal=controller.signal;touch();onAuthenticated(after);
   const managedProof=viaPasskey&&active.passkeyRecoveryManagementEnabled===true?Object.freeze({credentialId,verificationVersion}):{};
   const check=async(identityOnly=false)=>{const found=await checked(v,active,identityOnly);if(viaPasskey&&(found.passkeysEnabled!==true||found.passkeyRecoveryManagementEnabled!==active.passkeyRecoveryManagementEnabled||active.passkeyRecoveryManagementEnabled===true&&!verifiedSession(found,credentialId,verificationVersion))){clear();throw Error('native-passkey-paused');}return found;};
   const signing=async(kind='message')=>{const found=await check();if(found.signingEnabled!==true||found.passkeysEnabled===true&&(!viaPasskey||!verifiedSession(found,credentialId,verificationVersion)||found.passkeyRecoveryReady!==true)||kind==='transaction'&&found.passkeysEnabled===true&&found.transactionsEnabled!==true)throw Error('native-signing-paused');return found;};
   // Revocation on another device invalidates the actual server sessions.
   // Poll only active managed handles; background reads do not extend idle
   // time or fresh verification. Operations also recheck before returning
   // a witness or attempting a network submission.
   if(viaPasskey&&active.passkeyRecoveryManagementEnabled===true){
    const poll=async()=>{try{if(!busy)await check(true);}catch{ /* active operations perform their own fresh checks; transient transport failure grants no authority */ }if(v===version){verificationTimer=setTimeout(poll,10000);verificationTimer.unref?.();}};
    verificationTimer=setTimeout(poll,10000);verificationTimer.unref?.();
   }
   async function manualProofTime(phase,nonce,intent,sessionBinding){
    if(typeof manualOwner?.proofTime!=='function')throw Error('manual-proof-time-unavailable');
    const r=await manualOwner.proofTime({owner:active.address,credentialId,verificationVersion,phase,nonce,intent},{signal});
    signal.throwIfAborted();
    if(!r||Object.keys(r).sort().join(',')!=='challenge,issuedAt,nonce,phase,sessionBinding'||r.phase!==phase||r.nonce!==nonce||r.sessionBinding!==sessionBinding||!Number.isSafeInteger(r.issuedAt)||r.issuedAt<=0||!hash.test(r.challenge))throw Error('manual-proof-time-denied');
    return {issuedAt:r.issuedAt,timeChallenge:r.challenge};
   }
   async function currentSnapshot(){await check(true);const s=await chain.snapshot(active.address);await check(true);if(s?.network!=='preprod'||s.address!==active.address||s.verifiedPreprod!==true||!Array.isArray(s.utxos)||typeof s.balanceCbor!=='string')throw Error('unverified-preprod-snapshot');return s;}
   // These access callbacks bracket authority.current/currentRead, whose
   // fresh authenticated response independently verifies release/capability.
   // Keep exact session/passkey/visibility checks but do not duplicate full
   // catalog capability reads. Actual signConsent/sign still call the full
   // productIdentity/stpIdentity immediately before private operations.
   const productBinding=async(readOnly=false,prequote=false)=>{
    const found=await check(true);
    // Only the initial STP prequote identity reads may finish while the
    // parent temporarily owns focus. All review/sign/witness/dispatch guards
    // continue to require visibility.
    if(!prequote&&globalThis.document?.hidden)throw Error('native-wallet-identity-hidden');
    if(!viaPasskey||!managedProof.credentialId||!readOnly&&found.passkeyRecoveryReady!==true)throw Error('native-wallet-paused');
    return found;
   };
   const productAccess=()=>({owner:active.address,sessionId:active.sessionId,...managedProof,signal,
    check:()=>productBinding(),
    checkRead:()=>productBinding(true),
    verify:async envelope=>{
     const {unsignedCbor:cbor,txHash:expected,expiresAtSlot}=envelope.quote,tx=Serialization.Transaction.fromCbor(cbor);
     if(tx.getId()!==expected||tx.body().ttl()!==expiresAtSlot||tx.isValid()!==true||tx.witnessSet().vkeys()?.size())throw Error('unsupported-wallet-operation');
     return policy.transaction({cbor,hash:expected,address:active.address,snapshot:await currentSnapshot(),intentEnvelope:envelope});
    },
    review:verified=>review.transaction({hash:verified.hash,address:active.address,network:'preprod',verified}),
    signConsent:async message=>{
     await productIdentity();signal.throwIfAborted();if(globalThis.document?.hidden)throw Error('native-wallet-hidden');
     return signProof(key,active.address,messageHex(message));
    },
    sign:async envelope=>{
     await productIdentity();signal.throwIfAborted();if(globalThis.document?.hidden)throw Error('native-wallet-hidden');
     const {unsignedCbor:cbor,txHash:expected}=envelope.quote;
     const witness=signWitness(key,cbor,expected,false);
     const signed=mergeWitness(cbor,witness,expected);
     assertAssembledPreview(cbor,signed,expected);
     return {hash:expected,witness,signed,witnessDigest:await productDigest(witness),signedDigest:await productDigest(signed)};
    }
   });
   async function productIdentity(){
    const s=await check();
    if(globalThis.document?.hidden||!payProduct||!viaPasskey||!managedProof.credentialId||s.nativePayProductWriteEnabled!==true||s.passkeyRecoveryReady!==true||!productCapability(s.nativePayProduct))throw Error('native-pay-product-paused');
    return s;
   }
   async function productReadSession(){const s=await check();if(globalThis.document?.hidden||!payProduct||!viaPasskey||!managedProof.credentialId||s.nativePayProductStatusEnabled!==true)throw Error('native-pay-product-paused');return s;}
   async function productSession(){return (await productIdentity()).nativePayProduct;}
   async function stpIdentity(readOnly=false,{allowHidden=false}={}){
    const s=await check();
    if((!allowHidden&&globalThis.document?.hidden)||!stpProduct||!viaPasskey||!managedProof.credentialId||s.nativeStpProductStatusEnabled!==true||!stpCapability(s.nativeStpProduct)||!readOnly&&(s.nativeStpProductWriteEnabled!==true||s.passkeyRecoveryReady!==true))throw Error('native-stp-product-paused');
    return s;
   }
   const stpAccess=()=>({owner:active.address,sessionId:active.sessionId,...managedProof,signal,
    check:({prequote=false}={})=>productBinding(false,prequote===true),checkRead:()=>productBinding(true,true),
    verify:async p=>{await productBinding(false,false);if(typeof stpVerify!=='function')throw Error('native-stp-proof-missing');const verified=await stpVerify(p);signal.throwIfAborted();if(globalThis.document?.hidden)throw Error('native-wallet-identity-hidden');return verified;},
    review:verified=>review.transaction({hash:verified.hash,address:active.address,network:'preprod',verified}),
    signConsent:async message=>{await stpIdentity();signal.throwIfAborted();if(globalThis.document?.hidden)throw Error('native-wallet-hidden');return signProof(key,active.address,messageHex(message));},
    sign:async envelope=>{await stpIdentity();signal.throwIfAborted();if(globalThis.document?.hidden)throw Error('native-wallet-hidden');const {unsignedCbor:cbor,txHash:expected}=envelope.quote,{signed,witness}=assembleStpOneKey(cbor,signWitness(key,cbor,expected,false),expected);assertAssembledPreview(cbor,signed,expected);return {hash:expected,witness,signed,witnessDigest:await productDigest(witness),signedDigest:await productDigest(signed)};}
   });
   return {
    ...(stpProduct?{
     executeStpProduct:(intent,owner)=>run(async()=>{touch();const s=await stpIdentity(false,{allowHidden:true});if(owner!==active.address||!stpSelection(intent))throw Error('wrong-wallet');return stpProduct.execute(intent,s.nativeStpProduct,stpAccess());}),
     stpProductPending:()=>run(async()=>{await stpIdentity(true,{allowHidden:true});return stpProduct.pending(stpAccess());}),
     stpProductStatus:query=>run(async()=>{const s=await stpIdentity(true,{allowHidden:true});if(!stpStatusQuery(query))throw Error('wrong-wallet');return stpProduct.status(query,s.nativeStpProduct,stpAccess());})
    }:{}),
    ...(payProduct?{
     quotePayProduct:(intent,owner)=>run(async()=>{
      touch();
      const cap=await productSession();
      if(owner!==active.address)throw Error('wallet-changed');
      return await payProduct.quote(intent,cap,productAccess());
     }),
     executePayProduct:envelope=>run(async()=>{
      touch();
      const cap=await productSession();
      if(!payProductEnvelope(envelope,cap,active.address))throw Error('unsupported-wallet-operation');
      return await payProduct.execute(envelope,cap,productAccess());
     }),
     payProductPending:()=>run(async()=>{await productReadSession();
      const r=await payProductAuthority.pending({owner:active.address,...managedProof},{signal});await productReadSession();return r;
     }),
     payProductStatus:query=>run(async()=>{
      const cap=(await productReadSession()).nativePayProduct;
      return await payProduct.status(query,cap,productAccess());
     })
    }:{}),
    getNetworkId:async()=>{await check(true);return 0;},
    getChangeAddress:async()=>{await check(true);return active.address;},
    getUsedAddresses:async()=>{await check(true);return [active.address];},
    getUtxos:async()=>(await currentSnapshot()).utxos,
    getBalance:async()=>(await currentSnapshot()).balanceCbor,
    signTx:async(cbor,_partial=true,intentEnvelope=null)=>run(async()=>{
      if(intentEnvelope?.kind==='pay-wallet-v3'||intentEnvelope?.kind==='stake-to-perk'&&active.nativeStpProductStatusEnabled===true)throw Error('receipt-only');await signing('transaction');const tx=Serialization.Transaction.fromCbor(cbor),expected=tx.getId();
      if(await journal.read(active.address)||!hash.test(expected)||tx.witnessSet().vkeys()?.size())throw Error('unresolved-signing-action');
      // This policy must be a reviewed, bundled signer-origin operation and
      // fresh verified ledger check, not an untrusted RPC callback or Boolean.
      const verified=await policy.transaction({cbor,hash:expected,address:active.address,snapshot:await currentSnapshot(),intentEnvelope});
      if(!verified||verified.hash!==expected)throw Error('unsupported-wallet-operation');
      const approved=await review.transaction({cbor,hash:expected,address:active.address,network:'preprod',verified});
      await signing('transaction');
      if(approved?.hash!==expected||approved.address!==active.address||approved.approved!==true)throw Error('signature-denied');
      const refreshed=await policy.transaction({cbor,hash:expected,address:active.address,snapshot:await currentSnapshot(),intentEnvelope});
      if(refreshed?.hash!==expected||refreshed.stakeApproved!==verified.stakeApproved||JSON.stringify(refreshed.display)!==JSON.stringify(verified.display))throw Error('wallet-preview-changed');
      await signing('transaction');
      const witness=signWitness(key,cbor,expected,verified.stakeApproved===true);
      const {kind,action}=journalIntent(intentEnvelope);
      const reserveMessage=reservationMessage({origin,sessionId:active.sessionId,address:active.address,hash:expected,kind,action,...managedProof});
      const proof=signProof(key,active.address,messageHex(reserveMessage));
      if(!await journal.reserve({hash:expected,address:active.address,unsigned:cbor,witness,kind,action,proof,...managedProof}))throw Error('signer-race');
      await signing('transaction');approvedPending={hash:expected,address:active.address,unsigned:cbor,witness,intentEnvelope,verified};touch();
      return witness;
    }),
    // Fixed local owner action only. Never add to nativeRpc allowlist.
    // Live runtime does not inject this adapter or advertise capability.
    // Local-only explicit owner cancellation of a provably unreserved
    // nonce. Separate from new-money authorization and never exposed RPC.
    cancelManualUnreserved:async nonce=>run(async()=>{
      if(origin!==nativePin.signer||!viaPasskey||typeof manualOwner?.cancelUnreserved!=='function'||typeof review.manualCancel!=='function'||!hash.test(nonce)||globalThis.document?.hidden)throw Error('manual-cancel-paused');
      const checkCancel=async()=>{const x=await check();if(x.manualOwnerStatusEnabled!==true||!verifiedSession(x,credentialId,verificationVersion)||globalThis.document?.hidden)throw Error('manual-cancel-paused');return x;};
      await checkCancel();const approved=await review.manualCancel({owner:active.address,network:'preprod',nonce});if(approved!==true)throw Error('manual-cancel-denied');
      await checkCancel();const sessionBinding=await manualOwnerSessionBinding({owner:active.address,subject:active.subject,sessionId:active.sessionId,credentialId,verificationVersion});
      const {issuedAt,timeChallenge}=await manualProofTime('cancel-unreserved',nonce,null,sessionBinding);await checkCancel();
      const input={owner:active.address,sessionBinding,nonce,issuedAt};
      const proof=signProof(key,active.address,Array.from(manualCancelUnreservedBytes(input),x=>x.toString(16).padStart(2,'0')).join(''));
      const out=await manualOwner.cancelUnreserved({...input,credentialId,verificationVersion,proof,timeChallenge},{signal});
      await checkCancel();signal.throwIfAborted();
      if(out?.status!=='cancelled-unreserved'||out.nonce!==nonce||Object.keys(out).sort().join(',')!=='nonce,status')throw Error('manual-cancel-denied');
      return out;
    }),
    requestManualOwnerQuote:async(intent,{onBeforeQuote,onQuoteReceived}={})=>run(async()=>{
      if(origin!==nativePin.signer||!viaPasskey||typeof manualOwner?.quote!=='function'||typeof review.manualSelection!=='function'||typeof onBeforeQuote!=='function'||typeof onQuoteReceived!=='function')throw Error('manual-owner-paused');
      if(globalThis.document?.hidden)throw Error('manual-owner-hidden');
      const verified=await check();if(verified.manualOwnerEnabled!==true||verified.passkeyRecoveryReady!==true||!verifiedSession(verified,credentialId,verificationVersion))throw Error('manual-owner-paused');
      const selected=manualOwnerIntent(intent),scope={owner:active.address,subject:active.subject,sessionId:active.sessionId,credentialId,verificationVersion};
      const sessionBinding=await manualOwnerSessionBinding(scope);
      const approval=await review.manualSelection({owner:active.address,network:'preprod',intent:selected});
      if(approval!==true)throw Error('manual-owner-denied');
      const current=await check();if(current.manualOwnerEnabled!==true||!verifiedSession(current,credentialId,verificationVersion))throw Error('manual-owner-paused');
      const nonce=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
      const {issuedAt,timeChallenge}=await manualProofTime('quote',nonce,selected,sessionBinding);const afterTime=await check();if(afterTime.manualOwnerEnabled!==true||!verifiedSession(afterTime,credentialId,verificationVersion))throw Error('manual-owner-paused');
      const p={owner:active.address,sessionBinding,nonce,issuedAt,intent:selected};
      const proof=signProof(key,active.address,Array.from(manualQuoteConsentBytes(p),x=>x.toString(16).padStart(2,'0')).join(''));
      if(await onBeforeQuote({owner:active.address,nonce,intent:selected})!==true)throw Error('manual-owner-persistence-required');
      const quote=await manualOwner.quote({...p,credentialId,verificationVersion,proof,timeChallenge},{signal});
      await check();signal.throwIfAborted();
      const exact=await manualOwnerQuote(quote,active.address);
      if(JSON.stringify(manualOwnerIntent(exact.packet.intent))!==JSON.stringify(selected))throw Error('manual-owner-denied');
      if(await onQuoteReceived({owner:active.address,nonce,txHash:exact.hash,walletId:exact.walletId,expiresAtSlot:exact.expiresAtSlot,action:exact.action})!==true)throw Error('manual-owner-persistence-required');
      return exact.packet; // local signer only; never expose through RPC.
    }),
    executeManualOwner:async(packet,{onPhase}={})=>run(async()=>{
      if(origin!==nativePin.signer||!viaPasskey||!manualOwner||!['reserve','verifyReservation','submitLocal'].every(k=>typeof manualOwner[k]==='function'))throw Error('manual-owner-paused');
      const ownerCurrent=async()=>{
        if(globalThis.document?.hidden)throw Error('manual-owner-hidden');
        const x=await check();
        if(x.manualOwnerEnabled!==true||x.passkeyRecoveryReady!==true||!verifiedSession(x,credentialId,verificationVersion))throw Error('manual-owner-paused');
        return {owner:active.address,subject:active.subject,sessionId:active.sessionId,credentialId,verificationVersion,manualEnabled:true,freshPasskey:true,recoveryReady:true,parent:nativePin.parent};
      };
      await ownerCurrent();const fixedPacket=structuredClone(packet);
      const executor=createManualOwnerLocal({
        current:ownerCurrent,
        verifyChain:async(p,{scope})=>policy.manualOwnerTransaction({cbor:p.quote.unsignedCbor,hash:scope.hash,address:active.address,snapshot:await currentSnapshot(),intentEnvelope:{kind:'native-manual-owner',quote:p.quote,terms:p.terms,intent:p.intent,state:p.state}}),
        review:async({binding,scope,display,displayDigest})=>{
          const a=await review.transaction({cbor:fixedPacket.quote.unsignedCbor,hash:scope.hash,address:binding.owner,network:'preprod',verified:{display}});
          return {approved:a?.approved===true&&a.address===binding.owner&&a.hash===scope.hash,owner:binding.owner,hash:scope.hash,quoteDigest:scope.quoteDigest,displayDigest};
        },
        reserve:manualOwner.reserve,verifyReservation:manualOwner.verifyReservation,
        signConsent:async bytes=>{await ownerCurrent();return signProof(key,active.address,Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join(''));},
        signLocal:async(cbor,hash)=>{await ownerCurrent();return signWitness(key,cbor,hash,false);},
        submitLocal:manualOwner.submitLocal
      });
      return executor.execute(fixedPacket,{signal,onPhase});
    }),
    // Local-only narrow read handoff; explicitly absent from nativeRpc allowlist.
    // A single genuinely restored active passkey may prove identity, but it
    // does NOT enable any other signData, transactions, funding, or recoveryReady.
    signReadOnlyHandoff:async(flow,{publicReadOnly=false}={})=>run(async()=>{
      const found=await check(true),pin=publicReadOnly?publicReadPin:nativePin,flag=publicReadOnly?'publicReadHandoffEnabled':'readHandoffEnabled';
      if(origin!==nativePin.signer||!viaPasskey||found[flag]!==true||!verifiedSession(found,credentialId,verificationVersion))throw Error('native-handoff-paused');
      const f=readHandoffFlow(flow,clock(),180000),sessionBinding=await handoffSha(handoffSessionInput(f,active,active.address,pin)),credentialBinding=await handoffSha(handoffCredentialInput(f,credentialId,verificationVersion,active.address,pin));
      await check(true);const payload=handoffHex(readHandoffMessage(f,active.address,sessionBinding,credentialBinding,clock(),pin,180000));
      const proof=signProof(key,active.address,payload);
      const after=await check(true);
      if(after[flag]!==true||!verifiedSession(after,credentialId,verificationVersion))throw Error('native-handoff-paused');
      return {...f,address:active.address,credentialId,verificationVersion,sessionBinding,credentialBinding,proof};
    }),
    signData:async(address,payload)=>run(async()=>{
      // One freshly restored original key can authenticate receipt recovery.
      // No transaction or merchant-authority signature bypasses the two-key
      // signing gate. The existing typed portfolio proof is read-only.
      const lines=typeof payload==='string'&&payload.length<=3000&&/^(?:[a-f0-9]{2})+$/.test(payload)?new TextDecoder().decode(Uint8Array.from(payload.match(/../g),x=>parseInt(x,16))).split('\n'):[];
      const readOnly=lines[2]==='pay-portfolio'&&lines.length===8&&lines[7]==='Read my Pay memberships and my merchant Pay totals (no transaction, revocable, up to 8 hours)'&&active.nativePayProductStatusEnabled===true;
      const authorize=()=>readOnly?productReadSession():signing();
      await authorize();
      if(address!==active.address||!await policy.message({address,payload,sessionId:active.sessionId}))throw Error('unsupported-proof');
      const approved=await review.message({address,payload});
      await authorize();
      if(approved!==true)throw Error('signature-denied');
      touch();return signProof(key,address,payload);
    }),
    submitTx:async(cbor)=>run(async()=>{
      await signing('transaction');const tx=Serialization.Transaction.fromCbor(cbor),expected=tx.getId();
      const pending=await journal.read(active.address),local=approvedPending;
      if(pending?.hash!==expected||pending.address!==active.address||pending.attempted||local?.hash!==expected||local.address!==active.address)throw Error('unapproved-submission');
      assertAssembledPreview(local.unsigned,cbor,expected);
      const expectedWitness=Serialization.TransactionWitnessSet.fromCbor(local.witness).toCore().signatures;
      const observed=tx.witnessSet().toCore().signatures;
      // Owner-action paths must have only the exact expected vkey witnesses.
      // Multi-signer operations require a separate reviewed policy; fail closed.
      if(observed.size!==expectedWitness.size||[...expectedWitness].some(([pub,sig])=>observed.get(pub)!==sig))throw Error('changed-wallet-witness');
      const refreshed=await policy.transaction({cbor:local.unsigned,hash:expected,address:active.address,snapshot:await currentSnapshot(),intentEnvelope:local.intentEnvelope});
      if(refreshed?.hash!==expected||refreshed.stakeApproved!==local.verified.stakeApproved||JSON.stringify(refreshed.display)!==JSON.stringify(local.verified.display))throw Error('wallet-preview-changed');
      await signing('transaction');
      approvedPending=null;
      if(!await journal.markAttempt(active.address,expected,managedProof))throw Error('signer-race');
      // Journal remains until independent receipt or proven expiry. A lost
      // response, account switch, browser reload or popup closure never clears it.
      await signing('transaction');
      const receipt=await chain.submit({cbor,expected,address:active.address,signal,guard:()=>signing('transaction'),finalGuard:()=>assertLive(v,active)});
      if(receipt!==expected)throw Error('unknown-submission');
      return receipt;
    }),
   };
  }
 };
 return {provider,lock:clear};
}
