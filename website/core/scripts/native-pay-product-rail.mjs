// Existing stage only. No activation by env alone; static pin remains null.
import {createHmac,createHash,timingSafeEqual,createPublicKey,verify} from 'node:crypto';
import {createManualSignerJwtVerifier} from './native-manual-owner-endpoint.mjs';
import {productParent,productSigner,productPath,productAudience,productHeader,productTransportVersion,productPhases,productIdentityKeys,productCanonical,productSignerSignatureBytes,productRequestMacBytes,productResponseMacBytes} from '../../extras/v2.pay-product-transport.mjs';
export {productParent,productSigner,productPath,productAudience};
export const productVersion='dyad-native-pay-product-v1';
export const productReleasePin=null; // Reviewed release and owner commitment required; no env-only activation.
export const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const owner=x=>typeof x==='string'&&/^00[a-f0-9]{112}$/.test(x);
export const exact=(x,keys)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
export const need=x=>{if(!x)throw Error('native-pay-product-denied');};
export const canonical=productCanonical;
export const scopeId=x=>createHash('sha256').update(x).digest('hex');
export const digest=x=>scopeId(canonical(x));
export const same=(a,b)=>canonical(a)===canonical(b);
export const select=(x,keys)=>Object.fromEntries(keys.map(k=>[k,x[k]]));
const dpl=x=>typeof x==='string'&&/^dpl_[A-Za-z0-9]{12,80}$/.test(x);
const slug=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(x);
export const maxProductBody=425000;
export const allows=(mode,action)=>['open','mandate','cancel','close'].includes(action)&&(mode==='active'||mode==='recovery'&&['cancel','close'].includes(action));
export const productOwnerScopeCommitment=({namespace,ownerDigest,salt})=>digest([productVersion,'owner-scope',productParent,namespace,ownerDigest,salt]);
export function productTransportConfig(env,role='parent',pin=productReleasePin){
 if(role!=='parent'||!pin||!hash(pin.release)||!dpl(pin.parentDeploymentId)||!dpl(pin.signerDeploymentId)||pin.parentDeploymentId===pin.signerDeploymentId||
 pin.signerProjectId!=='prj_hmy6aB9OSEPxGFx52cJes1zDKoQp'||pin.signerProjectSlug!=='dyad-native-wallet-preprod'||!slug(pin.ownerSlug)||!/^team_[A-Za-z0-9]{12,80}$/.test(pin.ownerId??'')||pin.signerOrigin!==productSigner||pin.audience!==productAudience||!hash(pin.signerPublicKey)||!hash(pin.ownerScopeCommitment)||Object.hasOwn(pin,'ownerDigest')||Object.hasOwn(pin,'namespace'))return null;
 const key=env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET,namespace=env.DYAD_AUTOPAY_CATALOG_NAMESPACE,ownerDigest=env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST,salt=env.DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT;
 if(env.VERCEL_PROJECT_ID!=='prj_EYivUZaVUygMTVNrrihY5OFMLzhj'||env.VERCEL_DEPLOYMENT_ID!==pin.parentDeploymentId||env.VERCEL_ENV!=='production'||env.VERCEL_GIT_COMMIT_REF!=='main'||
 env.DYAD_NATIVE_MANUAL_OWNER_ENABLED!=='0'||env.DYAD_PAY_WALLET_V3_PUBLIC_WRITES==='1'||env.DYAD_PAY_WALLET_V3_PUBLIC_CHARGES==='1'||!hash(key)||!hash(ownerDigest)||!hash(salt)||!(/^[a-f0-9]{32}$/.test(namespace??''))||productOwnerScopeCommitment({namespace,ownerDigest,salt})!==pin.ownerScopeCommitment||
 key===salt||key===ownerDigest||Object.entries(env).some(([k,v])=>k!=='DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET'&&/^(?:DYAD_|BLOB_)/.test(k)&&v===key)||Object.entries(env).some(([k,v])=>k!=='DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT'&&/^(?:DYAD_|BLOB_)/.test(k)&&v===salt))return null;
 return {pin,key,namespace,ownerDigest};
}
export function productMode(env,role='parent',pin=productReleasePin){
 const base=productTransportConfig(env,role,pin);if(!base)return null;
 const signed=pin.protocol==='dyad-native-pay-product-release-v1';
 const status=env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED==='1'&&(!signed||pin.status===true),writes=env.DYAD_NATIVE_PAY_PRODUCT_ENABLED==='1'&&(!signed||pin.writes===true),mode=signed?(writes?pin.mode:'off'):env.DYAD_NATIVE_PAY_PRODUCT_MODE;
 if(!status||!['active','recovery','off'].includes(mode)||writes&&mode==='off'||!writes&&mode!=='off')return null;
 return {...base,mode,writes,status,release:pin.release,capability:{version:productVersion,release:pin.release,mode:writes?mode:'recovery'}};
}
// Never open ordinary writes to mount the product route, even when status-only.
export function productIsolation(url,method,config){
 if(!config||!url.pathname.startsWith('/api/'))return false;
 if(url.origin!==productParent)return true;
 if(url.pathname===productPath)return method!=='POST';
 return false; // existing manual deployment-wide fence remains authoritative.
}
const mac=(key,bytes)=>createHmac('sha256',Buffer.from(key,'hex')).update(bytes).digest('hex');
const authentic=(key,bytes,sig)=>hash(sig)&&timingSafeEqual(Buffer.from(mac(key,bytes),'hex'),Buffer.from(sig,'hex'));
export const signProductResponse=(key,frame)=>({...frame,mac:mac(key,productResponseMacBytes(frame))});
export async function productJson(res,cap=maxProductBody){
 need(/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type')??''));
 const reader=res.body?.getReader();need(reader);let size=0;const parts=[];
 try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>cap){await reader.cancel();throw Error('body-too-large');}parts.push(value);}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,size)));
 }finally{reader.releaseLock();}
}
const idOK=(p,c)=>owner(p.owner)&&scopeId(p.owner)===c.ownerDigest&&hash(p.sessionBinding)&&p.release===c.release&&/^[A-Za-z0-9_-]{22,1024}$/.test(p.credentialId??'')&&/^[A-Za-z0-9_-]{43}$/.test(p.verificationVersion??'');
export function createProductEndpoint({config,current,stpCurrent,serviceFor,fetcher=fetch,clock=Date.now}){
 if(!config||typeof current!=='function'||typeof serviceFor!=='function'||!hash(config.pin.signerPublicKey))return null;
 const verifyJwt=createManualSignerJwtVerifier({pin:config.pin,fetcher,now:clock,audience:productAudience});if(!verifyJwt)return null;
 const key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(config.pin.signerPublicKey,'hex')]),format:'der',type:'spki'});
 return async req=>{
  const url=new URL(req.url),headers={'cache-control':'no-store, private','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
  let stage='route',phase='unknown',jwtReason='';
  try{
   need(url.origin===productParent&&url.pathname===productPath&&!url.search&&req.method==='POST'&&![...req.headers.keys()].some(k=>['origin','cookie','referer','authorization','x-dyad-native-manual-oidc','x-dyad-native-manual-owner-oidc','x-dyad-native-intent-oidc','x-dyad-native-pay-transaction-oidc','x-dyad-bootstrap-probe-oidc'].includes(k)||k.startsWith('sec-fetch-')));
   stage='jwt';
   const still=await verifyJwt(req.headers.get(productHeader),r=>{jwtReason=r;});need(typeof still==='function');
   stage='body';
   const len=req.headers.get('content-length');need(len===null||/^\d+$/.test(len)&&Number(len)<=maxProductBody);
   const wire=await productJson(req);need(exact(wire,['version','phase','issuedAt','payload','mac'])&&wire.version===productTransportVersion&&productPhases.includes(wire.phase)&&Number.isSafeInteger(wire.issuedAt)&&wire.issuedAt<=clock()+1000&&clock()-wire.issuedAt<=5000&&authentic(config.key,productRequestMacBytes(wire),wire.mac));
   phase=wire.phase;
   stage='config';
   const isStp=wire.phase.startsWith('stp-'),readOnly=wire.phase==='status'||wire.phase==='stp-status',admittedConfig=isStp?await stpCurrent?.():config;need(admittedConfig?.status&&admittedConfig.key===config.key&&admittedConfig.pin.signerPublicKey===config.pin.signerPublicKey);
   stage='signature';
   const {signerSignature,...payload}=wire.payload;need(typeof signerSignature==='string'&&/^[a-f0-9]{128}$/.test(signerSignature)&&idOK(payload,admittedConfig)&&verify(null,productSignerSignatureBytes(wire.phase,wire.issuedAt,payload),key,Buffer.from(signerSignature,'hex')));
   const admitted=canonical(wire),admittedPayload=canonical(payload),deadline=wire.issuedAt+(wire.phase.endsWith('quote')||wire.phase.endsWith('status')||wire.phase.endsWith('reserve')?35000:15000);
   const guard=async()=>{const c=isStp?await stpCurrent?.():await current();need(c?.status&&c.release===admittedConfig.release&&c.key===config.key&&c.ownerDigest===config.ownerDigest&&c.pin.signerPublicKey===config.pin.signerPublicKey&&(!isStp||c.recordDigest===admittedConfig.recordDigest)&&still()&&clock()<deadline&&canonical(wire)===admitted&&canonical(payload)===admittedPayload&&idOK(payload,c)&&(readOnly||c.writes&&c.mode===admittedConfig.mode));};
   stage='guard';await guard();
   stage='service';const svc=await serviceFor({phase:wire.phase,guard,deadline,requestDigest:wire.mac});need(typeof svc==='function');
   stage='execute';const result=await svc(wire.phase,payload,guard);
   stage='post-guard';await guard();
   stage='response';
   const frame={version:productTransportVersion,phase:wire.phase,issuedAt:clock(),requestMac:wire.mac,result},response=signProductResponse(config.key,frame);
   need(Buffer.byteLength(JSON.stringify(response))<=maxProductBody);return Response.json(response,{headers});
  }catch{
   console.warn('native-pay-product-denied',phase,stage==='jwt'&&jwtReason?'jwt:'+jwtReason:stage);
   return Response.json({code:'native-pay-product-denied'},{status:403,headers});
  }
 };
}
