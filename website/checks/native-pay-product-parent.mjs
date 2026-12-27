// Offline exact mounted parent route, real Mesh/Plutus builders, real CIP-8,
// RSA/JWKS+HMAC+Ed25519 issuer, synthetic versioned catalog and ledger.
// No network provider or transaction submission.
import assert from 'node:assert/strict';
import {createHash,createHmac,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {cst,TxBuilder,DEFAULT_PROTOCOL_PARAMETERS,DEFAULT_V1_COST_MODEL_LIST,DEFAULT_V2_COST_MODEL_LIST,DEFAULT_V3_COST_MODEL_LIST} from '../../off-chain/node_modules/@meshsdk/core/dist/index.js';
import {walletFromEntropy,bech32,signWitness,signProof} from '../google-src/src/native/vault.mjs';
import {mkdtempSync,copyFileSync,symlinkSync,rmSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {join} from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url)),tmp=mkdtempSync(join(root,'.work/product-parent-proof-'));
copyFileSync(join(root,'gate/dyad-preprod-gate/api/wallet-proof.mjs'),join(tmp,'wallet-proof.mjs'));
symlinkSync(join(root,'google-src/node_modules'),join(tmp,'node_modules'),'dir');
const {verifyWalletProof}=await import(pathToFileURL(join(tmp,'wallet-proof.mjs')).href);
import {createEvergreen,emptyEvergreen,checkEvergreenState} from '../.work/off-chain/scripts/evergreen-core.mjs';
import {createPayWalletChain} from '../.work/off-chain/scripts/pay-wallet-chain.mjs';
import {createNativeHandoffSnapshot} from '../.work/off-chain/scripts/native-handoff-snapshot.mjs';
import {createNativeOwnerTerminal} from '../.work/off-chain/scripts/native-owner-terminal.mjs';
import {createNativeManualQuoteReads} from '../.work/off-chain/scripts/native-manual-quote-reads.mjs';
import {reviewedPreviewPayWalletPin as pin} from '../.work/off-chain/scripts/pay-wallet-v3-pins.mjs';
import {productParent,productAudience,productHeader,productTransportVersion,productSignerSignatureBytes,productRequestMacBytes,productResponseMacBytes,productConsentBytes} from '../extras/v2.pay-product-transport.mjs';
import {productMode,productOwnerScopeCommitment,digest,scopeId} from '../.work/off-chain/scripts/native-pay-product-rail.mjs';
import {createNativeProductParent,nativeProductBlocks,validNativeProductRows} from '../.work/off-chain/scripts/native-pay-product-parent.mjs';
const entropy=randomBytes(32),key=await walletFromEntropy(entropy);entropy.fill(0);
const merchantEntropy=randomBytes(32),merchant=await walletFromEntropy(merchantEntropy);merchantEntropy.fill(0);
const address=key.address,bech=bech32(address),timing=new TxBuilder({network:'preprod',evaluator:null}),ledger=new Map(),history=new Map(),ref=(h,i)=>h+'#'+i;
let now=timing.timeAt(142499187),height=1000;
const head=async()=>({slot:timing.slotAt(now),height,epoch:333,blockTime:now/1000});
const initial='ab'.repeat(32);
for(const [i,n] of ['25000000','5000000'].entries())ledger.set(ref(initial,i),{input:{txHash:initial,outputIndex:i},output:{address:bech,amount:[{unit:'lovelace',quantity:n}]}});
const output=u=>({tx_hash:u.input.txHash,tx_index:u.input.outputIndex,payment_addr:{bech32:u.output.address},value:u.output.amount[0].quantity,asset_list:u.output.amount.slice(1).map(x=>({policy_id:x.unit.slice(0,56),asset_name:x.unit.slice(56),quantity:x.quantity})),inline_datum:u.output.plutusData?{bytes:u.output.plutusData}:null,datum_hash:null,reference_script:null});
history.set(initial,{tx_hash:initial,block_height:height-6,absolute_slot:timing.slotAt(now)-100,plutus_contracts:[],collateral_inputs:[],collateral_output:null,native_scripts:[],assets_minted:[],inputs:[],outputs:[...ledger.values()].map(output)});
const protocolSnapshot=async()=>({params:DEFAULT_PROTOCOL_PARAMETERS,costModels:[DEFAULT_V1_COST_MODEL_LIST,DEFAULT_V2_COST_MODEL_LIST,DEFAULT_V3_COST_MODEL_LIST]});
let providerDown=false;
const chainFetch=async(url,opt={})=>{
 assert(url.startsWith('https://preprod.koios.rest/api/v1/'));if(providerDown)return Response.json([],{status:503});
 const p=url.slice('https://preprod.koios.rest/api/v1/'.length),b=opt.body?JSON.parse(opt.body):null,h=await head();
 if(p==='genesis')return Response.json([{networkmagic:'1',networkid:'Testnet',systemstart:1654041600}]);
 if(p==='tip')return Response.json([{block_no:h.height,abs_slot:h.slot,epoch_no:h.epoch,block_time:h.blockTime,hash:'ef'.repeat(32)}]);
 if(p==='address_info'){assert.deepEqual(b._addresses,[bech]);const us=[...ledger.values()].filter(u=>u.output.address===bech);return Response.json([{address:bech,balance:String(us.reduce((s,u)=>s+BigInt(u.output.amount[0].quantity),0n)),script_address:false,utxo_set:us.map(output)}]);}
 if(p==='tx_info')return Response.json(b._tx_hashes.map(h=>history.get(h)).filter(Boolean));
 if(p==='utxo_info')return Response.json(b._utxo_refs.map(r=>{const [h,i]=r.split('#');return {tx_hash:h,tx_index:Number(i),is_spent:!ledger.has(r)};}));
 if(p.startsWith('asset_txs?')){const q=new URL(url).searchParams,n=q.get('_asset_name'),pol=q.get('_asset_policy'),has=a=>a.asset_name===n&&a.policy_id===pol;return Response.json([...history.values()].filter(r=>r.assets_minted.some(has)||r.outputs.some(o=>o.asset_list.some(has))).map(r=>({tx_hash:r.tx_hash})).reverse().slice(Number(q.get('offset')),Number(q.get('offset'))+Number(q.get('limit'))));}
 throw Error('unexpected provider path '+p);
};
const secret=randomBytes(32),mac=(purpose,data)=>createHmac('sha256',secret).update('dyad-evergreen-v1:'+purpose+':').update(data).digest();
function makeChain(m,fetcher=chainFetch,payerReads){return createPayWalletChain({tip:head,mac:m,now:()=>now,fetcher,protocolSnapshot,nativeQuotePayerReads:payerReads,keeperPayment:pin.keeperPayment,expectedPolicy:pin.policy,expectedAddress:pin.scriptAddress});}
const chain=makeChain(mac),shop={id:'ab'.repeat(16),name:'Fixture Merchant',address:merchant.address,public:true,offers:[],payOffers:[{id:'sPlus',perks:'Test access',lovelace:'2000000',enabled:true}]};
let state={...emptyEvergreen(),shops:[shop]},revision=0,loseWrite=false;
const store={read:async()=>({state:structuredClone(checkEvergreenState(state)),version:revision}),write:async(v,s)=>{if(v!==revision)return false;state=structuredClone(checkEvergreenState(s));revision++;if(loseWrite)throw Error('lost CAS response');return true;}};
const ed=generateKeyPairSync('ed25519'),rsa=generateKeyPairSync('rsa',{modulusLength:2048}),pub=ed.publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('hex'),jwk={...rsa.publicKey.export({format:'jwk'}),kid:'fixture',alg:'RS256',use:'sig'};
const release='cd'.repeat(32),transportKey=randomBytes(32).toString('hex'),id={owner:address,credentialId:'c'.repeat(43),verificationVersion:'v'.repeat(43),sessionBinding:'12'.repeat(32),release};
const releasePin={release,parentDeploymentId:'dpl_'+'A'.repeat(20),signerDeploymentId:'dpl_'+'B'.repeat(20),signerProjectId:'prj_hmy6aB9OSEPxGFx52cJes1zDKoQp',signerProjectSlug:'dyad-native-wallet-preprod',signerOrigin:'https://dyad-native-wallet-preprod.vercel.app',ownerSlug:'fixture',ownerId:'team_'+'T'.repeat(20),audience:productAudience,signerPublicKey:pub};
const env={VERCEL_PROJECT_ID:'prj_EYivUZaVUygMTVNrrihY5OFMLzhj',VERCEL_DEPLOYMENT_ID:releasePin.parentDeploymentId,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'staging-pay-wallet-v3',DYAD_PAY_WALLET_V3_PREVIEW_ORIGIN:productParent,DYAD_NATIVE_MANUAL_OWNER_ENABLED:'0',DYAD_PAY_WALLET_V3_WRITES:'0',DYAD_PAY_WALLET_V3_CHARGES:'0',DYAD_AUTOPAY_ENROLLMENT:'0',DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET:transportKey,DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST:scopeId(address),DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT:randomBytes(32).toString('hex'),DYAD_AUTOPAY_CATALOG_NAMESPACE:'ed'.repeat(16),DYAD_NATIVE_PAY_PRODUCT_ENABLED:'1',DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED:'1',DYAD_NATIVE_PAY_PRODUCT_MODE:'active'};
releasePin.ownerScopeCommitment=productOwnerScopeCommitment({namespace:env.DYAD_AUTOPAY_CATALOG_NAMESPACE,ownerDigest:env.DYAD_NATIVE_PAY_PRODUCT_OWNER_DIGEST,salt:env.DYAD_NATIVE_PAY_PRODUCT_SCOPE_SALT});
const current=()=>productMode(env,'parent',releasePin);
assert.equal(productMode(env),null);assert(current());assert.equal(productMode({...env,DYAD_NATIVE_MANUAL_OWNER_ENABLED:'1'},'parent',releasePin),null);assert.equal(productMode({...env,VERCEL_ENV:'production'},'parent',releasePin),null);
function jwt(aud=productAudience){const iat=Math.floor(now/1000),p={iat,nbf:iat-1,exp:iat+300,iss:'https://oidc.vercel.com/fixture',aud,sub:'owner:fixture:project:dyad-native-wallet-preprod:environment:production',owner:'fixture',owner_id:releasePin.ownerId,project:'dyad-native-wallet-preprod',project_id:releasePin.signerProjectId,deployment_id:releasePin.signerDeploymentId,environment:'production'};const b=Buffer.from(JSON.stringify({typ:'JWT',alg:'RS256',kid:jwk.kid})).toString('base64url')+'.'+Buffer.from(JSON.stringify(p)).toString('base64url');return b+'.'+sign('RSA-SHA256',Buffer.from(b),rsa.privateKey).toString('base64url');}
const handler=(productReadIdentity=false)=>createEvergreen({productReadIdentity,store,secret,verifyProof:verifyWalletProof,chain:{tip:head,observeMany:async()=>new Map()},clock:()=>now,walletFactory:m=>makeChain(m),walletConfig:{mode:'preview',uiEnabled:true,writesEnabled:false,chargesEnabled:false},nativeProductConfig:{current,check:async x=>x==='status',createOwnerApi:createNativeProductParent,fetcher:async url=>{assert.equal(url,'https://oidc.vercel.com/fixture/.well-known/jwks');return Response.json({keys:[jwk]});},snapshot:createNativeHandoffSnapshot(chainFetch,()=>now),proveTerminal:createNativeOwnerTerminal({fetcher:chainFetch,now:()=>now}),quoteFactory:({mac,deadline})=>{const scope=createNativeManualQuoteReads({fetcher:chainFetch,now:()=>now,deadline});const snap=createNativeHandoffSnapshot(scope.fetch,()=>now,{parallel:true,manualQuote:true});return {walletChain:makeChain(mac,scope.fetch,snap.payerReads),snapshot:snap,close:scope.close};}}});
async function call(phase,p,opts={}){
 const issuedAt=now,signerSignature=sign(null,productSignerSignatureBytes(phase,issuedAt,p),ed.privateKey).toString('hex'),wire={version:productTransportVersion,phase,issuedAt,payload:{...p,signerSignature:opts.badIssuer?'00'.repeat(64):signerSignature}};
 wire.mac=createHmac('sha256',Buffer.from(transportKey,'hex')).update(productRequestMacBytes(wire)).digest('hex');
 const r=await handler()(new Request(productAudience,{method:'POST',body:JSON.stringify(wire),headers:{'content-type':'application/json',[productHeader]:jwt(opts.badAudience?'not-audience':undefined),...(opts.browser?{origin:productParent}:{})}}));
 const j=await r.json();if(r.status!==200)return {http:r.status};
 assert.equal(j.mac,createHmac('sha256',Buffer.from(transportKey,'hex')).update(productResponseMacBytes(j)).digest('hex'));assert.equal(j.requestMac,wire.mac);return {http:200,result:j.result};
}
// Synthetic enabled product read path, legacy token purpose cannot be minted.
const readCall=async(action,input,product=true)=>handler(product)(new Request(productParent+'/api/v2/evergreen/'+action,{method:'POST',headers:{origin:productParent,'content-type':'application/json'},body:JSON.stringify(input)}));
assert.equal((await readCall('challenge',{operation:'register',address})).status,403);
assert.equal((await readCall('challenge',{operation:'pay-portfolio',address:merchant.address})).status,403);
const pc=await(await readCall('challenge',{operation:'pay-portfolio',address})).json();
const pp={challenge:pc.challenge,signature:signProof(key,address,pc.message)};
assert.equal((await readCall('prove',pp,false)).status,403,'product challenge must not open legacy purpose');
const pr=await readCall('prove',pp);assert.equal(pr.status,200);const pv=await pr.json();assert.equal(typeof pv.accessPass,'string');
assert.equal((await readCall('prove',pp)).status,409);
assert.equal(state.paySessions?.length??0,0);assert.equal(state.nativeReadSessions.length,1);
assert.equal((await readCall('pay-quote',{wallet:{networkId:0,changeAddress:address},accessPass:pv.accessPass})).status,403);
console.log('PASS product read-only exact owner CIP8, separate challenge and token purpose, replay/money deny');
const statusQuery=q=>({kind:'pay-wallet-v3',action:q.action,txHash:q.txHash,expiresAtSlot:q.expiresAtSlot});
async function quote(intent){
 const r=await call('quote',{...id,intent});assert.equal(r.http,200,'quote');const q=r.result;
 const archived=state.nativeProductIntents.find(x=>x.txHash===q.txHash);assert.equal(archived.phase,'quoted');assert.equal(archived.reservationId,null);assert(!JSON.stringify(archived).includes(address)&&!JSON.stringify(archived).includes(q.ticket));
 return q;
}
async function reserve(q,intent,negative=false){
 const {ticket,...bare}=q,t=await call('ticket',{...id,ticket});assert.equal(t.http,200);
 const scope={...t.result.scope,envelopeDigest:digest({kind:'pay-wallet-v3',quote:q,intent,terms:chain.terms,state:{fixture:true}}),ticketDigest:scopeId(ticket)},scopeDigest=digest(scope),displayDigest=digest({fee:q.feeLovelace,amount:q.balanceAfterLovelace,hash:q.txHash});
 const req={...id,scope,scopeDigest,ticket,displayDigest};
 const c=await call('challenge',req);assert.equal(c.http,200);
 const challenge=c.result.challenge,proof=signProof(key,address,Buffer.from(productConsentBytes({scopeDigest,displayDigest,challengeDigest:scopeId(challenge)})).toString('hex'));
 assert(verifyWalletProof(proof,address,Buffer.from(productConsentBytes({scopeDigest,displayDigest,challengeDigest:scopeId(challenge)}))));
 const reserveReq={...req,challenge,proof,consentDigest:digest(proof)};
 if(negative){const altered={...reserveReq,displayDigest:'00'.repeat(32)};assert.equal((await call('reserve',altered)).http,403);assert.equal((await call('reserve',{...reserveReq,proof:{...proof,signature:'00'}})).http,403);}
 const race=await Promise.all([call('reserve',reserveReq),call('reserve',reserveReq)]);assert.deepEqual(race.map(x=>x.http).sort(),[200,403]);const a=race.find(x=>x.http===200).result;
 assert(nativeProductBlocks(state,state.nativeProductIntents.find(x=>x.txHash===q.txHash).ownerKey));assert.equal((await call('quote',{...id,intent})).http,403);assert.equal((await call('reserve',reserveReq)).http,403);
 return {scope,scopeDigest,ticket,reservationId:a.reservationId,consentDigest:a.consentDigest};
}
async function mine(q,lease){
 const witness=signWitness(key,q.unsignedCbor,q.txHash,false),claim=JSON.parse(Buffer.from(q.ticket.split('.')[0],'base64url')),signed=await chain.assemble(claim.preview,witness);
 assert.equal(signed.txHash,q.txHash);
 const d={reservationId:lease.reservationId,consentDigest:lease.consentDigest,witnessDigest:scopeId(witness),signedDigest:scopeId(signed.signedCbor)};
 const req={...id,...lease,...d,journalDigest:digest({scopeDigest:lease.scopeDigest,...d})};
 assert.equal((await call('attempt',{...req,journalDigest:'00'.repeat(32)})).http,403);
 assert.equal((await call('attempt-check',req)).http,403);
 const race=await Promise.all([call('attempt',req),call('attempt',req)]);assert.deepEqual(race.map(x=>x.http).sort(),[200,403]);
 assert.equal((await call('attempt-check',req)).http,200);assert.equal((await call('attempt-check',{...req,witnessDigest:'cd'.repeat(32)})).http,403);
 assert.equal((await call('status',{...id,query:statusQuery(q)})).result.receipt.status,'pending');
 const tx=cst.Transaction.fromCbor(signed.signedCbor),body=tx.body(),unit=pin.policy+q.walletId,ins=[];
 for(const i of body.inputs().values()){const h=String(i.transactionId()),n=Number(i.index());assert(ledger.delete(ref(h,n)));ins.push({tx_hash:h,tx_index:n});}
 const outs=body.outputs().map((o,i)=>{const a=o.toCore().address,asset=o.amount().multiasset()?.get(unit),u={input:{txHash:q.txHash,outputIndex:i},output:{address:a,amount:[{unit:'lovelace',quantity:String(o.amount().coin())},...(asset?[{unit,quantity:String(asset)}]:[])],...(o.datum()?.asInlineData()?{plutusData:o.datum().asInlineData().toCbor()}:{})}};ledger.set(ref(q.txHash,i),u);return output(u);});
 const mint=body.mint()?.get(unit),ret=body.collateralReturn();
 history.set(q.txHash,{tx_hash:q.txHash,absolute_slot:timing.slotAt(now),block_height:height,fee:String(body.fee()),inputs:ins,outputs:outs,assets_minted:mint?[{policy_id:pin.policy,asset_name:q.walletId,quantity:String(mint)}]:[],plutus_contracts:[{script_hash:pin.policy,valid_contract:true}],collateral_inputs:body.collateral().values().map(i=>({tx_hash:String(i.transactionId()),tx_index:Number(i.index())})),collateral_output:ret?{payment_addr:{bech32:ret.toCore().address},value:String(ret.amount().coin()),asset_list:[]}:null,native_scripts:[]});
 now+=1000;height+=6;
 // Status-only release still resolves prior original owner's new passkey session.
 env.DYAD_NATIVE_PAY_PRODUCT_ENABLED='0';env.DYAD_NATIVE_PAY_PRODUCT_MODE='off';
 const observed=(await call('status',{...id,sessionBinding:'34'.repeat(32),query:statusQuery(q)})).result;
 assert.equal(observed.receipt.status,'confirmed');assert.equal(observed.proof.scopeDigest,lease.scopeDigest);
 assert.equal((await call('quote',{...id,intent:{action:'open',lovelace:'14000000'}})).http,403);
 env.DYAD_NATIVE_PAY_PRODUCT_ENABLED='1';env.DYAD_NATIVE_PAY_PRODUCT_MODE='active';
 assert(validNativeProductRows(state));console.log('PASS mounted receipt-only',q.action,'fee',q.feeLovelace,'risk',q.collateralAtRiskLovelace,'six-depth terminal');
}
try{
 const openIntent={action:'open',lovelace:'14000000'};
 assert.equal((await call('quote',{...id,intent:openIntent},{badIssuer:true})).http,403);
 assert.equal((await call('quote',{...id,intent:openIntent},{browser:true})).http,403);
 assert.equal((await call('quote',{...id,intent:openIntent},{badAudience:true})).http,403);
 // No witness issued for a durable reserved open. Provider outage and an
 // early status must leave the exact index row; expiry/absence/unspent CAS
 // must remove that actual row (never compare a row to boolean true).
 let expired=await quote(openIntent);await reserve(expired,openIntent);
 const reservedOpen=state.payWallets.find(r=>r.walletId===expired.walletId);
 assert.equal(reservedOpen.policy,pin.policy);
 assert.equal(state.nativeProductIntents.find(r=>r.txHash===expired.txHash).policy,pin.policy);
 assert.equal((await call('status',{...id,query:statusQuery(expired)})).result.receipt.status,'pending');
 now=timing.timeAt(expired.expiresAtSlot+121);height+=6;
 providerDown=true;assert.equal((await call('status',{...id,query:statusQuery(expired)})).result.receipt.status,'pending');providerDown=false;
 assert(state.payWallets.includes(reservedOpen));
 assert.equal((await call('status',{...id,query:statusQuery(expired)})).result.receipt.status,'expired-unconfirmed');
 assert(!state.payWallets.some(r=>r.walletId===expired.walletId));
 now+=1000;
 let q=await quote(openIntent),walletId=q.walletId;assert.equal((await call('quote',{...id,intent:openIntent})).http,403);await mine(q,await reserve(q,openIntent,true));
 const mandate={action:'mandate',walletId,shop:shop.id,tier:'sPlus',lovelace:'2000000',recipientAddress:shop.address};
 now+=1000;expired=await quote(mandate);await reserve(expired,mandate);
 assert.equal(state.payWallets.find(r=>r.walletId===walletId).pending.txHash,expired.txHash);
 now=timing.timeAt(expired.expiresAtSlot+121);height+=6;
 providerDown=true;assert.equal((await call('status',{...id,query:statusQuery(expired)})).result.receipt.status,'pending');providerDown=false;
 assert.equal(state.payWallets.find(r=>r.walletId===walletId).pending.txHash,expired.txHash);
 assert.equal((await call('status',{...id,query:statusQuery(expired)})).result.receipt.status,'expired-unconfirmed');
 assert.equal(state.payWallets.find(r=>r.walletId===walletId).pending,null);
 assert.equal(state.payWallets.find(r=>r.walletId===walletId).policy,pin.policy);
 now+=1000;q=await quote(mandate);await mine(q,await reserve(q,mandate));
 const view=await chain.display(walletId,await chain.observe(walletId));assert.equal(view.mandates[0].eligible,false);assert.equal(view.mandates[0].enabled,true);
 const cancel={action:'cancel',walletId,shop:shop.id,nonce:q.nonce};now+=1000;q=await quote(cancel);await mine(q,await reserve(q,cancel));
 const close={action:'close',walletId};now+=1000;q=await quote(close);await mine(q,await reserve(q,close));assert.equal((await chain.observe(walletId)).latest.closed,true);
 // Prior old STP join with unknown source refs blocks new product work.
 const membershipKey=mac('join-reservation',shop.id+':'+address.slice(2,58)).toString('hex');
 state={...state,joins:[{key:membershipKey,txHash:'ac'.repeat(32),until:timing.slotAt(now)+120}]};revision++;
 assert.equal((await call('quote',{...id,intent:openIntent})).http,403);
 state={...state,joins:[]};revision++; // test-only setup; production never clears it
 // No witness granted for archive-only quote; after exact expiry+120 and
 // unspent proof, CAS creates durable absence tombstone; no late reserve.
 now+=1000;q=await quote(openIntent);const {ticket}=q;
 const t=await call('ticket',{...id,ticket});assert.equal(t.http,200);
 now=timing.timeAt(q.expiresAtSlot+121);height+=6;
 providerDown=true;assert.equal((await call('status',{...id,query:statusQuery(q)})).result.receipt.status,'pending');providerDown=false;
 const absent=(await call('status',{...id,query:statusQuery(q)})).result;assert.equal(absent.receipt.status,'absent-never-reserved');
 assert.equal((await call('ticket',{...id,ticket})).http,403);
 assert.equal(state.nativeProductIntents.find(r=>r.txHash===q.txHash).phase,'absent-never-reserved');
 assert.equal(ledger.get(ref(initial,1)).output.amount[0].quantity,'5000000');
 // Simulated lost response after durable quote archive. No new reservation.
 now+=1000;height+=6;loseWrite=true;
 assert.equal((await call('quote',{...id,intent:openIntent})).http,403);loseWrite=false;
 const lost=state.nativeProductIntents.at(-1);assert.equal(lost.phase,'quoted');assert.equal(lost.reservationId,null);
 now=timing.timeAt(lost.refs.expiresAtSlot+121);height+=6;
 const recovered=(await call('status',{...id,query:{kind:'pay-wallet-v3',action:lost.action,txHash:lost.txHash,expiresAtSlot:lost.refs.expiresAtSlot}})).result;
 assert.equal(recovered.receipt.status,'absent-never-reserved');assert.equal(state.nativeProductIntents.at(-1).phase,'absent-never-reserved');
 console.log('PASS mounted typed S2S parent, actual CIP-8/Ed25519/RSA/HMAC, same-catalog one-winner CAS, status-only original-owner, exact unreserved expiry tombstone, unchanged real collateral fixture.');
}finally{key.close();merchant.close();rmSync(tmp,{recursive:true,force:true});}
