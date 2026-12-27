// Offline real Mesh Plutus evaluation with synthetic Ed25519 witnesses and
// an in-memory ledger/index. Never calls a network provider or submit endpoint.
import assert from 'node:assert/strict';
import {createEvergreen,emptyEvergreen,checkEvergreenState} from '../.work/off-chain/scripts/evergreen-core.mjs';
import {firstChargeOperatorPin,firstChargeSigningBytes,permitId,verifyFirstChargePermit,firstChargeBlocks,validFirstChargeState,firstChargeRoute} from '../.work/off-chain/scripts/native-pay-first-charge.mjs';
import {nativeProductBlocks} from '../.work/off-chain/scripts/native-pay-product-schema.mjs';
import {guardChargeFor,checkChargeAuthorizationFor,exactWitnessFor,V3,newJournalV3,runV3Cycle,strictKeeperHttps,scopedRequestFor} from '../keeper/pay-wallet-v3-keeper.mjs';
import {createHmac,createHash,generateKeyPairSync,sign,randomUUID} from 'node:crypto';
import {blake2b} from '../../off-chain/node_modules/@noble/hashes/esm/blake2b.js';
import {cst,DEFAULT_PROTOCOL_PARAMETERS,DEFAULT_V1_COST_MODEL_LIST,DEFAULT_V2_COST_MODEL_LIST,DEFAULT_V3_COST_MODEL_LIST,TxBuilder}
 from '../../off-chain/node_modules/@meshsdk/core/dist/index.js';
