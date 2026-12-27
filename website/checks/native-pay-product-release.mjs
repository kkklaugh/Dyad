import assert from 'node:assert/strict';
import {generateKeyPairSync,sign,createHmac} from 'node:crypto';
import {productParent,productSigner,productAudience} from '../extras/v2.pay-product-transport.mjs';
import {productReleaseProtocol,productReleaseOperatorPin,productReleaseBytes,productReleaseFloor,nextProductReleaseFloor,createProductReleaseReader,productReleasePath,productTermsPath,productReleaseReadAudience,productReleaseReadHeader,productReleaseReadVersion,productReleaseReadBytes,productReleaseReplyBytes} from '../extras/v2.pay-product-release.mjs';
import {createProductReleaseParent,productReleaseRoute} from '../core/scripts/native-pay-product-release-parent.mjs';
import {productOwnerScopeCommitment} from '../core/scripts/native-pay-product-rail.mjs';
const keys=generateKeyPairSync('ed25519'),pub=keys.publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex'),hex=(c,n=64)=>c.repeat(n);
let now=1_800_000_000_000;
const env={VERCEL_PROJECT_ID:'prj_EYivUZaVUygMTVNrrihY5OFMLzhj',VERCEL_DEPLOYMENT_ID:'dpl_'+hex('P',20),VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'staging-pay-wallet-v3',VERCEL_GIT_COMMIT_SHA:hex('a',40),DYAD_PAY_WALLET_V3_PREVIEW_ORIGIN:productParent,DYAD_NATIVE_MANUAL_OWNER_ENABLED:'0',DYAD_PAY_WALLET_V3_WRITES:'0',DYAD_PAY_WALLET_V3_CHARGES:'0',DYAD_AUTOPAY_ENROLLMENT:'0',DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET:hex('c'),DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST:hex('d'),DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT:hex('e'),DYAD_AUTOPAY_CATALOG_NAMESPACE:hex('1',32),DYAD_NATIVE_PAY_PRODUCT_ENABLED:'1',DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED:'1',DYAD_NATIVE_PAY_PRODUCT_MODE:'active'};
const manifest={protocol:productReleaseProtocol,revision:1,issuedAt:now,expiresAt:now+600000,release:hex('f'),network:'preprod',ownerId:'team_6rs1KeTK7oIfAiubUPSel9pp',ownerSlug:'uni-ser-vity',parentProjectId:env.VERCEL_PROJECT_ID,parentDeploymentId:env.VERCEL_DEPLOYMENT_ID,parentCommitSha:env.VERCEL_GIT_COMMIT_SHA,parentOrigin:productParent,parentRef:env.VERCEL_GIT_COMMIT_REF,parentEnvironment:'preview',signerProjectId:'prj_hmy6aB9OSEPxGFx52cJes1zDKoQp',signerProjectSlug:'dyad-native-wallet-preprod',signerDeploymentId:'dpl_'+hex('S',20),signerSourceSha256:hex('b'),signerOrigin:productSigner,signerEnvironment:'production',audience:productAudience,ownerScopeCommitment:productOwnerScopeCommitment({namespace:env.DYAD_AUTOPAY_CATALOG_NAMESPACE,ownerDigest:env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST,salt:env.DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT}),signerOwnerScopeCommitment:hex('2'),signerPublicKey:hex('3'),mode:'active',status:true,writes:true};
const signRecord=m=>({manifest:m,signature:sign(null,productReleaseBytes(m),keys.privateKey).toString('hex')});
let state={nativePayProductRelease:signRecord(manifest)},version=1,conflict=false;
const store={read:async()=>({state:structuredClone(state),version}),write:async(v,s)=>{if(conflict||v!==version)return false;state=structuredClone(s);version++;return true;}};
const rsa=generateKeyPairSync('rsa',{modulusLength:2048}),jwk={...rsa.publicKey.export({format:'jwk'}),kid:'fixture',alg:'RS256',use:'sig'};
const jwt=(aud=productReleaseReadAudience)=>{const t=Math.floor(now/1000),m={iss:'https://oidc.vercel.com/uni-ser-vity',aud,sub:'owner:uni-ser-vity:project:dyad-native-wallet-preprod:environment:production',owner:manifest.ownerSlug,owner_id:manifest.ownerId,project:manifest.signerProjectSlug,project_id:manifest.signerProjectId,deployment_id:manifest.signerDeploymentId,environment:'production',iat:t,nbf:t,exp:t+300},b=Buffer.from(JSON.stringify({typ:'JWT',alg:'RS256',kid:'fixture'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(m)).toString('base64url');return b+'.'+sign('RSA-SHA256',Buffer.from(b),rsa.privateKey).toString('base64url');};
const setup=(e=env)=>createProductReleaseParent({env:e,origin:productParent,store,operatorPublicKey:pub,clock:()=>now,fetcher:async url=>{assert.equal(url,'https://oidc.vercel.com/uni-ser-vity/.well-known/jwks');return Response.json({keys:[jwk]});}});
assert.equal(productReleaseOperatorPin,null);assert.equal(createProductReleaseParent({env,origin:productParent,store}),null);
assert.equal(productReleaseRoute(new URL(productParent+productReleasePath),'POST',env),false);
for(const [route,method,allowed] of [[productReleasePath,'POST',true],[productTermsPath,'GET',true],['/api/v2/evergreen/challenge','POST',true],['/api/v2/evergreen/prove','POST',true],['/api/v2/evergreen/quote','POST',false],['/api/v3/pay-wallet/charge-quote','POST',false],['/api/v3/pay-wallet/assemble','POST',false],['/api/v2/evergreen/register','POST',false]])assert.equal(productReleaseRoute(new URL(productParent+route),method,env,pub),allowed);
assert(!productReleaseRoute(new URL('https://immutable.vercel.app'+productReleasePath),'POST',env,pub));
assert.equal(await setup({...env,VERCEL_DEPLOYMENT_ID:'dpl_'+hex('X',20)}).resolve(),null);
conflict=true;assert.equal(await setup().resolve(),null);assert.equal(state.nativePayProductReleaseFloor,undefined);conflict=false;
const r=setup(),active=await r.resolve();assert(active.config.writes);assert(await active.check('writes'));assert(state.nativePayProductReleaseFloor.rank===3);
const read=async({badJwt=false,browser=false,badMac=false}={})=>{const x={version:productReleaseReadVersion,issuedAt:now,nonce:hex('5')},mac=bytes=>createHmac('sha256',Buffer.from(env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET,'hex')).update(bytes).digest('hex');x.mac=badMac?hex('0'):mac(productReleaseReadBytes(x));const r=await setup().release(new Request(productReleaseReadAudience,{method:'POST',headers:{'content-type':'application/json',[productReleaseReadHeader]:jwt(badJwt?'other':undefined),...(browser?{origin:productParent}:{})},body:JSON.stringify(x)}));if(r.ok){const reply=await r.json();assert.equal(reply.mac,mac(productReleaseReplyBytes(reply)));assert.equal(reply.nonce,x.nonce);return reply.envelope;}return null;};
assert(await read());assert.equal(await read({badJwt:true}),null);assert.equal(await read({browser:true}),null);assert.equal(await read({badMac:true}),null);
const initial=structuredClone(state.nativePayProductRelease),floor=structuredClone(state.nativePayProductReleaseFloor);
state.nativePayProductRelease={...initial,signature:hex('0',128)};assert.equal(await r.resolve(),null);assert.equal(await active.check('writes'),false);
state.nativePayProductRelease=signRecord({...manifest,revision:2,mode:'off',writes:false});
const status=await setup().resolve();assert(status.config.status);assert.equal(status.config.writes,false);assert.equal(await active.check('writes'),false);assert(await status.check('status'));assert.equal(await status.check('writes'),false);
state.nativePayProductRelease=initial;assert.equal(await setup().resolve(),null); // durable floor across fresh process
state.nativePayProductRelease=signRecord({...manifest,revision:3});assert.equal(await setup().resolve(),null); // no re-upgrade
state.nativePayProductRelease=signRecord({...manifest,revision:3,mode:'off',writes:false,signerDeploymentId:'dpl_'+hex('X',20)});assert.equal(await setup().resolve(),null);
state.nativePayProductRelease=signRecord({...manifest,revision:3,mode:'off',writes:false,status:false});assert.equal(await setup().resolve(),null);assert.equal((await read()).manifest.status,false);
state.nativePayProductRelease=signRecord({...manifest,revision:4,mode:'off',writes:false});assert.equal(await setup().resolve(),null); // fully revoked cannot re-enable status
const signerEnv={VERCEL_PROJECT_ID:manifest.signerProjectId,VERCEL_DEPLOYMENT_ID:manifest.signerDeploymentId,VERCEL_ENV:'production',DYAD_NATIVE_SIGNER_SOURCE_SHA256:manifest.signerSourceSha256};
let signerFloor=null;
const s=()=>createProductReleaseReader({role:'signer',env:signerEnv,origin:productSigner,operatorPublicKey:pub,clock:()=>now,readEnvelope:async()=>initial,admitFloor:async n=>{const next=nextProductReleaseFloor(signerFloor,n);if(!next)return false;signerFloor=next;return true;}});
assert.equal((await s().read()).manifest.release,manifest.release);now=manifest.expiresAt;assert.equal(await s().read(),null);assert.equal(nextProductReleaseFloor(floor,{...floor,revision:0}),null);
console.log('Signed post-deployment pair, static null denial, exact routes, wrong deploy, CAS conflict, forged signature, independent status downgrade and durable rollback/revoke, signer self and expiry PASS');
// Same real Vercel wrapper and generated live-entry with fixture-only static
// operator key, mock OIDC provider and exact versioned catalog I/O. No runtime
// test hook, real env, external provider or network.
if(process.argv.includes('--wrapper')){
 const {build}=await import('../google-src/node_modules/esbuild/lib/main.js');
 const {readFileSync,mkdtempSync,rmSync}=await import('node:fs');
 const {fileURLToPath,pathToFileURL}=await import('node:url');
 const {join}=await import('node:path');
 const keeperOperator=generateKeyPairSync('ed25519').publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex');
 const root=fileURLToPath(new URL('..',import.meta.url)),temp=mkdtempSync(join(root,'.work/release-wrapper-'));
 const absolute=p=>join(root,p);
 const wall=Date.now();now=wall;
 const signed=signRecord({...manifest,issuedAt:wall,expiresAt:wall+600000});
 state={version:'dyad-evergreen-v1',shops:[],consumed:[],joins:[],nativePayProductRelease:signed};version=1;
 const {reviewedPreviewPayWalletPin:p}=await import('../core/scripts/pay-wallet-v3-pins.mjs');
 for(const k of Object.keys(process.env))if(/^(DYAD_|BLOB_|VERCEL_)/.test(k))delete process.env[k];
 Object.assign(process.env,env,{VERCEL_BRANCH_URL:new URL(productParent).host,VERCEL_URL:'fixture-immutable.vercel.app',DYAD_AUTOPAY_ENABLED:'1',DYAD_AUTOPAY_TEST_PERIOD:'0',DYAD_PAY_WALLET_V3_UI:'1',DYAD_PAY_WALLET_V3_KEEPER_PAYMENT:p.keeperPayment,DYAD_PAY_WALLET_V3_POLICY:p.policy,DYAD_PAY_WALLET_V3_SCRIPT_ADDRESS:p.scriptAddress,DYAD_PAY_WALLET_V3_PREVIEW_SECRET:hex('8'),DYAD_CATALOG_STORE_ID:'fixturepublicstore',DYAD_EVERGREEN_PREVIEW_STORE_ID:'fixtureprivatestore',DYAD_NATIVE_TERMS_ENABLED:'1',DYAD_NATIVE_TERMS_SHARED_SECRET:hex('9'),DYAD_PAY_WALLET_V3_PREVIEW_KEEPER_TOKEN:hex('6')});
 globalThis.__releaseFixtureStore=store;globalThis.fetch=async url=>{assert.equal(url,'https://oidc.vercel.com/uni-ser-vity/.well-known/jwks');return Response.json({keys:[jwk]});};
 try{
  await build({entryPoints:[absolute('api/dyad.mjs')],outfile:join(temp,'wrapper.mjs'),bundle:true,format:'esm',platform:'node',target:'node24',banner:{js:'import{createRequire as fixtureCreateRequire}from"node:module";const require=fixtureCreateRequire(import.meta.url);'},nodePaths:[absolute('google-src/node_modules'),absolute('gate/node_modules'),absolute('../off-chain/node_modules')],plugins:[{name:'fixture-only',setup(b){
    b.onResolve({filter:/^\.\.\/dist\/index\.js$/},a=>a.importer===absolute('api/dyad.mjs')?{path:absolute('.work/off-chain/scripts/live-entry.mjs')}:undefined);
    b.onResolve({filter:/^@vercel\/oidc$/},()=>({path:'oidc',namespace:'fixture'}));
    b.onResolve({filter:/^\.\.\/(runtime\/production\.mjs|server\/(member-gate\.mjs|google-api\.cjs))$/},a=>a.importer===absolute('api/dyad.mjs')?{path:'blocked',namespace:'fixture'}:undefined);
    b.onLoad({filter:/.*/,namespace:'fixture'},a=>({contents:a.path==='oidc'?'export const getVercelOidcToken=async()=> "fixture";':'export const realGate=()=>{throw Error("unexpected route")};export default {fetch:realGate,googleWalletApi:realGate};',loader:'js'}));
    b.onLoad({filter:/v2\.pay-product-release\.mjs$/},a=>({contents:readFileSync(a.path,'utf8').replace('productReleaseOperatorPin=null','productReleaseOperatorPin='+JSON.stringify(pub)),loader:'js'}));
    b.onLoad({filter:/native-pay-first-charge\.mjs$/},a=>({contents:readFileSync(a.path,'utf8').replace('firstChargeOperatorPin=null','firstChargeOperatorPin='+JSON.stringify(keeperOperator)),loader:'js'}));
    b.onLoad({filter:/shared-directory\.mjs$/},a=>({contents:readFileSync(a.path,'utf8').replace('export function privateStore(', 'function unusedPrivateStore(')+'\nexport function privateStore(){return globalThis.__releaseFixtureStore;}\n',loader:'js'}));
  }}]});
  const wrapper=(await import(pathToFileURL(join(temp,'wrapper.mjs')).href)).default;
  const request=async(path,method='POST',body={},headers={},origin=productParent)=>wrapper.fetch(new Request(new URL('/api/dyad?__dyad_path='+path,origin),{method,headers:{'content-type':'application/json',...(method==='POST'?{origin}:{}),...headers},...(method==='POST'?{body:JSON.stringify(body)}:{})}));
  // Valid owner digest from synthetic Cardano public payment/stake identity.
  // Reconfigure fixture before signed pointer read; never use any real address.
  const owner='00'+'1'.repeat(56)+'2'.repeat(56);
  const {createHash}=await import('node:crypto');process.env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST=createHash('sha256').update(owner).digest('hex');
  state.nativePayProductRelease=signRecord({...signed.manifest,ownerScopeCommitment:productOwnerScopeCommitment({namespace:env.DYAD_AUTOPAY_CATALOG_NAMESPACE,ownerDigest:process.env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST,salt:env.DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT})});
  assert.equal((await request('/api/v2/evergreen/challenge','POST',{operation:'pay-portfolio',address:owner})).status,200);
  assert.equal((await request('/api/v2/evergreen/challenge','POST',{operation:'register',address:owner})).status,403);
  assert.equal((await request('/api/v2/evergreen/prove','POST',{challenge:'fake',signature:'fake'})).status,403);
  assert.equal((await request('/api/v2/evergreen/quote')).status,503);
  assert.equal((await request('/api/v3/pay-wallet/charge-quote')).status,503);
  assert.equal((await request('/api/v3/pay-wallet/assemble')).status,503);
  const keeperHdr={'x-dyad-keeper-token':process.env.DYAD_PAY_WALLET_V3_PREVIEW_KEEPER_TOKEN};
  // Exact keeper-only exception is mounted, but no independent permit means
  // no quote, assemble or dispatch authority, even with valid keeper token.
  assert.equal((await request('/api/v3/pay-wallet/charge-quote','POST',{},keeperHdr)).status,409);
  assert.equal((await request('/api/v3/pay-wallet/assemble','POST',{},keeperHdr)).status,409);
  assert.equal((await request('/api/v3/pay-wallet/charge-quote','POST',{}, {'x-dyad-keeper-token':hex('7')})).status,404);
  assert.equal((await request('/api/v3/pay-wallet/charge-quote','POST',{}, {...keeperHdr,'sec-fetch-site':'same-origin'})).status,503);
  assert.equal((await request('/api/v3/pay-wallet/charge-quote','POST',{},keeperHdr,'https://fixture-immutable.vercel.app')).status,503);
  assert.equal(state.nativePayFirstChargeUses,undefined);
  assert.equal((await request('/api/v2/evergreen/challenge','POST',{operation:'pay-portfolio',address:owner},{},'https://fixture-immutable.vercel.app')).status,503);
  const {productTermsAudience,productTermsHeader}=await import('../extras/v2.pay-product-release.mjs');
  assert.equal((await request(productTermsPath,'GET')).status,403);
  const terms=await request(productTermsPath,'GET',{}, {[productTermsHeader]:jwt(productTermsAudience),'x-dyad-native-terms-token':process.env.DYAD_NATIVE_TERMS_SHARED_SECRET});
  assert.equal(terms.status,200,await terms.clone().text());assert.deepEqual(await terms.json(),{network:'preprod',version:'dyad-evergreen-v1',listings:[]});
  console.log('Actual assembled synthetic enabled release Preview wrapper: only exact read identity and independently authenticated native-terms work; legacy writes/keeper/immutable aliases denied PASS');
 }finally{delete globalThis.__releaseFixtureStore;rmSync(temp,{recursive:true,force:true});}
}
