import assert from 'node:assert/strict';
import {v3Terms,v3Status,bindPayWalletV3} from '../extras/v2.pay-wallet.mjs';
import {V3_POLICY,V3_SCRIPT,V3_KEEPER,reviewedPayWalletPin,pinnedV3Terms} from '../extras/v2.pay-wallet-ledger.mjs';
import {nativePayProductVersion,sameNativePayOwner} from '../extras/v2.pay-wallet-actions.mjs';
import {WalletSession} from '../client/wallet.mjs';
const stageOrigin='https://stake-to-perk-preprod-git-staging-pay-wallet-v3-uni-ser-vity.vercel.app';
const publicOrigin='https://stake-to-perk-preprod.vercel.app';
const terms={network:'preprod',scheme:'dyad-pay-wallet-v3',uiEnabled:true,writesEnabled:false,periodMs:2592000000,maxMandates:6,maxNetworkFeeLovelace:'1000000',policy:V3_POLICY,scriptAddress:V3_SCRIPT,keeperPayment:V3_KEEPER,sharedFloorLovelace:'2000000',confirmationBlocks:6};
const mandate={shop:'a'.repeat(32),merchantName:'Example studio',tier:'sPro',paidTier:'sPlus',lovelace:'3000000',nonce:'1',state:'active',enabled:true,eligible:true,paidUntil:1900000000000,nextDue:1900000000000};
const status={network:'preprod',scheme:terms.scheme,policy:terms.policy,walletId:'b'.repeat(64),state:'open',confirmed:true,balanceLovelace:'22000000',minimumStateLovelace:'5000000',spendableLovelace:'17000000',mandates:[mandate]};
assert(v3Terms(terms));assert(reviewedPayWalletPin(stageOrigin));assert(pinnedV3Terms(terms,stageOrigin));assert(reviewedPayWalletPin(publicOrigin));assert(!pinnedV3Terms(terms,publicOrigin));assert(!pinnedV3Terms(terms,publicOrigin+'/v2'));for(const url of [stageOrigin+'.evil.example',stageOrigin.replace('https:','http:'),'https://dyadprotocol.com/','https://'+new URL(stageOrigin).hostname+':444/']){assert.equal(reviewedPayWalletPin(url),null);assert(!pinnedV3Terms(terms,url));}assert(!pinnedV3Terms({...terms,policy:'314dcd30549f97de5d93d15cbd559597d425fcc314efc4175e86e83b'},stageOrigin));
// Mock only the hidden UI containers; public may read terms but must not latch even
// when the hypothetical server would claim Preview policy and write enabled.
let requests=0;const container={hidden:true,replaceChildren(){}},dialog={open:false,addEventListener(){}},mockEl=()=>({append(){},replaceChildren(){}});const previousLocation=globalThis.location,previousDocument=globalThis.document;try{globalThis.document={getElementById:id=>id==='pay-smart-wallet'?container:id==='pay-smart-wallet-dialog'?dialog:null,createElement:mockEl};for(const origin of [publicOrigin,stageOrigin+'.evil.example','https://dyadprotocol.com']){container.hidden=true;globalThis.location={href:origin+'/v2'};const ui=bindPayWalletV3({request:async()=>{requests++;return {...terms,writesEnabled:true}},context:()=>null,language:()=>1,refresh:()=>{},connect:()=>{}});await ui.readTerms();if(origin===publicOrigin){assert(ui.enabled());assert(ui.blocked());assert(!ui.canHandoff('open'));}else{assert(!ui.enabled());assert(container.hidden);}}}finally{if(previousLocation===undefined)delete globalThis.location;else globalThis.location=previousLocation;if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;}assert.equal(requests,1);for(const x of [{uiEnabled:false},{scheme:'dyad-autopay-member-fee-v2'},{periodMs:300000},{network:'mainnet'},{policy:'legacy'}])assert.equal(v3Terms({...terms,...x}),false);
assert.equal(v3Status(status,terms),status);
const firstMandate={...mandate,paidTier:null,paidUntil:null,eligible:false,state:'pending'};
assert(v3Status({...status,mandates:[firstMandate]},terms));
const cancelled={...mandate,merchantName:null,enabled:false,nextDue:null,eligible:true,state:'cancelled'};
assert(v3Status({...status,mandates:[cancelled]},terms));
assert.equal(v3Status({...status,mandates:[{...firstMandate,paidUntil:1900000000000}]},terms),null);
assert.equal(v3Status({...status,mandates:[{...cancelled,nextDue:1900000000000}]},terms),null);
for(const x of [{network:'mainnet'},{policy:'b'.repeat(56)},{spendableLovelace:'22000000'},{minimumStateLovelace:'1000000'},{confirmed:false},{walletId:'c'.repeat(32)},{mandates:[mandate,mandate]},{mandates:[{...mandate,nonce:'9007199254740991'}]},{mandates:[{...mandate,paidTier:'invalid'}]}])assert.equal(v3Status({...status,...x},terms),null);
const depleted={...status,balanceLovelace:'4000000',spendableLovelace:'0'};assert.equal(v3Status(depleted,terms),depleted);
// Same real WalletSession adapter used by both provider types; synthetic account identity, no signing.
let address='00'+'1'.repeat(112),network=0,signatures=0;
const wallet={getNetworkId:async()=>network,getChangeAddress:async()=>address,getUtxos:async()=>[],getBalance:async()=> '00',signTx:async()=>{signatures++;throw Error('forbidden');},signData:async()=>{signatures++;throw Error('forbidden');}};
const providers={'utxos-hosted':{enable:async()=>wallet},cip30:{enable:async()=>wallet}};
const shared=new WalletSession();
for(const provider of ['utxos-hosted','cip30']){const connected=await shared.connect(providers,provider);assert.equal(connected.state,'empty');assert.equal((await shared.snapshot({identityOnly:true})).changeAddress,address);const before=shared.current;await shared.snapshot({identityOnly:true});assert.equal(shared.current,before);assert.equal(signatures,0);}
address='00'+'2'.repeat(112);await assert.rejects(shared.snapshot({identityOnly:true}),/account\/network changed/);assert.equal(shared.current,null);network=1;assert.equal((await shared.connect(providers,'utxos-hosted')).state,'wrong-network');assert.equal(signatures,0);
console.log('Pay Smart Wallet V3: disabled defaults, strict scope, balance/nonce/paid tier checks, actual shared WalletSession fixture pass. No signature or transaction.');

