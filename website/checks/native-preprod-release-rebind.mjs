import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {createProductReleaseParent,productRebindVersion,productRebindBytes,validProductReleaseCatalog} from '../core/scripts/native-pay-product-release-parent.mjs';
import {productReleaseBytes,productReleaseFloor,productReleaseProtocol,productReleasePath} from '../extras/v2.pay-product-release.mjs';
import {stpReleaseBytes,stpReleaseFloor,stpPair,stpReleaseProtocol} from '../extras/v2.stp-product-release.mjs';
import {reviewedPublicFinitePayWalletPin,originalPreviewPayWalletPin} from '../core/scripts/pay-wallet-v3-pins.mjs';
import {productOwnerScopeCommitment,productParent,productAudience,productSigner} from '../core/scripts/native-pay-product-rail.mjs';
const h=(s,n=64)=>s.repeat(n),now=1800000000000,ownerDigest=h('1'),namespace=h('2',32),salt=h('3'),secret=h('4');
const pk=generateKeyPairSync('ed25519'),sk=generateKeyPairSync('ed25519'),raw=k=>k.export({type:'spki',format:'der'}).subarray(-32).toString('hex'),operatorPublicKey=raw(pk.publicKey),stpPublicKey=raw(sk.publicKey);
const env={VERCEL_PROJECT_ID:'prj_EYivUZaVUygMTVNrrihY5OFMLzhj',VERCEL_DEPLOYMENT_ID:'dpl_'+h('N',20),VERCEL_GIT_COMMIT_REF:'main',VERCEL_ENV:'production',VERCEL_GIT_COMMIT_SHA:h('a',40),DYAD_NATIVE_MANUAL_OWNER_ENABLED:'0',DYAD_PAY_WALLET_V3_PUBLIC_WRITES:'0',DYAD_PAY_WALLET_V3_PUBLIC_CHARGES:'0',DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST:ownerDigest,DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT:salt,DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET:secret,DYAD_AUTOPAY_CATALOG_NAMESPACE:namespace};
const old={protocol:productReleaseProtocol,revision:2,issuedAt:now-300000,expiresAt:now-1000,release:h('5'),network:'preprod',ownerId:'team_6rs1KeTK7oIfAiubUPSel9pp',ownerSlug:'uni-ser-vity',parentProjectId:env.VERCEL_PROJECT_ID,parentDeploymentId:'dpl_'+h('O',20),parentCommitSha:h('b',40),parentOrigin:productParent,parentRef:'main',parentEnvironment:'production',signerProjectId:'prj_hmy6aB9OSEPxGFx52cJes1zDKoQp',signerProjectSlug:'dyad-native-wallet-preprod',signerDeploymentId:'dpl_'+h('S',20),signerSourceSha256:h('6'),signerOrigin:productSigner,signerEnvironment:'production',audience:productAudience,ownerScopeCommitment:productOwnerScopeCommitment({namespace,ownerDigest,salt}),signerOwnerScopeCommitment:h('7'),signerPublicKey:h('8'),mode:'active',status:true,writes:true};
const oldStake={protocol:stpReleaseProtocol,release:h('9'),pair:stpPair(old),revision:2,issuedAt:old.issuedAt,expiresAt:old.expiresAt,network:'preprod',kind:'stake-to-perk',actions:['join','exit'],status:true,mode:'active'};
const next={...old,revision:3,issuedAt:now,expiresAt:now+500000,parentDeploymentId:env.VERCEL_DEPLOYMENT_ID,parentCommitSha:env.VERCEL_GIT_COMMIT_SHA,signerDeploymentId:'dpl_'+h('T',20),signerSourceSha256:h('0')},nextStake={...oldStake,revision:3,issuedAt:now,expiresAt:next.expiresAt,pair:stpPair(next)};
const envp=m=>({manifest:m,signature:sign(null,productReleaseBytes(m),pk.privateKey).toString('hex')}),envs=m=>({manifest:m,signature:sign(null,stpReleaseBytes(m),sk.privateKey).toString('hex')});
const oldPair=envp(old),oldStp=envs(oldStake);
const initial={shops:[{mustPreserve:'yes'}],payWallets:[{walletId:h('b'),policy:originalPreviewPayWalletPin.policy}],nativePayProductRelease:oldPair,nativeStpProductRelease:oldStp,nativePayProductReleaseFloor:productReleaseFloor(oldPair),nativeStpProductReleaseFloor:stpReleaseFloor(oldStp)};
function body(p=next,s=nextStake){const pair=envp(p),stp=envs(s),manifest={version:productRebindVersion,oldPairDigest:productReleaseFloor(oldPair).digest,oldStpDigest:stpReleaseFloor(oldStp).digest,newPairDigest:productReleaseFloor(pair).digest,newStpDigest:stpReleaseFloor(stp).digest,issuedAt:now,expiresAt:now+500000};return {version:productRebindVersion,pair,stp,transition:{manifest,pairSignature:sign(null,productRebindBytes(manifest),pk.privateKey).toString('hex'),stpSignature:sign(null,productRebindBytes(manifest),sk.privateKey).toString('hex')}};}
let state=structuredClone(initial),version=1,denyCAS=false;const store={read:async()=>({state:structuredClone(state),version}),write:async(v,s)=>{if(denyCAS||v!==version)return false;state=structuredClone(s);version++;return true;}};
let provider=async()=>{throw Error('network forbidden');};
const api=()=>createProductReleaseParent({env,origin:productParent,store,operatorPublicKey,stpPublicKey,clock:()=>now,fetcher:(...args)=>provider(...args)});
const call=(x)=>api().release(new Request(productParent+productReleasePath,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(x)}));
let x=body();x.transition.stpSignature=h('0',128);assert.equal((await call(x)).status,403);
x=body({...next,ownerScopeCommitment:h('1')},nextStake);assert.equal((await call(x)).status,403);
x=body({...next,revision:1},nextStake);assert.equal((await call(x)).status,403);
for(const field of ['nativeProductIntents','nativeManualIntents','walletPreparations','payWallets','nativePayFirstChargeUses']){state={...initial,[field]:field==='payWallets'?[{walletId:h('c'),policy:reviewedPublicFinitePayWalletPin.policy}]:[{}]};assert.equal((await call(body())).status,403);assert.equal(state[field].length,1)}
state=structuredClone(initial);denyCAS=true;assert.equal((await call(body())).status,403);assert.deepEqual(state,initial);denyCAS=false;
assert.equal((await call(body())).status,200);assert.equal(state.nativePayProductReleaseFloor.revision,3);assert.equal(state.nativeStpProductReleaseFloor.revision,3);assert.deepEqual(state.shops,initial.shops);assert.deepEqual(state.payWallets,initial.payWallets);assert.deepEqual(state.nativePreprodReleaseRebindHistory[0].oldPair,oldPair);assert(validProductReleaseCatalog(state,operatorPublicKey,stpPublicKey));
assert.equal((await call(body())).status,403);assert.equal(state.nativePreprodReleaseRebindHistory.length,1);
const oldPublish={version:'dyad-native-pay-product-release-publish-v1',pair:oldPair,stp:oldStp,firstCharge:null};assert.equal((await call(oldPublish)).status,403);
console.log('PASS empty Preprod exact dual-signature rebind, historical floor preservation, owner/revision/forgery/journal/row/CAS/replay denials; no network.');

