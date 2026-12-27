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