import {createPayWalletChain,decodePayWallet,periodMs,payWalletPolicyFor} from '../.work/off-chain/scripts/pay-wallet-chain.mjs';
import {assertPayWalletV3Quote,assertPinnedPayWalletV3Terms} from '../.work/off-chain/scripts/pay-wallet-v3-guard.mjs';
import {createPayWalletAccounting,createPayWalletApi,smartWalletOwnerKey,validPayWalletRows} from '../core/scripts/pay-wallet-api.mjs';
const timing=new TxBuilder({network:'preprod',evaluator:null});
const addr=x=>cst.serializeAddress({pubKeyHash:x.payment,stakeCredentialHash:x.stake},0);
const keyHash=b=>Buffer.from(blake2b(b,{dkLen:28})).toString('hex');
const ledger=new Map(),history=[];
const ref=(h,i)=>h+'#'+i;
function wallet(seed,amounts){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519'),raw=publicKey.export({type:'spki',format:'der'}).subarray(-32),identity={payment:keyHash(raw),stake:seed==='22'?keyHash(raw):seed.repeat(28)},address=addr(identity);
  for(const [i,value] of amounts.entries())ledger.set(ref(seed.repeat(32),i),{input:{txHash:seed.repeat(32),outputIndex:i},output:{address,amount:[{unit:'lovelace',quantity:value}]}});
  const snapshot=()=>({networkId:0,changeAddress:'00'+identity.payment+identity.stake,utxos:[...ledger.values()].filter(u=>u.output.address===address&&u.output.amount.length===1).map(({input,output})=>cst.TransactionUnspentOutput.fromCore([{txId:input.txHash,index:input.outputIndex},{address,value:{coins:BigInt(output.amount[0].quantity)}}]).toCbor())});
  return {identity,address,snapshot,witness:h=>'a10081825820'+raw.toString('hex')+'5840'+sign(null,Buffer.from(h,'hex'),privateKey).toString('hex')};
}
const owner=wallet('11',['50000000','5000000']),keeper=wallet('22',['5000000']),merchant=wallet('33',[]),secondMerchant=wallet('44',[]);
const reads={utxos:async addresses=>new Map(addresses.map(a=>[a,[...ledger.values()].filter(u=>u.output.address===a)]))};
const secret=Buffer.alloc(32,15),mac=(purpose,data)=>createHmac('sha256',secret).update('dyad-evergreen-v1:'+purpose+':').update(data).digest();
let now=timing.timeAt(142499187),height=1000,outage=false;
const tip=async()=>({slot:timing.slotAt(now),height,epoch:333,blockTime:now/1000});
const protocolSnapshot=async()=>({params:DEFAULT_PROTOCOL_PARAMETERS,costModels:[DEFAULT_V1_COST_MODEL_LIST,DEFAULT_V2_COST_MODEL_LIST,DEFAULT_V3_COST_MODEL_LIST]});
const fetcher=async(url,opts={})=>{
 if(outage)return Response.json([],{status:503});
 assert(url.startsWith('https://preprod.koios.rest/api/v1/'));
 if(url.includes('asset_txs?')){
  const q=new URL(url).searchParams,name=q.get('_asset_name'),policy=q.get('_asset_policy'),includes=x=>x.asset_name===name&&x.policy_id===policy;
  const events=history.filter(r=>r.assets_minted.some(includes)||r.outputs.some(o=>o.asset_list.some(includes))).map(r=>({tx_hash:r.tx_hash})).reverse();
  return Response.json(events.slice(Number(q.get('offset')),Number(q.get('offset'))+Number(q.get('limit'))));
 }
 const input=JSON.parse(opts.body);
 if(url.endsWith('utxo_info')){return Response.json(input._utxo_refs.map(r=>{const [h,i]=r.split('#'),u=ledger.get(r),t=history.find(x=>x.tx_hash===h);return {tx_hash:h,tx_index:Number(i),is_spent:!u,...(input._extended&&u&&t?{address:u.output.address,payment_cred:keeper.identity.payment,value:u.output.amount[0].quantity,asset_list:[],datum_hash:null,inline_datum:null,reference_script:null,block_height:t.block_height}:{})};}));}
 assert(url.endsWith('tx_info'));return Response.json(history.filter(r=>input._tx_hashes.includes(r.tx_hash)));
};
const pin=payWalletPolicyFor(keeper.identity.payment),walletPolicy=pin.policy;
const live=createPayWalletChain({tip,mac,now:()=>now,fetcher,reads,protocolSnapshot,keeperPayment:keeper.identity.payment,expectedPolicy:pin.policy,expectedAddress:pin.scriptAddress});
assert.equal(live.terms.policy,walletPolicy);
const shop={id:'ab'.repeat(16),address:merchant.snapshot().changeAddress,public:true,name:'Fixture A',offers:[],payOffers:[{id:'sPlus',perks:'Test access',lovelace:'2000000',enabled:true}]};
const shop2={id:'cd'.repeat(16),address:secondMerchant.snapshot().changeAddress,public:true,name:'Fixture B',payOffers:[{id:'sPlus',lovelace:'2000000'}]};
const revision='34'.repeat(32);
async function mine(packet,signer,chain=live){
 const signed=await chain.assemble(packet.preview,signer.witness(packet.preview.txHash)),tx=cst.Transaction.fromCbor(signed.signedCbor),body=tx.body();
 assert.equal(String(tx.getId()),signed.txHash);assert.equal(tx.isValid(),true);
 const policy=chain.terms.policy,unit=policy+packet.state.walletId;
 const inputs=body.inputs().values().map(i=>({tx_hash:String(i.transactionId()),tx_index:Number(i.index())}));
 for(const i of inputs)assert(ledger.delete(ref(i.tx_hash,i.tx_index)),'double spend fixture');
 const outs=body.outputs().map((o,i)=>{
  const asset=o.amount().multiasset()?.get(unit),value=String(o.amount().coin()),address=o.toCore().address,datum=o.datum()?.asInlineData()?.toCbor();
  ledger.set(ref(signed.txHash,i),{input:{txHash:signed.txHash,outputIndex:i},output:{address,amount:[{unit:'lovelace',quantity:value},...(asset?[{unit,quantity:String(asset)}]:[])],...(datum?{plutusData:datum}:{})}});
  return {tx_index:i,payment_addr:{bech32:address},value,asset_list:asset?[{policy_id:policy,asset_name:packet.state.walletId,quantity:String(asset)}]:[],inline_datum:datum?{bytes:datum}:null,reference_script:null};
 });
 const minted=body.mint()?.get(unit);
 history.push({tx_hash:signed.txHash,absolute_slot:timing.slotAt(now),block_height:height,fee:String(body.fee()),inputs,outputs:outs,
  assets_minted:minted?[{policy_id:policy,asset_name:packet.state.walletId,quantity:String(minted)}]:[],plutus_contracts:[{script_hash:policy,valid_contract:true}]});
 now+=1000;return {body,signed,outs};
}
const collateralTx='22'.repeat(32),collateralRef=collateralTx+'#0';
history.push({tx_hash:collateralTx,absolute_slot:timing.slotAt(now)-200,block_height:height-10,fee:'0',inputs:[],outputs:[{tx_index:0,payment_addr:{bech32:keeper.address},value:'5000000',asset_list:[],datum_hash:null,inline_datum:null,reference_script:null}],assets_minted:[],plutus_contracts:[]});
const ownerAddress=owner.snapshot().changeAddress,origin='https://stake-to-perk-preprod-git-staging-pay-wallet-v3-uni-ser-vity.vercel.app',sha=x=>createHash('sha256').update(x).digest('hex'),release='cd'.repeat(32),namespace='a8'.repeat(16);
const operator=generateKeyPairSync('ed25519'),operatorPin=operator.publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('hex');
const mkPermit=m=>({manifest:m,signature:sign(null,firstChargeSigningBytes(m),operator.privateKey).toString('hex')});
const by=(x,y)=>sha(x+'-'+y);
let scope={release,ownerDigest:sha(ownerAddress),namespace,parentDeploymentId:'dpl_'+'a'.repeat(20),parentCommitSha:'a1'.repeat(20),mode:'recovery',status:true,writes:true};
const account=createPayWalletAccounting({walletChain:live,mac,now:()=>now}),ownerKey=account.ownerKey(owner.identity);
const opened=await live.quote('open',{wallet:owner.snapshot(),head:await live.clock(),amount:'14000000',nativePayProduct:true});
const openRefs=await live.verifyNativeOwnerPreview(opened.preview,opened.summary.unsignedCbor,ownerAddress);
await mine(opened,owner);height+=6;
const walletId=opened.state.walletId,sourceOpen=(await live.observe(walletId)).latest;
const mandated=await live.quote('mandate',{wallet:owner.snapshot(),latest:sourceOpen,head:await live.clock(),shop,offer:shop.payOffers[0],revision,nativePayProduct:true});
const mandateRefs=await live.verifyNativeOwnerPreview(mandated.preview,mandated.summary.unsignedCbor,ownerAddress);
await mine(mandated,owner);height+=6;
const latest=(await live.observe(walletId)).latest;
const before=(await live.display(walletId,await live.observe(walletId))).mandates[0];assert.equal(before.eligible,false);
now=mandated.summary.nextDue+1000;
const manifest={version:1,purpose:'dyad-native-pay-first-charge-v1',network:'preprod',origin,namespace,release,parentDeploymentId:scope.parentDeploymentId,parentCommitSha:scope.parentCommitSha,ownerAddress,ownerDigest:scope.ownerDigest,ownerKey,walletId,openTxHash:opened.summary.txHash,mandateTxHash:mandated.summary.txHash,mandateIndex:latest.utxo.input.outputIndex,shop:shop.id,nonce:mandated.summary.nonce,revision,tier:'sPlus',recipient:shop.address,lovelace:'2000000',collateralRef,issuedAt:now,expires:now+1800000};
const envelope=mkPermit(manifest);
// Synthetic source test models the two earlier native product terminal rows;
// both source transactions above really built/evaluated/witnessed/mined locally;
// fixture metadata is synthetic, not a live identity/Google/release proof.
function archived(action,q,refs,sourceTx){
 const txHash=q.summary.txHash,kind=action==='open'?'open':'mandate';
 return {ownerDigest:scope.ownerDigest,ownerKey,release,nonce:by(kind,'nonce'),sealedScopeDigest:by(kind,'sealed'),ticketDigest:by(kind,'ticket'),txHash,action,walletId,shop:action==='open'?null:shop.id,refs,sourceTx,previousPending:null,requestDigest:by(kind,'request'),phase:'confirmed',scopeDigest:by(kind,'scope'),reservationId:by(kind,'reservation'),displayDigest:by(kind,'display'),challengeDigest:by(kind,'challenge'),consentDigest:by(kind,'consent'),witnessDigest:by(kind,'witness'),signedDigest:by(kind,'signed'),journalDigest:by(kind,'journal'),proof:{state:'confirmed',txHash,verified:true,observedAtSlot:timing.slotAt(now),block:history.find(r=>r.tx_hash===txHash).block_height,confirmedDepth:6,collateralSpent:false}};
}
const baseline={...emptyEvergreen(),shops:[shop],payWallets:[{walletId,key:ownerKey,openTxHash:manifest.openTxHash,until:opened.summary.expiresAtSlot}],nativeProductIntents:[archived('open',opened,openRefs,null),archived('mandate',mandated,mandateRefs,manifest.openTxHash)],nativePayFirstChargePermit:envelope};
assert(checkEvergreenState(baseline));assert.equal(firstChargeOperatorPin,null);
let state=structuredClone(baseline),ver=0,lost=false;
const store={read:async()=>({state:structuredClone(checkEvergreenState(state)),version:ver}),write:async(v,s)=>{if(v!==ver)return false;state=structuredClone(checkEvergreenState(s));ver++;if(lost)throw Error('lost ack');return true;}};
const token='b4'.repeat(32),handler=createEvergreen({store,secret,verifyProof:async()=>false,chain:{tip,observeMany:async()=>new Map()},clock:()=>now,walletFactory:m=>createPayWalletChain({tip,mac:m,now:()=>now,fetcher,reads,protocolSnapshot,keeperPayment:keeper.identity.payment,expectedPolicy:pin.policy,expectedAddress:pin.scriptAddress}),walletConfig:{mode:'preview',uiEnabled:true,writesEnabled:false,chargesEnabled:false},walletKeeperAccess:req=>req.headers.get('x-dyad-keeper-token')===token,walletDeploymentSha:scope.parentCommitSha,keeperNamespace:namespace,firstChargeRuntime:async()=>scope,firstChargePin:operatorPin});
const call=async(action,input,auth=true)=>{const x=await handler(new Request(origin+'/api/v3/pay-wallet/'+action,{method:'POST',headers:{'content-type':'application/json',origin,'x-dyad-keeper-token':auth?token:'ce'.repeat(32)},body:JSON.stringify(input)}));return {http:x.status,value:await x.json()};};
const input={wallet:keeper.snapshot(),walletId,shop:shop.id,nonce:manifest.nonce};
const fail=async(a,i)=>assert.notEqual((await call(a,i)).http,200,a);
const req=new Request(origin+'/api/v3/pay-wallet/charge-quote',{method:'POST',headers:{origin,'x-dyad-keeper-token':token}});
assert.equal(firstChargeRoute(req),false);assert.equal(firstChargeRoute(req,operatorPin),true);assert.equal(verifyFirstChargePermit(envelope,scope,undefined,now),null);assert.equal(verifyFirstChargePermit(envelope,scope,operatorPin,now).id,permitId(envelope));
for(const altered of [{...scope,mode:'active'},{...scope,release:'ff'.repeat(32)},{...scope,ownerDigest:'ff'.repeat(32)},{...scope,parentDeploymentId:'dpl_'+'z'.repeat(20)},{...scope,parentCommitSha:'ff'.repeat(20)},{...scope,namespace:'ff'.repeat(16)}])assert.equal(verifyFirstChargePermit(envelope,altered,operatorPin,now),null);
assert.equal(verifyFirstChargePermit(envelope,scope,operatorPin,manifest.expires),null);
assert.equal((await call('keeper-vaults',{after:null},false)).http,404);
const discovery={after:null,firstChargePermitId:permitId(envelope)};
const listed=(await call('keeper-vaults',discovery)).value;assert.deepEqual(listed.wallets.map(x=>x.walletId),[walletId]);assert.equal(listed.firstChargePermitId,permitId(envelope));
await fail('keeper-vaults',{...discovery,after:'ac'.repeat(32)});await fail('keeper-vaults',{...discovery,firstChargePermitId:'ff'.repeat(32)});await fail('charge-quote',{...input,walletId:'ff'.repeat(32)});await fail('charge-quote',{...input,shop:'ff'.repeat(16)});await fail('charge-quote',{...input,nonce:'99'});
const oldState=structuredClone(state),reset=()=>{state=structuredClone(oldState);ver++;};
for(const patch of [{recipient:secondMerchant.snapshot().changeAddress},{revision:'ff'.repeat(32)},{lovelace:'3000000'},{mandateIndex:manifest.mandateIndex+1},{collateralRef:'11'.repeat(32)+'#0'}]){
 state.nativePayFirstChargePermit=mkPermit({...manifest,...patch});ver++;await fail('charge-quote',input);reset();
}
state.nativePayFirstChargePermit={...envelope,signature:'aa'.repeat(64)};ver++;await fail('charge-quote',input);reset();
state.nativeProductIntents=state.nativeProductIntents.slice(0,1);ver++;await fail('charge-quote',input);reset();
scope={...scope,mode:'active'};await fail('charge-quote',input);scope={...scope,mode:'recovery'};
state.joins=[{key:mac('join-reservation',shop.id+':'+owner.identity.payment).toString('hex'),txHash:'de'.repeat(32),until:timing.slotAt(now)+120}];ver++;await fail('charge-quote',input);reset();
// Lost CAS acknowledgment leaves the original one-shot reservation durably
// fenced, even though the worker never got a quote/ticket. No second or new
// permit wins. Exact absence after TTL+120 and source unspent settles expiry.
const savedNow=now;
lost=true;await fail('charge-quote',input);lost=false;
assert.equal(state.nativePayFirstChargeUses.length,1);
const lostHash=state.nativePayFirstChargeUses[0].txHash;
assert(firstChargeBlocks(state,ownerKey));assert.equal((await call('keeper-vaults',discovery)).value.firstChargeUse.txHash,lostHash);await fail('charge-quote',input);
let pendingLost=await call('keeper-vaults',{after:null,settle:lostHash});assert.equal(pendingLost.value.state,'pending');
now=timing.timeAt(state.nativePayFirstChargeUses[0].expiresAtSlot+121);
outage=true;await fail('keeper-vaults',{after:null,settle:lostHash});assert(firstChargeBlocks(state,ownerKey));outage=false;
const fakeCollateral=ledger.get(collateralRef);ledger.delete(collateralRef);await fail('keeper-vaults',{after:null,settle:lostHash});assert(firstChargeBlocks(state,ownerKey));ledger.set(collateralRef,fakeCollateral);
const expired=await call('keeper-vaults',{after:null,settle:lostHash});assert.equal(expired.http,200);assert.equal(expired.value.state,'expired-unconfirmed');assert(!firstChargeBlocks(state,ownerKey));await fail('charge-quote',input);
console.log('PASS lost ACK sticky exact reservation, no retry, unavailable chain does not unlock, expiry+120 double exact absent original source & keeper collateral unspent terminal (spent collateral denied)');
reset();now=savedNow; // test-only branch rollback before actual local payment
const raced=await Promise.all([call('charge-quote',input),call('charge-quote',input)]);assert.deepEqual(raced.map(x=>x.http).sort(),[200,409]);
const q=raced.find(x=>x.http===200).value;
assert.equal(q.firstChargePermitId,permitId(envelope));assert.equal(state.nativePayFirstChargeUses[0].phase,'reserved');
assert(firstChargeBlocks(state,ownerKey));assert(nativeProductBlocks(state,ownerKey));assert(!nativeProductBlocks(state,ownerKey,q.txHash));assert.equal(state.payWallets[0].pending.txHash,q.txHash);
await fail('charge-quote',input);
const syntheticScope={...live.terms,origin},h=await live.clock(),mandate=latest.state.mandates[0],collateral={ref:collateralRef,wallet:keeper.snapshot()};
guardChargeFor(syntheticScope,{quote:q,latest,mandate,head:h,collateral});
assert.throws(()=>guardChargeFor(syntheticScope,{quote:{...q,feeLovelace:'1000001'},latest,mandate,head:h,collateral}));
assert.throws(()=>guardChargeFor(syntheticScope,{quote:{...q,collateralAtRiskLovelace:'1500001'},latest,mandate,head:h,collateral}));
assert.throws(()=>guardChargeFor(syntheticScope,{quote:{...q,recipientAddress:secondMerchant.address},latest,mandate,head:h,collateral}));
const checkReq={ticket:q.ticket,txHash:q.txHash,phase:'before-sign'};
const check=(await call('charge-check',checkReq));assert.equal(check.http,200);
const {version:_,...authReply}=check.value;checkChargeAuthorizationFor(syntheticScope,authReply,{quote:q,mandate,latest,phase:'before-sign',head:h,wallSlot:live.wallSlot()});
await fail('charge-check',{...checkReq,txHash:'ee'.repeat(32)});
const savedScope=scope;scope={...scope,mode:'off',writes:false};await fail('charge-check',checkReq);scope=savedScope;
const savedClock=now;now=timing.timeAt(q.expiresAtSlot-49);await fail('charge-check',checkReq);now=savedClock;
outage=true;await fail('charge-check',checkReq);outage=false;assert(firstChargeBlocks(state,ownerKey));
await fail('assemble',{ticket:q.ticket,witness:owner.witness(q.txHash)});
await fail('charge-check',{...checkReq,phase:'before-submit'});
const signedReq={ticket:q.ticket,witness:keeper.witness(q.txHash)};
const both=await Promise.all([call('assemble',signedReq),call('assemble',signedReq)]);assert.deepEqual(both.map(x=>x.http).sort(),[200,409]);
const signed=both.find(x=>x.http===200).value;assert.equal(signed.txHash,q.txHash);assert.equal(state.nativePayFirstChargeUses[0].phase,'assembled');
assert(exactWitnessFor(syntheticScope,q.unsignedCbor,signed.signedCbor,q.txHash));
assert(!JSON.stringify(state).includes(signed.signedCbor)&&!JSON.stringify(state).includes(signedReq.witness));
await fail('assemble',signedReq);
const grants=await Promise.all([call('charge-check',{...checkReq,phase:'before-submit'}),call('charge-check',{...checkReq,phase:'before-submit'})]);assert.deepEqual(grants.map(x=>x.http).sort(),[200,409]);
assert.equal(state.nativePayFirstChargeUses[0].phase,'dispatch-authorized');await fail('charge-check',{...checkReq,phase:'before-submit'});
const pending=(await call('keeper-vaults',{after:null,settle:q.txHash})).value;assert.equal(pending.state,'pending');
assert(nativeProductBlocks(state,ownerKey));
// Local mining only. Use exact body already witnessed and permissioned.
const claim=JSON.parse(Buffer.from(q.ticket.split('.')[0],'base64url'));
const beforeInvalid=structuredClone(state),beforeHeight=height,beforeNow=now,c=ledger.get(collateralRef),collateralReturn=cst.Transaction.fromCbor(signed.signedCbor).body().collateralReturn(),returned={payment_addr:{bech32:keeper.address},value:String(collateralReturn.amount().coin()),asset_list:[],datum_hash:null,inline_datum:null,reference_script:null};
const failed={tx_hash:q.txHash,absolute_slot:q.validFromSlot+1,block_height:height,fee:q.feeLovelace,valid_contract:false,inputs:[],outputs:[],assets_minted:[],plutus_contracts:[{script_hash:walletPolicy,valid_contract:false}],collateral_inputs:[{tx_hash:collateralTx,tx_index:0}],collateral_output:returned,native_scripts:[]};
history.push(failed);ledger.delete(collateralRef);now=timing.timeAt(q.validFromSlot+2);
assert.equal((await call('keeper-vaults',{after:null,settle:q.txHash})).value.state,'pending');height+=6;
for(const altered of [{valid_contract:true},{plutus_contracts:[]},{plutus_contracts:[{script_hash:walletPolicy}]},{tx_hash:'fa'.repeat(32)},{collateral_inputs:[]},{outputs:[{payment_addr:{bech32:merchant.address},value:'2000000',asset_list:[]}]},{collateral_output:{...returned,value:'4999999'}},{assets_minted:[{policy_id:walletPolicy,asset_name:'ab'.repeat(32),quantity:'1'}]}]){
 history[history.length-1]={...failed,...altered};
 const x=await call('keeper-vaults',{after:null,settle:q.txHash});assert(x.http!==200||x.value.state==='pending');assert(firstChargeBlocks(state,ownerKey));
}
const applied={...failed,inputs:[{tx_hash:collateralTx,tx_index:0,payment_addr:{bech32:keeper.address},value:'5000000',asset_list:[],datum_hash:null,inline_datum:null,reference_script:null}],outputs:[{...returned,tx_index:2}],collateral_inputs:[],collateral_output:null,plutus_contracts:[],reference_inputs:[],withdrawals:[],certificates:[],proposal_procedures:[],voting_procedures:[],metadata:null,deposit:'0',treasury_donation:'0'};
for(const altered of [{valid_contract:undefined},{valid_contract:true},{inputs:[{...applied.inputs[0],value:'5000001'}]},{outputs:[{...applied.outputs[0],tx_index:1}]},{outputs:[{...applied.outputs[0],payment_addr:{bech32:merchant.address}}]},{withdrawals:[{}]},{certificates:[{}]},{fee:'1'}]){
 history[history.length-1]={...applied,...altered};const x=await call('keeper-vaults',{after:null,settle:q.txHash});assert(x.http!==200||x.value.state==='pending');assert(firstChargeBlocks(state,ownerKey));
}
// Positive checks both separate recognized provider shape variants with exact source.
history[history.length-1]=applied;
assert(await live.verifyFirstChargeInvalid({txHash:q.txHash,source:latest,collateralRef,validFromSlot:q.validFromSlot,expiresAtSlot:q.expiresAtSlot,risk:q.collateralAtRiskLovelace,fee:q.feeLovelace},await live.clock()));
history[history.length-1]=failed;ledger.set(collateralRef,c);await fail('keeper-vaults',{after:null,settle:q.txHash});ledger.delete(collateralRef);
const sourceKey=ref(latest.utxo.input.txHash,latest.utxo.input.outputIndex),sourceCoin=ledger.get(sourceKey);ledger.delete(sourceKey);await fail('keeper-vaults',{after:null,settle:q.txHash});ledger.set(sourceKey,sourceCoin);
outage=true;await fail('keeper-vaults',{after:null,settle:q.txHash});outage=false;
const invalid=await call('keeper-vaults',{after:null,settle:q.txHash});assert.equal(invalid.http,200);assert.equal(invalid.value.state,'confirmed-invalid');assert.equal(state.payWallets[0].pending,undefined);assert(!nativeProductBlocks(state,ownerKey));assert.equal((await account.inspect(state.payWallets[0])).pending,false);assert.equal((await live.display(walletId,await live.observe(walletId))).mandates[0].eligible,false);assert.equal((await call('keeper-vaults',{after:null,settle:q.txHash})).value.state,'confirmed-invalid');await fail('charge-quote',input);
const cancel=await live.quote('cancel',{wallet:owner.snapshot(),head:await live.clock(),latest:(await account.inspect(state.payWallets[0])).latest,shop:shop.id,nonce:mandate.nonce,nativePayProduct:true});assert(cancel.summary.txHash);
console.log('PASS exact six-block failed script invalid, exact keeper collateral consumed/risk return, no merchant payment, source unspent, owner cancel recovered and no retry; malformed/depth/hash/output/source/outage denied');
state=beforeInvalid;ver++;height=beforeHeight;now=beforeNow;ledger.set(collateralRef,c);history.pop();
const mined=await mine({preview:claim.preview,state:latest.state},keeper);assert.equal(mined.signed.signedCbor,signed.signedCbor);
assert.equal((await live.display(walletId,await live.observe(walletId))).mandates[0].eligible,false);
assert.equal((await call('keeper-vaults',{after:null,settle:q.txHash})).value.state,'pending');
height+=6;
const settled=await call('keeper-vaults',{after:null,settle:q.txHash});assert.equal(settled.http,200);assert.equal(settled.value.state,'confirmed');assert(!firstChargeBlocks(state,ownerKey));assert(validFirstChargeState(state));assert.equal((await live.display(walletId,await live.observe(walletId))).mandates[0].eligible,true);await fail('charge-quote',input);
scope={...scope,mode:'off',writes:false};assert.equal((await call('keeper-vaults',{after:null,settle:q.txHash})).value.state,'confirmed');assert.equal((await call('keeper-vaults',discovery)).value.firstChargeUse.phase,'confirmed');await fail('charge-quote',input);
console.log('PASS finite first-charge actual mounted parent route, real Mesh/Plutus open/mandate/first charge, exact keeper and signed permit, concurrent quote/assembly/dispatch CAS once, pending owner fence, six confirmations/eligible, exact merchant fee/risk',q.feeLovelace,q.collateralAtRiskLovelace,'no external network');
// Lost response and expiry scenario use fresh synthetic state snapshot & before-charge ledger from separate test?
// Test the same terminal state cannot be overwritten; replay of recorded use denied.
assert.equal((await call('keeper-vaults',{after:null,settle:'da'.repeat(32)})).http,409);
console.log('PASS terminal receipt remains available in off mode; no new keeper authority');