// Actual existing terminal verifier, mocked read-only official Koios replies.
const quoted={kind:'stake-to-perk',version:'dyad-native-stp-product-v1',ownerDigest,ownerKey:h('a'),release:oldStake.release,nonce:h('b'),scopeDigest:h('c'),ticketDigest:h('d'),txHash:h('e'),action:'join',refs:{normalRefs:[h('f')+'#0'],collateralRefs:[],validFromSlot:8800,expiresAtSlot:9000},requestDigest:h('8'),phase:'quoted',reservationId:null,displayDigest:null,challengeDigest:null,consentDigest:null,witnessDigest:null,signedDigest:null,journalDigest:null,proof:null};
let reads=0,spent=false,fail=false;
provider=async(url,opts)=>{
 reads++;if(fail)throw Error('provider outage');assert(url.startsWith('https://preprod.koios.rest/api/v1/'));const path=url.split('/').at(-1);
 if(path==='genesis')return Response.json([{networkmagic:1,networkid:'Testnet',systemstart:1654041600}]);
 if(path==='tip')return Response.json([{block_no:1000,abs_slot:10000,block_time:now/1000}]);
 const input=JSON.parse(opts.body);
 if(path==='tx_info'){const ids=input._tx_hashes;if(ids[0]===quoted.txHash)return Response.json([]);assert.deepEqual(ids,[h('f')]);return Response.json([{tx_hash:h('f'),block_height:900,absolute_slot:8000,valid_contract:true,plutus_contracts:[],native_scripts:[],collateral_inputs:[],collateral_output:null,outputs:[{tx_index:0,payment_addr:{bech32:'addr_test1fixture'}}]}]);}
 if(path==='utxo_info'){assert.deepEqual(input._utxo_refs,quoted.refs.normalRefs);return Response.json([{tx_hash:h('f'),tx_index:0,is_spent:spent}]);}
 throw Error('unexpected request');
};
state={...structuredClone(initial),nativeProductIntents:[structuredClone(quoted)]};
assert.equal((await call(body())).status,200);assert.deepEqual(state.nativeProductIntents[0],{...quoted,phase:'absent-never-reserved',proof:{state:'expired-unconfirmed',txHash:quoted.txHash,verified:true,observedAtSlot:10000,block:null,confirmedDepth:null,collateralSpent:false}});assert.equal(state.nativePreprodReleaseRebindHistory.length,1);assert.equal(reads,8);
for(const bad of [{...quoted,ownerDigest:h('0')},{...quoted,phase:'reserved',reservationId:h('1'),displayDigest:h('2'),challengeDigest:h('3'),consentDigest:h('4')}]){state={...structuredClone(initial),nativeProductIntents:[bad]};reads=0;assert.equal((await call(body())).status,403);assert.equal(reads,0);assert.deepEqual(state.nativeProductIntents,[bad]);}
state={...structuredClone(initial),nativeProductIntents:[quoted]};spent=true;assert.equal((await call(body())).status,403);assert.deepEqual(state.nativeProductIntents,[quoted]);spent=false;fail=true;assert.equal((await call(body())).status,403);assert.deepEqual(state.nativeProductIntents,[quoted]);fail=false;
state={...structuredClone(initial),nativeProductIntents:[quoted]};denyCAS=true;assert.equal((await call(body())).status,403);assert.deepEqual(state.nativeProductIntents,[quoted]);denyCAS=false;
console.log('PASS expired unreserved STP quote preserved and finalized atomically with real terminal verifier; wrong owner/reserved/spent/outage/CAS loss unchanged.');

