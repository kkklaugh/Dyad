// Synthetic only. Exact mounted parent, actual signer capability and DB floor
// methods with an in-memory query adapter, no deployment, network or funds.
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHash,createPublicKey,createPrivateKey,createHmac} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {productParent,productSigner,productAudience,productSignerSignatureBytes,productRequestMacBytes,productTransportVersion,productHeader} from '../extras/v2.pay-product-transport.mjs';
import {productReleaseProtocol,productReleaseBytes,productReleaseReadAudience,productReleaseReadVersion,productReleaseReadHeader,productReleaseReadBytes,productReleaseReplyBytes} from '../extras/v2.pay-product-release.mjs';
import {stpReleaseProtocol,stpReleaseBytes,stpPair,stpReleaseReadVersion,stpReleaseReadBytes,stpReleaseReplyBytes} from '../extras/v2.stp-product-release.mjs';
import {createProductReleaseParent,productReleasePublicationVersion} from '../core/scripts/native-pay-product-release-parent.mjs';
import {firstChargeSigningBytes} from '../core/scripts/native-pay-first-charge.mjs';
import {productOwnerScopeCommitment,createProductEndpoint} from '../core/scripts/native-pay-product-rail.mjs';
const h=(x,n=64)=>x.repeat(n),sha=x=>createHash('sha256').update(x).digest('hex'),now=1800000000000,owner='00'+h('1',112),ownerDigest=sha(owner),seed=h('a'),key=h('b'),salt=h('c'),signerSalt=h('d'),termsSecret=h('e'),namespace=h('1',32);
const issuer=createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),Buffer.from(seed,'hex')]),format:'der',type:'pkcs8'}),rawPub=k=>k.export({format:'der',type:'spki'}).subarray(-32).toString('hex');
const pairKey=generateKeyPairSync('ed25519'),stpKey=generateKeyPairSync('ed25519'),firstKey=generateKeyPairSync('ed25519'),operatorPublicKey=rawPub(pairKey.publicKey),stpPublicKey=rawPub(stpKey.publicKey);
const flags={DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED:'0',DYAD_NATIVE_PAY_PRODUCT_ENABLED:'0',DYAD_NATIVE_STP_PRODUCT_STATUS_ENABLED:'1',DYAD_NATIVE_STP_PRODUCT_ENABLED:'1',DYAD_NATIVE_MANUAL_OWNER_ENABLED:'0'};
const pEnv={...flags,VERCEL_PROJECT_ID:'prj_EYivUZaVUygMTVNrrihY5OFMLzhj',VERCEL_DEPLOYMENT_ID:'dpl_'+h('P',20),VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_GIT_COMMIT_SHA:h('a',40),DYAD_PAY_WALLET_V3_PREVIEW_ORIGIN:productParent,DYAD_PAY_WALLET_V3_WRITES:'0',DYAD_PAY_WALLET_V3_CHARGES:'0',DYAD_AUTOPAY_ENROLLMENT:'0',DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET:key,DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST:ownerDigest,DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT:salt,DYAD_AUTOPAY_CATALOG_NAMESPACE:namespace};
const sEnv={...flags,VERCEL_PROJECT_ID:'prj_hmy6aB9OSEPxGFx52cJes1zDKoQp',VERCEL_DEPLOYMENT_ID:'dpl_'+h('S',20),VERCEL_ENV:'production',DYAD_NATIVE_SIGNER_SOURCE_SHA256:h('6'),DYAD_NATIVE_SIGNER_ORIGIN:productSigner,DYAD_NATIVE_PARENT_ORIGIN:'https://stake-to-perk-preprod-git-staging-pay-wallet-v3-uni-ser-vity.vercel.app',DYAD_NATIVE_ENABLED:'1',DYAD_NATIVE_DB_URL:'synthetic-only',DYAD_NATIVE_DB_CA:'synthetic-only',DYAD_NATIVE_GOOGLE_CLIENT_ID:'fixture',DYAD_NATIVE_GOOGLE_CLIENT_SECRET:'fixture',DYAD_NATIVE_TERMS_SHARED_SECRET:termsSecret,DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET:key,DYAD_NATIVE_PAY_PRODUCT_SIGNER_SEED:seed,DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST:ownerDigest,DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT:signerSalt};
const release=h('f'),manifest={protocol:productReleaseProtocol,revision:1,issuedAt:now-1000,expiresAt:now+600000,release,network:'preprod',ownerId:'team_6rs1KeTK7oIfAiubUPSel9pp',ownerSlug:'uni-ser-vity',parentProjectId:pEnv.VERCEL_PROJECT_ID,parentDeploymentId:pEnv.VERCEL_DEPLOYMENT_ID,parentCommitSha:pEnv.VERCEL_GIT_COMMIT_SHA,parentOrigin:productParent,parentRef:pEnv.VERCEL_GIT_COMMIT_REF,parentEnvironment:'production',signerProjectId:sEnv.VERCEL_PROJECT_ID,signerProjectSlug:'dyad-native-wallet-preprod',signerDeploymentId:sEnv.VERCEL_DEPLOYMENT_ID,signerSourceSha256:sEnv.DYAD_NATIVE_SIGNER_SOURCE_SHA256,signerOrigin:productSigner,signerEnvironment:'production',audience:productAudience,ownerScopeCommitment:productOwnerScopeCommitment({namespace,ownerDigest,salt}),signerOwnerScopeCommitment:sha(JSON.stringify(['dyad-native-pay-product-signer-owner-v1',productSigner,productParent,sEnv.VERCEL_PROJECT_ID,release,ownerDigest,signerSalt])),signerPublicKey:rawPub(createPublicKey(issuer)),mode:'off',status:true,writes:false};
const stp={protocol:stpReleaseProtocol,release:h('9'),pair:stpPair(manifest),revision:1,issuedAt:now-1000,expiresAt:now+600000,network:'preprod',kind:'stake-to-perk',actions:['join','exit'],status:true,mode:'active'};
const pairSign=m=>({manifest:m,signature:sign(null,productReleaseBytes(m),pairKey.privateKey).toString('hex')}),stpSign=m=>({manifest:m,signature:sign(null,stpReleaseBytes(m),stpKey.privateKey).toString('hex')});
let state={nativePayProductRelease:pairSign(manifest),nativeStpProductRelease:stpSign(stp)},version=1;let gets=0,heads=0,puts=0;
const store={read:async({forWrite=false}={})=>{gets++;if(forWrite)heads++;return {state:structuredClone(state),version};},write:async(v,s)=>{puts++;if(v!==version)return false;state=structuredClone(s);version++;return true;}};
// Publication fixture using same real signed pair/adjunct as mounted reader.
// A stale signed revision or CAS race must never overwrite a newer release.
const publication=(pair,stake=null,firstCharge=null,headers={})=>parent().release(new Request(productReleaseReadAudience,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify({version:productReleasePublicationVersion,pair,stp:stake,firstCharge})}));
const rsa=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...rsa.publicKey.export({format:'jwk'}),kid:'fixture',alg:'RS256',use:'sig'};
const jwt=aud=>{const t=Math.floor(now/1000),m={iss:'https://oidc.vercel.com/uni-ser-vity',aud,sub:'owner:uni-ser-vity:project:dyad-native-wallet-preprod:environment:production',owner:manifest.ownerSlug,owner_id:manifest.ownerId,project:manifest.signerProjectSlug,project_id:manifest.signerProjectId,deployment_id:manifest.signerDeploymentId,environment:'production',iat:t,nbf:t,exp:t+300},b=Buffer.from(JSON.stringify({typ:'JWT',alg:'RS256',kid:'fixture'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(m)).toString('base64url');return b+'.'+sign('RSA-SHA256',Buffer.from(b),rsa.privateKey).toString('base64url');};
const fetcher=async u=>{assert.equal(u,'https://oidc.vercel.com/uni-ser-vity/.well-known/jwks');return Response.json({keys:[jwk]});},clock=()=>now,parent=()=>createProductReleaseParent({env:pEnv,origin:productParent,store,operatorPublicKey,stpPublicKey,firstChargePublicKey:rawPub(firstKey.publicKey),clock,fetcher});
const mac=x=>createHmac('sha256',Buffer.from(key,'hex')).update(x).digest('hex');
async function readEnvelope(stake=false){const p={version:stake?stpReleaseReadVersion:productReleaseReadVersion,issuedAt:now,nonce:h('7')};p.mac=mac((stake?stpReleaseReadBytes:productReleaseReadBytes)(p));const r=await parent().release(new Request(productReleaseReadAudience,{method:'POST',headers:{'content-type':'application/json',[productReleaseReadHeader]:jwt(productReleaseReadAudience)},body:JSON.stringify(p)}));assert.equal(r.status,200,await r.clone().text());const x=await r.json();assert.equal(x.mac,mac((stake?stpReleaseReplyBytes:productReleaseReplyBytes)(x)));return x.envelope;}

// Already published durable floors. Explicitly keep old STP-only semantics.
import {productReleaseFloor} from '../extras/v2.pay-product-release.mjs';
import {stpReleaseFloor} from '../extras/v2.stp-product-release.mjs';
const firstAdmission=await parent().resolve();assert(firstAdmission&&firstAdmission.payAccess===false&&state.nativeStpProductReleaseFloor&&state.nativePayProductReleaseFloor===undefined);
gets=heads=puts=0;const access=await parent().resolve();assert(access&&access.payAccess===false);assert.deepEqual([gets,heads,puts],[1,0,0]);
assert(await access.check('status'));assert.deepEqual([gets,heads,puts],[2,0,0]);
gets=heads=puts=0;const stake=await parent().stpResolve();assert(stake?.writes);assert.deepEqual([gets,heads,puts],[1,0,0]);
assert(await stake.check('join'));assert.deepEqual([gets,heads,puts],[2,0,0]);
// Revocation must be noticed by the very next check; no cached decision.
const saved=structuredClone(state);state.nativeStpProductRelease=stpSign({...stp,revision:2,status:true,mode:'off'});state.nativeStpProductReleaseFloor=stpReleaseFloor(state.nativeStpProductRelease);
assert.equal(await stake.check('join'),false);assert.equal(gets,3);state=saved;
pEnv.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED='1';pEnv.DYAD_NATIVE_PAY_PRODUCT_ENABLED='1';state.nativePayProductRelease=pairSign({...manifest,revision:2,mode:'active',writes:true});state.nativePayProductReleaseFloor=productReleaseFloor(state.nativePayProductRelease);
gets=heads=puts=0;const payAccess=await parent().resolve();assert(payAccess?.config.writes);assert.deepEqual([gets,heads,puts],[1,0,0]);assert(await payAccess.check('writes'));assert.deepEqual([gets,heads,puts],[2,0,0]);
gets=heads=puts=0;await readEnvelope();assert.deepEqual([gets,heads,puts],[2,0,0]);
gets=heads=puts=0;await readEnvelope(true);assert.deepEqual([gets,heads,puts],[2,0,0]);
console.log('PASS real signed Pay/STP fresh coherent authority: resolve/check each 1 GET, release read 2 GET, zero HEAD/PUT for already published floors, next guard detects revocation.');
import {createRequestBlobStore} from '../core/scripts/blob-cas.mjs';
let g=0,hc=0,w=0,tag='W/"v1"',headTag='"v1"';
const sdk={get:async()=>{g++;return {statusCode:200,blob:{etag:tag,url:'https://fixture.invalid/catalog'},stream:new Response(JSON.stringify({fixture:true})).body};},head:async()=>{hc++;return {etag:headTag}},put:async(path,body,opts)=>{w++;assert.equal(opts.ifMatch,headTag);assert(opts.allowOverwrite===true);},BlobPreconditionFailedError:class extends Error{}};
const bs=createRequestBlobStore(sdk,{access:'private'},{path:'fixture',initial:()=>{throw Error('missing')},validate:s=>s});
const b1=await bs.read({forWrite:true});const b2=await bs.read({forWrite:true});assert.equal(b1.version,b2.version);assert.deepEqual([g,hc,w],[2,0,0]);assert.equal(await bs.write(b1.version,b1.state),true);assert.deepEqual([g,hc,w],[2,1,1]);
headTag='"v2"';assert.equal(await bs.write(b1.version,b1.state),false);assert.deepEqual([g,hc,w],[2,2,1]);await assert.rejects(()=>bs.write('"unknown"',b1.state));assert.equal(w,1);
// Legacy directory uses non-forWrite read, still gets strong CAS on write.
tag='W/"v2"';const legacy=await bs.read();assert.equal(await bs.write(legacy.version,legacy.state),true);assert.deepEqual([g,hc,w],[3,3,2]);
sdk.put=async()=>{throw new sdk.BlobPreconditionFailedError()};assert.equal(await bs.write(legacy.version,legacy.state),false);
console.log('PASS exact request store: ordinary and mutation reads GET only; observed matching strong HEAD immediately before PUT; mismatch/unobserved deny; legacy normal read write preserved.');