// Exact worker journal loss behavior: synthetic protected-directory metadata,
// never asks the pinned keeper to sign and never calls an actual provider.
const workerClock=()=>now,workerConfig={armed:true,until:now+1800000,namespace,deployment:'a1'.repeat(20),walletId,openTxHash:manifest.openTxHash,shop:manifest.shop,nonce:manifest.nonce,collateralRef,firstCharge:{permitId:permitId(envelope),release,ownerAddress,mandateTx:manifest.mandateTxHash,mandateIndex:manifest.mandateIndex,revision,tier:manifest.tier,recipientAddress:q.recipientAddress,lovelace:manifest.lovelace}};
let workerJournal=newJournalV3(namespace),workerVer=0,workerQuotes=0,workerSigns=0,workerSubmits=0,catalogUse=null,workerSettles=0;
const workerStore={acquire:async()=> 'lease',read:async()=>({version:workerVer,journal:structuredClone(workerJournal)}),cas:async(_,v,j)=>{assert.equal(v,workerVer);workerJournal=structuredClone(j);workerVer++;return {version:workerVer,journal:structuredClone(j)};},release:async()=>{},archive:async()=>{throw Error('never archive unsigned fixture');}};
const workerRequest=async(action,x)=>{if(action==='keeper-vaults'&&x.settle){assert.equal(x.settle,q.txHash);assert.equal(x.after,null);workerSettles++;return {scheme:V3.scheme,network:V3.network,policy:V3.policy,txHash:q.txHash,state:'confirmed-invalid'};}if(action==='keeper-vaults'){assert.equal(x.firstChargePermitId,permitId(envelope));return {scheme:V3.scheme,policy:V3.policy,periodMs:V3.periodMs,namespace,next:null,firstChargePermitId:permitId(envelope),release,firstChargeUse:catalogUse,wallets:[{walletId,openTxHash:manifest.openTxHash,expiresAtSlot:opened.summary.expiresAtSlot}]};}assert.equal(action,'charge-quote');workerQuotes++;assert(workerJournal.used&&workerJournal.firstChargeIntent.permitId===permitId(envelope)&&workerJournal.pending===null);throw Error('simulated missing HTTP response');};
const workerChain={terms:V3,clock:async()=>({slot:q.validFromSlot,height,epoch:333,now}),observe:async()=>({entries:[sourceOpen,latest],latest}),verifyUnspent:async()=>true,verifyFirstChargeInvalid:async()=>null,wallSlot:()=>q.validFromSlot};
const workerRun=()=>runV3Cycle({config:workerConfig,store:workerStore,ledger:{chain:workerChain,collateral:async()=>({ref:collateralRef,wallet:keeper.snapshot()})},request:workerRequest,verifyDeployment:async()=>true,signWitness:async()=>{workerSigns++;throw Error('never sign');},submit:async()=>{workerSubmits++;throw Error('never submit');},now:workerClock});
await assert.rejects(workerRun,/simulated missing HTTP response/);
assert.equal((await workerRun()).state,'quote-outcome-unknown');assert.equal(workerQuotes,1);
catalogUse={txHash:q.txHash,fromTx:manifest.mandateTxHash,validUntil:q.expiresAtSlot,fee:q.feeLovelace,risk:q.collateralAtRiskLovelace,phase:'reserved'};
assert.equal((await workerRun()).state,'awaiting-confirmation');assert.equal(workerJournal.pending.hash,q.txHash);assert.equal(workerJournal.pending.firstChargePermitId,permitId(envelope));
assert.equal(workerQuotes,1);assert.equal(workerSigns,0);assert.equal(workerSubmits,0);
console.log('PASS worker durable prequote marker, lost HTTP without any retry, exact archived receipt metadata restore, zero witness/submit');
workerChain.verifyFirstChargeInvalid=async()=>{throw Error('ambiguous invalid evidence');};
await assert.rejects(workerRun,/ambiguous invalid evidence/);assert.equal(workerSettles,0);assert.equal(workerJournal.pending.hash,q.txHash);
workerChain.verifyFirstChargeInvalid=async x=>{assert.equal(x.txHash,q.txHash);assert.equal(x.source.txHash,manifest.mandateTxHash);assert.equal(x.risk,q.collateralAtRiskLovelace);return {block:height-6,observedAtSlot:q.validFromSlot+60,confirmedDepth:6};};
assert.equal((await workerRun()).state,'confirmed-invalid');assert.equal(workerSettles,1);assert.equal(workerJournal.pending,null);assert.equal(workerJournal.used,true);assert.equal((await workerRun()).state,'one-shot-complete');
assert.equal(workerQuotes,1);assert.equal(workerSigns,0);assert.equal(workerSubmits,0);
console.log('PASS worker ambiguous invalid evidence stays sticky, independently verified invalid requires exact parent terminal ack and retires local journal without regrant/retry');


