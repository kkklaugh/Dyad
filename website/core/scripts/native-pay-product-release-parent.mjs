import {createStpReleaseReader,stpOperatorPin,validStpReleaseEnvelope,validStpReleaseFloor,stpReleaseFloor,nextStpReleaseFloor,stpReleaseReadVersion,stpReleaseReadBytes,stpReleaseReplyBytes} from '../../extras/v2.stp-product-release.mjs';
// Source-only release admission using existing private catalog CAS.
// Trust boundary: an authorized operator updates the signed envelope, never
// this API. All normal writers preserve unknown catalog fields. This detects
// races/replay, not a privileged wholesale rollback of BOTH catalog and floor.
import {createHmac,timingSafeEqual} from 'node:crypto';
import {productParent,productPath,productMode,productTransportConfig,hash,exact,need,same,productJson} from './native-pay-product-rail.mjs';
import {createManualSignerJwtVerifier} from './native-manual-owner-endpoint.mjs';
import {productReleaseOperatorPin,productReleasePath,productReleaseReadVersion,productReleaseReadAudience,productReleaseReadHeader,productReleaseReadBytes,productReleaseReplyBytes,productTermsPath,productTermsAudience,productTermsHeader,createProductReleaseReader,productReleaseFloor,nextProductReleaseFloor,validProductReleaseEnvelope,validProductReleaseFloor} from '../../extras/v2.pay-product-release.mjs';
export function validProductReleaseCatalog(s){
 return (s.nativeStpProductRelease===undefined||validStpReleaseEnvelope(s.nativeStpProductRelease))&&(s.nativeStpProductReleaseFloor===undefined||validStpReleaseFloor(s.nativeStpProductReleaseFloor))&&(s.nativePayProductRelease===undefined||validProductReleaseEnvelope(s.nativePayProductRelease))&&(s.nativePayProductReleaseFloor===undefined||validProductReleaseFloor(s.nativePayProductReleaseFloor));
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
export function createProductReleaseParent({env,origin,store,operatorPublicKey=productReleaseOperatorPin,stpPublicKey=stpOperatorPin,clock=Date.now,fetcher=fetch}){
 if(!productReleaseStage(env,operatorPublicKey)||origin!==productParent||!store)return null;
 const reader=createProductReleaseReader({role:'parent',env,origin,operatorPublicKey,clock,
  readEnvelope:async()=>{const c=await store.read();return c.state.nativePayProductRelease;},
  admitFloor:async next=>{
   const c=await store.read({forWrite:true}),old=c.state.nativePayProductReleaseFloor??null,b=nextProductReleaseFloor(old,next);
   if(!b||!validProductReleaseCatalog(c.state))return false;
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
   if(!b||!validProductReleaseCatalog(c.state)||!validStpReleaseEnvelope(c.state.nativeStpProductRelease)||!same(stpReleaseFloor(c.state.nativeStpProductRelease),next))return false;
   if(old&&same(old,b))return true;
   const state={...c.state,nativeStpProductReleaseFloor:b};if(c.version==null||Buffer.byteLength(JSON.stringify(state))>196608||await store.write(c.version,state)!==true)return false;
   const fresh=await store.read();return same(fresh.state.nativeStpProductReleaseFloor,b)&&same(fresh.state.nativeStpProductRelease,c.state.nativeStpProductRelease);
  }});
 async function stpResolve(){
   if(!stpReader||env.DYAD_NATIVE_STP_PRODUCT_STATUS_ENABLED!=='1')return null;
   const pair=await identityReader.read();if(!pair||stpOnly()&&(!pair.manifest.status||pair.manifest.writes||pair.manifest.mode!=='off'))return null;
   const r=await stpReader.read();if(!r||r.pairDigest!==pair.digest||!r.manifest.status)return null;
   const p=productTransportConfig(env,'parent',pair.manifest);if(!p)return null;
   const writes=env.DYAD_NATIVE_STP_PRODUCT_ENABLED==='1'&&r.manifest.mode!=='off';
   return {...p,release:r.manifest.release,status:true,writes,mode:writes?r.manifest.mode:'off',recordDigest:r.digest,pairDigest:pair.digest,
    check:permission=>stpReader.assert(r,permission)};
 }
 async function resolve(){
  if(stpOnly()){
   const record=await identityReader.read(),s=await stpResolve();if(!record||!s||s.pairDigest!==record.digest||!record.manifest.status||record.manifest.writes||record.manifest.mode!=='off'||!await identityReader.assertRecord(record))return null;
   const p=productTransportConfig(env,'parent',record.manifest);if(!p)return null;
   return {record,config:{...p,status:true,writes:false,mode:'off',release:record.manifest.release},payAccess:false,check:permission=>permission==='status'&&s.check('status')};
  }
  if(env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED!=='1')return null;
  const record=await reader.read();if(!record)return null;
  const p=productMode(env,'parent',record.manifest);
  if(!p||!await reader.assertActive(record,'status')||p.writes&&!record.manifest.writes||p.writes&&p.mode!==record.manifest.mode)return null;
  return {record,config:p,payAccess:true,check:permission=>reader.assertActive(record,permission)};
 }
 async function release(req){
  try{
   const u=new URL(req.url);need(u.origin===productParent&&u.pathname===productReleasePath&&!u.search&&req.method==='POST'&&noBrowser(req));
   const identityOnly=stpOnly(),pairReader=identityOnly?identityReader:reader;
   need(identityOnly||env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED==='1');
   const record=await pairReader.read();need(record);
   if(identityOnly)need(record.manifest.status&&!record.manifest.writes&&record.manifest.mode==='off'&&await stpResolve());
   const config=productTransportConfig(env,'parent',record.manifest);need(config);
   const verifyJwt=createManualSignerJwtVerifier({pin:{...config.pin,audience:productReleaseReadAudience},fetcher,now:clock,audience:productReleaseReadAudience});
   const still=await verifyJwt?.(req.headers.get(productReleaseReadHeader));need(typeof still==='function');
   const x=await productJson(req,1024);const stp=x?.version===stpReleaseReadVersion;need(exact(x,['version','issuedAt','nonce','mac'])&&(stp||x.version===productReleaseReadVersion)&&Number.isSafeInteger(x.issuedAt)&&x.issuedAt<=clock()+1000&&clock()-x.issuedAt<=5000&&hash(x.nonce)&&hash(x.mac)&&timingSafeEqual(Buffer.from(x.mac,'hex'),Buffer.from(getMac(config.key,(stp?stpReleaseReadBytes:productReleaseReadBytes)(x)),'hex')));
   need(still()&&await pairReader.assertRecord(record)&&clock()-x.issuedAt<=5000);
   const target=stp?await stpReader?.read():record;need(target&&(!stp||target.pairDigest===record.digest)&&still()&&clock()-x.issuedAt<=5000);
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
