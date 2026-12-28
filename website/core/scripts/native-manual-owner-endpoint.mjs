// Detached source-only fixed S2S endpoint for personally authorized manual owner test.
// No route mount, no private keys, no server transaction signature or submission.
import {createPublicKey,verify as verifyRSA} from 'node:crypto';
import {nativeManualParent,nativeManualSigner,nativeManualAudience,nativeManualPath,nativeManualHeader,nativeManualTransportSecretEnv,nativeManualOwnerPin,manualHash,manualRequestCap,manualResponseCap,verifyNativeManualRequest,verifyNativeManualCompletion,manualPhaseCompletionMs,makeNativeManualResponse,manualAttemptBytes} from './native-manual-owner-wire.mjs';
import {nativeManualScope} from './native-manual-owner-scope.mjs';
const signerProjectId='prj_hmy6aB9OSEPxGFx52cJes1zDKoQp',deployment=x=>typeof x==='string'&&/^dpl_[A-Za-z0-9]{12,80}$/.test(x),slug=x=>typeof x==='string'&&/^[a-z0-9][a-z0-9_-]{0,79}$/.test(x);
const need=x=>{if(!x)throw Error('native-manual-denied');};
const headers={'cache-control':'no-store, private','content-type':'application/json; charset=utf-8','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const response=(x,s)=>new Response(JSON.stringify(x),{status:s,headers});
const browser=h=>[...h.keys()].some(k=>k==='origin'||k==='cookie'||k==='referer'||k==='authorization'||k.startsWith('sec-fetch-'));
const rawToken=x=>typeof x==='string'&&x.length<=16384&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(x);
function canonicalB64(s){
 need(typeof s==='string'&&s.length>0&&/^[A-Za-z0-9_-]+$/.test(s));const b=Buffer.from(s,'base64url');need(b.toString('base64url')===s);return b;
}
async function boundedJson(body,max){
 const reader=body?.getReader();need(reader);let size=0;const parts=[];
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();throw Error('native-intent-denied');}parts.push(value);}const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,size));return JSON.parse(raw);}
 finally{reader.releaseLock();}
}
// Independent Vercel RS256/JWKS validation. The platform trusted-source
// admission alone is NEVER accepted. No request-derived discovery/JWKS URL.
const jwksCache=new WeakMap(),jwksTtlMs=300000;
export function createManualSignerJwtVerifier({pin,fetcher=fetch,now=Date.now,audience=nativeManualAudience}){
 if(!audience||!pin||!slug(pin.ownerSlug)||pin.signerProjectId!==signerProjectId||pin.audience!==audience||!deployment(pin.signerDeploymentId))return null;
 const issuer='https://oidc.vercel.com/'+pin.ownerSlug,jwks=issuer+'/.well-known/jwks';
 const getCacheMap=()=>{
  let map=jwksCache.get(fetcher);
  if(!map){map=new Map();jwksCache.set(fetcher,map);}
  return map;
 };
 const loadKeys=async(forceRefresh=false)=>{
  const map=getCacheMap(),cached=map.get(jwks),t=now();
  if(!forceRefresh&&cached&&t>=cached.fetchedAt&&t-cached.fetchedAt<jwksTtlMs)return {keys:cached.keys,fromCache:true};
  const res=await fetcher(jwks,{method:'GET',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000),headers:{accept:'application/json'}});
  need(res.ok&&/^application\/json(?:\s*;|$)/i.test(res.headers.get('content-type')??''));
  const keys=await boundedJson(res.body,65536);need(Array.isArray(keys?.keys)&&keys.keys.length>0&&keys.keys.length<=16);
  if(!map.has(jwks)&&map.size>=8)map.delete(map.keys().next().value);
  map.set(jwks,{fetchedAt:now(),keys:keys.keys});
  return {keys:keys.keys,fromCache:false};
 };
 const verifyWithKeys=(keys,kid,parts,sig)=>{
  try{
   const matched=keys.filter(k=>k?.kid===kid);if(matched.length!==1)return false;
   const jwk=matched[0];
   if(jwk.kty!=='RSA'||(jwk.use!==undefined&&jwk.use!=='sig')||(jwk.alg!==undefined&&jwk.alg!=='RS256')||typeof jwk.n!=='string'||typeof jwk.e!=='string'||Object.hasOwn(jwk,'d'))return false;
   const key=createPublicKey({key:jwk,format:'jwk'});
   if(key.asymmetricKeyType!=='rsa'||key.asymmetricKeyDetails.modulusLength<2048||key.asymmetricKeyDetails.modulusLength>4096)return false;
   return verifyRSA('RSA-SHA256',Buffer.from(parts[0]+'.'+parts[1]),key,sig);
  }catch{return false;}
 };
 return async (token,onReject)=>{
  let reason='format';
  try{
   if(token==null||token===''){reason='missing';need(false);}
   need(typeof token==='string'&&token.length<=16384);
   const parts=token.split('.');need(parts.length===3);
   const [a,b,c]=parts.map(canonicalB64),header=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(a)),claims=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(b));
   reason='header';
   need(header&&header.typ==='JWT'&&header.alg==='RS256'&&typeof header.kid==='string'&&/^[A-Za-z0-9_.-]{1,128}$/.test(header.kid)&&Object.keys(header).every(k=>['typ','alg','kid'].includes(k)));
   // Vercel exchanges the original function token into a custom
   // audience: outer iat is refreshed, original nbf/exp are preserved.
   // Require a fresh exchange and both lifetimes within the documented 2h.
   const validTime=()=>{const n=Math.floor(now()/1000),int=v=>Number.isSafeInteger(v)&&v>=0;return int(claims.iat)&&int(claims.nbf)&&int(claims.exp)&&claims.iat<=n+5&&claims.nbf<=n+5&&n-claims.iat<=60&&claims.exp>n&&claims.exp>claims.iat&&claims.exp>claims.nbf&&claims.nbf<=claims.iat+5&&claims.exp-claims.iat<=7200&&claims.exp-claims.nbf<=7200;};
   reason='format';
   need(claims&&typeof claims==='object'&&!Array.isArray(claims));
   reason='audience';
   need(claims.aud===pin.audience);
   reason='pin';
   need(claims.iss===issuer&&claims.sub==='owner:'+pin.ownerSlug+':project:'+pin.signerProjectSlug+':environment:production'&&claims.owner===pin.ownerSlug&&claims.owner_id===pin.ownerId&&claims.project===pin.signerProjectSlug&&claims.project_id===pin.signerProjectId&&claims.deployment_id===pin.signerDeploymentId&&claims.environment==='production'&&!Object.hasOwn(claims,'user_id')&&!Object.hasOwn(claims,'custom_environment_id'));
   reason='expiry';
   need(validTime());
   reason='jwks';
   let {keys,fromCache}=await loadKeys(false);
   reason='signature';
   let ok=verifyWithKeys(keys,header.kid,parts,c);
   if(!ok&&fromCache){reason='jwks';({keys}=await loadKeys(true));reason='signature';ok=verifyWithKeys(keys,header.kid,parts,c);}
   if(!ok){onReject?.('signature');return false;}
   if(!validTime()){onReject?.('expiry');return false;}
   return validTime;
  }catch{onReject?.(reason);return false;}
 };
}