// Consecutive rebind R1 -> R2 -> R3: retain historical terminal STP rows with
// zero Koios calls, deny unknown historical release, reconcile multiple
// expired quotes and an expired attempted STP row.
const attempted={...quoted,nonce:h('2'),scopeDigest:h('3'),ticketDigest:h('4'),txHash:h('5'),requestDigest:h('6'),phase:'attempted',reservationId:h('7'),displayDigest:h('8'),challengeDigest:h('9'),consentDigest:h('a'),witnessDigest:h('b'),signedDigest:h('c'),journalDigest:h('d'),proof:null};
const quoted2={...quoted,nonce:h('1'),scopeDigest:h('2'),ticketDigest:h('3'),txHash:h('4'),requestDigest:h('7')};
const expiredTermProof={state:'expired-unconfirmed',txHash:h('1'),verified:true,observedAtSlot:9900,block:null,confirmedDepth:null,collateralSpent:false};
const oldExpired={...attempted,nonce:h('9'),scopeDigest:h('8'),ticketDigest:h('7'),txHash:h('1'),requestDigest:h('2'),phase:'expired-unconfirmed',proof:expiredTermProof};
const r2Pair=envp({...next,revision:3,issuedAt:now,expiresAt:now+100000});
const r2Stp=envs({...nextStake,revision:3,issuedAt:now,expiresAt:now+100000,pair:stpPair(r2Pair.manifest)});
function rebindBody(fromPair,fromStp,toPair,toStp,at){
 const manifest={version:productRebindVersion,oldPairDigest:productReleaseFloor(fromPair).digest,oldStpDigest:stpReleaseFloor(fromStp).digest,newPairDigest:productReleaseFloor(toPair).digest,newStpDigest:stpReleaseFloor(toStp).digest,issuedAt:at,expiresAt:at+500000};
 return {version:productRebindVersion,pair:toPair,stp:toStp,transition:{manifest,pairSignature:sign(null,productRebindBytes(manifest),pk.privateKey).toString('hex'),stpSignature:sign(null,productRebindBytes(manifest),sk.privateKey).toString('hex')}};
}
// Step 1: R1 -> R2 settles confirmed attempted + expired quoted + expired quoted2 + keeps expired-unconfirmed
provider=async(url,opts)=>{
 reads++;assert(url.startsWith('https://preprod.koios.rest/api/v1/'));const path=url.split('/').at(-1);
 if(path==='genesis')return Response.json([{networkmagic:1,networkid:'Testnet',systemstart:1654041600}]);
 if(path==='tip')return Response.json([{block_no:1000,abs_slot:10000,block_time:now/1000}]);
 const input=JSON.parse(opts.body);
 if(path==='tx_info'){
  const ids=input._tx_hashes;
  if(ids[0]===attempted.txHash)return Response.json([{tx_hash:attempted.txHash,block_height:990,absolute_slot:8900,valid_contract:true,plutus_contracts:[],native_scripts:[],collateral_inputs:[],collateral_output:null,inputs:[{tx_hash:h('f'),tx_index:0}],outputs:[{tx_index:0,payment_addr:{bech32:'addr_test1fixture'}}]}]);
  if([quoted.txHash,quoted2.txHash].includes(ids[0]))return Response.json([]);
  assert.deepEqual(ids,[h('f')]);return Response.json([{tx_hash:h('f'),block_height:900,absolute_slot:8000,valid_contract:true,plutus_contracts:[],native_scripts:[],collateral_inputs:[],collateral_output:null,outputs:[{tx_index:0,payment_addr:{bech32:'addr_test1fixture'}}]}]);
 }
 if(path==='utxo_info'){assert.deepEqual(input._utxo_refs,quoted.refs.normalRefs);return Response.json([{tx_hash:h('f'),tx_index:0,is_spent:false}]);}
 throw Error('unexpected request');
};
state={...structuredClone(initial),nativeProductIntents:[structuredClone(attempted),structuredClone(quoted),structuredClone(quoted2),structuredClone(oldExpired)]};
reads=0;let res=await call(rebindBody(oldPair,oldStp,r2Pair,r2Stp,now));assert.equal(res.status,200);
const r1Settled=await res.json();assert.equal(r1Settled.settledStp.length,1);assert.equal(r1Settled.settledStp[0].txHash,attempted.txHash);assert.equal(r1Settled.settledStp[0].proof.state,'confirmed');
assert.deepEqual(state.nativeProductIntents.map(r=>r.phase),['confirmed','absent-never-reserved','absent-never-reserved','expired-unconfirmed']);
// Step 2: R2 -> R3 after R2 expires preserves all R1 terminal rows with ZERO Koios reads
const laterNow=now+200000;
const callLater=x=>createProductReleaseParent({env,origin:productParent,store,operatorPublicKey,stpPublicKey,clock:()=>laterNow,fetcher:(...args)=>provider(...args)}).release(new Request(productParent+productReleasePath,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(x)}));
env.VERCEL_DEPLOYMENT_ID='dpl_'+h('Q',20);env.VERCEL_GIT_COMMIT_SHA=h('d',40);
const r3Pair=envp({...next,revision:4,issuedAt:laterNow,expiresAt:laterNow+500000,parentDeploymentId:env.VERCEL_DEPLOYMENT_ID,parentCommitSha:env.VERCEL_GIT_COMMIT_SHA,signerDeploymentId:'dpl_'+h('V',20),signerSourceSha256:h('1')});
const r3Stp=envs({...nextStake,revision:4,issuedAt:laterNow,expiresAt:laterNow+500000,pair:stpPair(r3Pair.manifest)});
const r2ToR3=rebindBody(r2Pair,r2Stp,r3Pair,r3Stp,laterNow);
const r2State=structuredClone(state);
provider=async()=>{reads++;throw Error('unexpected Koios call for historical terminal rows');};
reads=0;res=await callLater(r2ToR3);assert.equal(res.status,200);assert.equal(reads,0);
assert.equal(state.nativePayProductReleaseFloor.revision,4);assert.equal(state.nativeStpProductReleaseFloor.revision,4);
assert.deepEqual(state.nativeProductIntents,r2State.nativeProductIntents);
assert.equal(state.nativePreprodReleaseRebindHistory.length,2);
// Forged unknown release on a terminal row must still fail closed with 0 reads
state={...structuredClone(r2State),nativeProductIntents:[{...r2State.nativeProductIntents[0],release:h('0')}]};
reads=0;assert.equal((await callLater(r2ToR3)).status,403);assert.equal(reads,0);
// Expired attempted row in oldStp settles to expired-unconfirmed
const expiredAttempted={...attempted,release:r2Stp.manifest.release,txHash:h('3'),nonce:h('4'),scopeDigest:h('5'),requestDigest:h('6'),proof:null};
state={...structuredClone(r2State),nativeProductIntents:[...r2State.nativeProductIntents,expiredAttempted]};
provider=async(url,opts)=>{
 reads++;assert(url.startsWith('https://preprod.koios.rest/api/v1/'));const path=url.split('/').at(-1);
 if(path==='genesis')return Response.json([{networkmagic:1,networkid:'Testnet',systemstart:1654041600}]);
 if(path==='tip')return Response.json([{block_no:1000,abs_slot:10000,block_time:laterNow/1000}]);
 const input=JSON.parse(opts.body);
 if(path==='tx_info'){const ids=input._tx_hashes;if(ids[0]===expiredAttempted.txHash)return Response.json([]);assert.deepEqual(ids,[h('f')]);return Response.json([{tx_hash:h('f'),block_height:900,absolute_slot:8000,valid_contract:true,plutus_contracts:[],native_scripts:[],collateral_inputs:[],collateral_output:null,outputs:[{tx_index:0,payment_addr:{bech32:'addr_test1fixture'}}]}]);}
 if(path==='utxo_info'){assert.deepEqual(input._utxo_refs,expiredAttempted.refs.normalRefs);return Response.json([{tx_hash:h('f'),tx_index:0,is_spent:false}]);}
 throw Error('unexpected request');
};
reads=0;res=await callLater(r2ToR3);assert.equal(res.status,200);
const r2Settled=await res.json();assert.equal(r2Settled.settledStp.length,1);assert.equal(r2Settled.settledStp[0].txHash,expiredAttempted.txHash);assert.equal(r2Settled.settledStp[0].proof.state,'expired-unconfirmed');
assert.equal(state.nativeProductIntents.at(-1).phase,'expired-unconfirmed');
console.log('PASS consecutive R1->R2->R3 rebind preserves prior terminal rows with 0 Koios reads, denies unknown release, reconciles multiple quotes and expired attempted.');

