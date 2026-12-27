// Real Mesh + CIP1852 + CIP8 + local typed signer browser/server + same
// parent CAS state machine. Network and authenticated session adapters are
// synthetic; no on-chain or external request.
import assert from 'node:assert/strict';
import {createHash,createHmac,randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {Cardano,Serialization} from '../google-src/node_modules/@cardano-sdk/core/dist/cjs/index.js';
import cbor from '../google-src/node_modules/cbor/lib/cbor.js';
import {walletFromEntropy,signProof,signWitness} from '../google-src/src/native/vault.mjs';
import {mergeWitness} from '../core/scripts/merge-witness.mjs';
import {buildEvergreenJoin,buildEvergreenExit} from '../recovery/worker-beta/evergreen-preprod.ts';
import {parseProtocol} from '../recovery/worker-beta/unsigned-preprod.ts';
import {createNativeStpProductParent} from '../core/scripts/native-stp-product-parent.mjs';
import {createStpProductVerifier,stpQuoteFromBuilder,stpDigest,assembleStpOneKey} from '../google-src/src/native/stp-product-policy.mjs';
import {stpParentTerms,stpMarkerVerifier} from '../core/scripts/native-stp-product-proof.mjs';
const signer=process.env.DYAD_STP_SIGNER_SOURCE;
assert(signer);
const load=p=>import(pathToFileURL(signer+'/website/google-src/src/'+p).href);
const {createStpProductServer}=await load('native/stp-product-server.mjs'),{createStpProductReceipt}=await load('native/stp-product-receipt.mjs'),{verifyWalletProof}=await load('wallet-proof.mjs');
const k=await walletFromEntropy(randomBytes(32)),owner=k.address,merchant='00'+'33'.repeat(28)+'44'.repeat(28),shop='aa'.repeat(16),hybrid='00'+owner.slice(2,58)+merchant.slice(58),src='55'.repeat(32);
const bech=x=>Cardano.Address.fromBytes(x).toBech32(),buf=x=>Buffer.from(x,'hex'),sha=x=>createHash('sha256').update(x).digest('hex'),secret=Buffer.alloc(32,0x91);
const now=(1655683200+500000)*1000,head={slot:500000,epoch:10,height:1000},rawFunding=cbor.encode([[buf(src),0],[buf(owner),300000000]]).toString('hex'),fund={input:{txHash:src,outputIndex:0},output:{address:bech(owner),amount:[{unit:'lovelace',quantity:'300000000'}]}};
const params=parseProtocol([{epoch_no:10,min_fee_a:44,min_fee_b:155381,coins_per_utxo_size:4310,max_tx_size:16384,max_val_size:5000,max_block_size:90112,max_bh_size:1100,key_deposit:'2000000',pool_deposit:'500000000',min_pool_cost:'170000000',decentralisation:0,price_mem:0.0577,price_step:0.0000721,max_tx_ex_mem:14000000,max_tx_ex_steps:10000000000,max_block_ex_mem:62000000,max_block_ex_steps:10000000000,collateral_percent:150,max_collateral_inputs:3,min_fee_ref_script_cost_per_byte:15}],10);
const proto={epoch:10,minFeeA:44,minFeeB:155381,coinsPerUtxoSize:4310,maxTxSize:16384},live=new Map([[bech(owner),[fund]]]),chain={tip:async()=>head,protocol:async()=>params,utxos:async as=>new Map(as.map(a=>[a,live.get(a)??[]]))};
const ledger={tip:async()=>head,protocol:async()=>proto,proof:async(refs,a)=>refs.map(r=>{const found=(live.get(a)??[]).find(x=>x.input.txHash===r.txHash&&x.input.outputIndex===r.outputIndex);assert(found);return {...r,address:a,lovelace:found.output.amount[0].quantity,confirmed:true,unspent:true};})};
const snapshot={network:'preprod',verifiedPreprod:true,address:owner,utxos:[rawFunding]},wallet={networkId:0,changeAddress:owner,utxos:[rawFunding]},cap={version:'dyad-native-stp-product-v1',release:'4'.repeat(64),mode:'active'},identity={owner,credentialId:'1'.repeat(32),verificationVersion:'2'.repeat(43),sessionBinding:'3'.repeat(64),release:cap.release},actor={owner,credentialId:identity.credentialId,verificationVersion:identity.verificationVersion},session={...actor,sessionBinding:identity.sessionBinding,network:'preprod',stageProductOnly:true,passkeyVerified:true,recoveryReady:true,sessionId:'fixture',capability:cap};
let state={shops:[{id:shop,public:true,address:merchant,name:'Fixture',activationFee:false,offers:[{id:'sPlus',enabled:true,lovelace:'10000000',perks:'perk'}]}],nativeProductIntents:[]},version=1,builtQuote=null,terminal=null,mode='active',dispatches=0;
const tickets=new Map();
const verifyPolicy=createStpProductVerifier({ledger,clock:()=>now,verifiedHead:async()=>({...head,network:'preprod'}),termsLookup:async(i,mark)=>stpParentTerms({state,intent:i,owner,activationLovelace:i.action==='exit'?'0':mark[8],activationMode:i.action==='exit'?'none':'disabled'}),merchantLookup:async()=>({merchantAddress:merchant,principalLovelace:'10000000',activationLovelace:'0',merchantName:'Fixture'}),positionLookup:async()=>({merchantAddress:merchant}),verifyMarker:stpMarkerVerifier(secret)});
const parent=()=>createNativeStpProductParent({config:async()=>({status:true,writes:mode!=='off',mode,release:cap.release,ownerDigest:sha(owner)}),origin:'https://fixture.invalid',read:async()=>({version,state:structuredClone(state)}),write:async(v,s)=>{if(v!==version)return false;version++;state=structuredClone(s);return true;},ownerKey:()=>sha(owner),preparationFence:()=>false,legacyPending:()=>false,
 buildQuote:async({intent:i})=>{
  const terms=stpParentTerms({state,intent:i,owner,activationLovelace:'0',activationMode:i.action==='exit'?'none':'disabled'});
  const mark=['dyad-evergreen-v1','preprod',merchant.slice(2,58),merchant.slice(58),'sPlus','instant-v1','10',String(now/1000+300),'0'];
  const built=i.action==='join'?await buildEvergreenJoin(chain,wallet,merchant.slice(2,58),merchant.slice(58),i.principalLovelace,[...mark,createHmac('sha256',secret).update(JSON.stringify(['instant-v1',owner.slice(2,58),...mark])).digest('hex')],'0'):await buildEvergreenExit(chain,wallet,merchant.slice(58),i.position);
  return builtQuote=stpQuoteFromBuilder({built,intent:i,terms,owner});
 },verifyFresh:p=>verifyPolicy.verify({...p,snapshot}),seal:(p,x)=>{const t=randomBytes(32).toString('hex');tickets.set(t,{p,x});return t;},open:(p,t,o)=>{const x=tickets.get(t);return x?.p===p&&x.x.origin===o&&x.x.expires>now?x.x:null;},verifyProof:verifyWalletProof,proveTerminal:async()=>terminal,clock:()=>now,requestDigest:randomBytes(32).toString('hex')});
const relay=(phase,p)=>parent()(phase,{...p,...identity},async()=>{});
const journalRows=new Map();let active=null;
const journal={begin:async r=>{if(active)return false;active=r.scopeDigest;journalRows.set(active,structuredClone(r));return true;},read:async id=>active===id?structuredClone(journalRows.get(id)):null,transition:async(id,was,next)=>{const row=journalRows.get(id);if(active!==id||row?.phase!==was)return false;journalRows.set(id,{...row,...next});return true;},settle:async({proof})=>{if(active!==proof.scopeDigest)return false;journalRows.set(active,{...journalRows.get(active),phase:'terminal'});active=null;return true;}};
const provider={submitExact:async({signed,hash,guard})=>{await guard();assert.equal(Serialization.Transaction.fromCbor(signed).getId(),hash);dispatches++;return hash;}};
const server=createStpProductServer({clock:()=>now,session:async()=>({...session,capability:{...cap,mode}}),recoverySession:async()=>({...session,capability:{...cap,mode}}),parent:Object.fromEntries(['quote','ticket','challenge','reserve','attempt','attemptCheck','status'].map(p=>[p,(x)=>relay(p==='attemptCheck'?'attempt-check':p,x)])),ledger:{verify:({scope,scopeDigest,envelope})=>verifyPolicy.verify({identity,scope,scopeDigest,quote:envelope.quote,ticket:envelope.ticket,snapshot}),protocol:async()=>proto,terminal:async({receipt,proof})=>({owner,status:receipt.status,txHash:receipt.txHash,scopeDigest:proof.scopeDigest,digest:sha('proof')})},journal,provider});
const authority={...Object.fromEntries(['current','quote','challenge','reserve','prepare','attempt','dispatch','status'].map(p=>[p,async(x,o)=>{try{return await server[p](x,o);}catch(e){console.error('fixture phase',p,e.stack);throw e;}}])),resolve:async x=>({...x.selection,merchantAddress:merchant}),currentRead:async()=>({sessionId:'fixture',sessionBinding:identity.sessionBinding}),pending:async()=>null};
const browser=createStpProductReceipt(authority),access={...actor,sessionId:'fixture',signal:new AbortController().signal,check:async()=>true,checkRead:async()=>true,verify:p=>verifyPolicy.verify({...p,snapshot}),review:async x=>({approved:true,address:owner,hash:x.hash}),signConsent:async msg=>signProof(k,owner,Buffer.from(msg).toString('hex')),sign:async e=>{const {signed,witness}=assembleStpOneKey(e.quote.unsignedCbor,signWitness(k,e.quote.unsignedCbor,e.quote.txHash,false),e.quote.txHash);return {hash:e.quote.txHash,signed,witness,witnessDigest:sha(witness),signedDigest:sha(signed)};}};
const select={kind:'stake-to-perk',action:'join',shop,tier:'sPlus',activationFee:false,principalLovelace:'10000000'};
const a=await browser.execute(select,cap,access);assert.equal(a.status,'submitted');assert.equal(dispatches,1);const join=builtQuote;
terminal={state:'confirmed',txHash:a.txHash,verified:true,observedAtSlot:head.slot+20,block:900,confirmedDepth:6,collateralSpent:false};mode='off';assert.equal((await browser.status({kind:'stake-to-perk',action:'join',txHash:a.txHash,expiresAtSlot:join.refs.expiresAtSlot},cap,access)).status,'confirmed');
mode='active';terminal=null;state.shops[0].public=false;live.set(bech(hybrid),[{input:{txHash:a.txHash,outputIndex:join.outputIndex},output:{address:bech(hybrid),amount:[{unit:'lovelace',quantity:'10000000'}]}}]);
const b=await browser.execute({kind:'stake-to-perk',action:'exit',position:{txHash:a.txHash,outputIndex:join.outputIndex},principalLovelace:'10000000'},cap,access);assert.equal(b.status,'submitted');assert.equal(dispatches,2);console.log('PASS actual STP Mesh + genuine CIP8/Ed25519 through local browser/signer server/parent CAS join and unlisted historic exit, exactly two mock dispatches, status while off. No network.');
k.close();
