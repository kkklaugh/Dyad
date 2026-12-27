// STP authority is a separately signed scope, never inferred from a Pay
// release or an environment flag. Existing Pay v1 manifest remains unchanged.
import {createHash,createPublicKey,verify} from 'node:crypto';
import {shapeProductRelease,productReleaseSelf,productReleasePath,productReleaseReadAudience,productReleaseReadHeader} from './v2.pay-product-release.mjs';
import {stpCanonical,stpHash,stpExact,stpActions} from './v2.stp-product-wire.mjs';
export const stpReleaseProtocol='dyad-native-stp-product-release-v1';
export const stpOperatorPin='9513e7b643d969e88644d1d3a847c95c49864e77405c989cb6c467e2a8a40b88';
const fields=['protocol','release','pair','revision','issuedAt','expiresAt','network','kind','actions','status','mode'];
const hex=(x,n)=>typeof x==='string'&&x.length===n&&/^[a-f0-9]+$/.test(x);
const digest=x=>createHash('sha256').update(stpCanonical(x)).digest('hex');
const int=x=>Number.isSafeInteger(x)&&x>=0;
const need=x=>{if(!x)throw Error('stp-release-denied');};
const pairKeys=['release','network','ownerId','ownerSlug','parentProjectId','parentDeploymentId','parentCommitSha','parentOrigin','parentRef','parentEnvironment','signerProjectId','signerProjectSlug','signerDeploymentId','signerSourceSha256','signerOrigin','signerEnvironment','audience','ownerScopeCommitment','signerOwnerScopeCommitment','signerPublicKey'];
export function stpPair(m){need(shapeProductRelease(m));return digest([stpReleaseProtocol,'pair',...pairKeys.map(k=>m[k])]);}
export const stpReleaseBytes=m=>Buffer.from(stpCanonical([stpReleaseProtocol,m]),'utf8');
export function shapeStpRelease(m){
 return stpExact(m,fields)&&m.protocol===stpReleaseProtocol&&stpHash(m.release)&&stpHash(m.pair)&&int(m.revision)&&m.revision>0&&int(m.issuedAt)&&int(m.expiresAt)&&m.expiresAt>m.issuedAt&&m.expiresAt-m.issuedAt<=900000&&m.network==='preprod'&&m.kind==='stake-to-perk'&&Array.isArray(m.actions)&&m.actions.length===2&&m.actions.every((x,i)=>x===stpActions[i])&&typeof m.status==='boolean'&&['active','recovery','off'].includes(m.mode)&&(m.status||m.mode==='off');
}
export const validStpReleaseEnvelope=e=>stpExact(e,['manifest','signature'])&&shapeStpRelease(e.manifest)&&hex(e.signature,128);
export const validStpReleaseFloor=x=>stpExact(x,['release','pair','revision','digest','rank'])&&stpHash(x.release)&&stpHash(x.pair)&&stpHash(x.digest)&&int(x.revision)&&x.revision>0&&int(x.rank)&&x.rank<=3;
export function stpReleaseFloor(e){need(validStpReleaseEnvelope(e));const m=e.manifest;return {release:m.release,pair:m.pair,revision:m.revision,digest:digest(e),rank:!m.status?0:m.mode==='off'?1:m.mode==='recovery'?2:3};}
export function nextStpReleaseFloor(old,next){
 if(!validStpReleaseFloor(next))return null;
 if(old==null)return next;
 if(!validStpReleaseFloor(old)||old.release!==next.release||old.pair!==next.pair||old.revision>next.revision||old.rank<next.rank)return null;
 if(old.revision===next.revision)return old.digest===next.digest?old:null;
 return next;
}
export function stpAllows(m,action){return shapeStpRelease(m)&&m.status&&stpActions.includes(action)&&(m.mode==='active'||m.mode==='recovery'&&action==='exit');}
export function createStpReleaseReader({role,env,origin,readVerifiedPair,readEnvelope,admitFloor,operatorPublicKey=stpOperatorPin,clock=Date.now}={}){
 if(!stpHash(operatorPublicKey)||![readVerifiedPair,readEnvelope,admitFloor,clock].every(f=>typeof f==='function'))return null;
 const key=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(operatorPublicKey,'hex')]),format:'der',type:'spki'});
 let observed=null;
 async function read(){
  try{
   const pair=await readVerifiedPair(),e=await readEnvelope(),m=e?.manifest;
   need(pair?.manifest&&stpHash(pair.digest)&&productReleaseSelf(pair.manifest,role,env,origin)&&validStpReleaseEnvelope(e)&&m.pair===stpPair(pair.manifest)&&verify(null,stpReleaseBytes(m),key,Buffer.from(e.signature,'hex')));
   const fresh=()=>m.issuedAt<=clock()+1000&&m.expiresAt>clock()&&pair.manifest.issuedAt<=clock()+1000&&pair.manifest.expiresAt>clock();
   need(fresh());const floor=stpReleaseFloor(e);
   need(nextStpReleaseFloor(observed,floor)&&await admitFloor(floor)===true&&fresh()&&nextStpReleaseFloor(observed,floor));
   const again=await readVerifiedPair();need(again?.digest===pair.digest&&fresh());observed=floor;
   return Object.freeze({manifest:Object.freeze({...m,actions:Object.freeze([...m.actions])}),signature:e.signature,digest:floor.digest,pairDigest:pair.digest,pair:again});
  }catch{return null;}
 }
 return Object.freeze({read,async assert(previous,permission){
  const r=await read();return Boolean(r&&r.digest===previous?.digest&&r.pairDigest===previous?.pairDigest&&r.manifest.status&&(permission==='status'||stpAllows(r.manifest,permission)));
 }});
}

// Domain-separated adjunct read on the existing protected server route.
export const stpReleaseReadVersion='dyad-native-stp-product-release-read-v1';
export const stpReleaseReadBytes=({version,issuedAt,nonce})=>Buffer.from(stpCanonical([version,issuedAt,nonce]));
export const stpReleaseReplyBytes=({version,issuedAt,nonce,envelope})=>Buffer.from(stpCanonical([version,issuedAt,nonce,envelope]));