// Superseded abandoned quote: Q1 shares input U0 with Tx2 (attempted -> confirmed
// at depth >= 6). Rebind settles Tx2 first, then clears Q1 as absent-never-reserved
// even though U0 is spent. Unmatched spent quote or pre-grace quote still denies.
const q1={...quoted,txHash:h('a'),nonce:h('b'),scopeDigest:h('c'),ticketDigest:h('d'),requestDigest:h('e'),release:r2Stp.manifest.release};
const tx2={...attempted,txHash:h('b'),nonce:h('c'),scopeDigest:h('d'),ticketDigest:h('e'),requestDigest:h('f'),release:r2Stp.manifest.release,proof:null};
let supSlot=10000;
provider=async(url,opts)=>{
 reads++;assert(url.startsWith('https://preprod.koios.rest/api/v1/'));const path=url.split('/').at(-1);
 if(path==='genesis')return Response.json([{networkmagic:1,networkid:'Testnet',systemstart:1654041600}]);
 if(path==='tip')return Response.json([{block_no:1000,abs_slot:supSlot,block_time:laterNow/1000}]);
 const input=JSON.parse(opts.body);
 if(path==='tx_info'){
  const ids=input._tx_hashes;
  if(ids[0]===tx2.txHash)return Response.json([{tx_hash:tx2.txHash,block_height:990,absolute_slot:8900,valid_contract:true,plutus_contracts:[],native_scripts:[],collateral_inputs:[],collateral_output:null,inputs:[{tx_hash:h('f'),tx_index:0}],outputs:[{tx_index:0,payment_addr:{bech32:'addr_test1fixture'}}]}]);
  if(ids[0]===q1.txHash)return Response.json([]);
  assert.deepEqual(ids,[h('f')]);return Response.json([{tx_hash:h('f'),block_height:900,absolute_slot:8000,valid_contract:true,plutus_contracts:[],native_scripts:[],collateral_inputs:[],collateral_output:null,outputs:[{tx_index:0,payment_addr:{bech32:'addr_test1fixture'}}]}]);
 }
 if(path==='utxo_info'){assert.deepEqual(input._utxo_refs,q1.refs.normalRefs);return Response.json([{tx_hash:h('f'),tx_index:0,is_spent:true}]);}
 throw Error('unexpected request');
};
// Case 1: Q1 superseded by confirmed Tx2 past TTL+120 -> 200, row order preserved
state={...structuredClone(r2State),nativeProductIntents:[structuredClone(q1),structuredClone(tx2)]};
supSlot=10000;res=await callLater(r2ToR3);assert.equal(res.status,200);
assert.deepEqual(state.nativeProductIntents.map(r=>[r.txHash,r.phase]),[[q1.txHash,'absent-never-reserved'],[tx2.txHash,'confirmed']]);
assert.equal((await res.json()).settledStp[0].txHash,tx2.txHash);
// Case 2: Only Q1 with spent U0 and NO confirmed overlapping tx -> 403
state={...structuredClone(r2State),nativeProductIntents:[structuredClone(q1)]};
supSlot=10000;assert.equal((await callLater(r2ToR3)).status,403);
assert.equal(state.nativeProductIntents[0].phase,'quoted');
// Case 3: Q1 overlaps Tx2 (spent U0) but NOT past TTL+120 grace -> 403
state={...structuredClone(r2State),nativeProductIntents:[structuredClone(q1),structuredClone(tx2)]};
supSlot=q1.refs.expiresAtSlot+120;assert.equal((await callLater(r2ToR3)).status,403);
assert.deepEqual(state.nativeProductIntents.map(r=>r.phase),['quoted','attempted']);
console.log('PASS superseded abandoned quote settled via overlapping confirmed STP spend past TTL+120; unmatched spent quote and pre-grace quote denied.');