export function nativeManualEndpointMode(env,origin,scope,pin=nativeManualOwnerPin){
 const resolved=nativeManualScope(env,origin,scope,pin,{statusOnly:true});
 if(!resolved||pin.signerOrigin!==nativeManualSigner||pin.signerProjectId!==signerProjectId||!deployment(pin.signerDeploymentId)||!slug(pin.ownerSlug)||!slug(pin.signerProjectSlug)||!/^team_[A-Za-z0-9]{12,80}$/.test(pin.ownerId??'')||pin.audience!==nativeManualAudience||!manualHash(pin.signerAttemptPublicKey))return null;
 const key=env[nativeManualTransportSecretEnv];if(!manualHash(key)||Object.entries(env).some(([k,v])=>k!==nativeManualTransportSecretEnv&&/^(?:DYAD_|BLOB_)/.test(k)&&v===key))return null;return {pin:resolved,key};
}
export function createNativeManualEndpoint({mode,serviceFor,authorize,currentSigner,verifyLocalJournalAttestation,fetcher=fetch,now=Date.now,measureQuoteRead}={}){
 if(!mode||![serviceFor,authorize,currentSigner,verifyLocalJournalAttestation].every(x=>typeof x==='function'))return null;
 const jwt=createManualSignerJwtVerifier({pin:mode.pin,fetcher,now});if(!jwt)return null;
 const signerKey=createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(mode.pin.signerAttemptPublicKey,'hex')]),format:'der',type:'spki'});
 return async req=>{
  const u=new URL(req.url);if(u.origin!==nativeManualParent||u.pathname!==nativeManualPath||u.search||req.method!=='POST')return response({code:'native-manual-paused'},503);
  if(browser(req.headers)||req.headers.has('x-dyad-native-intent-oidc')||req.headers.has('x-dyad-bootstrap-probe-oidc')||req.headers.has('x-dyad-native-pay-transaction-oidc')||!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type')??''))return response({code:'native-manual-denied'},403);
  const custom=req.headers.get(nativeManualHeader),trusted=req.headers.get('x-vercel-trusted-oidc-idp-token');
  const started=now();let stage='jwt',quoteStage=null;
  // Private fixed failure stage only, never body, header, proof or wallet.
  const safeStages=new Set(['jwt','admission','scope','quote-proof','quote-catalog','quote-head','quote-snapshot','quote-builder','quote-guard','quote-refs','quote-reserve','quote-committed','quote-provider-retry','response']);
  const observe=next=>{
   if(safeStages.has(next)){
    stage=next;
    if(next.startsWith('quote-')&&next!=='quote-provider-retry')quoteStage=next;
   }
  };
  const denied=()=>{const elapsed=Math.max(0,now()-started);console.warn('native-manual-phase-denied',stage,elapsed<5000?'lt5s':elapsed<15000?'5to15s':elapsed<35000?'15to35s':'ge35s');return response({code:'native-manual-denied'},403);};
  if(!rawToken(custom)||trusted!==null&&!rawToken(trusted))return denied();
  const jwtStillValid=await jwt(custom);if(typeof jwtStillValid!=='function')return denied();stage='admission';
  try{
   const length=req.headers.get('content-length');need(length===null||/^\d+$/.test(length)&&Number(length)<=manualRequestCap);
   const envelope=await boundedJson(req.body,manualRequestCap),x=verifyNativeManualRequest(envelope,{key:mode.key,now}),p=x.payload;
   // Exactly one verified immutable JWT per request, not a cross-request cache.
   // Each checkpoint rechecks its signed claims' time, original HMAC bytes,
   // completion deadline, current signer and separately scoped owner flags.
   const admittedMac=envelope.mac;const admittedRequest=JSON.stringify(envelope);
   const guard=async()=>{need(envelope.mac===admittedMac&&JSON.stringify(envelope)===admittedRequest);verifyNativeManualCompletion(envelope,{key:mode.key,now});need(jwtStillValid()&&await authorize(x.phase,p)===true&&await currentSigner(x.phase,p)===true);verifyNativeManualCompletion(envelope,{key:mode.key,now});need(jwtStillValid());};
   stage='scope';await guard();
   // Exact local signer-server journal attestation; never accept raw
   // witness, signed transaction or raw subject credential in parent.
   const verifyAttemptAttestation=async (a,bytes)=>{
    try{return x.phase==='attempt'&&a===p&&Buffer.from(bytes).equals(manualAttemptBytes(p))&&verifyRSA(null,bytes,signerKey,Buffer.from(p.attestation,'hex'))&&await verifyLocalJournalAttestation(p)===true;}catch{return false;}
   };
   let measurements=0;
   const measure=entry=>{
    if(x.phase==='quote'&&typeof measureQuoteRead==='function'&&measurements++<16)measureQuoteRead({...entry,stage:quoteStage??stage});
   };
   const svc=await serviceFor({phase:x.phase,payload:p,guard,verifyAttemptAttestation,observe,measure,deadline:x.issuedAt+manualPhaseCompletionMs(x.phase)});need(svc&&typeof svc[x.phase]==='function');
   const result=await svc[x.phase](p);await guard();
   stage='response';const out=makeNativeManualResponse(envelope,result,{key:mode.key,now});need(Buffer.byteLength(JSON.stringify(out))<=manualResponseCap);return response(out,200);
  }catch{return denied();}
 };
}