// Direct Node HTTPS over loopback, ephemeral test-only TLS from openssl fixture.
import {createServer,request as nodeRequest} from 'node:https';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=await mkdtemp(join(tmpdir(),'dyad-keeper-tls-'));
let server;
try{
 const gen=spawnSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-addext','subjectAltName=DNS:localhost','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});assert.equal(gen.status,0);
 const cert=await readFile(join(dir,'cert.pem')),key=await readFile(join(dir,'key.pem'));
 let requests=0,mode='ok';
 server=createServer({cert,key},(req,res)=>{requests++;assert.equal(req.method,'POST');assert.equal(req.url,'/api/v3/pay-wallet/keeper-vaults');assert.equal(req.headers.origin,V3.origin);assert.equal(req.headers['x-dyad-keeper-token'],token);assert(!Object.keys(req.headers).some(k=>k.startsWith('sec-fetch-')));assert(!req.headers.cookie&&!req.headers.authorization&&!req.headers.referer);req.resume();req.on('end',()=>{res.writeHead(mode==='redirect'?302:200,{'content-type':'application/json','x-dyad-v3-deployment-sha':scope.parentCommitSha,...(mode==='redirect'?{location:V3.origin+'/another'}:{})});res.end(mode==='oversize'?'x'.repeat(1000001):'{"ok":true}');});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const transport=(url,h,b)=>strictKeeperHttps(url,h,b,{request:(u,opt,cb)=>{assert.equal(u.origin,V3.origin);assert.equal(opt.rejectUnauthorized,true);return nodeRequest(new URL('https://localhost:'+server.address().port+u.pathname),{...opt,hostname:'127.0.0.1',servername:'localhost',ca:cert},cb);}});
 const client=scopedRequestFor(V3,{config:{firstCharge:{},token,deployment:scope.parentCommitSha},httpsTransport:transport,fetcher:()=>{throw Error('fetch must not be called');}});
 assert.deepEqual(await client('keeper-vaults',{}),{ok:true});mode='redirect';await assert.rejects(client('keeper-vaults',{}));mode='oversize';await assert.rejects(client('keeper-vaults',{}));assert.equal(requests,3);
 console.log('PASS actual Node HTTPS request wire: no Sec-Fetch, no browser auth/cookie/referer, redirect denied and bounded response, no retry');
}finally{if(server)await new Promise(r=>server.close(r));await rm(dir,{recursive:true,force:true});}