// Signer-only deployment rollover: same parentDeploymentId with changed
// signerDeploymentId -> 200; unchanged BOTH deployment IDs -> 403.
const r2ParentSame=envp({...r2Pair.manifest,revision:4,issuedAt:laterNow,expiresAt:laterNow+500000,signerDeploymentId:'dpl_'+h('W',20),signerSourceSha256:h('2')});
const r2StpSignerOnly=envs({...r2Stp.manifest,revision:4,issuedAt:laterNow,expiresAt:laterNow+500000,pair:stpPair(r2ParentSame.manifest)});
const sameParentEnv={...env,VERCEL_DEPLOYMENT_ID:r2Pair.manifest.parentDeploymentId,VERCEL_GIT_COMMIT_SHA:r2Pair.manifest.parentCommitSha};
const callSameParent=x=>createProductReleaseParent({env:sameParentEnv,origin:productParent,store,operatorPublicKey,stpPublicKey,clock:()=>laterNow,fetcher:(...args)=>provider(...args)}).release(new Request(productParent+productReleasePath,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(x)}));
state=structuredClone(r2State);
assert.equal((await callSameParent(rebindBody(r2Pair,r2Stp,r2ParentSame,r2StpSignerOnly,laterNow))).status,200);
assert.equal(state.nativePayProductReleaseFloor.revision,4);assert.equal(state.nativeStpProductReleaseFloor.revision,4);
const bothSamePair=envp({...r2Pair.manifest,revision:4,issuedAt:laterNow,expiresAt:laterNow+500000});
const bothSameStp=envs({...r2Stp.manifest,revision:4,issuedAt:laterNow,expiresAt:laterNow+500000,pair:stpPair(bothSamePair.manifest)});
state=structuredClone(r2State);
assert.equal((await callSameParent(rebindBody(r2Pair,r2Stp,bothSamePair,bothSameStp,laterNow))).status,403);
console.log('PASS signer-only deployment rebind accepted; unchanged parent and signer deployment IDs denied.');

