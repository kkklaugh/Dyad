// Shared server-only verifier. Operator offline key is never a runtime secret.
// The default null pin forbids activation independently of all environment flags.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {productCanonical,productParent,productSigner,productAudience} from './v2.pay-product-transport.mjs';
export const productReleaseOperatorPin='8cc4c2e806811387971eff650c09d7bb22d42ba0500772aadd5b26212e421d71';
export const productReleaseProtocol='dyad-native-pay-product-release-v1';
export const productReleasePath='/api/v2/evergreen/native-pay-product-release';
const fields=['protocol','revision','issuedAt','expiresAt','release','network','ownerId','ownerSlug','parentProjectId','parentDeploymentId','parentCommitSha','parentOrigin','parentRef','parentEnvironment','signerProjectId','signerProjectSlug','signerDeploymentId','signerSourceSha256','signerOrigin','signerEnvironment','audience','ownerScopeCommitment','signerOwnerScopeCommitment','signerPublicKey','mode','status','writes'];
const immutable=fields.filter(k=>!['revision','issuedAt','expiresAt','mode','status','writes'].includes(k));
const exact=(x,ks)=>!!x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===ks.length&&ks.every(k=>Object.hasOwn(x,k));
const hex=(x,n)=>typeof x==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(x);
const int=x=>Number.isSafeInteger(x)&&x>=0;
const dpl=x=>typeof x==='string'&&/^dpl_[A-Za-z0-9]{12,80}$/.test(x);
const need=x=>{if(!x)throw Error('product-release-denied');};
const digest=x=>createHash('sha256').update(productCanonical(x)).digest('hex');
export const productReleaseBytes=m=>Buffer.from(productCanonical([productReleaseProtocol,m]),'utf8');
const rank=m=>m.status!==true?0:m.writes!==true?1:m.mode==='recovery'?2:3;
export function shapeProductRelease(m){
 return exact(m,fields)&&m.protocol===productReleaseProtocol&&int(m.revision)&&m.revision>0&&int(m.issuedAt)&&int(m.expiresAt)&&m.expiresAt>m.issuedAt&&m.expiresAt-m.issuedAt<=900000&&hex(m.release,64)&&m.network==='preprod'&&m.ownerId==='team_6rs1KeTK7oIfAiubUPSel9pp'&&m.ownerSlug==='uni-ser-vity'&&m.parentProjectId==='prj_EYivUZaVUygMTVNrrihY5OFMLzhj'&&dpl(m.parentDeploymentId)&&hex(m.parentCommitSha,40)&&m.parentOrigin===productParent&&m.parentRef==='main'&&m.parentEnvironment==='production'&&m.signerProjectId==='prj_hmy6aB9OSEPxGFx52cJes1zDKoQp'&&m.signerProjectSlug==='dyad-native-wallet-preprod'&&dpl(m.signerDeploymentId)&&m.signerDeploymentId!==m.parentDeploymentId&&hex(m.signerSourceSha256,64)&&m.signerOrigin===productSigner&&m.signerEnvironment==='production'&&m.audience===productAudience&&hex(m.ownerScopeCommitment,64)&&hex(m.signerOwnerScopeCommitment,64)&&hex(m.signerPublicKey,64)&&typeof m.status==='boolean'&&typeof m.writes==='boolean'&&['active','recovery','off'].includes(m.mode)&&(!m.writes?m.mode==='off':m.status&&m.mode!=='off');
}
export function productReleaseSelf(m,role,env,origin){
 if(role==='parent')return origin===m.parentOrigin&&env.VERCEL_PROJECT_ID===m.parentProjectId&&env.VERCEL_DEPLOYMENT_ID===m.parentDeploymentId&&env.VERCEL_ENV===m.parentEnvironment&&env.VERCEL_GIT_COMMIT_REF===m.parentRef&&env.VERCEL_GIT_COMMIT_SHA===m.parentCommitSha;
 if(role==='signer')return origin===m.signerOrigin&&env.VERCEL_PROJECT_ID===m.signerProjectId&&env.VERCEL_DEPLOYMENT_ID===m.signerDeploymentId&&env.VERCEL_ENV===m.signerEnvironment&&env.DYAD_NATIVE_SIGNER_SOURCE_SHA256===m.signerSourceSha256;
 return false;
}
export const validProductReleaseEnvelope=x=>exact(x,['manifest','signature'])&&shapeProductRelease(x.manifest)&&hex(x.signature,128);
export const validProductReleaseFloor=x=>exact(x,['release','revision','digest','scope','rank'])&&hex(x.release,64)&&int(x.revision)&&x.revision>0&&hex(x.digest,64)&&hex(x.scope,64)&&int(x.rank)&&x.rank<=3;
export function productReleaseFloor(envelope){
 const m=envelope.manifest;return {release:m.release,revision:m.revision,digest:digest(envelope),scope:digest(immutable.map(k=>m[k])),rank:rank(m)};
}
// One deployment pair and one release identity for the finite test; renewals
// may only maintain/downgrade permissions. Revocation never re-enables.
export function nextProductReleaseFloor(old,next){
 if(!validProductReleaseFloor(next))return null;
 if(old==null)return next;
 if(!validProductReleaseFloor(old)||next.release!==old.release||next.scope!==old.scope||next.revision<old.revision||next.rank>old.rank)return null;
 if(next.revision===old.revision)return next.digest===old.digest?old:null;
 return next;
}
export function createProductReleaseReader({role,env,origin,readEnvelope,admitFloor,operatorPublicKey=productReleaseOperatorPin,clock=Date.now}={}){
 if(!hex(operatorPublicKey,64)||typeof readEnvelope!=='function'||typeof admitFloor!=='function')return null;
 const key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(operatorPublicKey,'hex')]),format:'der',type:'spki'});
 let observed=null;
 async function read(){
  try{
   const e=await readEnvelope(),m=e?.manifest;need(validProductReleaseEnvelope(e)&&productReleaseSelf(m,role,env,origin)&&verify(null,productReleaseBytes(m),key,Buffer.from(e.signature,'hex')));
   const current=()=>m.issuedAt<=clock()+1000&&m.expiresAt>clock();
   need(current());const floor=productReleaseFloor(e);
   need(nextProductReleaseFloor(observed,floor)&&await admitFloor(floor)===true&&current()&&nextProductReleaseFloor(observed,floor));observed=floor;
   return Object.freeze({manifest:Object.freeze({...m}),signature:e.signature,digest:floor.digest});
  }catch{return null;}
 }
 return Object.freeze({read,assertRecord:async previous=>{const active=await read();return !!active&&active.digest===previous?.digest;},assertActive:async(previous,permission)=>{
  const active=await read();return !!active&&active.digest===previous?.digest&&active.manifest.status===true&&(permission==='status'||permission==='writes'&&active.manifest.writes===true);
 }});
}

export const productReleaseReadVersion='dyad-native-pay-product-release-read-v1';
export const productReleaseReadAudience=productParent+productReleasePath;
export const productReleaseReadHeader='x-dyad-native-pay-product-release-oidc';
export const productReleaseReadBytes=({version,issuedAt,nonce})=>Buffer.from(productCanonical([version,issuedAt,nonce]));
export const productReleaseReplyBytes=({version,issuedAt,nonce,envelope})=>Buffer.from(productCanonical([version,issuedAt,nonce,envelope]));
export const productTermsPath='/api/v2/evergreen/native-terms';
export const productTermsAudience=productParent+productTermsPath;
export const productTermsHeader='x-dyad-native-pay-product-terms-oidc';
