// Exact dedicated signer origin, strict static scope pin, no runtime activation by
// environment alone. Nothing here authorizes the legacy CIP30 or public origin.
import {createHmac,createHash,createPrivateKey,createPublicKey} from 'node:crypto';
import {nativePin,signerStageAllowed} from './pins.mjs';
import {createNativeOwnerTerminal,validNativeInputScope} from '../../../core/scripts/native-owner-terminal.mjs';
import {productParent,productSigner,productIdentityKeys} from '../../../extras/v2.pay-product-transport.mjs';
import {nativePayProductVersion,productHash,productOwner,productExact,payProductStatusQuery} from '../../../extras/v2.pay-receipt-wire.mjs';
import {createV3PayProductServer} from './v3-pay-product-server.mjs';
import {nativeReceiptPreprodProvider} from './native-receipt-preprod-submit.mjs';
import {productTransport} from './v3-pay-product-transport.mjs';
import {productJournal} from './v3-pay-product-journal.mjs';
import {nativePreprodChain} from './chain.mjs';
import {nativePolicy} from './policy.mjs';
import {productCanonical,productDigest} from './v3-pay-product-receipt.mjs';
import {productReleaseOperatorPin,createProductReleaseReader} from '../../../extras/v2.pay-product-release.mjs';
import {createProductReleaseRead} from './v3-pay-product-release-read.mjs';
import {createSignerProductReleaseFloor} from './v3-pay-product-release-floor.mjs';
import {createManualOwnerCurrent} from './manual-owner-current.mjs';
const need=x=>{if(!x)throw Error('native-pay-product-paused');};
const writes=new Set(['quote','challenge','reserve','prepare','attempt','dispatch','current']);
const readOnly=new Set(['status','pending','currentRead']);
const sha=x=>createHash('sha256').update(x).digest('hex');
function config(env,entry,clock,identityOnly=false){
 const pin=entry?.manifest;
 if(!pin||!entry?.digest||pin.status!==true||pin.expiresAt<=clock()||!signerStageAllowed(env)||pin.parentOrigin!==productParent||pin.signerOrigin!==productSigner||pin.signerProjectId!==nativePin.project||!productHash(pin.release)||!productHash(pin.signerOwnerScopeCommitment)||!productHash(pin.signerPublicKey))return null;
 const key=env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET,seed=env.DYAD_NATIVE_PAY_PRODUCT_SIGNER_SEED,digest=env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST,salt=env.DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT;
 if(![key,seed,digest,salt].every(productHash)||new Set([key,seed,digest,salt]).size!==4||env.DYAD_NATIVE_MANUAL_OWNER_ENABLED!=='0'||!identityOnly&&env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED!=='1')return null;
 if([env.DYAD_NATIVE_TERMS_SHARED_SECRET,env.DYAD_NATIVE_MANUAL_OWNER_TRANSPORT_SECRET,env.DYAD_NATIVE_MANUAL_OWNER_ISSUER_SEED,env.DYAD_NATIVE_READ_HANDOFF_SIGNER_SEED,env.DYAD_NATIVE_PUBLIC_READ_HANDOFF_SIGNER_SEED].some(x=>x===key||x===seed||x===salt))return null;
 if(sha(JSON.stringify(['dyad-native-pay-product-signer-owner-v1',productSigner,productParent,nativePin.project,pin.release,digest,salt]))!==pin.signerOwnerScopeCommitment)return null;
 const issuerPrivateKey=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),Buffer.from(seed,'hex')]),format:'der',type:'pkcs8'});
 if(createPublicKey(issuerPrivateKey).export({type:'spki',format:'der'}).subarray(-32).toString('hex')!==pin.signerPublicKey)return null;
 const on=!identityOnly&&pin.writes===true&&env.DYAD_NATIVE_PAY_PRODUCT_ENABLED==='1';
 // Unsigned flags may only narrow an operator-signed release.
 const mode=on?pin.mode:'off';if(!['active','recovery','off'].includes(mode))return null;
 return {key,issuerPrivateKey,release:pin.release,mode,ownerDigest:digest,entry,capability:{version:nativePayProductVersion,release:pin.release,mode:on?mode:'recovery'}};
}
export function nativePayProductRuntime({env=process.env,operatorPublicKey=productReleaseOperatorPin,pool,clock=Date.now,fetcher=fetch,readTransport}={}){
 if(!productHash(operatorPublicKey)||!signerStageAllowed(env)||!pool)return null;
 const reads=readTransport??createProductReleaseRead({key:env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET,termsSecret:env.DYAD_NATIVE_TERMS_SHARED_SECRET,clock});
 const admitFloor=createSignerProductReleaseFloor({pool,clock});
 const makeReader=()=>reads&&admitFloor?createProductReleaseReader({role:'signer',env,origin:productSigner,readEnvelope:reads.readEnvelope,admitFloor,operatorPublicKey,clock}):null;
 if(!makeReader())return null;
 const current=async()=>env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED==='1'?config(env,await makeReader().read(),clock):null;
 const merchantTerms=async()=>{const c=await current();need(c?.mode!=='off'&&c);const data=await reads.terms();need(!!config(env,c.entry,clock));return data;};
 const provider=nativeReceiptPreprodProvider({fetcher,now:clock});
 const verifier=createNativeOwnerTerminal({fetcher,now:clock}),chain=nativePreprodChain(fetcher,clock);
 const policy=nativePolicy({now:clock,fetcher:async(url,options)=>{
  if(url==='/api/native-wallet/stp-terms')return Response.json(await merchantTerms());
  const u=new URL(url);need(u.origin==='https://preprod.koios.rest'&&u.pathname.startsWith('/api/v1/'));return fetcher(url,options);
 }});
 return Object.freeze({
  async capability(address,state){
   if(!state?.passkeySessionVerified||!productOwner(address)||sha(address)!==env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST)return {};
   const c=await current();return c&&productOwner(address)&&sha(address)===c.ownerDigest&&state?.passkeySessionVerified?{nativePayProduct:c.capability,nativePayProductStatusEnabled:true,nativePayProductWriteEnabled:c.mode!=='off'&&state.recoveryReady===true}:{};
  },
  async merchantTerms(address,state){
   const c=await current();need(c&&c.mode!=='off'&&productOwner(address)&&sha(address)===c.ownerDigest&&state?.recoveryReady&&state?.passkeySessionVerified);
   const result=await reads.terms();need(!!config(env,c.entry,clock));return result;
  },
  async request(action,x,{session,address,signal}){
   need(productOwner(address)&&sha(address)===env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST);
   const c=await current(),reading=readOnly.has(action);need(c&&(reading||c.mode!=='off'&&writes.has(action)));
   const id=x.scope??x;need(id.owner===address&&typeof id.credentialId==='string'&&typeof id.verificationVersion==='string');
   const actor={owner:address,credentialId:id.credentialId,verificationVersion:id.verificationVersion};
   const journal=productJournal({pool,session,address,...actor,now:clock});
   // The exact signed pointer is checked for expiry/config synchronously here
   // while Postgres enforces live session/passkey/recovery state under lock.
   const gate=async(owner,phase)=>{const local=config(env,c.entry,clock);return !!local&&productOwner(owner)&&sha(owner)===local.ownerDigest&&(phase==='status'||local.mode!=='off');};
   const readCurrent=createManualOwnerCurrent({pool,gate,statusOnly:true,clock}),writeCurrent=createManualOwnerCurrent({pool,gate,clock});
   const auth=async(a,read=reading)=>{
    need(config(env,c.entry,clock));need(a.owner===address&&a.credentialId===id.credentialId&&a.verificationVersion===id.verificationVersion);
    need(!!await (read?readCurrent:writeCurrent)(session,actor));signal?.throwIfAborted();
    const cfg=config(env,c.entry,clock);need(cfg&&(read||cfg.mode===c.mode&&cfg.mode!=='off'));
    const sessionBinding=createHmac('sha256',Buffer.from(cfg.key,'hex')).update(productCanonical([nativePayProductVersion,session.sessionId,address,id.credentialId,id.verificationVersion,cfg.release])).digest('hex');
    return {...actor,sessionId:session.sessionId,network:'preprod',sessionBinding,stageProductOnly:true,passkeyVerified:true,recoveryReady:!read,capability:cfg.capability};
   };
   if(action==='pending'){need(productExact(x,['owner','credentialId','verificationVersion']));await auth(x,true);return journal.pending();}
   if(action==='currentRead'){need(productExact(x,['owner','credentialId','verificationVersion']));const s=await auth(x,true);return {sessionId:s.sessionId,sessionBinding:s.sessionBinding};}
   const identity=s=>({...actor,sessionBinding:s.sessionBinding,release:s.capability.release});
   const requestIdentity={...actor,sessionBinding:createHmac('sha256',Buffer.from(c.key,'hex')).update(productCanonical([nativePayProductVersion,session.sessionId,address,id.credentialId,id.verificationVersion,c.release])).digest('hex'),release:c.release};
   const send=productTransport({...c,assertCurrent:async(phase,p)=>{const live=await auth(actor,phase==='status');return productIdentityKeys.every(k=>identity(live)[k]===p[k]);}},{clock});
   // Token acquisition precedes a fresh manifest+locked-session assertion
   // inside productTransport; do not duplicate that network round-trip here.
   const sendPrivate=(phase,payload,opt)=>send(phase,{...payload,...requestIdentity},opt);
   const server=createV3PayProductServer({
    clock,session:a=>auth(a,false),recoverySession:a=>auth(a,true),
    tickets:{verify:(ticket,opt)=>sendPrivate('ticket',{ticket},opt)},
    ledger:{
     verify:async({scope,envelope},opt)=>{
      const [head,snapshot]=await Promise.all([provider.verifiedHead(opt),chain.snapshot(address)]);
      const {quote:q}=envelope,found=await policy.transaction({cbor:q.unsignedCbor,hash:q.txHash,address,snapshot,intentEnvelope:envelope});
      need(found?.hash===scope.txHash&&found.stakeApproved===false);
      return {exact:true,network:'preprod',txHash:scope.txHash,catalogTermsDigest:scope.catalogTermsDigest,display:found.display,validFromSlot:q.validFromSlot,expiresAtSlot:q.expiresAtSlot,slot:Math.max(head.slot,Math.floor(clock()/1000)-1655683200)};
     },
     terminal:async({owner,query,receipt,proof})=>{
      need(owner===address&&payProductStatusQuery(query)&&proof?.txHash===query.txHash);
      const local=await journal.original(query.txHash),refs=proof.refs??proof;
      if(local){
       const {envelopeDigest,ticketDigest,...sealedScope}=local.scope;
       const digestMatches=proof.scopeDigest===local.scopeDigest||receipt.status==='absent-never-reserved'&&['reserving','terminal'].includes(local.phase)&&proof.scopeDigest===await productDigest(productCanonical(sealedScope));
       need(local.scope.owner===owner&&local.scope.action===query.action&&local.scope.expiresAtSlot===query.expiresAtSlot&&digestMatches);if(local.phase==='terminal'&&local.terminal.status===receipt.status)return local.terminal;}
      else need(receipt.status==='absent-never-reserved');
      need(validNativeInputScope(refs)&&refs.expiresAtSlot===query.expiresAtSlot);
      const actual=await verifier({...refs,txHash:query.txHash});need(actual?.verified&&actual.txHash===query.txHash&&(actual.state===receipt.status||receipt.status==='absent-never-reserved'&&actual.state==='expired-unconfirmed'));
      const scopeDigest=local?.scopeDigest??proof.scopeDigest;need(productHash(scopeDigest));
      return {owner,status:receipt.status,txHash:actual.txHash,scopeDigest,digest:await productDigest(productCanonical({state:receipt.status,hash:actual.txHash,block:actual.block,scopeDigest}))};
     }
    },
    journal,provider,parent:{
     quote:(p,opt)=>sendPrivate('quote',p,opt),challenge:(p,opt)=>sendPrivate('challenge',p,opt),reserve:(p,opt)=>sendPrivate('reserve',p,opt),attempt:(p,opt)=>sendPrivate('attempt',p,opt),attemptCheck:(p,opt)=>sendPrivate('attempt-check',p,opt),status:(p,opt)=>sendPrivate('status',p,opt)
    }
   });
   need(server&&typeof server[action]==='function');return server[action](x,{signal});
  }
 });
}