// Actual V2 subscription UI module. Offline DOM/transport, no wallet secrets.
class ProductElement {
 constructor(tag){this.tag=tag;this.children=[];this.open=false;this.hidden=false;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 addEventListener(){}
 showModal(){this.open=true;}
 close(){this.open=false;}
}
const nodes=element=>[element,...element.children.flatMap(nodes)];
const container2=new ProductElement('section'),dialog2=new ProductElement('dialog');
const oldDocument=globalThis.document,oldLocation=globalThis.location;
globalThis.location={href:stageOrigin+'/v2'};
globalThis.document={getElementById:id=>id==='pay-smart-wallet'?container2:id==='pay-smart-wallet-dialog'?dialog2:null,createElement:tag=>new ProductElement(tag)};
try{
 const lockedOwner='00'+'e'.repeat(112),readOnly={id:'dyad-native',address:lockedOwner,api:{nativeHandoffReadOnly:true}};
 let productWallet=readOnly,planCalls=0,previewCalls=0,contextCalls=0,stageTerms=terms;
 let stageStatus={...status,mandates:[firstMandate]};
 let proposed=null;
 let savedRecovery=[];
 const ui=bindPayWalletV3({
  request:async path=>{
   planCalls++;
   return path.endsWith('/terms')?stageTerms:stageStatus;
  },
  context:()=>({active:productWallet,accessPass:'fixture-read-proof',snapshot:async()=>{
   contextCalls++;return {networkId:0,changeAddress:productWallet.address};
  }}),
  actions:{enabled:()=>!productWallet.api.nativeHandoffReadOnly,pending:()=>null,busy:()=>false,clear(){},historicalReceipts:addr=>addr===lockedOwner?savedRecovery:[],
   quote:async()=>{previewCalls++;throw Error('unexpected quote');}},
  handoff:draft=>{proposed=draft;},readAllowed:()=>true,refresh(){},connect(){},language:()=>1
 });
 await ui.readTerms();
 await ui.read();
 assert(!ui.canHandoff('mandate'));
 assert(nodes(container2).some(n=>n.textContent?.startsWith('Renewal authorized. Access starts after')));
 assert.equal(sameNativePayOwner(readOnly,lockedOwner),false);
 stageTerms={...terms,writesEnabled:true,nativePayProductVersion,nativePayProductRelease:'2'.repeat(64),nativePayProductMode:'active',nativePayProductWritesEnabled:true,nativePayProductStatusEnabled:true};
 await ui.readTerms();
 assert(ui.canHandoff('mandate'));
 assert(!ui.canHandoff('withdraw'));
 const selection={shop:'b'.repeat(32),tier:'sPlus',lovelace:'2000000',recipientAddress:'00'+'0'.repeat(112),merchantName:'Test studio'};
 assert(ui.choose(selection));
 assert(nodes(dialog2).find(n=>n.textContent==='Continue with the same wallet'));
 nodes(dialog2).find(n=>n.textContent==='Continue with the same wallet').onclick();
 assert.deepEqual(proposed.selection,selection);
 assert.equal(proposed.action,'mandate');
 assert.equal(previewCalls,0);
 const high={...selection,lovelace:'999999999'};
 assert(ui.choose(high));
 assert(!nodes(dialog2).some(n=>n.textContent==='Continue with the same wallet'));
 assert(nodes(dialog2).some(n=>n.textContent?.startsWith('Insufficient available payment balance.')));
 assert(!nodes(dialog2).some(n=>n.textContent==='Top up'));
 assert.equal(previewCalls,0);
 stageStatus={...status,state:'not-created',walletId:null,balanceLovelace:'0',minimumStateLovelace:'0',spendableLovelace:'0',mandates:[]};
 await ui.read();
 assert(ui.choose(selection));
 assert(!nodes(dialog2).some(n=>n.textContent==='Continue with the same wallet'));
 assert(nodes(dialog2).some(n=>n.textContent==='Create payment wallet'));
 nodes(dialog2).find(n=>n.textContent==='Create payment wallet').onclick();
 assert(nodes(dialog2).some(n=>n.textContent?.startsWith('Creating the payment wallet requires its own approval.')));
 assert(nodes(dialog2).some(n=>n.textContent==='Continue with the same wallet'));
 assert.equal(previewCalls,0);
 stageStatus={...status,mandates:[firstMandate]};

 productWallet={id:'dyad-native',address:'00'+'f'.repeat(112),api:{nativePayProductStatusEnabled:true,payProductPending:async()=>null,payProductStatus:async()=>null,nativePayProduct:{version:nativePayProductVersion,release:'2'.repeat(64),mode:'active'}}};
 assert.equal(sameNativePayOwner(productWallet,lockedOwner),false);
 productWallet={...productWallet,address:lockedOwner};
 assert(sameNativePayOwner(productWallet,lockedOwner));
 await ui.read();
 assert(ui.resumeHandoff(proposed));
 assert.equal(previewCalls,0);
 assert(contextCalls>=2);
 stageTerms={...stageTerms,writesEnabled:false,nativePayProductMode:'recovery',nativePayProductWritesEnabled:false};
 await ui.readTerms();
 assert(!ui.canHandoff('mandate'));
 assert(!ui.canHandoff('cancel'));
 assert(!ui.canHandoff('close'));
 assert(ui.canHandoff('status'));
 stageStatus={...status,mandates:[cancelled]};
 await ui.read();
 assert(nodes(container2).some(n=>n.textContent?.startsWith('Renewal stopped. Paid access continues')));
 assert.equal(previewCalls,0);
 productWallet=readOnly;await ui.read();
 const statusButton=nodes(container2).find(n=>n.textContent==='Check previous payment status');
 assert(statusButton);statusButton.onclick();assert.deepEqual(proposed,{action:'status'});
 assert.equal(previewCalls,0);
 assert(planCalls>=4);
 savedRecovery=[{version:1,network:'preprod',scheme:'dyad-pay-wallet-v3',policy:V3_POLICY,scriptAddress:V3_SCRIPT,keeperPayment:V3_KEEPER,walletId:'b'.repeat(64),openTxHash:'a'.repeat(64)}];
 stageTerms=null;await ui.readTerms();assert(!ui.canHandoff('status'));assert(!ui.canHandoff('open'));
 assert(nodes(container2).some(n=>n.textContent==='Export saved recovery receipt'));
 assert(nodes(container2).some(n=>n.textContent?.startsWith('Saved public identifiers only')));
 productWallet={...readOnly,address:'00'+'f'.repeat(112)};ui.render();
 assert(!nodes(container2).some(n=>n.textContent==='Export saved recovery receipt'));assert.equal(previewCalls,0);

}finally{
 if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;
 if(oldLocation===undefined)delete globalThis.location;else globalThis.location=oldLocation;
}
console.log('V2 native handoff draft runs through the actual subscription component. Default-off, same-address, first charge, recovery-only and no auto-preview passed.');
