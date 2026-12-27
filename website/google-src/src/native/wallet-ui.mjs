import {createStpServerClock,nativeWalletApiResponse} from './stp-product-clock.mjs';
import {stpCapability,stpProductValiditySlots} from '../../../extras/v2.stp-product-wire.mjs';
import {createStpProductVerifier,stpDigest} from './stp-product-policy.mjs';
import {productBrowserAuthority} from './v3-pay-product-client.mjs';
import {productCapability} from '../../../extras/v2.pay-receipt-wire.mjs';
// Dedicated signer origin only, no third-party scripts.
import {sealPortableOwnerRecovery,restorePortableOwnerHandle} from './owner-close-portable-backup.mjs';
import {reviewedPreviewPayWalletPin} from '../../../core/scripts/pay-wallet-v3-pins.mjs';
import {createManualOwnerClient} from './manual-owner-client.mjs';
import {manualSelectionEstimate,prepareManualEstimate} from './manual-owner-estimate.mjs';
import {nativeWalletProvider,nativeVisibilityAction} from './session.mjs';
import {nativePreprodChain} from './chain.mjs';
import {createNativeChainFetcher} from './chain-fetcher.mjs';
import {createWalletPreparationLedger} from '../../../core/scripts/wallet-preparation-ledger.mjs';
import {nativePolicy} from './policy.mjs';
import {createNativeStpPolicy} from './stp-policy.mjs';
import {createNativeStpReads} from './stp-reads.mjs';
import {nativeRpc} from './wallet-rpc.mjs';
import {generateRecovery,recoveryAddress,sealRecovery,unlockRecovery,signProof,bech32,generateRecoveryEntropy,recoveryEntropy,recoveryPhrase,openLegacyRecoveryEntropy} from './vault.mjs';
import {createPasskeyClient} from './passkey-client.mjs';
import {openPasskeyEntropy} from './passkey-vault.mjs';
import {isCredentialId,isHex,isAddress} from './passkey-protocol.mjs';
import {nativePin,publicReadPin} from './pins.mjs';
import {captureReadHandoff,readHandoffFlow,handoffStorageKey,handoffSha} from './read-handoff-protocol.mjs';
const $=id=>document.getElementById(id);
const show=(id,yes)=>{$(id).hidden=!yes;};
const status=s=>{$('status').textContent=s;};
const sections=['login','new','restore','protect','unlock','ready','passkey-create','passkey-migrate','passkey-use','passkey-confirm','passkey-revoke'];
const handoffContext=()=>({location,history,storage:sessionStorage});
const manualModeKey='dyad-native-manual-owner-test-mode-v1';
const readManualMode=()=>{try{
 if(location.hash==='#dyad-native-manual-owner'){history.replaceState(null,'',location.pathname+location.search);sessionStorage.setItem(manualModeKey,'1');return !window.opener;}
 if(location.hash){sessionStorage.removeItem(manualModeKey);return false;}
 return !window.opener&&sessionStorage.getItem(manualModeKey)==='1';
}catch{return false;}};
const manualMode=readManualMode();
let handoffFlow=captureReadHandoff(handoffContext());
const flowLoginKey=handoffStorageKey+':login',flowUnlockKey=handoffStorageKey+':unlock',flowPriorKey=handoffStorageKey+':prior';
function clearHandoff(){handoffFlow=null;sessionStorage.removeItem(handoffStorageKey);sessionStorage.removeItem(flowLoginKey);sessionStorage.removeItem(flowUnlockKey);sessionStorage.removeItem(flowPriorKey);}
const publicHandoff=()=>handoffFlow?.publicReadOnly===true;
const handoffFlag=()=>publicHandoff()?'publicReadHandoffEnabled':'readHandoffEnabled';
const handoffRoute=()=>publicHandoff()?'handoff/public/':'handoff/';
function returnDyad(code){const parent=publicHandoff()?publicReadPin.parent:nativePin.parent;clearHandoff();lock();location.replace(parent+'/v2'+(typeof code==='string'&&/^[a-f0-9]{64}$/.test(code)?'#dyad-native-return='+code:''));}
async function startGoogle(){
 if(window.opener)throw Error('standalone-sign-in-required');
 if(handoffFlow?.mode==='switch'){const before=await api('session?identity=1');sessionStorage.setItem(flowPriorKey,before?await handoffSha(before.sessionId):'none');sessionStorage.setItem(flowLoginKey,handoffFlow.state);}
 const r=await api('oauth/start',{}),u=new URL(r.url);if(u.origin!=='https://accounts.google.com')throw Error('oauth-origin');
 location.assign(u.href);
}
async function completeHandoff(){
 if(!handoffFlow||!handle||!identity?.[handoffFlag()]||!authViaPasskey)return false;
 const old=identity,v=version,f=readHandoffFlow(handoffFlow,Date.now(),180000);
 status('Connecting your wallet to Dyad. This is read-only and does not sign a transaction.');
 const signed=await handle.signReadOnlyHandoff(f,{publicReadOnly:publicHandoff()});
 const current=await ensureCurrent(v,old);
 if(current.address!==signed.address||current.passkeyVerificationVersion!==signed.verificationVersion||!current.passkeySessionVerified)throw Error('native-handoff-denied');
 const r=await api(handoffRoute()+'complete',signed);
 if(r?.ok!==true||r.state!==f.state||!/^[a-f0-9]{64}$/.test(r.code))throw Error('native-handoff-denied');
 await ensureCurrent(v,old);returnDyad(r.code);return true;
}
let identity=null,handle=null,envelope=null,version=0,busy=false,pendingUnlock=null,reviewCancel=null,previouslyUnlocked=false,providerReadyIdentity=null;
let passkeys=[],passkeyClient=null,registration=null,passkeyAbort=null,authViaPasskey=false,recoveryTimer=null,passkeyDirectory=null,devicePromptOpen=false,passkeyTimer=null,deferredStatus=null;
function hideRecovery(){clearTimeout(recoveryTimer);recoveryTimer=null;$('recovery-display').value='';show('advanced-export',false);}
const clearSecrets=()=>{for(const id of ['phrase','confirm','restore-phrase','pass','pass2','unlock-pass','legacy-pass','legacy-phrase'])$(id).value='';hideRecovery();};
function disposeRegistration(){registration?.prepared?.dispose();registration=null;$('confirm-passkey').textContent='Confirm passkey';}
function lockUi(){trustedStpClock.clear();resetManualEstimate();manualVerifiedAt=null;manualCanCancel=null;manualStatus('');clearManualBackup();version++;reviewCancel?.();passkeyAbort?.abort();passkeyAbort=null;clearTimeout(passkeyTimer);passkeyTimer=null;devicePromptOpen=false;show('cancel-device-prompt',false);disposeRegistration();authViaPasskey=false;handle=null;pendingUnlock?.prf?.fill(0);pendingUnlock=null;clearSecrets();$('backup-file').value='';$('legacy-file').value='';$('address').textContent='';show('ready',false);show('manual-owner-panel',false);}
function lock(){controller.lock();}
function expired(){lockUi();if(identity?.passkeysEnabled===true){showPasskeyLanding();status(manualMode&&identity?.bound?'Google account remains connected. Wallet signing is locked; use your passkey to check any pending transaction. '+safePendingDetails():'Wallet locked. Unlock with your registered passkey.');}
else if(identity?.bound){render('unlock');status('Wallet locked. Return to Dyad and reconnect to continue using it.');}else{render('login');status('Wallet locked. Continue to restore or create the wallet.');}}
function render(...visible){for(const id of sections)show(id,visible.includes(id)&&!(id==='ready'&&document.body.classList.contains('transaction-popup')));}
const trustedStpClock=createStpServerClock();
const api=async(path,data,opSignal)=>{
 const startedAt=performance.now();
 const result=await fetch('/api/native-wallet/'+path,{...(data===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(data)}),credentials:'same-origin',cache:'no-store',redirect:'error',signal:opSignal?AbortSignal.any([opSignal,AbortSignal.timeout(/^(?:pay|stp)-product\//.test(path)?40000:15000)]):AbortSignal.timeout(15000)});
 return nativeWalletApiResponse(path,result,trustedStpClock,{startedAt,receivedAt:()=>performance.now()});
};
function review(details,approved){
 const dialog=$('review');if(dialog.open)return Promise.resolve(false);
 $('review-details').textContent=typeof details==='string'?details:JSON.stringify(details,null,2);
 return new Promise(resolve=>{
  const finish=accept=>{reviewCancel=null;dialog.removeEventListener('cancel',cancel);$('review-confirm').onclick=$('review-reject').onclick=null;if(dialog.open)dialog.close();$('review-details').textContent='';resolve(accept?approved:false);};
  const cancel=e=>{e?.preventDefault();finish(false);};reviewCancel=()=>finish(false);
  dialog.addEventListener('cancel',cancel,{once:true});$('review-confirm').onclick=()=>finish(true);$('review-reject').onclick=()=>finish(false);dialog.showModal();
 });
}
const chainFetcher=createNativeChainFetcher({authorization:()=>({address:identity?.address,credentialId:identity?.passkeyVerifiedCredentialId,verificationVersion:identity?.passkeyVerificationVersion})});
const manualClient=createManualOwnerClient({origin:location.origin,enabled:manualMode&&!handoffFlow});
const browserStpProof=async p=>{
 const owner=p.identity.owner;
 // One independent proof owns its own immutable genesis and authenticated
 // catalog response. Never reuse mutable tip/UTxO/merchant-account data or
 // the catalog across the later pre-witness proof.
 const memo=new Map(),proofFetcher=async(url,options)=>{
  const key=url==='https://preprod.koios.rest/api/v1/genesis'?'genesis':url==='/api/native-wallet/stp-terms'?'terms':null;
  if(!key)return chainFetcher(url,options);
  if(!memo.has(key))memo.set(key,chainFetcher(url,options));
  return (await memo.get(key)).clone();
 };
 const stpLedger=createWalletPreparationLedger(proofFetcher,trustedStpClock.now),stpRead=createNativeStpReads({fetcher:proofFetcher,clock:trustedStpClock.now,productValiditySlots:stpProductValiditySlots});
 const [snapshot]=await Promise.all([nativePreprodChain(proofFetcher,trustedStpClock.now).snapshot(owner),p.quote.intent.action==='join'?proofFetcher('/api/native-wallet/stp-terms'):Promise.resolve()]);
 const verifier=createStpProductVerifier({ledger:stpLedger,clock:trustedStpClock.now,merchantLookup:stpRead.merchantLookup,positionLookup:stpRead.positionLookup,
  verifyMarker:(_m,a)=>a===owner, // marker already attested by exact same-origin protected signer quote; never accept parent RPC input
  verifiedHead:async()=>{const [h,r]=await Promise.all([stpLedger.tip(),proofFetcher('https://preprod.koios.rest/api/v1/genesis')]),g=await r.json();if(g.length!==1||String(g[0].networkmagic)!=='1'||g[0].networkid!=='Testnet'||Number(g[0].systemstart)!==1654041600)throw Error('unverified-preprod');return {...h,network:'preprod'};},
  termsLookup:async(i,mark)=>{
   if(i.action==='exit')return {intent:i,activationMode:'none',activationLovelace:'0',catalogRevision:null};
   const r=await proofFetcher('/api/native-wallet/stp-terms'),d=await r.json(),s=d.listings.filter(x=>x.id===i.shop),o=s[0]?.offers?.filter(x=>x.id===i.tier&&x.enabled===true);
   if(s.length!==1||o?.length!==1||s[0].stakeRecipientAddress!==i.merchantAddress||o[0].lovelace!==i.principalLovelace||s[0].activationFee!==i.activationFee)throw Error('invalid-stp-offer');
   return {intent:i,activationMode:i.activationFee?(mark[8]==='0'?'waived':'charged'):'disabled',activationLovelace:mark[8],catalogRevision:stpDigest(['dyad-native-stp-product-v1','catalog',s[0].id,s[0].stakeRecipientAddress,s[0].name,Boolean(s[0].activationFee),o[0].id,o[0].lovelace,o[0].perks??''])};
  }});return verifier.verify({...p,snapshot});
};
const stpReview=d=>{const ada=v=>v===null?'—':(BigInt(v)/1000000n)+'.'+(BigInt(v)%1000000n).toString().padStart(6,'0')+' tADA';
 return [d.action==='join'?'Stake to Perk · Subscribe':'Stake to Perk · Exit','Cardano Preprod',d.merchantName??d.merchant,'Principal: '+ada(d.principalLovelace),'Activation fee: '+ada(d.activationLovelace),'Network fee: '+ada(d.feeLovelace),...(d.action==='exit'?['Refund: '+ada(d.refundLovelace),'Membership ends after confirmed spend.']:['Access after confirmation if activation conditions hold; otherwise wait for verified stake snapshot.'])].join('\n');};
const controller=nativeWalletProvider({onLock:expired,onAuthenticated:value=>{providerReadyIdentity=value;},manualOwner:manualClient,payProductAuthority:productBrowserAuthority(api),stpProductAuthority:productBrowserAuthority(api,'stp-product'),stpVerify:browserStpProof,
 identity:{current:({identityOnly=false}={})=>api(identityOnly||handoffFlow?'session?identity=1':'session'),unlockInput:async()=>{if(!pendingUnlock)throw Error('explicit-unlock-required');const x=pendingUnlock;pendingUnlock=null;return x;}},
 chain:nativePreprodChain(chainFetcher,trustedStpClock.now),
 policy:nativePolicy({fetcher:chainFetcher,now:trustedStpClock.now,stp:createNativeStpPolicy({...createNativeStpReads({fetcher:chainFetcher,clock:trustedStpClock.now}),ledger:createWalletPreparationLedger(chainFetcher,trustedStpClock.now),clock:trustedStpClock.now})}),
 review:{manualCancel:({owner,network,nonce})=>review({operation:'Cancel quote only if it never reserved. No funds or attempted transactions will be cancelled.',owner,network,nonce},true),manualSelection:({owner,network,intent})=>review({operation:'Authorize an unsigned quote only',owner,network,intent},true),transaction:({verified,address,hash})=>review(verified.display?.kind==='stake-to-perk'?stpReview(verified.display):verified.display,{approved:true,address,hash}),message:({payload})=>review(new TextDecoder().decode(Uint8Array.from(payload.match(/../g),x=>parseInt(x,16))),true)},
 journal:{read:async address=>(await api('journal/read',{address})).pending,
 reserve:async record=>(await api('journal/reserve',record)).ok,
 markAttempt:async(address,hash,managedProof={})=>(await api('journal/attempt',{address,hash,...managedProof})).ok}
});
nativeRpc({getApi:()=>identity?.signingEnabled===true&&(identity.passkeysEnabled!==true||authViaPasskey&&identity.passkeyRecoveryManagementEnabled===true&&identity.passkeyRecoveryReady===true&&identity.passkeySessionVerified===true)?handle:null,lock,onPhase:phase=>{
 const text={connected:'Connected to Dyad. Keep this wallet tab open while Preprod data is checked.', 'chain-check':'Checking Cardano Preprod data. Keep this wallet tab open.', 'chain-ready':'Preprod data checked. Return to the original Dyad tab to start read-only identity verification.', 'message-review':'Review the requested message below. This is not a transaction.', 'message-ready':'Message signature returned. Return to the original Dyad tab to finish identity verification.'};
 if(text[phase])status(text[phase]);
}});
// Exact public Preprod opener, receipt-only; no arbitrary signature or witness.
const publicTransactionRpc=nativeRpc({pin:publicReadPin,typedOnly:true,getApi:()=>authViaPasskey&&identity?.passkeySessionVerified===true?handle:null,
 payProduct:()=>authViaPasskey&&identity?.passkeySessionVerified===true&&productCapability(identity?.nativePayProduct)?identity.nativePayProduct:null,
 stpProduct:()=>authViaPasskey&&identity?.passkeySessionVerified===true&&stpCapability(identity?.nativeStpProduct)?identity.nativeStpProduct:null,lock,
 onPhase:phase=>{
  const text={connected:'Preparing your transaction…','receipt-check':'Checking transaction status…','product-review-preparing':'Verifying transaction details…','product-unavailable':'This transaction is temporarily unavailable. Return to Dyad.','product-submitted':'Transaction submitted. Returning to Dyad…','product-pending':'Transaction result pending. Returning to Dyad…','product-declined':'Transaction declined. Returning to Dyad…','product-status-ready':'Transaction status checked. Returning to Dyad…'};
  // Only a successfully authenticated, exact-origin public transaction
  // channel switches to signing-only. Standalone management and first
  // enrollment/recovery retain their existing wallet sections.
  if(phase==='transaction-channel'){
   document.body.classList.add('transaction-popup');
   document.querySelector('.wallet-heading h1').textContent='Confirm transaction';
   document.querySelector('.wallet-heading p').textContent='Cardano Preprod · Dyad Wallet';
   show('ready',false);show('logout',false);
  }
  if(phase==='connected'){
   render();show('logout',false);
  }
  if(text[phase]&&!(phase==='receipt-check'&&document.body.dataset.transactionOutcome==='1'))status(text[phase]);
  if(['product-submitted','product-pending','product-declined','product-status-ready'].includes(phase))document.body.dataset.transactionOutcome='1';
 }});
const storageKey=s=>'dyad-native-v1:'+s;
function readBackup(s){try{return JSON.parse(localStorage.getItem(storageKey(s)));}catch{return null;}}
function saveBackup(s,v){localStorage.setItem(storageKey(s),JSON.stringify(v));}
async function ensureCurrent(v,old){
 const current=await api(manualMode?'session':'session?identity=1');
 if(v!==version||!current||current.subject!==old.subject||current.sessionId!==old.sessionId)throw Error('identity-changed');
 return current;
}
async function readPasskeys(old){
 const list=await api('passkeys');
 if(list?.enabled!==true||!Array.isArray(list.credentials)||list.credentials.length>5||list.credentials.some(x=>!isCredentialId(x.id)||!isHex(x.prfSalt,64)||!isAddress(x.address)||x.address!==old.address)||new Set(list.credentials.map(x=>x.id)).size!==list.credentials.length||!old.bound&&list.credentials.length)throw Error('passkey-directory-unavailable');
 if(old.passkeyRecoveryManagementEnabled===true){
  if(typeof list.recoveryReady!=='boolean'||!isHex(list.stateVersion,64)||list.credentials.some(x=>typeof x.recoveryVerified!=='boolean')||list.recoveryReady!==(list.credentials.filter(x=>x.recoveryVerified).length>=2))throw Error('passkey-directory-unavailable');
 }
 passkeyDirectory=list;passkeys=list.credentials;return list;
}
const credentialLabel=(c,i)=>'Passkey '+(i+1)+(typeof c.recoveryVerified==='boolean'?(c.recoveryVerified?' · recovery verified':' · recovery not yet verified'):'');
function showPasskeyLanding(){
 if(!identity)return render('login');
 if(!identity.bound)return render('passkey-create');
 if(!passkeys.length)return render('passkey-migrate');
 const select=$('passkey-select'),old=select.value;select.replaceChildren();
 passkeys.forEach((c,i)=>{const o=document.createElement('option');o.value=c.id;o.textContent=credentialLabel(c,i);select.append(o);});
 if(passkeys.some(x=>x.id===old))select.value=old;
 show('credential-selection',passkeys.length>1);render('passkey-use');
}
function selectedCredential(){
 const id=$('passkey-select').value;
 if(!passkeys.some(c=>c.id===id))throw Error('passkey-not-registered');return id;
}
function passkeyGuard(v,old){
 const signal=passkeyAbort?.signal;
 return async()=>{
  // Some platform prompts temporarily hide Safari. Let the native prompt
  // complete, then allow a short bounded interval for foreground return,
  // without decrypting/creating a wallet or sending proof while hidden.
  if(document.hidden){
   status('Return to this wallet page to continue device verification.');
   await new Promise(resolve=>{let timer;const finish=()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',visible);signal?.removeEventListener('abort',finish);resolve();};const visible=()=>{if(!document.hidden)finish();};timer=setTimeout(finish,5000);document.addEventListener('visibilitychange',visible);signal?.addEventListener('abort',finish,{once:true});if(!document.hidden||signal?.aborted)finish();});
  }
  signal?.throwIfAborted();
  if(document.hidden)throw Error('passkey-focus-required');
  const x=await ensureCurrent(v,old);
  if(!x.passkeysEnabled)throw Error('passkey-paused');
  if(document.hidden)throw Error('passkey-focus-required');
  return x;
 };
}
function beginPasskeyOperation(){
 passkeyAbort?.abort();clearTimeout(passkeyTimer);
 passkeyAbort=new AbortController();const pending=passkeyAbort;
 passkeyTimer=setTimeout(()=>pending.abort(new DOMException('Device verification timed out','TimeoutError')),95000);
 show('cancel-device-prompt',true);$('cancel-device-prompt').disabled=false;
 status('Waiting for your passkey provider. Complete its prompt, or cancel if it does not respond.');
 return pending.signal;
}
$('cancel-device-prompt').onclick=()=>{passkeyAbort?.abort(new DOMException('Device verification cancelled','AbortError'));status('Cancelling device verification…');};
function showReady(old,viaPasskey){
 authViaPasskey=viaPasskey;if(manualMode&&viaPasskey)manualVerifiedAt=performance.now();$('address').textContent=bech32(old.address);
 const management=identity.passkeyRecoveryManagementEnabled===true,ready=management&&identity.passkeyRecoveryReady===true;
 $('funding-note').textContent=manualMode&&!handoffFlow&&identity.manualOwnerEnabled===true&&ready&&identity.passkeySessionVerified===true?'Personal Preprod test only. Use test ADA, never Mainnet funds.':identity.transactionsEnabled===true&&identity.signingEnabled===true&&(!identity.passkeysEnabled||ready&&identity.passkeySessionVerified===true)?'Receive test ADA at this address only.':'Connection and recovery acceptance only. Do not fund this wallet yet.';
 show('export',!!envelope&&envelope.address===old.address);show('add-passkey',viaPasskey);show('passkey-advanced',viaPasskey);
 show('passkey-management',viaPasskey&&management);
 if(management){
  const count=passkeys.filter(c=>c.recoveryVerified).length;
  $('recovery-readiness').textContent=ready?count+' distinct passkeys have restored this wallet. Verify provider independence before funding.':count+' recovery-verified passkey'+(count===1?'':'s')+'. A second verified recovery is required before transaction access.';
  show('verify-backup',passkeys.length>1);show('manage-passkeys',passkeys.length>1&&count>=1);
 }
 show('manual-owner-panel',manualMode&&!handoffFlow&&viaPasskey&&(identity.manualOwnerEnabled===true||identity.manualOwnerStatusEnabled===true));if(manualMode&&!handoffFlow&&viaPasskey)manualRender();
 render('ready');status(document.body.classList.contains('transaction-popup')?'Wallet verified. Preparing transaction…':identity.signingEnabled!==true||identity.passkeysEnabled===true&&(!ready||identity.passkeySessionVerified!==true)?'Recovery verified. Signing is disabled for this acceptance stage.':window.opener?'Recovery verified. Keep this window open while Dyad connects; review the read-only membership proof if requested.':'Recovery verified. Connect through Dyad when ready.');previouslyUnlocked=true;
 // Notify the exact opener immediately after Passkey verification. Its
 // background timer need not run again for the retained hello to finish.
 publicTransactionRpc.ready?.();
}
async function start(){
 lock();const v=version;
 try{
  if(handoffFlow){const checked=await api(handoffRoute()+'start-check',readHandoffFlow(handoffFlow,Date.now(),180000));if(checked?.ok!==true||checked.state!==handoffFlow.state||checked.preflight!==true||checked.enabled!==true)throw Error('native-handoff-denied');}
  identity=await api('session?identity=1');passkeys=[];passkeyDirectory=null;passkeyClient=null;envelope=null;
  if(v!==version||document.hidden)return;
  show('logout',!!identity);show('return-dyad',!!handoffFlow);
  if(handoffFlow?.mode==='switch'){
   const launched=sessionStorage.getItem(flowLoginKey)===handoffFlow.state;
   if(!launched){render('login');show('google',true);status('Choose a Google account to switch your Dyad wallet.');await startGoogle();return;}
   const prior=sessionStorage.getItem(flowPriorKey),fresh=identity&&prior&&(prior==='none'||prior!==await handoffSha(identity.sessionId));
   if(!fresh){render('login');show('google',true);show('standalone-login',false);show('retry-login',false);status('Choose a Google account to finish switching. Your previous wallet was not changed.');return;}
  }
  if(!identity){
   render('login');show('google',!window.opener);show('standalone-login',!handoffFlow&&!!window.opener);show('retry-login',!handoffFlow&&!!window.opener);
   if(handoffFlow&&!window.opener){
    status('Continue securely with Google. You will return to Dyad automatically.');
    if(sessionStorage.getItem(flowLoginKey)!==handoffFlow.state){sessionStorage.setItem(flowLoginKey,handoffFlow.state);await startGoogle();}
   }else status(window.opener?'Sign in in a separate secure tab, then return here and continue.':'Sign in to create or restore your own wallet.');
   return;
  }
  if(handoffFlow&&identity[handoffFlag()]!==true){render('login');show('google',false);show('standalone-login',false);show('retry-login',false);status('Read-only connection is not available yet. Return to Dyad.');return;}
  if(identity.passkeysEnabled===true){
   passkeys=[];passkeyClient=createPasskeyClient({request:api,onCeremony:open=>{devicePromptOpen=open;}});
   await readPasskeys(identity);
   if(v!==version)return;
   envelope=identity.bound?readBackup(identity.subject):null;
   showPasskeyLanding();
   status(identity.bound?(passkeys.length?'Unlock your existing wallet with its registered passkey.':'Verify your existing wallet once to add a passkey.'):'Your wallet will be created privately on this device and protected by a passkey.');
   if(handoffFlow){
    $('create-passkey').textContent='Create and connect with passkey';$('unlock-passkey').textContent='Connect with passkey';
    status(identity.bound?'Verify your passkey to connect to Dyad. This shares your wallet address and a read-only identity proof only.':'Create your private wallet with a passkey. You will then connect to Dyad for read-only access; no tokens are transferred.');
   }
   if(!passkeyClient.capable()){status('This browser cannot use passkeys. Try a supported browser/device; no wallet was created.');return;}
   // Our top-level flow already requested passkey connection. Trigger the OS
   // verification once if an unambiguous existing credential is available.
   // Safari/provider gesture restrictions may decline; leave the exact same
   // passkey button active, never ask for a second identity or wallet password.
   if(handoffFlow&&identity.bound&&passkeys.length===1&&sessionStorage.getItem(flowUnlockKey)!==handoffFlow.state){
    sessionStorage.setItem(flowUnlockKey,handoffFlow.state);
    try{await unlockPasskeyForUi();}catch(e){status(passkeyError(e));}
   }
   return;
  }
  if(!identity.bound){
   render('new','protect');$('phrase').value=generateRecovery();
   status('New account · complete a verified recovery backup before receiving funds.');
  }else{
   envelope=readBackup(identity.subject);
   if(envelope?.address===identity.address){render('unlock');status('Your wallet is bound to this account; unlock it.');}
   else{render('restore','protect');status('Restore the exact wallet bound to this account.');}
  }
 }catch{render('login');show('return-dyad',!!handoffFlow);if(handoffFlow){show('google',false);show('standalone-login',false);show('retry-login',false);status('Read-only connection unavailable. Return to Dyad and try again.');}else status('Wallet identity unavailable. Retry when the service is restored.');}
}
function passkeyError(e){
 const code=e?.message;
 if(code==='passkey-prf-unsupported')return 'This provider did not return secure wallet encryption data. Try a supported passkey provider on this device. No wallet was replaced.';
 if(code==='existing-wallet-backup-required')return 'This device does not have your original wallet backup. Import the encrypted backup and enter its passphrase, or enter the original 24 recovery words. A password alone cannot restore a wallet.';
 if(code==='invalid-recovery'||code==='wrong-account-wallet'||code==='legacy-wallet-proof-failed')return 'The original backup, recovery words or passphrase did not unlock the wallet already bound to this account. Check them privately. Your existing wallet was not changed.';
 if(code==='passkey-focus-required')return 'Return to the wallet page after Face ID or your device prompt, then retry. No wallet was changed.';
 if(['NotAllowedError','AbortError','TimeoutError'].includes(e?.name))return 'Device verification did not complete. Cancel any remaining provider prompt, return here, and try another supported provider or a direct phone browser. No wallet was replaced.';
 return 'Could not verify this passkey or wallet. Reconnect and check the existing wallet before retrying.';
}
function run(fn){if(busy)return;busy=true;for(const x of document.querySelectorAll('button'))x.disabled=true;void fn().catch(async e=>{clearSecrets();if(identity?.passkeysEnabled===true){disposeRegistration();const message=passkeyError(e);if(!document.hidden){await start();status(message);}else{lock();deferredStatus=message;}}else status('Could not verify this action. Check the recovery words/passphrase and retry, or sign out and reconnect.');}).finally(()=>{passkeyAbort=null;clearTimeout(passkeyTimer);passkeyTimer=null;devicePromptOpen=false;show('cancel-device-prompt',false);busy=false;for(const x of document.querySelectorAll('button'))x.disabled=false;if(manualMode)manualRender();});}
// Exact signer-origin personal staging only. Pending metadata is public-safe
// wallet bookkeeping; no passphrase, seed, proof, witness, ticket or raw CBOR.
let manualBusy=false,manualCanCancel=null,manualBackup=null,manualBackupTimer=null,manualVerifiedAt=null;
// One bounded preflight per verified foreground view; never auto-retry.
// Keep only a coarse readiness signal, not owner balances, UTxO or protocol data.
let estimateJob=null,estimateState='idle',estimateAt=null,estimateTimer=null;
function stopManualEstimate(){clearTimeout(estimateTimer);estimateTimer=null;estimateJob?.abort();estimateJob=null;if(estimateState==='checking')estimateState='stopped';if(estimateState==='ready'){estimateState='stale';estimateAt=null;}}
function resetManualEstimate(){stopManualEstimate();estimateState='idle';estimateAt=null;}
function canPrepareManualEstimate(){
 return manualMode&&!handoffFlow&&!busy&&!manualBusy&&!document.hidden&&!!handle&&authViaPasskey&&identity?.bound===true&&identity.passkeySessionVerified===true&&(identity.manualOwnerEnabled===true||identity.manualOwnerStatusEnabled===true)&&!manualRead();
}
function renderManualEstimate(pending){
 const label=$('manual-owner-estimate-amount'),hint=$('manual-owner-estimate-readiness'),refresh=$('manual-owner-estimate-refresh');
 if(pending){stopManualEstimate();label.textContent='A previous action is pending. Check its status before requesting another quote.';hint.textContent='No new estimate or quote is being prepared.';refresh.disabled=true;return;}
 let selected;try{selected=manualIntent();}catch{selected=null;}
 label.textContent=manualSelectionEstimate(selected);
 const enabled=canPrepareManualEstimate();
 refresh.disabled=!enabled||estimateState==='checking';
 if(!enabled){stopManualEstimate();hint.textContent='A fresh wallet verification and live chain checks are required for a formal quote.';return;}
 if(estimateState==='ready'&&performance.now()-estimateAt>=60000)estimateState='stale';
 if(estimateState==='idle'){
  const old=identity,v=version,active=handle,job=new AbortController();
  estimateJob=job;estimateState='checking';estimateAt=null;refresh.disabled=true;
  const current=()=>{try{return estimateJob===job&&!job.signal.aborted&&version===v&&handle===active&&identity?.subject===old.subject&&identity?.sessionId===old.sessionId&&identity?.address===old.address&&identity?.passkeyVerifiedCredentialId===old.passkeyVerifiedCredentialId&&identity?.passkeyVerificationVersion===old.passkeyVerificationVersion&&canPrepareManualEstimate();}catch{return false;}};
  const signal=AbortSignal.any([job.signal,AbortSignal.timeout(18000)]);
  void prepareManualEstimate({fetcher:chainFetcher,signal,guard:current}).then(()=>{
   if(!current())return;estimateState='ready';estimateAt=performance.now();estimateTimer=setTimeout(()=>{if(estimateState==='ready'){estimateState='stale';manualRender();}},60000);
  }).catch(()=>{if(estimateJob===job&&!job.signal.aborted)estimateState='unavailable';}).finally(()=>{if(estimateJob===job){job.abort();estimateJob=null;manualRender();}});
 }
 const hints={checking:'Checking the Preprod network and current protocol parameters. No transaction is being created.',ready:'Read-only network preparation completed less than 60 seconds ago. Live inputs and fees will be independently checked again before signing.',stale:'Read-only preparation is older than 60 seconds. Refresh it or request a new verified quote; no old data will be used for signing.',unavailable:'Read-only network preparation could not be completed. Refresh to check connectivity again; no transaction was created by this check.',stopped:'Network preparation stopped. You may refresh it when the wallet is ready.'};
 hint.textContent=(hints[estimateState]??'Read-only network preparation will start when the wallet is ready.')+(identity.manualOwnerEnabled!==true?' Formal transaction quotes are disabled.':'');
}
$('manual-owner-estimate-refresh').onclick=()=>{try{if(canPrepareManualEstimate()){resetManualEstimate();manualRender();}}catch{stopManualEstimate();}};

function clearManualBackup(){clearTimeout(manualBackupTimer);manualBackupTimer=null;manualBackup=null;show('manual-owner-backup-download',false);show('manual-owner-key-download',false);}
function downloadManualFile(obj,name){const url=URL.createObjectURL(new Blob([JSON.stringify(obj)],{type:'application/json'}));try{const a=document.createElement('a');a.href=url;a.download=name;a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}}

const manualPendingKey=()=>identity?.address&&identity.subject?'dyad-native-manual-pending-v1:'+identity.subject+':'+identity.address:null;
const manualVaultKey=()=>manualPendingKey()+':vault';
const manualReceiptKey=()=>manualPendingKey()+':receipt';
function manualRead(){try{const k=manualPendingKey(),raw=k&&localStorage.getItem(k);return raw?JSON.parse(raw):null;}catch{throw Error('manual-persistence-unavailable');}}
// Every caller holds the same per-owner Web Lock for the full operation.
// The exact persisted record comparison additionally denies stale callbacks
// and unexpected changes from older/non-cooperating tabs without clearing
// a different pending nonce. No blind overwrite or removal is allowed.
function manualMatch(expected){const k=manualPendingKey();if(!k)throw Error('manual-persistence-unavailable');if(localStorage.getItem(k)!==(expected===null?null:JSON.stringify(expected)))throw Error('pending-changed');return k;}
function manualWrite(value,expected){const k=manualMatch(expected),raw=JSON.stringify(value);localStorage.setItem(k,raw);if(localStorage.getItem(k)!==raw)throw Error('manual-persistence-unavailable');return true;}
function manualClear(expected){const k=manualMatch(expected);localStorage.removeItem(k);if(localStorage.getItem(k)!==null)throw Error('pending-changed');}
function safePendingDetails(p){try{p=p??manualRead();return p&&/^[a-f0-9]{64}$/.test(p.txHash??'')&&Number.isSafeInteger(p.expiresAtSlot)?'Transaction hash: '+p.txHash+' · expiry slot: '+p.expiresAtSlot+'.':p?'A quote is pending. Check status before attempting another action.':'';}catch{return '';}}
const manualPhaseText=Object.freeze({'wallet-verification':'Verifying current wallet authority','independent-preview':'Independently checking Preprod inputs and exact transaction','user-review':'Confirm the exact transaction details here','recheck-preview':'Rechecking original inputs after your approval','confirm-reservation':'Verifying the reserved transaction before signing','local-signature':'Preparing the local signature','submit-check':'Checking the exact signed transaction before any submission'});
function manualStatus(text){$('manual-owner-result').textContent=text;}
function manualRender(){
 if(!manualMode||handoffFlow||!identity)return;const a=$('manual-owner-action').value;
 show('manual-owner-amount-field',a!=='close');show('manual-owner-wallet-field',a!=='open');
 try{const pending=manualRead(),saved=localStorage.getItem(manualVaultKey());show('manual-owner-receipt-download',!!localStorage.getItem(manualReceiptKey()));if(saved&&/^[a-f0-9]{64}$/.test(saved)&&!$('manual-owner-wallet').value)$('manual-owner-wallet').value=saved;
 $('manual-owner-start').disabled=busy||manualBusy||!!pending||identity.manualOwnerEnabled!==true;$('manual-owner-status').disabled=busy||manualBusy||identity.manualOwnerStatusEnabled!==true;$('manual-owner-status').textContent=pending?'Check pending status':'Verify connection (no transaction)';show('manual-owner-cancel',!!pending&&!pending.txHash&&pending.nonce===manualCanCancel&&identity.manualOwnerStatusEnabled===true);$('manual-owner-cancel').disabled=manualBusy;
  renderManualEstimate(pending);
  // Initialise a resumed view only. Never overwrite a result or failure from a completed action.
  if(pending&&!$('manual-owner-result').textContent)manualStatus(pending.txHash?'A transaction is pending verification. Check status before another action. '+safePendingDetails(pending):'Quote outcome unknown. Check pending status before taking any further action.');
 }catch{stopManualEstimate();$('manual-owner-estimate-refresh').disabled=true;$('manual-owner-estimate-readiness').textContent='Storage unavailable. No estimate or quote can start.';$('manual-owner-start').disabled=true;$('manual-owner-status').disabled=true;manualStatus('Storage unavailable. No transaction can be started.');}
}
function manualIntent(){
 const action=$('manual-owner-action').value,raw=$('manual-owner-amount').value,match=/^(\d{1,2})(?:\.(\d{1,6}))?$/.exec(raw),i={action};
 if(action!=='open'){const walletId=$('manual-owner-wallet').value.trim();if(!/^[a-f0-9]{64}$/.test(walletId))throw Error('vault-required');i.walletId=walletId;}
 if(action!=='close'){if(!match)throw Error('amount-invalid');i.lovelace=(BigInt(match[1])*1000000n+BigInt((match[2]??'').padEnd(6,'0')||'0')).toString();if(BigInt(i.lovelace)<2000000n||BigInt(i.lovelace)>50000000n)throw Error('amount-invalid');}
 return i;
}
async function manualRun(phase,work){
 if(manualBusy||!manualMode||handoffFlow||!handle||!identity||!authViaPasskey||document.hidden)return;
 const v=version,old=identity,active=handle;
 const current=()=>v===version&&identity?.subject===old.subject&&identity?.sessionId===old.sessionId&&identity?.address===old.address&&identity?.passkeyVerifiedCredentialId===old.passkeyVerifiedCredentialId&&identity?.passkeyVerificationVersion===old.passkeyVerificationVersion&&handle===active&&authViaPasskey&&!document.hidden;
 const guard=()=>{if(!current())throw Error('native-wallet-changed');};
 const progress={open:'Requesting the formal quote. Review the exact amount, network fee and collateral before signing…',status:'Checking authenticated status…',cancel:'Review the cancellation and confirm if intended. No transaction will be sent.'};
 manualBusy=true;manualStatus(progress[phase]);manualRender();
 try{
  guard();const lockKey=manualPendingKey();if(!lockKey||typeof globalThis.navigator?.locks?.request!=='function')throw Error('manual-lock-unavailable');
  // The lock is origin-wide, and this key is the same as the shared pending
  // key for the owner. Never queue or silently retry an operation in a second
  // tab. The lock is held through user review, network, and final local state.
  await navigator.locks.request(lockKey,{mode:'exclusive',ifAvailable:true},async lock=>{
   if(!lock)throw Error('manual-lock-busy');guard();await work(guard);
  });
 }catch(e){if(current()){
  // A failed or dismissed operation never releases pending state and never
  // permits another cancellation on stale evidence. Require a fresh status.
  manualCanCancel=null;
  const known=e?.message;let next;
  if(known==='amount-invalid')next='Enter a test amount between 2 and 50 tADA.';
  else if(known==='vault-required')next='Select or enter the existing vault ID before proceeding.';
  else if(known==='manual-persistence-unavailable')next='Browser storage is unavailable. No new action can start until storage works.';
  else if(known==='manual-lock-unavailable')next='This browser cannot safely coordinate wallet actions across tabs. Use a supported browser. No pending record was changed.';
  else if(known==='manual-lock-busy')next='This wallet is processing an action in another tab. Wait for that tab to finish, then check pending status.';
  else if(known==='pending-changed')next='The pending record changed in another tab. Check pending status before proceeding.';
  else if(known==='status-paused'||known==='manual-owner-paused'||known==='manual-cancel-paused')next='This action is not available for the current verified wallet. Reconnect and check status.';
  else if(['native-wallet-locked','native-wallet-changed','stale-wallet-api','native-passkey-paused'].includes(known))next='Wallet verification changed. Reconnect with your passkey and check pending status.';
  else if(phase==='cancel')next='Cancellation was not confirmed. The pending record is kept. Check pending status before trying to cancel again.';
  else if(phase==='status')next='Status could not be verified. Check it again when connected; do not start a new action while pending.';
  else{let pending=null;try{pending=manualRead();}catch{}next=pending?'Wallet action not confirmed. The pending record is kept. Check pending status; do not repeat the action.':'Wallet action not completed. Check your wallet connection and test balance before trying again.';}
  manualStatus(next);
 }}finally{manualBusy=false;manualRender();}
}
$('manual-owner-action').onchange=manualRender;
$('manual-owner-amount').oninput=manualRender;
$('manual-owner-wallet').oninput=manualRender;
async function startManualOwner(){
 if(busy||manualBusy||!manualMode||handoffFlow||!handle||!authViaPasskey||document.hidden||manualRead()||identity?.manualOwnerEnabled!==true)return;
 stopManualEstimate();
 if(manualVerifiedAt===null||performance.now()-manualVerifiedAt>10000){
  // Close old handle/verification polling BEFORE the explicit fresh OS prompt;
  // the new version can never replace the authority of a pending reservation.
  const old=identity,selected=manualIntent();lock();
  busy=true;
  try{status('Verify your passkey to start this wallet action. No transaction is created yet.');await unlockPasskeyForUi();if(document.hidden||!handle||!authViaPasskey||identity?.subject!==old.subject||identity?.sessionId!==old.sessionId||identity?.address!==old.address||manualRead()||JSON.stringify(manualIntent())!==JSON.stringify(selected))throw Error('native-wallet-changed');}
  catch{lock();status('New wallet action was not started. Unlock again to continue.');return;}
  finally{busy=false;passkeyAbort=null;clearTimeout(passkeyTimer);passkeyTimer=null;devicePromptOpen=false;show('cancel-device-prompt',false);}
 }
 return manualRun('open',async guard=>{
 if(manualRead()||identity.manualOwnerEnabled!==true)throw Error('pending');const selected=manualIntent();let original=null,quoted=null;
 const quote=await handle.requestManualOwnerQuote(selected,{
  onBeforeQuote:async p=>{guard();if(original!==null||p.owner!==identity.address)throw Error('pending-changed');original={version:1,owner:p.owner,nonce:p.nonce,intent:p.intent,txHash:null};return manualWrite(original,null);},
  onQuoteReceived:async p=>{guard();if(!original||p.owner!==original.owner||p.nonce!==original.nonce||p.action!==original.intent.action)throw Error('pending-changed');quoted={version:1,owner:p.owner,nonce:p.nonce,txHash:p.txHash,action:p.action,walletId:p.walletId,expiresAtSlot:p.expiresAtSlot};return manualWrite(quoted,original);}
 });
 guard();if(!quoted)throw Error('pending-changed');manualMatch(quoted);const out=await handle.executeManualOwner(quote,{onPhase:p=>{if(manualPhaseText[p])manualStatus(manualPhaseText[p]+'… '+safePendingDetails(quoted));}});guard();manualMatch(quoted);
 if(out?.status==='submitted'||out?.status==='pending')manualStatus((out.status==='submitted'?'Transaction submission acknowledged. Wait for chain confirmation.':(out.reason==='quote-validity'?'Quote expired or was not yet valid before signing. ':out.reason==='wallet-locked'?'Wallet locked; action stopped. ':out.reason==='submission-unconfirmed'?'Submission not confirmed; do not assume it failed. ':'')+'Stopped at: '+(manualPhaseText[out.phase]??'wallet action')+'. Check status before retrying.')+' '+safePendingDetails(quoted));
 });
}
$('manual-owner-start').onclick=()=>void startManualOwner().catch(()=>manualStatus('Wallet action was not started. Check test amount, storage and pending status.'));
$('manual-owner-status').onclick=()=>manualRun('status',async assertCurrent=>{
 let p=manualRead();if(identity.manualOwnerStatusEnabled!==true)throw Error('status-paused');
 if(!p){
  const old=identity,v=version,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
  const guard=async()=>{controller.signal.throwIfAborted();if(document.hidden||!handle||!authViaPasskey||!manualMode||handoffFlow||manualRead())throw Error('connection-check-denied');const x=await ensureCurrent(v,old);if(x.address!==old.address||x.manualOwnerStatusEnabled!==true||x.passkeyVerifiedCredentialId!==old.passkeyVerifiedCredentialId||x.passkeyVerificationVersion!==old.passkeyVerificationVersion||document.hidden)throw Error('connection-check-denied');};
  try{manualStatus('Checking authenticated test connection…');await manualClient.verifyConnection({owner:old.address,credentialId:old.passkeyVerifiedCredentialId,verificationVersion:old.passkeyVerificationVersion},{signal:controller.signal,guard});assertCurrent();manualStatus('Verified test connection. No transaction created.');}
  finally{clearTimeout(timer);controller.abort();}
  return;
 }
 if(p.owner!==identity.address)throw Error('no-pending');
 if(!p.txHash){
  const x=await manualClient.pendingStatus({owner:identity.address,credentialId:identity.passkeyVerifiedCredentialId,verificationVersion:identity.passkeyVerificationVersion},p.nonce);assertCurrent();
  if(x?.nonce!==p.nonce)throw Error('invalid-pending');
  if(x.status==='cancelled-unreserved'&&[x.txHash,x.action,x.walletId,x.expiresAtSlot].every(v=>v===null)){manualClear(p);manualCanCancel=null;manualStatus('Unreserved quote cancelled. No transaction occurred.');return;}
  if(x.status==='unknown'&&[x.txHash,x.action,x.walletId,x.expiresAtSlot].every(v=>v===null)){manualMatch(p);manualCanCancel=p.nonce;manualStatus('No reservation found for this quote yet. You may explicitly cancel it to block any late reservation before starting another action.');return;}
  if(!['pending','confirmed','confirmed-invalid','expired-unconfirmed'].includes(x.status)||!/^[a-f0-9]{64}$/.test(x.txHash)||!/^[a-f0-9]{64}$/.test(x.walletId)||!['open','topup','close'].includes(x.action)||x.action!==p.intent?.action||!Number.isSafeInteger(x.expiresAtSlot))throw Error('invalid-pending');
  manualCanCancel=null;const next={version:1,owner:p.owner,nonce:p.nonce,txHash:x.txHash,walletId:x.walletId,action:x.action,expiresAtSlot:x.expiresAtSlot};manualWrite(next,p);p=next;
 }
 const r=await manualClient.status({owner:identity.address,credentialId:identity.passkeyVerifiedCredentialId,verificationVersion:identity.passkeyVerificationVersion},p.txHash);assertCurrent();
 if(r?.txHash!==p.txHash||!['pending','confirmed','confirmed-invalid','expired-unconfirmed'].includes(r.status))throw Error('invalid-status');
 manualMatch(p);
 if(r.status==='pending'){
  if(r.phase!==undefined&&(!['reserved','consented','attempted'].includes(r.phase)||r.expiresAtSlot!==p.expiresAtSlot))throw Error('invalid-status');
  const phases={reserved:'Unsigned quote reserved; no submission recorded. Wait for verified expiry before another action.',consented:'Consent recorded; no submission attempt recorded. Wait for verified expiry before another action.',attempted:'Submission attempt recorded; its chain outcome is still unknown.'};
  manualStatus((phases[r.phase]??'Chain outcome not verified. Do not repeat.')+' '+safePendingDetails(p));return;
 }
 if(r.status==='confirmed'&&p.action==='open'){localStorage.setItem(manualVaultKey(),p.walletId);localStorage.setItem(manualReceiptKey(),JSON.stringify({version:1,network:'preprod',scheme:'dyad-pay-wallet-v3',...reviewedPreviewPayWalletPin,walletId:p.walletId,openTxHash:p.txHash}));}
 if(r.status==='confirmed'&&p.action==='close')localStorage.removeItem(manualVaultKey());
 manualClear(p);manualCanCancel=null;manualStatus('Verified chain outcome: '+r.status);if(r.status==='confirmed'&&p.action==='open')$('manual-owner-wallet').value=p.walletId;
});
$('manual-owner-cancel').onclick=()=>manualRun('cancel',async guard=>{
 const p=manualRead();if(!p||p.txHash||p.owner!==identity.address||p.nonce!==manualCanCancel||identity.manualOwnerStatusEnabled!==true)throw Error('cancel-denied');
 const r=await handle.cancelManualUnreserved(p.nonce);guard();
 if(r?.status!=='cancelled-unreserved'||r.nonce!==p.nonce)throw Error('cancel-denied');
 manualClear(p);manualCanCancel=null;manualStatus('Unreserved quote cancelled. No transaction occurred.');
});
$('manual-owner-backup-create').onclick=()=>run(async()=>{
 if(!manualMode||handoffFlow||!handle||!authViaPasskey||!identity?.bound||!window.confirm('Prepare two private recovery files locally? Keep them separate; both together grant full control of your wallet.'))return;
 const old=identity,id=selectedCredential();
 // Fresh recovery proof rotates the server verificationVersion. Close the
 // previous signer (and its polling timer) BEFORE requesting that proof.
 // Re-open only from this same fresh, verified credential; never extend the
 // old signer's authority or keep a portable key alive on a hidden page.
 lock();
 const v=version,signal=beginPasskeyOperation(),current=passkeyGuard(v,old);
 let supplied,entropy,verified;
 const fresh=async expectedVersion=>{
  const x=await current();
  if(!x.bound||x.address!==old.address||x.passkeyRecoveryManagementEnabled!==true||x.passkeyRecoveryReady!==true||x.passkeySessionVerified!==true||x.passkeyVerifiedCredentialId!==id||typeof x.passkeyVerificationVersion!=='string'||!x.passkeyVerificationVersion||x.passkeyVerificationVersion===old.passkeyVerificationVersion||expectedVersion!==undefined&&x.passkeyVerificationVersion!==expectedVersion||!(x.manualOwnerEnabled===true||x.manualOwnerStatusEnabled===true))throw Error('native-wallet-changed');
  return x;
 };
 try{
  supplied=await passkeyClient.unlock({id,identity:old,current,signal});
  const afterProof=await fresh(),proofVersion=afterProof.passkeyVerificationVersion;
  entropy=await openPasskeyEntropy({...supplied,subject:old.subject,expectedAddress:old.address});
  const pair=await sealPortableOwnerRecovery({entropy,expectedAddress:old.address,confirmed:true});await fresh(proofVersion);
  verified=await restorePortableOwnerHandle({...pair,expectedAddress:old.address});if(verified.address!==old.address)throw Error('recovery-check');
  await fresh(proofVersion);pendingUnlock={...supplied,passkey:true};
  const unlocked=await controller.provider.enable();
  const after=await fresh(proofVersion);identity=after;handle=unlocked;
  await readPasskeys(after);await fresh(proofVersion);
  showReady(after,true);
  clearManualBackup();manualBackup=pair;show('manual-owner-backup-download',true);show('manual-owner-key-download',true);manualBackupTimer=setTimeout(clearManualBackup,60000);manualStatus('Verified recovery pair ready locally. Save both files separately within 60 seconds.');
 }catch(e){controller.lock();throw e;}finally{pendingUnlock=null;supplied?.prf.fill(0);entropy?.fill(0);verified?.close();}
});
$('manual-owner-backup-download').onclick=()=>{if(manualBackup&&manualMode&&!document.hidden)downloadManualFile(manualBackup.encryptedBackup,'dyad-owner-encrypted-backup.json');};
$('manual-owner-key-download').onclick=()=>{if(manualBackup&&manualMode&&!document.hidden)downloadManualFile(manualBackup.separateRecoveryKey,'dyad-owner-separate-recovery-key.json');};
$('manual-owner-receipt-download').onclick=()=>{if(manualMode&&identity?.bound){const raw=localStorage.getItem(manualReceiptKey());if(raw)downloadManualFile(JSON.parse(raw),'dyad-public-vault-recovery-receipt.json');}};
$('retry-login').onclick=()=>run(start);
$('google').onclick=()=>run(startGoogle);
$('return-dyad').onclick=()=>{returnDyad();};
$('save').onclick=()=>run(async()=>{
 const old=identity,v=version;
 if(!old)throw Error('identity');
 const current=await ensureCurrent(v,old);
 // Use explicit restoration for an existing binding. An unbound identity
 // changed by another tab refuses this new-wallet attempt.
 if(current.bound!==old.bound||current.address!==old.address)throw Error('account-binding-changed');
 const phrase=old.bound?$('restore-phrase').value.trim():$('phrase').value;
 const verified=old.bound?$('restore-phrase').value.trim():$('confirm').value.trim();
 const password=$('pass').value;
 if(password!==$('pass2').value)throw Error('password-mismatch');
 const address=await recoveryAddress(phrase);
 if(v!==version)throw Error('identity-changed');
 envelope=await sealRecovery({subject:old.subject,phrase,confirmedPhrase:verified,password,expectedAddress:old.bound?old.address:null});
 const provisional=await unlockRecovery({envelope,subject:old.subject,password,expectedAddress:address});
 try{
  const before=await ensureCurrent(v,old);
  if(before.bound&&before.address!==address)throw Error('wrong-account-wallet');
  const challenge=await api('binding/challenge',{address});
  await ensureCurrent(v,old);
  const proof=signProof(provisional,address,challenge.payload);
  const binding=await api('binding/verify',{address,nonce:challenge.nonce,proof});
  if(binding.address!==address)throw Error('binding-failed');
  const after=await ensureCurrent(v,old);
  if(!after.bound||after.address!==address)throw Error('binding-failed');
  saveBackup(old.subject,envelope);identity=after;clearSecrets();
  // No private key remains in memory after enrollment, re-unlock explicitly.
  render('unlock');status('Recovery verified and wallet bound. Unlock to use it.');
 }finally{provisional.close();}
});
$('unlock-button').onclick=()=>run(async()=>{
 const old=identity,v=version;if(!old?.bound)throw Error('unbound');
 const password=$('unlock-pass').value;$('unlock-pass').value='';
 pendingUnlock={envelope,password};
 const unlocked=await controller.provider.enable();
 try{const current=await ensureCurrent(v,old);if(!current.bound||current.address!==old.address)throw Error('binding');handle=unlocked;identity=current;saveBackup(old.subject,envelope);}
 catch(e){controller.lock();throw e;}finally{pendingUnlock=null;}
 showReady(old,false);
});
$('backup-file').onchange=()=>run(async()=>{const file=$('backup-file').files?.[0];if(!file||file.size>4096||!identity?.bound)throw Error('invalid-backup');const candidate=JSON.parse(await file.text());if(candidate.subject!==identity.subject||candidate.address!==identity.address)throw Error('wrong-account-wallet');envelope=candidate;$('backup-file').value='';status('Encrypted backup loaded. Enter its independent passphrase to verify it.');});
$('recover-button').onclick=()=>{lock();render('restore','protect');status('You must restore the exact bound wallet.');};
$('lock').onclick=()=>{lock();if(identity?.passkeysEnabled===true)showPasskeyLanding();else render('unlock');status('Wallet locked. Return to Dyad and reconnect to use it.');};
$('logout').onclick=()=>run(async()=>{clearHandoff();lock();await api('logout',{});identity=envelope=passkeyClient=null;passkeys=[];await start();});
$('export').onclick=()=>run(async()=>{
 if(!handle||!identity?.bound||!envelope)throw Error('locked');
 await ensureCurrent(version,identity);
 const url=URL.createObjectURL(new Blob([JSON.stringify(envelope)],{type:'application/json'}));
 try{const a=document.createElement('a');a.href=url;a.download='dyad-wallet-encrypted-backup.json';a.click();}finally{setTimeout(()=>URL.revokeObjectURL(url),1000);}
});

async function startPasskey(mode){
 if(!identity?.passkeysEnabled||!passkeyClient)throw Error('passkey-paused');
 const old=identity,v=version;
 if(mode==='new'&&old.bound||mode!=='new'&&!old.bound||mode==='additional'&&!passkeys.length)throw Error('identity-changed');
 const oldId=mode==='additional'?selectedCredential():null;
 const signal=beginPasskeyOperation(),current=passkeyGuard(v,old);
 const flow=await passkeyClient.startRegistration({identity:old,current,signal});
 await current();
 registration={mode,flow,old,oldId,version:v,prepared:null};$('confirm-passkey').textContent='Confirm passkey';
 show('legacy-confirm',mode==='legacy');show('legacy-pass-label',!!envelope&&envelope.address===old.address);
 $('passkey-confirm-note').textContent=mode==='additional'?'Confirm the new backup passkey first. You will then verify the existing passkey in a separate action.':mode==='legacy'?'Enter the original backup first, then confirm this new passkey.':'Confirm the passkey to create and protect your wallet.';
 render('passkey-confirm');status('Complete one more device verification to finish.');
}
$('create-passkey').onclick=()=>run(()=>startPasskey('new'));
$('migrate-passkey').onclick=()=>run(()=>startPasskey('legacy'));
$('recover-passkey').onclick=()=>run(()=>startPasskey('legacy'));
$('backup-passkey').onclick=()=>run(()=>startPasskey('additional'));
$('add-passkey').onclick=()=>run(async()=>{lock();await startPasskey('additional');});
$('cancel-passkey').onclick=()=>run(start);
$('legacy-file').onchange=()=>run(async()=>{const file=$('legacy-file').files?.[0];if(!file||file.size>4096||!identity?.bound)throw Error('invalid-backup');const x=JSON.parse(await file.text());if(x.subject!==identity.subject||x.address!==identity.address)throw Error('wrong-account-wallet');envelope=x;$('legacy-file').value='';show('legacy-pass-label',true);status('Existing encrypted backup loaded. Enter its passphrase once.');});
$('confirm-passkey').onclick=()=>run(async()=>{
 const reg=registration;if(!reg||reg.version!==version)throw Error('registration-expired');
 const {old,flow,mode,oldId}=reg;
 let words='',password='',legacyBackup=null;
 if(mode==='legacy'){
  words=$('legacy-phrase').value.trim();password=$('legacy-pass').value;legacyBackup=envelope;
  // Keep the provisional enrollment available while asking for a missing
  // backup: no additional device prompt or server call is needed yet.
  if(!words&&(!legacyBackup||!password)){status(passkeyError(Error('existing-wallet-backup-required')));return;}
  // Capture once in this bounded local operation, never in storage. Clear
  // DOM immediately. Native OS dialogs can temporarily hide the page.
  clearSecrets();
 }
 const signal=beginPasskeyOperation(),current=passkeyGuard(reg.version,old);
 try{
  if(mode==='additional'&&!reg.prepared){
   const prepared=await passkeyClient.prepareRegistration({flow,identity:old,current,signal});
   try{await current();if(registration!==reg)throw Error('registration-expired');reg.prepared=prepared;}
   catch(e){prepared.dispose();throw e;}
   $('passkey-confirm-note').textContent='Now use the original passkey to verify the existing wallet. No wallet key has been restored yet.';
   $('confirm-passkey').textContent='Verify existing passkey';status('New backup passkey verified. Continue with the original passkey.');
   return;
  }
  async function entropyProvider(){
   if(mode==='new')return generateRecoveryEntropy();
   if(mode==='additional')return passkeyClient.unlockEntropy({id:oldId,identity:old,current,signal});
   try{
    if(words)return recoveryEntropy(words);
    return await openLegacyRecoveryEntropy({envelope:legacyBackup,subject:old.subject,password,expectedAddress:old.address});
   }catch{throw Error('legacy-wallet-proof-failed');}
  }
  const result=await passkeyClient.finishRegistration({flow,identity:old,current,entropyProvider,signal,prepared:reg.prepared});
  await current();disposeRegistration();clearSecrets();
  // Force fresh server read and actual passkey restore for later access;
  // no address is changed and the old encrypted backup is never overwritten.
  await start();
  status(mode==='additional'?'Backup passkey added. Verify recovery on another device before funding.':handoffFlow?'Wallet created. Complete the passkey recovery verification once to connect to Dyad. No funds are needed.':'Passkey wallet created or upgraded. Unlock with your passkey; verify recovery on another device before funding.');
 }finally{words='';password='';legacyBackup=null;}
});
async function unlockPasskeyForUi(){
 const old=identity,v=version,id=selectedCredential(),signal=beginPasskeyOperation(),current=passkeyGuard(v,old);
 let supplied;
 try{
  supplied=await passkeyClient.unlock({id,identity:old,current,signal});
  await current();pendingUnlock={...supplied,passkey:true};providerReadyIdentity=null;
  const unlocked=await controller.provider.enable();
  const after=await current(),ready=providerReadyIdentity;providerReadyIdentity=null;
  if(!after.bound||after.address!==old.address||!ready||ready.subject!==after.subject||ready.sessionId!==after.sessionId||ready.address!==after.address||ready.passkeyVerificationVersion!==after.passkeyVerificationVersion)throw Error('wrong-account-wallet');
  // One actual full capability read belongs to this exact freshly verified
  // handle; subsequent identity-only checks cannot erase that capability.
  // A typed operation still obtains fresh capability before any action.
  identity={...ready,...after};handle=unlocked;if(after.passkeyRecoveryManagementEnabled===true){await readPasskeys(after);await current();}showReady(old,true);if(handoffFlow&&!await completeHandoff())throw Error('native-handoff-denied');
 }catch(e){controller.lock();throw e;}finally{pendingUnlock=null;providerReadyIdentity=null;supplied?.prf.fill(0);}
}
$('unlock-passkey').onclick=()=>run(unlockPasskeyForUi);
$('show-recovery').onclick=()=>run(async()=>{
 const old=identity,v=version,id=selectedCredential(),signal=beginPasskeyOperation(),current=passkeyGuard(v,old);
 if(!handle||!authViaPasskey)throw Error('locked');
 let entropy;
 try{entropy=await passkeyClient.unlockEntropy({id,identity:old,current,signal});await current();hideRecovery();$('recovery-display').value=recoveryPhrase(entropy);show('advanced-export',true);recoveryTimer=setTimeout(hideRecovery,60000);status('Recovery words are private. They will be hidden automatically.');}
 finally{entropy?.fill(0);}
});
$('hide-recovery').onclick=hideRecovery;
$('verify-backup').onclick=()=>{lock();showPasskeyLanding();status('Choose another passkey and unlock it. Test on a different device/provider when possible.');};
function fillRevocationSelects(){
 const target=$('revoke-target'),authorizer=$('revoke-authorizer');
 for(const x of [target,authorizer]){x.replaceChildren();const blank=document.createElement('option');blank.value='';blank.textContent='Choose passkey';x.append(blank);}
 passkeys.forEach((c,i)=>{for(const select of [target,authorizer]){if(select===authorizer&&!c.recoveryVerified)continue;const option=document.createElement('option');option.value=c.id;option.textContent=credentialLabel(c,i);select.append(option);}});
}
$('manage-passkeys').onclick=()=>run(async()=>{
 if(!handle||!authViaPasskey||identity?.passkeyRecoveryManagementEnabled!==true)throw Error('locked');
 const old=identity,v=version;await readPasskeys(old);await ensureCurrent(v,old);
 if(passkeys.length<2||!passkeys.some(c=>c.recoveryVerified))throw Error('recovery-route-required');
 // Do not leave an application signer handle open while revoking credentials.
 lock();fillRevocationSelects();render('passkey-revoke');status('Choose a passkey to revoke and a verified passkey that you will retain.');
});
$('cancel-revoke').onclick=()=>run(start);
$('confirm-revoke').onclick=()=>run(async()=>{
 const old=identity,v=version,targetId=$('revoke-target').value,authorizerId=$('revoke-authorizer').value,stateVersion=passkeyDirectory?.stateVersion;
 if(old?.passkeyRecoveryManagementEnabled!==true||!targetId||targetId===authorizerId||!passkeys.some(c=>c.id===targetId)||!passkeys.some(c=>c.id===authorizerId&&c.recoveryVerified)||!isHex(stateVersion,64))throw Error('recovery-route-required');
 const signal=beginPasskeyOperation(),current=passkeyGuard(v,old);
 await passkeyClient.revoke({identity:old,current,targetId,authorizerId,stateVersion,signal});
 lock();identity=null;handle=null;passkeys=[];passkeyDirectory=null;passkeyClient=null;
 await start();status('Passkey revoked. All wallet sessions were closed. Sign in with Google and verify a retained passkey.');
});

addEventListener('storage',e=>{
 if(!manualMode||handoffFlow||!identity||e.storageArea!==localStorage||e.key!==null&&e.key!==manualPendingKey())return;
 manualCanCancel=null;manualStatus('The pending record changed in another tab. Check pending status before proceeding.');manualRender();
});
addEventListener('pagehide',lock);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){stopManualEstimate();clearManualBackup();reviewCancel?.();const action=nativeVisibilityAction({manualMode,manualBusy,devicePromptOpen,hasHandle:!!handle,passkeyActive:!!passkeyAbort&&!passkeyAbort.signal.aborted});if(action==='lock'){lock();return;}clearSecrets();$('backup-file').value='';}
 else if(!handle&&!busy)void start().then(()=>{if(deferredStatus){status(deferredStatus);deferredStatus=null;}});
});
void start();