// Finite zero-PII JWT rejection reasons on createManualSignerJwtVerifier and createProductEndpoint.
const {createManualSignerJwtVerifier}=await import('../core/scripts/native-manual-owner-endpoint.mjs');
const {createProductEndpoint}=await import('../core/scripts/native-pay-product-rail.mjs');
const {productHeader}=await import('../extras/v2.pay-product-transport.mjs');
const rsa=generateKeyPairSync('rsa',{modulusLength:2048}),otherRsa=generateKeyPairSync('rsa',{modulusLength:2048});
const jwk={...rsa.publicKey.export({format:'jwk'}),kid:'k1',alg:'RS256',use:'sig'};
const pin={ownerSlug:next.ownerSlug,ownerId:next.ownerId,signerProjectSlug:next.signerProjectSlug,signerProjectId:next.signerProjectId,signerDeploymentId:next.signerDeploymentId,signerPublicKey:next.signerPublicKey,audience:productAudience};
const makeJwt=(claimsOverrides={},headerOverrides={},key=rsa.privateKey)=>{
 const t=Math.floor(now/1000);
 const hdr={typ:'JWT',alg:'RS256',kid:'k1',...headerOverrides};
 const claims={iss:'https://oidc.vercel.com/'+pin.ownerSlug,aud:pin.audience,sub:'owner:'+pin.ownerSlug+':project:'+pin.signerProjectSlug+':environment:production',owner:pin.ownerSlug,owner_id:pin.ownerId,project:pin.signerProjectSlug,project_id:pin.signerProjectId,deployment_id:pin.signerDeploymentId,environment:'production',iat:t,nbf:t,exp:t+300,...claimsOverrides};
 const body=Buffer.from(JSON.stringify(hdr)).toString('base64url')+'.'+Buffer.from(JSON.stringify(claims)).toString('base64url');
 return body+'.'+sign('RSA-SHA256',Buffer.from(body),key).toString('base64url');
};
let jwksOk=true;
const jwksFetcher=async()=>jwksOk?Response.json({keys:[jwk]}):new Response('err',{status:503});
const verifier=createManualSignerJwtVerifier({pin,audience:productAudience,now:()=>now,fetcher:jwksFetcher});
const rejectOf=async token=>{let got=null;assert.equal(await verifier(token,r=>{got=r;}),false);return got;};
assert.equal(await rejectOf(null),'missing');
assert.equal(await rejectOf(''),'missing');
assert.equal(await rejectOf('not-a-jwt'),'format');
assert.equal(await rejectOf(makeJwt({},{alg:'HS256'})),'header');
assert.equal(await rejectOf(makeJwt({aud:'https://wrong.example'})),'audience');
assert.equal(await rejectOf(makeJwt({deployment_id:'dpl_'+h('Z',20)})),'pin');
assert.equal(await rejectOf(makeJwt({iat:Math.floor(now/1000)-120,nbf:Math.floor(now/1000)-120})),'expiry');
jwksOk=false;
assert.equal(await rejectOf(makeJwt()),'jwks');
jwksOk=true;
assert.equal(await rejectOf(makeJwt({},{},otherRsa.privateKey)),'signature');
let validReject=null;
assert.equal(typeof await verifier(makeJwt(),r=>{validReject=r;}),'function');
assert.equal(validReject,null);
const ep=createProductEndpoint({config:{pin,key:secret,namespace,ownerDigest,release:next.release,mode:'active',status:true,writes:true},current:async()=>null,serviceFor:async()=>()=>{throw Error('unexpected');},fetcher:jwksFetcher,clock:()=>now});
const warns=[],origWarn=console.warn;console.warn=(...a)=>warns.push(a);
try{
 assert.equal((await ep(new Request(productAudience,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}))).status,403);
 assert.equal((await ep(new Request(productAudience,{method:'POST',headers:{'content-type':'application/json',[productHeader]:makeJwt({aud:'wrong'})},body:'{}'}))).status,403);
}finally{console.warn=origWarn;}
assert.deepEqual(warns,[['native-pay-product-denied','unknown','jwt:missing'],['native-pay-product-denied','unknown','jwt:audience']]);
console.log('PASS finite zero-PII JWT rejection reasons on verifier and product endpoint.');