// STP uses a distinct operator-signed scope, while reusing the exact existing
// deployment-pair credentials, owner-gate and same durable signing journal.
import {createStpReleaseReader,stpOperatorPin} from '../../../extras/v2.stp-product-release.mjs';
import {stpVersion,stpAddress,stpHash,stpExact,stpStatusQuery,stpSelection,stpIntent,stpModeAllows,stpProductValiditySlots} from '../../../extras/v2.stp-product-wire.mjs';
import {createSignerStpReleaseFloor} from './stp-product-release-floor.mjs';
import {createStpProductServer} from './stp-product-server.mjs';
import {createStpProductVerifier} from './stp-product-policy.mjs';
import {createNativeStpReads} from './stp-reads.mjs';
import {createWalletPreparationLedger} from '../../../core/scripts/wallet-preparation-ledger.mjs';
import {stpParentTerms} from '../../../core/scripts/native-stp-product-proof.mjs';
import {stakeMarkerAmount} from '../../../core/scripts/evergreen-policy.mjs';
const stpReads=new Set(['status','pending','currentRead']);
export function nativeStpProductRuntime({env=process.env,operatorPublicKey=productReleaseOperatorPin,stpPublicKey=stpOperatorPin,pool,clock=Date.now,fetcher=fetch,readTransport}={}){
 if(!productHash(operatorPublicKey)||!stpHash(stpPublicKey)||!signerStageAllowed(env)||!pool)return null;
 const transport=readTransport??createProductReleaseRead({key:env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET,termsSecret:env.DYAD_NATIVE_TERMS_SHARED_SECRET,clock});
 const stpFloor=createSignerStpReleaseFloor({pool});
 if(!transport||!stpFloor)return null;
 const makeReader=()=>{
  const pairs=createProductReleaseReader({role:'signer',env,origin:productSigner,readEnvelope:()=>transport.readEnvelope(),admitFloor:async()=>true,operatorPublicKey,clock});
  return pairs?createStpReleaseReader({role:'signer',env,origin:productSigner,readVerifiedPair:pairs.read,readEnvelope:()=>transport.readEnvelope(true),admitFloor:stpFloor,operatorPublicKey:stpPublicKey,clock}):null;
 };
 if(!makeReader())return null;
 const current=async()=>{
  if(env.DYAD_NATIVE_STP_PRODUCT_STATUS_ENABLED!=='1')return null;
  const r=await makeReader().read(),p=r?.pair,b=config(env,p,clock,true);
  if(!b||env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED!=='1'&&(env.DYAD_NATIVE_PAY_PRODUCT_ENABLED!=='0'||p.manifest.writes||p.manifest.mode!=='off'))return null;
  if(!r||r.pairDigest!==p.digest||!r.manifest.status)return null;
  const on=env.DYAD_NATIVE_STP_PRODUCT_ENABLED==='1'&&r.manifest.mode!=='off',mode=on?r.manifest.mode:'off';
  return {...b,pair:p,stpEntry:r,release:r.manifest.release,mode,capability:{version:stpVersion,release:r.manifest.release,mode}};
 };
 const provider=nativeReceiptPreprodProvider({fetcher,now:clock}),chain=nativePreprodChain(fetcher,clock),ledger=createWalletPreparationLedger(fetcher,clock),terminal=createNativeOwnerTerminal({fetcher,now:clock});
 let genesisMemo=null,protocolMemo=null;
 const readGenesis=(url,opts)=>{
  if(!genesisMemo)genesisMemo=fetcher(url,opts).then(r=>{if(!r.ok)throw Error('native-stp-genesis');return r.text().then(body=>({status:r.status,statusText:r.statusText,headers:[['content-type',r.headers.get('content-type')??'application/json']],body}));}).catch(e=>{genesisMemo=null;throw e;});
  return genesisMemo.then(g=>new Response(g.body,{status:g.status,statusText:g.statusText,headers:g.headers}));
 };
 const readProtocol=async h=>{
  const t=clock();
  if(protocolMemo&&protocolMemo.epoch===h.epoch&&t-protocolMemo.at<60000)return protocolMemo.value;
  const value=await ledger.protocol(h);
  protocolMemo={epoch:h.epoch,at:clock(),value};
  return value;
 };
 const cachedLedger={tip:()=>ledger.tip(),proof:(...a)=>ledger.proof(...a),protocol:readProtocol};
 return Object.freeze({
  async capability(address,state){
   if(!state?.passkeySessionVerified||!stpAddress(address)||sha(address)!==env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST)return {};
   const c=await current();return c&&sha(address)===c.ownerDigest?{nativeStpProduct:c.capability,nativeStpProductStatusEnabled:true,nativeStpProductWriteEnabled:c.mode!=='off'&&state.recoveryReady===true,nativeStpServerTime:clock()}:{};
  },
  async merchantTerms(address,state){
   const c=await current();need(c&&c.mode!=='off'&&stpAddress(address)&&sha(address)===c.ownerDigest&&state?.recoveryReady&&state?.passkeySessionVerified);
   const t=await transport.terms();need(!!config(env,c.pair,clock,true)&&c.stpEntry.manifest.expiresAt>clock());return t;
  },
  async tryMerchantTerms(address,state){
   if(!state?.recoveryReady||!state?.passkeySessionVerified||!stpAddress(address)||sha(address)!==env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST)return null;
   const c=await current();if(!c||c.mode==='off'||sha(address)!==c.ownerDigest)return null;
   const t=await transport.terms();need(!!config(env,c.pair,clock,true)&&c.stpEntry.manifest.expiresAt>clock());return t;
  },
  async request(action,x,{session,address,signal}){
   need(stpAddress(address)&&sha(address)===env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST);
   const c=await current(),reading=stpReads.has(action);need(c&&(reading||c.mode!=='off'&&(writes.has(action)||action==='resolve')));
   const id=x.scope??x;need(id.owner===address&&typeof id.credentialId==='string'&&typeof id.verificationVersion==='string');
   const actor={owner:address,credentialId:id.credentialId,verificationVersion:id.verificationVersion};
   const journal=productJournal({pool,session,address,...actor,now:clock,kind:'stake-to-perk'});
   const gate=async(owner,phase)=>!!config(env,c.pair,clock,true)&&c.stpEntry.manifest.expiresAt>clock()&&stpAddress(owner)&&sha(owner)===c.ownerDigest&&(phase==='status'||c.mode!=='off');
   const readCurrent=createManualOwnerCurrent({pool,gate,statusOnly:true,clock}),writeCurrent=createManualOwnerCurrent({pool,gate,clock});
   const bind=cfg=>createHmac('sha256',Buffer.from(cfg.key,'hex')).update(productCanonical([stpVersion,session.sessionId,address,id.credentialId,id.verificationVersion,cfg.release])).digest('hex');
   const auth=async(a,read=reading)=>{
    need(a.owner===address&&a.credentialId===id.credentialId&&a.verificationVersion===id.verificationVersion&&await (read?readCurrent:writeCurrent)(session,actor));
    signal?.throwIfAborted();
    need(!!config(env,c.pair,clock,true)&&c.stpEntry.manifest.expiresAt>clock()&&(read||c.mode!=='off'));
    return {...actor,sessionId:session.sessionId,network:'preprod',sessionBinding:bind(c),stageProductOnly:true,passkeyVerified:true,recoveryReady:!read,capability:c.capability};
   };
   if(action==='pending'){need(stpExact(x,['owner','credentialId','verificationVersion']));await auth(x,true);return journal.pending();}
   if(action==='currentRead'){need(stpExact(x,['owner','credentialId','verificationVersion']));const s=await auth(x,true);return {sessionId:s.sessionId,sessionBinding:s.sessionBinding};}
   const identity=s=>({...actor,sessionBinding:s.sessionBinding,release:s.capability.release});
   const requestIdentity={...actor,sessionBinding:bind(c),release:c.release};
   const send=productTransport({...c,assertCurrent:async(phase,p)=>{const s=await auth(actor,phase==='stp-status');return productIdentityKeys.every(k=>identity(s)[k]===p[k]);}},{clock});
   const sendPrivate=(phase,p,opt)=>send('stp-'+phase,{...p,...requestIdentity},opt);
   let termsMemo=null;
   const readTerms=()=>{
    if(!termsMemo)termsMemo=(async()=>{
     const before=await auth(actor,false),t=await transport.terms();const after=await auth(actor,false);need(sameCapability(before,after));return t;
    })();
    return termsMemo;
   };
   const sameCapability=(a,b)=>productCanonical(a.capability)===productCanonical(b.capability)&&a.sessionBinding===b.sessionBinding;
   if(action==='resolve'){
    need(stpExact(x,[...['owner','credentialId','verificationVersion'],'sessionBinding','selection'])&&stpSelection(x.selection));const s=await auth(actor,false),i=x.selection;need(s.sessionBinding===x.sessionBinding&&stpModeAllows(s.capability,i.action));let resolved;
    if(i.action==='join'){
     const t=await readTerms(),m=t.listings.filter(o=>o.id===i.shop),o=m[0]?.offers?.filter(v=>v.id===i.tier&&v.enabled===true);need(m.length===1&&o?.length===1&&o[0].lovelace===i.principalLovelace&&m[0].activationFee===i.activationFee);
     resolved={...i,merchantAddress:m[0].stakeRecipientAddress};
    }else{
     const r=await fetcher('https://preprod.koios.rest/api/v1/tx_info',{method:'POST',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(10000),headers:{'content-type':'application/json'},body:JSON.stringify({_tx_hashes:[i.position.txHash],_inputs:true,_metadata:true,_assets:true,_scripts:true,_certs:true,_withdrawals:true,_governance:true})});need(r.ok);const rows=await r.json(),mark=rows[0]?.metadata?.['674']?.msg,principal=stakeMarkerAmount(mark);need(rows.length===1&&principal&&(i.principalLovelace===null||i.principalLovelace===principal));
     const reads=createNativeStpReads({clock,fetcher,productValiditySlots:stpProductValiditySlots}),v=await reads.positionLookup({...i.position,principalLovelace:principal},address,await ledger.tip());resolved={...i,principalLovelace:principal,merchantAddress:v.merchantAddress};
    }
    need(stpIntent(resolved)&&sameCapability(s,await auth(actor,false)));return resolved;
   }
   const server=createStpProductServer({clock,session:a=>auth(a,false),recoverySession:a=>auth(a,true),journal,provider,parent:{
    quote:(p,o)=>sendPrivate('quote',p,o),ticket:(p,o)=>sendPrivate('ticket',p,o),challenge:(p,o)=>sendPrivate('challenge',p,o),reserve:(p,o)=>sendPrivate('reserve',p,o),attempt:(p,o)=>sendPrivate('attempt',p,o),attemptCheck:(p,o)=>sendPrivate('attempt-check',p,o),status:(p,o)=>sendPrivate('status',p,o)
   },ledger:{
    async verify({scope,scopeDigest,envelope,markerAttested},opt){
     const proofTerms=()=>readTerms();
     const q=envelope.quote,reads=createNativeStpReads({clock,productValiditySlots:stpProductValiditySlots,fetcher:async(url,opts)=>{
      if(url==='/api/native-wallet/stp-terms')return Response.json(await proofTerms());
      const u=new URL(url);need(u.origin==='https://preprod.koios.rest'&&u.pathname.startsWith('/api/v1/'));
      if(url==='https://preprod.koios.rest/api/v1/genesis')return readGenesis(url,opts);
      return fetcher(url,opts);
     }});
     const verifier=createStpProductVerifier({ledger:cachedLedger,clock,verifiedHead:()=>provider.verifiedHead(opt),merchantLookup:reads.merchantLookup,positionLookup:reads.positionLookup,verifyMarker:async(_mark,owner)=>markerAttested===true&&owner===address,
      termsLookup:async(i,mark)=>{
       const state=i.action==='exit'?{shops:[]}:{shops:(await proofTerms()).listings.map(s=>({id:s.id,name:s.name,address:s.stakeRecipientAddress,public:true,activationFee:s.activationFee,offers:s.offers}))};
       return stpParentTerms({state,intent:i,owner:address,activationMode:i.action==='exit'?'none':i.activationFee?(mark[8]==='0'?'waived':'charged'):'disabled',activationLovelace:i.action==='exit'?'0':mark[8]});
      }});
     return verifier.verify({identity:requestIdentity,scope,scopeDigest,quote:q,ticket:envelope.ticket,snapshot:await chain.snapshot(address)});
    },
    async protocol(){return readProtocol(await ledger.tip());},
    async terminal({owner,query,receipt,proof}){
     need(owner===address&&stpStatusQuery(query)&&proof?.txHash===query.txHash);
     const local=await journal.original(query.txHash);
     if(local){need(local.scope.owner===owner&&local.scope.action===query.action&&local.scope.expiresAtSlot===query.expiresAtSlot&&local.scopeDigest===proof.scopeDigest);if(local.phase==='terminal'&&local.terminal.status===receipt.status)return local.terminal;}
     else need(receipt.status==='absent-never-reserved');
     const refs={normalRefs:proof.normalRefs,collateralRefs:proof.collateralRefs,validFromSlot:proof.validFromSlot,expiresAtSlot:proof.expiresAtSlot};need(validNativeInputScope(refs)&&refs.collateralRefs.length===0&&refs.expiresAtSlot===query.expiresAtSlot);
     const actual=await terminal({...refs,txHash:query.txHash});need(actual?.verified&&actual.txHash===query.txHash&&(actual.state===receipt.status||receipt.status==='absent-never-reserved'&&actual.state==='expired-unconfirmed')&&actual.collateralSpent===false);
     const scopeDigest=local?.scopeDigest??proof.scopeDigest;need(stpHash(scopeDigest));return {owner,status:receipt.status,txHash:actual.txHash,scopeDigest,digest:await productDigest(productCanonical({state:receipt.status,hash:actual.txHash,block:actual.block,scopeDigest}))};
    }
   }});
   need(server&&typeof server[action]==='function');return server[action](x,{signal});
  }
 });
}
