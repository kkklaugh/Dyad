import {createStpReleaseReader,stpOperatorPin,validStpReleaseEnvelope,validStpReleaseFloor,stpReleaseFloor,nextStpReleaseFloor,stpReleaseReadVersion,stpReleaseReadBytes,stpReleaseReplyBytes,stpReleaseBytes,stpPair,stpAllows} from '../../extras/v2.stp-product-release.mjs';
// Source-only release admission using existing private catalog CAS.
// Only operator-signed publication may update these records.
// All normal writers preserve unknown catalog fields. This detects
// races/replay, not a privileged wholesale rollback of BOTH catalog and floor.
import {createNativeOwnerTerminal} from './native-owner-terminal.mjs';
import {validTerminal} from './native-manual-owner-schema.mjs';
import {validStpProductRow} from './native-stp-product-schema.mjs';
import {reviewedPublicFinitePayWalletPin,validReviewedPublicFinitePayWalletPin} from './pay-wallet-v3-pins.mjs';
import {firstChargeOperatorPin,verifyFirstChargePermit,validFirstChargeState} from './native-pay-first-charge.mjs';
import {createHmac,timingSafeEqual,createPublicKey,verify} from 'node:crypto';
import {canonical,productParent,productPath,productMode,productTransportConfig,hash,exact,need,same,productJson} from './native-pay-product-rail.mjs';
import {createManualSignerJwtVerifier} from './native-manual-owner-endpoint.mjs';
import {productReleaseOperatorPin,productReleasePath,productReleaseReadVersion,productReleaseReadAudience,productReleaseReadHeader,productReleaseReadBytes,productReleaseReplyBytes,productTermsPath,productTermsAudience,productTermsHeader,createProductReleaseReader,productReleaseFloor,nextProductReleaseFloor,validProductReleaseEnvelope,validProductReleaseFloor,productReleaseBytes} from '../../extras/v2.pay-product-release.mjs';
// Finite no-funds deployment rollover. Both offline operators must attest
// the exact old/new signed envelope digests; all permission ranks and owner
// scope remain monotonic. This is NOT a migration of a funded wallet.
export const productRebindVersion='dyad-native-preprod-release-rebind-v1';
export const productRebindBytes=m=>Buffer.from(canonical([productRebindVersion,m]),'utf8');
const rebindFields=['version','oldPairDigest','oldStpDigest','newPairDigest','newStpDigest','issuedAt','expiresAt'];
const sigOK=(pub,sig,bytes)=>{try{return hash(pub)&&typeof sig==='string'&&/^[a-f0-9]{128}$/.test(sig)&&verify(null,bytes,createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(pub,'hex')]),format:'der',type:'spki'}),Buffer.from(sig,'hex'));}catch{return false;}};
function rebindShape(t){
 const m=t?.manifest;return exact(t,['manifest','pairSignature','stpSignature'])&&exact(m,rebindFields)&&m.version===productRebindVersion&&['oldPairDigest','oldStpDigest','newPairDigest','newStpDigest'].every(k=>hash(m[k]))&&Number.isSafeInteger(m.issuedAt)&&Number.isSafeInteger(m.expiresAt)&&m.issuedAt>=0&&m.expiresAt>m.issuedAt&&m.expiresAt-m.issuedAt<=900000&&[t.pairSignature,t.stpSignature].every(v=>typeof v==='string'&&/^[a-f0-9]{128}$/.test(v));
}
const mutablePair=new Set(['parentDeploymentId','parentCommitSha','signerDeploymentId','signerSourceSha256','revision','issuedAt','expiresAt','mode','status','writes']);
function verifyRebindHistory(r,pairKey,stakeKey){
 if(!exact(r,['oldPair','oldStp','newPair','newStp','transition'])||!validProductReleaseEnvelope(r.oldPair)||!validProductReleaseEnvelope(r.newPair)||!validStpReleaseEnvelope(r.oldStp)||!validStpReleaseEnvelope(r.newStp)||!rebindShape(r.transition))return false;
 const {oldPair:a,oldStp:b,newPair:c,newStp:d,transition:t}=r,m=t.manifest;
 const af=productReleaseFloor(a),bf=stpReleaseFloor(b),cf=productReleaseFloor(c),df=stpReleaseFloor(d);
 return m.oldPairDigest===af.digest&&m.oldStpDigest===bf.digest&&m.newPairDigest===cf.digest&&m.newStpDigest===df.digest&&
  sigOK(pairKey,a.signature,productReleaseBytes(a.manifest))&&sigOK(pairKey,c.signature,productReleaseBytes(c.manifest))&&sigOK(stakeKey,b.signature,stpReleaseBytes(b.manifest))&&sigOK(stakeKey,d.signature,stpReleaseBytes(d.manifest))&&sigOK(pairKey,t.pairSignature,productRebindBytes(m))&&sigOK(stakeKey,t.stpSignature,productRebindBytes(m))&&
  Object.keys(a.manifest).filter(k=>!mutablePair.has(k)).every(k=>same(a.manifest[k],c.manifest[k]))&&(a.manifest.parentDeploymentId!==c.manifest.parentDeploymentId||a.manifest.signerDeploymentId!==c.manifest.signerDeploymentId)&&
  b.manifest.release===d.manifest.release&&b.manifest.pair===stpPair(a.manifest)&&d.manifest.pair===stpPair(c.manifest)&&af.scope!==cf.scope&&bf.pair!==df.pair&&cf.revision>af.revision&&df.revision>bf.revision&&cf.rank<=af.rank&&df.rank<=bf.rank&&
  m.issuedAt>=Math.max(a.manifest.expiresAt,b.manifest.expiresAt)&&c.manifest.issuedAt>=m.issuedAt&&d.manifest.issuedAt>=m.issuedAt&&m.expiresAt>=Math.max(c.manifest.expiresAt,d.manifest.expiresAt);
}
function emptyNativeForRebind(s){
 // No reservation, signed attempt or new-policy vault may cross an empty
 // test rollover. The exact unreserved STP quote is reconciled below.
 return validReviewedPublicFinitePayWalletPin(reviewedPublicFinitePayWalletPin)&&
  !(s.nativeManualIntents??[]).some(r=>!r||!['confirmed','confirmed-invalid','expired-unconfirmed'].includes(r.phase))&&
  !(s.walletPreparations??[]).some(r=>!r||!['confirmed','expired-unconfirmed'].includes(r.state))&&
  !(s.payWallets??[]).some(r=>!r?.walletId||r.policy===reviewedPublicFinitePayWalletPin.policy)&&
  (s.nativePayFirstChargeUses??[]).length===0&&s.nativePayFirstChargePermit==null;
}
export function validProductReleaseCatalog(s,pairKey=productReleaseOperatorPin,stakeKey=stpOperatorPin){
 return (s.nativePreprodReleaseRebindHistory===undefined||Array.isArray(s.nativePreprodReleaseRebindHistory)&&s.nativePreprodReleaseRebindHistory.length<=16&&s.nativePreprodReleaseRebindHistory.every(r=>verifyRebindHistory(r,pairKey,stakeKey)))&&(s.nativeStpProductRelease===undefined||validStpReleaseEnvelope(s.nativeStpProductRelease))&&(s.nativeStpProductReleaseFloor===undefined||validStpReleaseFloor(s.nativeStpProductReleaseFloor))&&(s.nativePayProductRelease===undefined||validProductReleaseEnvelope(s.nativePayProductRelease))&&(s.nativePayProductReleaseFloor===undefined||validProductReleaseFloor(s.nativePayProductReleaseFloor));
}
export const productReleaseStage=(env,pin=productReleaseOperatorPin)=>hash(pin)&&env.VERCEL_PROJECT_ID==='prj_EYivUZaVUygMTVNrrihY5OFMLzhj'&&env.VERCEL_ENV==='production'&&env.VERCEL_GIT_COMMIT_REF==='main';
export function productReleaseRoute(url,method,env,pin=productReleaseOperatorPin){
 return productReleaseStage(env,pin)&&url.origin===productParent&&!url.search&&(
  method==='POST'&&[productPath,productReleasePath].includes(url.pathname)||
  method==='GET'&&url.pathname===productTermsPath);
}
const noBrowser=req=>![...req.headers.keys()].some(k=>['origin','cookie','referer','authorization'].includes(k)||k.startsWith('sec-fetch-'));
const headers={'cache-control':'no-store, private','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const getMac=(key,bytes)=>createHmac('sha256',Buffer.from(key,'hex')).update(bytes).digest('hex');
export const productReleasePublicationVersion='dyad-native-pay-product-release-publish-v1';
export function createProductReleaseParent({env,origin,store,operatorPublicKey=productReleaseOperatorPin,stpPublicKey=stpOperatorPin,firstChargePublicKey=firstChargeOperatorPin,clock=Date.now,fetcher=fetch}){
 if(!productReleaseStage(env,operatorPublicKey)||origin!==productParent||!store)return null;
 const reader=createProductReleaseReader({role:'parent',env,origin,operatorPublicKey,clock,
  readEnvelope:async()=>{const c=await store.read();return c.state.nativePayProductRelease;},
  admitFloor:async next=>{
   const c=await store.read({forWrite:true}),old=c.state.nativePayProductReleaseFloor??null,b=nextProductReleaseFloor(old,next);
   if(!b||!validProductReleaseCatalog(c.state,operatorPublicKey,stpPublicKey))return false;
   // Never accept a pointer changed while its signature was being verified.

   if(!validProductReleaseEnvelope(c.state.nativePayProductRelease)||!same(productReleaseFloor(c.state.nativePayProductRelease),next))return false;
   if(old&&same(old,b))return true;
   const state={...c.state,nativePayProductReleaseFloor:b};if(c.version==null||Buffer.byteLength(JSON.stringify(state))>196608||await store.write(c.version,state)!==true)return false;
   const fresh=await store.read();return same(fresh.state.nativePayProductReleaseFloor,b)&&same(fresh.state.nativePayProductRelease,c.state.nativePayProductRelease);
  }});
 if(!reader)return null;
 // STP consumes the signed deployment/owner pair as identity only. It must
 // not admit Pay's distinct durable permission floor when Pay is disabled.
 const identityReader=createProductReleaseReader({role:'parent',env,origin,operatorPublicKey,clock,
  readEnvelope:async()=>(await store.read()).state.nativePayProductRelease,admitFloor:async()=>true});
 const stpOnly=()=>env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED!=='1'&&env.DYAD_NATIVE_PAY_PRODUCT_ENABLED==='0'&&env.DYAD_NATIVE_STP_PRODUCT_STATUS_ENABLED==='1';
 const stpReader=createStpReleaseReader({role:'parent',env,origin,operatorPublicKey:stpPublicKey,clock,readVerifiedPair:identityReader.read,
  readEnvelope:async()=>(await store.read()).state.nativeStpProductRelease,
  admitFloor:async next=>{
   const c=await store.read({forWrite:true}),old=c.state.nativeStpProductReleaseFloor??null,b=nextStpReleaseFloor(old,next);
   if(!b||!validProductReleaseCatalog(c.state,operatorPublicKey,stpPublicKey)||!validStpReleaseEnvelope(c.state.nativeStpProductRelease)||!same(stpReleaseFloor(c.state.nativeStpProductRelease),next))return false;
   if(old&&same(old,b))return true;
   const state={...c.state,nativeStpProductReleaseFloor:b};if(c.version==null||Buffer.byteLength(JSON.stringify(state))>196608||await store.write(c.version,state)!==true)return false;
   const fresh=await store.read();return same(fresh.state.nativeStpProductReleaseFloor,b)&&same(fresh.state.nativeStpProductRelease,c.state.nativeStpProductRelease);
  }});
 // One coherent, newly fetched catalog per authority check. Signature,
 // manifest expiry and exact already-durable floors are verified from the
 // same immutable snapshot. No cache across checks or HTTP requests.
 // Older unpublished floors retain the existing fresh CAS admission path.
 async function authoritySnapshot(withStake=false,allowAdmission=true){
  const c=await store.read(),state=c.state,identityOnly=stpOnly();
  if(!validProductReleaseCatalog(state,operatorPublicKey,stpPublicKey)||!validProductReleaseEnvelope(state.nativePayProductRelease))return null;
  const pf=productReleaseFloor(state.nativePayProductRelease),old=state.nativePayProductReleaseFloor??null;
  if(!identityOnly&&!same(old,pf)){
   if(!allowAdmission||!nextProductReleaseFloor(old,pf)||!await reader.read())return null;
   return authoritySnapshot(withStake,false);
  }
  const pr=createProductReleaseReader({role:'parent',env,origin,operatorPublicKey,clock,readEnvelope:async()=>state.nativePayProductRelease,
   admitFloor:async next=>identityOnly||same(old,next)});
  const pair=await pr?.read();if(!pair)return null;
  if(!withStake)return {pair};
  if(!stpReader||!validStpReleaseEnvelope(state.nativeStpProductRelease))return null;
  const sf=stpReleaseFloor(state.nativeStpProductRelease),oldStake=state.nativeStpProductReleaseFloor??null;
  if(!same(oldStake,sf)){
   if(!allowAdmission||!nextStpReleaseFloor(oldStake,sf)||!await stpReader.read())return null;
   return authoritySnapshot(true,false);
  }
  const sr=createStpReleaseReader({role:'parent',env,origin,operatorPublicKey:stpPublicKey,clock,readVerifiedPair:async()=>pair,
   readEnvelope:async()=>state.nativeStpProductRelease,admitFloor:async next=>same(oldStake,next)});
  const stake=await sr?.read();return stake&&stake.pairDigest===pair.digest?{pair,stake}:null;
 }
 function pairStatus(record,permission){
  return record?.manifest.status===true&&(permission==='status'||permission==='writes'&&record.manifest.writes===true);
 }
 async function stpResolve(){
   if(!stpReader||env.DYAD_NATIVE_STP_PRODUCT_STATUS_ENABLED!=='1')return null;
   const a=await authoritySnapshot(true),pair=a?.pair,r=a?.stake;
   if(!pair||!r?.manifest.status||stpOnly()&&(!pair.manifest.status||pair.manifest.writes||pair.manifest.mode!=='off'))return null;
   const p=productTransportConfig(env,'parent',pair.manifest);if(!p)return null;
   const writes=env.DYAD_NATIVE_STP_PRODUCT_ENABLED==='1'&&r.manifest.mode!=='off';
   return {...p,release:r.manifest.release,status:true,writes,mode:writes?r.manifest.mode:'off',recordDigest:r.digest,pairDigest:pair.digest,
    check:async permission=>{const again=await authoritySnapshot(true),s=again?.stake;return !!s&&again.pair.digest===pair.digest&&s.digest===r.digest&&s.manifest.status&&(permission==='status'||stpAllows(s.manifest,permission));}};
 }
 async function resolve(){
  if(stpOnly()){
   const a=await authoritySnapshot(true),record=a?.pair,s=a?.stake;
   if(!record||!s?.manifest.status||!record.manifest.status||record.manifest.writes||record.manifest.mode!=='off')return null;
   const p=productTransportConfig(env,'parent',record.manifest);if(!p)return null;
   return {record,config:{...p,status:true,writes:false,mode:'off',release:record.manifest.release},payAccess:false,check:async permission=>{const a=await authoritySnapshot(true);return permission==='status'&&a?.pair.digest===record.digest&&a?.stake.digest===s.digest&&a.stake.manifest.status;}};
  }
  if(env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED!=='1')return null;
  const record=(await authoritySnapshot())?.pair;if(!record)return null;
  const p=productMode(env,'parent',record.manifest);
  if(!p||!pairStatus(record,'status')||p.writes&&!record.manifest.writes||p.writes&&p.mode!==record.manifest.mode)return null;
  return {record,config:p,payAccess:true,check:async permission=>{const a=(await authoritySnapshot())?.pair;return !!a&&a.digest===record.digest&&pairStatus(a,permission);}};
 }
 async function publish(x){
  // The signed exact envelope is the authority; never accept arbitrary catalog fields.
  need(exact(x,['version','pair','stp','firstCharge'])&&x.version===productReleasePublicationVersion);
  const c=await store.read({forWrite:true});need(c.version!=null&&validProductReleaseCatalog(c.state,operatorPublicKey,stpPublicKey)&&validFirstChargeState(c.state));
  const pairReader=createProductReleaseReader({role:'parent',env,origin,operatorPublicKey,clock,readEnvelope:async()=>x.pair,admitFloor:async()=>true});
  const pair=await pairReader?.read();need(pair);
  const config=productTransportConfig(env,'parent',pair.manifest);need(config);
  const prior=c.state.nativePayProductRelease, oldFloor=c.state.nativePayProductReleaseFloor??null, next=productReleaseFloor(x.pair);
  // An already published but unread revision cannot be displaced by a replay.
  need(!prior||nextProductReleaseFloor(productReleaseFloor(prior),next));
  const floor=nextProductReleaseFloor(oldFloor,next);need(floor);
  const state={...c.state,nativePayProductRelease:x.pair,nativePayProductReleaseFloor:floor};
  let adjunctReader,adjunct;
  if(x.stp!==null){
   adjunctReader=createStpReleaseReader({role:'parent',env,origin,operatorPublicKey:stpPublicKey,clock,readVerifiedPair:pairReader.read,readEnvelope:async()=>x.stp,admitFloor:async()=>true});
   adjunct=await adjunctReader?.read();need(adjunct&&adjunct.pairDigest===pair.digest);
   const priorStp=c.state.nativeStpProductRelease, nextStp=stpReleaseFloor(x.stp);
   need(!priorStp||nextStpReleaseFloor(stpReleaseFloor(priorStp),nextStp));
   const f=nextStpReleaseFloor(c.state.nativeStpProductReleaseFloor??null,nextStp);need(f);
   state.nativeStpProductRelease=x.stp;state.nativeStpProductReleaseFloor=f;
  }
  const permitContext={release:pair.manifest.release,ownerDigest:config.ownerDigest,namespace:config.namespace,parentDeploymentId:pair.manifest.parentDeploymentId,parentCommitSha:pair.manifest.parentCommitSha,mode:pair.manifest.mode,status:pair.manifest.status,writes:pair.manifest.writes};
  if(x.firstCharge!==null){
   need(verifyFirstChargePermit(x.firstCharge,permitContext,firstChargePublicKey,clock()));
   need(!c.state.nativePayFirstChargePermit||same(c.state.nativePayFirstChargePermit,x.firstCharge));
   state.nativePayFirstChargePermit=x.firstCharge;
  }
  need(validProductReleaseCatalog(state,operatorPublicKey,stpPublicKey)&&validFirstChargeState(state)&&Buffer.byteLength(JSON.stringify(state))<=196608);
  need(await pairReader.assertRecord(pair)&&(!adjunct||(await adjunctReader.read())?.digest===adjunct.digest)&&(!x.firstCharge||verifyFirstChargePermit(x.firstCharge,permitContext,firstChargePublicKey,clock())));
  if(!same(state,c.state))need(await store.write(c.version,state)===true);
  const fresh=await store.read();need(same(fresh.state.nativePayProductRelease,x.pair)&&same(fresh.state.nativePayProductReleaseFloor,floor)&&(!x.stp||same(fresh.state.nativeStpProductRelease,x.stp)&&same(fresh.state.nativeStpProductReleaseFloor,state.nativeStpProductReleaseFloor))&&(!x.firstCharge||same(fresh.state.nativePayFirstChargePermit,x.firstCharge)));
  return Response.json({published:true,revision:floor.revision},{headers});
 }
 async function rebind(x){
  let stage='shape';
  try{
   need(exact(x,['version','pair','stp','transition'])&&x.version===productRebindVersion&&rebindShape(x.transition));
   stage='catalog';
   const c=await store.read({forWrite:true}),s=c.state;need(c.version!=null&&validProductReleaseCatalog(s,operatorPublicKey,stpPublicKey)&&validFirstChargeState(s)&&emptyNativeForRebind(s));
   stage='history';
   const record={oldPair:s.nativePayProductRelease,oldStp:s.nativeStpProductRelease,newPair:x.pair,newStp:x.stp,transition:x.transition};
   need(verifyRebindHistory(record,operatorPublicKey,stpPublicKey));
   stage='floor';
   const af=productReleaseFloor(record.oldPair),bf=stpReleaseFloor(record.oldStp),cf=productReleaseFloor(x.pair),df=stpReleaseFloor(x.stp),m=x.transition.manifest;
   need(same(af,s.nativePayProductReleaseFloor)&&same(bf,s.nativeStpProductReleaseFloor));
   const history=s.nativePreprodReleaseRebindHistory??[];need(history.length<16&&!history.some(r=>r.transition.manifest.oldPairDigest===m.oldPairDigest||r.transition.manifest.newPairDigest===m.newPairDigest));
   stage='pair';
   const pr=createProductReleaseReader({role:'parent',env,origin,operatorPublicKey,clock,readEnvelope:async()=>x.pair,admitFloor:async()=>true}),pair=await pr?.read();const config=pair&&productTransportConfig(env,'parent',pair.manifest);need(config);
   stage='stp';
   const sr=createStpReleaseReader({role:'parent',env,origin,operatorPublicKey:stpPublicKey,clock,readVerifiedPair:pr.read,readEnvelope:async()=>x.stp,admitFloor:async()=>true}),stake=await sr?.read();need(stake&&stake.pairDigest===pair.digest);
   stage='expiry';
   const current=()=>m.issuedAt<=clock()&&m.expiresAt>clock()&&clock()>=Math.max(record.oldPair.manifest.expiresAt,record.oldStp.manifest.expiresAt);
   need(current());
   // Prior release expired; both operator signatures and same owner scope
   // are verified. Preserve already-terminal STP rows from prior known
   // releases, settle attempted rows first, then reconcile abandoned unsigned
   // quotes (allowing an overlapping confirmed STP spend once past TTL+120).
   stage='rows';
   const rows=s.nativeProductIntents??[];
   const stpTerminal=new Set(['absent-never-reserved','confirmed','expired-unconfirmed']);
   const knownStpReleases=new Set([record.oldStp.manifest.release,...history.map(r=>r.oldStp.manifest.release)]);
   need(Array.isArray(rows)&&rows.every(r=>validStpProductRow(r)&&r.ownerDigest===config.ownerDigest&&(stpTerminal.has(r.phase)?knownStpReleases.has(r.release):r.release===record.oldStp.manifest.release&&['quoted','attempted'].includes(r.phase)))&&rows.filter(r=>r.phase==='attempted').length<=1);
   const prove=createNativeOwnerTerminal({fetcher,now:clock}),nextRows=new Array(rows.length),settledStp=[];
   const koiosBase='https://preprod.koios.rest/api/v1/',intVal=v=>Number.isSafeInteger(v)&&v>=0;
   let rebindGenesis=null;
   async function koiosQuery(path,body,max){
    const res=await fetcher(koiosBase+path,{method:body?'POST':'GET',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000),headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
    need(res.ok&&/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type')??''));
    const data=await res.json();need(Array.isArray(data)&&data.length<=max);return data;
   }
   async function readRebindGenesis(){
    if(!rebindGenesis)rebindGenesis=koiosQuery('genesis',null,1).then(g=>{
     need(g.length===1&&String(g[0].networkmagic)==='1'&&g[0].networkid==='Testnet'&&Number(g[0].systemstart)===1654041600);
     return g;
    }).catch(e=>{rebindGenesis=null;throw e;});
    return rebindGenesis;
   }
   async function readRebindTip(){
    const list=await koiosQuery('tip',null,1),t=list[0];
    need(list.length===1&&intVal(t.block_no)&&intVal(t.abs_slot)&&intVal(t.block_time)&&clock()/1000-t.block_time>=-10&&clock()/1000-t.block_time<=120);
    return {height:t.block_no,slot:t.abs_slot};
   }
   async function proveSupersededQuote(r,spentRefs){
    try{
     await readRebindGenesis();
     const head=await readRebindTip();
     if(head.slot<=r.refs.expiresAtSlot+120)return null;
     const first=await koiosQuery('tx_info',{_tx_hashes:[r.txHash],_inputs:true,_assets:true,_scripts:true,_metadata:true,_withdrawals:true,_certs:true,_governance:true},1);
     if(first.length!==0)return null;
     const utxos=await koiosQuery('utxo_info',{_utxo_refs:spentRefs,_extended:false},spentRefs.length);
     if(utxos.length!==spentRefs.length||new Set(utxos.map(u=>u.tx_hash+'#'+u.tx_index)).size!==spentRefs.length||!utxos.every(u=>hash(u?.tx_hash)&&intVal(u.tx_index)&&u.tx_index<=65535&&spentRefs.includes(u.tx_hash+'#'+u.tx_index)&&u.is_spent===true))return null;
     const fresh=await readRebindTip();
     if(fresh.height<head.height||fresh.slot<head.slot||fresh.slot<=r.refs.expiresAtSlot+120)return null;
     const again=await koiosQuery('tx_info',{_tx_hashes:[r.txHash],_inputs:true,_assets:true,_scripts:true,_metadata:true,_withdrawals:true,_certs:true,_governance:true},1);
     if(again.length!==0)return null;
     return {state:'expired-unconfirmed',txHash:r.txHash,verified:true,observedAtSlot:fresh.slot,block:null,confirmedDepth:null,collateralSpent:false};
    }catch{return null;}
   }
   // Pass 1: preserve terminal rows and settle any attempted row.
   stage='prove-attempted';
   for(let idx=0;idx<rows.length;idx++){
    const r=rows[idx];
    if(stpTerminal.has(r.phase)){nextRows[idx]=r;continue;}
    if(r.phase==='quoted')continue;
    const proof=await prove({...r.refs,txHash:r.txHash});
    need(validTerminal(proof)&&proof.txHash===r.txHash&&proof.collateralSpent===false);
    need(proof.state==='confirmed'&&proof.confirmedDepth>=6||proof.state==='expired-unconfirmed'&&proof.observedAtSlot>r.refs.expiresAtSlot+120);
    const next={...r,phase:proof.state,proof};need(validStpProductRow(next));nextRows[idx]=next;
    settledStp.push({txHash:r.txHash,scopeDigest:r.scopeDigest,refs:r.refs,proof});
   }
   const confirmedSpendRefs=new Map();
   for(const r of nextRows){
    if(r?.phase==='confirmed'&&r.proof?.state==='confirmed'&&r.proof.confirmedDepth>=6){
     for(const ref of r.refs.normalRefs){
      if(!confirmedSpendRefs.has(ref))confirmedSpendRefs.set(ref,new Set());
      confirmedSpendRefs.get(ref).add(r.txHash);
     }
    }
   }
   // Pass 2: reconcile abandoned unsigned quotes (standard absence or superseded by confirmed STP spend).
   stage='prove-quoted';
   for(let idx=0;idx<rows.length;idx++){
    const r=rows[idx];
    if(r.phase!=='quoted')continue;
    let proof=await prove({...r.refs,txHash:r.txHash});
    if(!proof){
     const spentRefs=r.refs.normalRefs.filter(ref=>[...(confirmedSpendRefs.get(ref)??[])].some(txHash=>txHash!==r.txHash));
     if(spentRefs.length)proof=await proveSupersededQuote(r,spentRefs);
    }
    need(validTerminal(proof)&&proof.txHash===r.txHash&&proof.collateralSpent===false&&proof.state==='expired-unconfirmed'&&proof.observedAtSlot>r.refs.expiresAtSlot+120);
    const next={...r,phase:'absent-never-reserved',proof};need(validStpProductRow(next));nextRows[idx]=next;
   }
   stage='validate-next';
   const state={...s,...(s.nativeProductIntents===undefined?{}:{nativeProductIntents:nextRows}),nativePayProductRelease:x.pair,nativeStpProductRelease:x.stp,nativePayProductReleaseFloor:cf,nativeStpProductReleaseFloor:df,nativePreprodReleaseRebindHistory:[...history,record]};
   need(validProductReleaseCatalog(state,operatorPublicKey,stpPublicKey)&&Buffer.byteLength(JSON.stringify(state))<=196608&&await pr.assertRecord(pair)&&(await sr.read())?.digest===stake.digest&&current());
   stage='write';
   need(await store.write(c.version,state)===true);
   stage='verify-write';
   const fresh=await store.read();need(same(fresh.state.nativePayProductReleaseFloor,cf)&&same(fresh.state.nativeStpProductReleaseFloor,df)&&same(fresh.state.nativePreprodReleaseRebindHistory,state.nativePreprodReleaseRebindHistory)&&same(fresh.state.nativeProductIntents??[],nextRows));
   return Response.json({rebound:true,revision:cf.revision,stpRevision:df.revision,...(settledStp.length?{settledStp}:{})},{headers});
  }catch(e){
   console.warn('product-release-rebind-denied',stage);
   throw e;
  }
 }
 async function release(req){
  try{
   const u=new URL(req.url);need(u.origin===productParent&&u.pathname===productReleasePath&&!u.search&&req.method==='POST'&&noBrowser(req));
   const x=await productJson(req,16384);
   if(x?.version===productRebindVersion){need(!req.headers.has(productReleaseReadHeader));return await rebind(x);}
   if(x?.version===productReleasePublicationVersion){need(!req.headers.has(productReleaseReadHeader));return await publish(x);}
   const identityOnly=stpOnly(),stp=x?.version===stpReleaseReadVersion;
   need(identityOnly||env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED==='1');
   const admitted=await authoritySnapshot(stp||identityOnly),record=admitted?.pair;need(record);
   if(identityOnly)need(record.manifest.status&&!record.manifest.writes&&record.manifest.mode==='off'&&admitted.stake?.manifest.status);
   const config=productTransportConfig(env,'parent',record.manifest);need(config);
   const verifyJwt=createManualSignerJwtVerifier({pin:{...config.pin,audience:productReleaseReadAudience},fetcher,now:clock,audience:productReleaseReadAudience});
   const still=await verifyJwt?.(req.headers.get(productReleaseReadHeader));need(typeof still==='function');
   need(exact(x,['version','issuedAt','nonce','mac'])&&(stp||x.version===productReleaseReadVersion)&&Number.isSafeInteger(x.issuedAt)&&x.issuedAt<=clock()+1000&&clock()-x.issuedAt<=15000&&hash(x.nonce)&&hash(x.mac)&&timingSafeEqual(Buffer.from(x.mac,'hex'),Buffer.from(getMac(config.key,(stp?stpReleaseReadBytes:productReleaseReadBytes)(x)),'hex')));
   need(still()&&clock()-x.issuedAt<=15000);
   const latest=await authoritySnapshot(stp||identityOnly);
   need(latest?.pair.digest===record.digest&&(!identityOnly||latest.stake?.manifest.status));
   const target=stp?latest.stake:latest.pair;need(target&&(!stp||target.digest===admitted.stake?.digest&&target.pairDigest===record.digest)&&still()&&clock()-x.issuedAt<=15000);
   const reply={version:x.version,issuedAt:clock(),nonce:x.nonce,envelope:{manifest:target.manifest,signature:target.signature}};
   return Response.json({...reply,mac:getMac(config.key,(stp?stpReleaseReplyBytes:productReleaseReplyBytes)(reply))},{headers});
  }catch{return Response.json({code:'product-release-denied'},{status:403,headers});}
 }
 async function terms(req,admitted){
  try{
   const u=new URL(req.url);need(u.origin===productParent&&u.pathname===productTermsPath&&!u.search&&req.method==='GET'&&noBrowser(req)&&admitted);
   const verifyJwt=createManualSignerJwtVerifier({pin:{...admitted.config.pin,audience:productTermsAudience},fetcher,now:clock,audience:productTermsAudience});
   const still=await verifyJwt?.(req.headers.get(productTermsHeader));need(typeof still==='function');
   return async()=>still()&&await admitted.check('status');
  }catch{return null;}
 }
 return {resolve,stpResolve,release,terms};
}
