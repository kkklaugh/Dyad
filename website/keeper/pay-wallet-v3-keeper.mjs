// Isolated Preprod V3 worker, no private key, deployment or submit by default.
// The application verifies catalog HMAC, current listing and conflicts at BOTH
// charge quote and assembly. This separate guard checks independent chain data
// and the serialized body; it never takes the catalog MAC key.
import {createRequire} from 'node:module';
import {request as httpsRequest} from 'node:https';
import {createPublicKey,verify} from 'node:crypto';
import {createPayWalletChain,decodePayWallet,chargeSuccessor,payWalletPolicyFor} from '../.work/off-chain/scripts/pay-wallet-chain.mjs';
import {assertAutopayWalletCosts} from '../.work/off-chain/scripts/autopay-chain.mjs';
const require=createRequire(new URL('../../off-chain/package.json',import.meta.url));
const {cst,TxBuilder}=require('@meshsdk/core');
const {blake2b}=require('@noble/hashes/blake2b');
const timing=new TxBuilder({network:'preprod',evaluator:null});
import {originalPreviewPayWalletPin,reviewedPreviewPayWalletPin,reviewedPublicFinitePayWalletPin,validReviewedPublicFinitePayWalletPin,payWalletPreviewOrigin,payWalletPublicOrigin} from '../core/scripts/pay-wallet-v3-pins.mjs';
export const V3=Object.freeze({scheme:'dyad-pay-wallet-v3',network:'preprod',periodMs:2592000000,...reviewedPreviewPayWalletPin,origin:payWalletPreviewOrigin});
const timeout=()=>AbortSignal.timeout(8000);
const valid=(n,v)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v);
const txid=v=>valid(64,v),shopid=v=>valid(32,v),safe=v=>Number.isSafeInteger(v)&&v>=0;
const decimal=v=>typeof v==='string'&&/^(?:0|[1-9][0-9]{0,19})$/.test(v);
const ref=i=>String(i.transactionId())+'#'+String(i.index());
const addr=x=>cst.serializeAddress({pubKeyHash:x.payment,stakeCredentialHash:x.stake},0);
export const keeperAddress=addr({payment:V3.keeperPayment,stake:V3.keeperPayment});
// Finite public same-origin Preprod requires source-pinned policy, not env adoption.
export function publicFiniteScope(){
 const pin=reviewedPublicFinitePayWalletPin;
 check(validReviewedPublicFinitePayWalletPin(pin)&&valid(56,pin.keeperPayment)&&valid(56,pin.policy)&&typeof pin.scriptAddress==='string'&&![originalPreviewPayWalletPin.keeperPayment,V3.keeperPayment,'e67612e3ad4afeaa7bac864cdf169e37fd0ccc7e43a76d84cf44725b'].includes(pin.keeperPayment),'v3-public-finite-pin');
 const derived=payWalletPolicyFor(pin.keeperPayment);
 check(derived.policy===pin.policy&&derived.scriptAddress===pin.scriptAddress,'v3-public-finite-pin');
 return Object.freeze({scheme:V3.scheme,network:V3.network,periodMs:V3.periodMs,keeperPayment:pin.keeperPayment,policy:pin.policy,scriptAddress:pin.scriptAddress,origin:payWalletPublicOrigin});
}
function finiteScope(scope){
 if(scope?.origin===V3.origin){check(Object.entries(V3).every(([k,v])=>scope[k]===v),'v3-finite-scope');return V3;}
 const expected=publicFiniteScope();check(eq(scope,expected),'v3-finite-scope');return expected;
}

const plain=o=>!o.amount().multiasset()?.size&&!o.datum()&&!o.scriptRef();
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const hex=bytes=>Buffer.from(bytes).toString('hex');
const err=code=>{throw Error(code);};
const check=(yes,code)=>{if(!yes)err(code);};
export function configV3(env=process.env,now=Date.now(),scope=V3){
 scope=finiteScope(scope);
 check(env.DYAD_V3_KEEPER_NETWORK==='preprod'&&env.DYAD_V3_KEEPER_ORIGIN===scope.origin&&env.DYAD_V3_KEEPER_PAYMENT===scope.keeperPayment&&env.DYAD_V3_KEEPER_POLICY===scope.policy&&env.DYAD_V3_KEEPER_SCRIPT===scope.scriptAddress&&valid(32,env.DYAD_V3_KEEPER_NAMESPACE)&&valid(64,env.DYAD_V3_KEEPER_TOKEN)&&valid(40,env.DYAD_V3_KEEPER_DEPLOYMENT_SHA),'v3-scope');
 const armed=env.DYAD_V3_KEEPER_SUBMIT==='1',until=Number(env.DYAD_V3_KEEPER_UNTIL_MS||0);
 if(armed)check((scope.origin===payWalletPublicOrigin?env.DYAD_V3_KEEPER_EXPLICIT_PUBLIC_PREPROD_TEST==='1':env.DYAD_V3_KEEPER_EXPLICIT_ISOLATED_TEST==='1')&&safe(until)&&until>now&&until<=now+3600000&&txid(env.DYAD_V3_KEEPER_WALLET_ID)&&txid(env.DYAD_V3_KEEPER_OPEN_TX)&&shopid(env.DYAD_V3_KEEPER_SHOP)&&decimal(env.DYAD_V3_KEEPER_NONCE)&&txid(env.DYAD_V3_KEEPER_COLLATERAL_TX)&&safe(Number(env.DYAD_V3_KEEPER_COLLATERAL_INDEX)),'v3-arming');
 const first=env.DYAD_V3_KEEPER_FIRST_CHARGE==='1';
 const firstCharge=first?{permitId:env.DYAD_V3_KEEPER_FIRST_PERMIT_ID,release:env.DYAD_V3_KEEPER_FIRST_RELEASE,ownerAddress:env.DYAD_V3_KEEPER_FIRST_OWNER_ADDRESS,mandateTx:env.DYAD_V3_KEEPER_FIRST_MANDATE_TX,mandateIndex:Number(env.DYAD_V3_KEEPER_FIRST_MANDATE_INDEX),revision:env.DYAD_V3_KEEPER_FIRST_REVISION,tier:env.DYAD_V3_KEEPER_FIRST_TIER,recipientAddress:env.DYAD_V3_KEEPER_FIRST_RECIPIENT,lovelace:env.DYAD_V3_KEEPER_FIRST_LOVELACE}:null;
 if(scope.origin===payWalletPublicOrigin)check(first,'v3-public-finite-required');
 if(first)check(txid(firstCharge.permitId)&&txid(firstCharge.release)&&/^00[a-f0-9]{112}$/.test(firstCharge.ownerAddress??'')&&txid(firstCharge.mandateTx)&&safe(firstCharge.mandateIndex)&&txid(firstCharge.revision)&&['sPlus','sPro','sUltra'].includes(firstCharge.tier)&&typeof firstCharge.recipientAddress==='string'&&/^addr_test1[a-z0-9]{20,120}$/.test(firstCharge.recipientAddress)&&decimal(firstCharge.lovelace)&&BigInt(firstCharge.lovelace)>0n&&txid(env.DYAD_V3_KEEPER_WALLET_ID)&&txid(env.DYAD_V3_KEEPER_OPEN_TX)&&shopid(env.DYAD_V3_KEEPER_SHOP)&&decimal(env.DYAD_V3_KEEPER_NONCE),'v3-first-arming');
 return {scope,firstCharge,armed,until,namespace:env.DYAD_V3_KEEPER_NAMESPACE,token:env.DYAD_V3_KEEPER_TOKEN,deployment:env.DYAD_V3_KEEPER_DEPLOYMENT_SHA,walletId:env.DYAD_V3_KEEPER_WALLET_ID,openTxHash:env.DYAD_V3_KEEPER_OPEN_TX,shop:env.DYAD_V3_KEEPER_SHOP,nonce:env.DYAD_V3_KEEPER_NONCE,collateralRef:env.DYAD_V3_KEEPER_COLLATERAL_TX+'#'+env.DYAD_V3_KEEPER_COLLATERAL_INDEX};
}
export const validPageFor=(scope,page,config,after)=>{
 check(page?.scheme===scope.scheme&&page.policy===scope.policy&&page.periodMs===scope.periodMs&&page.namespace===config.namespace&&Array.isArray(page.wallets)&&page.wallets.length<=8&&page.wallets.every((w,i)=>txid(w.walletId)&&txid(w.openTxHash)&&safe(w.expiresAtSlot)&&w.walletId>(page.wallets[i-1]?.walletId??after??''))&&(page.next===null||page.wallets.length===8&&page.next===page.wallets.at(-1).walletId),'v3-directory');
 return page;
};
export const validPage=(page,config,after)=>validPageFor(V3,page,config,after);
// Node fetch adds browser Sec-Fetch-Mode: finite keeper uses explicit TLS.
export function strictKeeperHttps(url,headers,body,{request=httpsRequest,deadline=8000,scope=V3}={}){
 scope=finiteScope(scope);
 check(url.startsWith(scope.origin+'/api/v3/pay-wallet/')&&/^\/api\/v3\/pay-wallet\/(keeper-vaults|charge-quote|charge-check|assemble)$/.test(new URL(url).pathname)&&!new URL(url).search&&!new URL(url).hash&&Object.keys(headers).every(k=>['content-type','origin','x-dyad-keeper-token','x-vercel-protection-bypass','x-vercel-trusted-oidc-idp-token'].includes(k))&&headers.origin===scope.origin&&valid(64,headers['x-dyad-keeper-token'])&&headers['content-type']==='application/json'&&Object.values(headers).every(v=>typeof v==='string'&&v.length<=16384&&!/[\r\n]/.test(v))&&Number.isSafeInteger(deadline)&&deadline>=1&&deadline<=8000,'v3-transport');
 const data=Buffer.from(body);check(data.length>0&&data.length<=600000,'v3-transport');
 return new Promise((resolve,reject)=>{
  let req,res,finished=false;const end=(e,v)=>{if(finished)return;finished=true;clearTimeout(timer);if(e){res?.destroy();req?.destroy();reject(Error('v3-transport'));}else resolve(v);};
  const abort=()=>end(true),timer=setTimeout(abort,deadline);
  try{req=request(new URL(url),{method:'POST',headers:{...headers,'content-length':String(data.length)},agent:false,rejectUnauthorized:true},r=>{
   res=r;if(finished){r.destroy();return;}if(!Number.isInteger(r.statusCode)||r.statusCode<200||r.statusCode>599||r.statusCode>=300&&r.statusCode<400||[204,205].includes(r.statusCode)||!/^application\/json(?:\s*;|$)/i.test(r.headers['content-type']??'')||!valid(40,r.headers['x-dyad-v3-deployment-sha']))return abort();
   let size=0;const parts=[],length=r.headers['content-length'];if(length!==undefined&&(!/^\d+$/.test(length)||Number(length)>1000000))return abort();
   r.on('error',abort);r.on('aborted',abort);r.on('close',()=>{if(!r.complete)abort();});r.on('data',b=>{if(finished)return;size+=b.length;if(size>1000000)return abort();parts.push(Buffer.from(b));});r.on('end',()=>{if(finished)return;if(length!==undefined&&Number(length)!==size)return abort();try{end(false,new Response(Buffer.concat(parts,size),{status:r.statusCode,headers:{'content-type':r.headers['content-type'],'x-dyad-v3-deployment-sha':r.headers['x-dyad-v3-deployment-sha']}}));}catch{abort();}});
  });req.on('error',abort);if(finished)req.destroy();else req.end(data);}catch{abort();}
 });
}
export function scopedRequestFor(scope,{config,accessHeaders={},fetcher=fetch,httpsTransport=strictKeeperHttps}){
 // Never let a generalized adapter send a keeper capability to arbitrary
 // caller-supplied origin or policy. Stage remains exactly pinned; public
 // must derive its own distinct approved policy from its configured key.
 const publicOrigin='https://stake-to-perk-preprod.vercel.app';
 if(scope?.origin===V3.origin)check(Object.entries(V3).every(([k,v])=>scope[k]===v),'v3-request-scope');
 else{
  check(scope?.origin===publicOrigin&&scope.scheme===V3.scheme&&scope.network===V3.network&&scope.periodMs===V3.periodMs&&valid(56,scope.keeperPayment)&&![originalPreviewPayWalletPin.keeperPayment,V3.keeperPayment,'e67612e3ad4afeaa7bac864cdf169e37fd0ccc7e43a76d84cf44725b'].includes(scope.keeperPayment)&&config.scope?.policy===scope.policy&&config.scope?.scriptAddress===scope.scriptAddress&&config.scope?.keeperPayment===scope.keeperPayment&&config.scope?.origin===publicOrigin,'v3-request-scope');
  const pin=payWalletPolicyFor(scope.keeperPayment);check(pin.policy===scope.policy&&pin.scriptAddress===scope.scriptAddress,'v3-request-scope');
 }
 check(valid(64,config.token)&&valid(40,config.deployment),'v3-request-scope');
 // Optional approved Vercel access/OIDC token is passed in memory, never logged.
 const keys=Object.keys(accessHeaders);
 check(keys.every(k=>['x-vercel-protection-bypass','x-vercel-trusted-oidc-idp-token'].includes(k)),'v3-access');
 return async(action,input)=>{
  check(['keeper-vaults','charge-quote','charge-check','assemble'].includes(action),'v3-route');
  const url=scope.origin+'/api/v3/pay-wallet/'+action,headers={'content-type':'application/json',origin:scope.origin,'x-dyad-keeper-token':config.token,...accessHeaders},body=JSON.stringify(input);
  const response=config.firstCharge?await httpsTransport(url,headers,body,{scope}):await fetcher(url,{method:'POST',headers,body,redirect:'error',cache:'no-store',signal:timeout()});
  if(!response.headers.get('content-type')?.includes('application/json')||response.headers.get('x-dyad-v3-deployment-sha')!==config.deployment)err('v3-stage-unavailable');
  const raw=await response.text();check(raw.length<=1000000,'v3-response');const result=JSON.parse(raw);
  // Only expected nonmutating public quote denials may skip an offer; all
  // stage errors, provider/outage and later action errors fail closed.
  if(!response.ok){if(scope.origin==='https://stake-to-perk-preprod.vercel.app'&&action==='charge-quote'&&response.status===409&&['wallet-not-due','wallet-insufficient','price-changed','pay-mode-conflict'].includes(result?.code))throw Object.assign(Error('v3-public-skip'),{code:'v3-public-skip',reason:result.code});err('v3-stage-unavailable');}
  return result;
 };
}
export const stageRequest=options=>scopedRequestFor(V3,options);
export function createReadOnlyV3For(scope,{fetcher=fetch,now=Date.now}={}){
 const keeperAddress=addr({payment:scope.keeperPayment,stake:scope.keeperPayment});
 const only=async(url,options={})=>{
  const u=new URL(url),path=u.pathname.replace(/^\/api\/v1\//,''),method=(options.method??'GET').toUpperCase();
  const validGet=method==='GET'&&(path==='tip'&&!u.search||path==='asset_txs'&&/^\?_asset_policy=[0-9a-f]{56}&_asset_name=[0-9a-f]{64}&_history=true&limit=64&offset=[0-9]+$/.test(u.search));
  const validPost=method==='POST'&&['tx_info','utxo_info'].includes(path)&&!u.search;
  check(u.origin==='https://preprod.koios.rest'&&u.pathname.startsWith('/api/v1/')&&!u.username&&!u.password&&!u.hash&&(validGet||validPost),'v3-read-only');
  return fetcher(u.href,{...options,redirect:'error',cache:'no-store',credentials:'omit'});
 };
 async function rows(path,input){
  const res=await only('https://preprod.koios.rest/api/v1/'+path,{signal:timeout(),...(input?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)}:{})});
  check(res.ok,'v3-provider');const r=await res.json();check(Array.isArray(r),'v3-provider');return r;
 }
 const tip=async()=>{const r=await rows('tip'),a=r.length===1?r[0]:null;check(a&&txid(a.hash)&&[a.abs_slot,a.block_no,a.epoch_no,a.block_time].every(safe)&&a.block_time*1000<=now()+15000&&a.block_time*1000>=now()-75000,'v3-clock');return {slot:a.abs_slot,height:a.block_no,epoch:a.epoch_no,blockTime:a.block_time};};
 const chain=createPayWalletChain({tip,now,fetcher:only,recoveryOnly:true,keeperPayment:scope.keeperPayment,expectedPolicy:scope.policy,expectedAddress:scope.scriptAddress});
 // Never offer the faucet's 10000 tADA output. Only exact approved plain 5 tADA
 // collateral, explicitly confirmed and independently unspent/matching tx.
 async function collateral(refString,head){
  check(/^[0-9a-f]{64}#[0-9]+$/.test(refString),'v3-collateral');const [hash,i]=refString.split('#'),index=Number(i);check(safe(index),'v3-collateral');
  const [us,ts]=await Promise.all([rows('utxo_info',{_utxo_refs:[refString],_extended:true}),rows('tx_info',{_tx_hashes:[hash],_inputs:true,_assets:true,_scripts:true})]);
  const u=us.length===1?us[0]:null,t=ts.length===1?ts[0]:null,o=t?.outputs?.find(x=>x.tx_index===index);
  check(u&&t&&o&&u.tx_hash===hash&&u.tx_index===index&&u.address===keeperAddress&&u.payment_cred===scope.keeperPayment&&u.is_spent===false&&u.value==='5000000'&&Array.isArray(u.asset_list)&&!u.asset_list.length&&!u.datum_hash&&!u.inline_datum&&!u.reference_script&&t.tx_hash===hash&&t.block_height===u.block_height&&safe(t.block_height)&&head.height-t.block_height>=6&&o.payment_addr?.bech32===keeperAddress&&o.value==='5000000'&&Array.isArray(o.asset_list)&&!o.asset_list.length&&!o.datum_hash&&!o.inline_datum&&!o.reference_script,'v3-collateral');
  const wallet={networkId:0,changeAddress:'00'+scope.keeperPayment+scope.keeperPayment,utxos:[cst.TransactionUnspentOutput.fromCore([{txId:hash,index},{address:keeperAddress,value:{coins:5000000n}}]).toCbor()]};
  return {ref:refString,wallet};
 }
 return {chain,collateral};
}
export const createReadOnlyV3=options=>createReadOnlyV3For(V3,options);
export function guardChargeFor(scope,{quote,latest,mandate,head,collateral,cbor=quote?.unsignedCbor}){
 const keeperAddress=addr({payment:scope.keeperPayment,stake:scope.keeperPayment});
 check(latest?.confirmed&&!latest.closed&&latest.utxo&&mandate?.enabled&&latest.state.mandates.some(m=>eq(m,mandate))&&head.now>=mandate.nextDue,'v3-due');
 check(quote?.scheme===scope.scheme&&quote.network==='preprod'&&quote.policy===scope.policy&&quote.action==='charge'&&quote.walletId===latest.state.walletId&&quote.shop===mandate.shop&&quote.nonce===mandate.nonce&&quote.lovelace===mandate.amount&&quote.tier===['sPlus','sPro','sUltra'][mandate.tier]&&quote.nextDue===mandate.nextDue&&quote.recipientAddress===addr(mandate.recipient)&&txid(quote.txHash)&&typeof cbor==='string'&&cbor.length<=500000&&/^(?:[0-9a-f]{2})+$/.test(cbor),'v3-quote');
 const tx=cst.Transaction.fromCbor(cbor),b=tx.body(),fee=b.fee(),outputs=b.outputs(),inputs=b.inputs().values(),lower=b.validityStartInterval(),upper=b.ttl(),unit=scope.policy+quote.walletId;
 check(tx.isValid()===true&&String(tx.getId())===quote.txHash&&safe(lower)&&safe(upper)&&lower>=head.slot&&upper>lower&&upper-lower===120&&quote.validFromSlot===lower&&quote.expiresAtSlot===upper&&timing.timeAt(lower)>=mandate.nextDue&&inputs.length===1&&ref(inputs[0])===latest.utxo.input.txHash+'#'+latest.utxo.input.outputIndex&&eq(quote.sourceVaultRef,latest.utxo.input)&&quote.priorDatumCbor===latest.utxo.output.plutusData&&outputs.length===2&&b.requiredSigners()?.values().length===1&&b.requiredSigners().values()[0].toCore()===scope.keeperPayment&&!b.mint()?.size&&!b.withdrawals()?.size&&!b.certs()?.size()&&!b.referenceInputs()?.size()&&!b.update()&&!b.votingProcedures()&&!b.proposalProcedures()?.size()&&!b.donation()&&!tx.auxiliaryData?.()&&!b.auxiliaryDataHash(),'v3-body');
 const ws=tx.witnessSet(),scripts=ws.plutusV3Scripts()?.values(),redeemers=ws.redeemers()?.values();
 check(scripts?.length===1&&scripts[0].hash()===scope.policy&&redeemers?.length===1&&!ws.nativeScripts()?.size()&&!ws.plutusV1Scripts()?.size()&&!ws.plutusV2Scripts()?.size()&&!ws.plutusData()?.size()&&!ws.bootstraps()?.size(),'v3-script');
 const r=redeemers[0],d=r.data().asConstrPlutusData(),f=d?.getData();
 check(r.tag()===0&&r.index()===0n&&d?.getAlternative()===0n&&f?.getLength()===2&&hex(f.get(0).asBoundedBytes())===mandate.shop&&String(f.get(1).asInteger())===mandate.nonce,'v3-redeemer');
 const vault=outputs.find(o=>o.toCore().address===scope.scriptAddress),merchant=outputs.find(o=>o!==vault),before=latest.coin,after=before-BigInt(mandate.amount)-fee;
 check(vault&&merchant&&plain(merchant)&&merchant.toCore().address===addr(mandate.recipient)&&merchant.amount().coin()===BigInt(mandate.amount)&&vault.amount().multiasset()?.size===1&&vault.amount().multiasset().get(unit)===1n&&!vault.scriptRef()&&vault.datum()?.asInlineData()&&eq(decodePayWallet(vault.datum().asInlineData().toCbor()),chargeSuccessor(latest.state,mandate,timing.timeAt(upper)))&&vault.amount().coin()===after&&after>=2000000n&&quote.balanceBeforeLovelace===String(before)&&quote.balanceAfterLovelace===String(after),'v3-payment');
 const costs=assertAutopayWalletCosts(b,{collateralInputLovelace:5000000n,expectedCollateralRef:collateral.ref,returnAddress:keeperAddress});
 check(plain(b.collateralReturn())&&Object.entries(costs).every(([k,v])=>quote[k]===v),'v3-collateral');
 return {txHash:quote.txHash,feeLovelace:String(fee),validUntil:upper,validFrom:lower};
}
export const guardCharge=options=>guardChargeFor(V3,options);
export function exactWitnessFor(scope,unsigned,signed,hash){
 // Only the exact Ed25519 vkey may change; script/redeemer/data and validity
 // bytes must remain identical to the reviewed ledger quote.
 const a=cst.readTransactionItems(unsigned),b=cst.readTransactionItems(signed);
 check(hex(a.top.items[0])===hex(b.top.items[0])&&a.top.items.length===b.top.items.length&&a.top.items.slice(2).every((v,i)=>hex(v)===hex(b.top.items[i+2])),'v3-witness-body');
 const tx=cst.Transaction.fromCbor(signed),ws=tx.witnessSet(),keys=ws.vkeys()?.values()??[];
 check(keys.length===1,'v3-witness');
 const [publicHex,sigHex]=keys[0].toCore(),pub=Buffer.from(publicHex,'hex'),sig=Buffer.from(sigHex,'hex');
 check(hex(blake2b(pub,{dkLen:28}))===scope.keeperPayment&&sig.length===64&&String(tx.getId())===hash&&verify(null,Buffer.from(hash,'hex'),createPublicKey({key:Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),pub]),format:'der',type:'spki'}),sig),'v3-witness');
 // Reassemble independently using only this one vkey and compare complete bytes.
 const expected=cst.withKeyWitnesses(a,{vkeys:[Buffer.from(keys[0].toCbor(),'hex')]},{vkey:true});
 check(expected===signed,'v3-witness-script');
 return true;
}

export const exactWitness=(a,b,c)=>exactWitnessFor(V3,a,b,c);
export function checkChargeAuthorizationFor(scope,reply,{quote,mandate,latest,phase,head,wallSlot}){
 const fields=['scheme','network','policy','walletId','txHash','shop','nonce','tier','lovelace','recipientAddress','revision','sourceVaultRef','expiresAtSlot','validFromSlot','observedAtSlot','reservation'];
 check(reply&&Object.keys(reply).length===fields.length&&fields.every(k=>Object.hasOwn(reply,k))&&reply.scheme===scope.scheme&&reply.network===scope.network&&reply.policy===scope.policy&&
 ['walletId','txHash','shop','nonce','tier','lovelace','recipientAddress','expiresAtSlot','validFromSlot'].every(k=>reply[k]===quote[k])&&reply.revision===mandate.revision&&eq(reply.sourceVaultRef,latest.utxo.input)&&
 safe(reply.observedAtSlot)&&reply.observedAtSlot>=head.slot&&reply.observedAtSlot<=wallSlot+15&&reply.expiresAtSlot>Math.max(wallSlot,reply.observedAtSlot)+50&&
 (phase==='before-sign'?['reserved','unreserved'].includes(reply.reservation):phase==='before-submit'&&reply.reservation==='reserved'),'v3-authorization');
 return true;
}

export const checkChargeAuthorization=(reply,ctx)=>checkChargeAuthorizationFor(V3,reply,ctx);
export const newJournalV3=(namespace,scope=V3)=>({version:1,scheme:scope.scheme,policy:scope.policy,namespace,pending:null,used:false});
function checkJournal(j,config,scope){
 check(j?.version===1&&j.scheme===scope.scheme&&j.policy===scope.policy&&j.namespace===config.namespace&&typeof j.used==='boolean','v3-journal');
 check(j.pending===null||j.pending&&typeof j.pending==='object'&&!Array.isArray(j.pending),'v3-journal');
 if(j.firstChargeIntent!==undefined)check(config.firstCharge&&j.used&&j.firstChargeIntent?.permitId===config.firstCharge.permitId&&j.firstChargeIntent.release===config.firstCharge.release&&Object.keys(j.firstChargeIntent).length===2,'v3-first-journal');
 if(j.pending!==null){const p=j.pending;check((config.firstCharge? p.firstChargePermitId===config.firstCharge.permitId&&decimal(p.risk)&&BigInt(p.risk)>0n&&BigInt(p.risk)<=1500000n:!Object.hasOwn(p,'firstChargePermitId'))&&j.used&&txid(p.hash)&&txid(p.walletId)&&txid(p.openTxHash)&&txid(p.fromTx)&&safe(p.validUntil)&&shopid(p.shop)&&decimal(p.nonce)&&BigInt(p.nonce)<9007199254740991n&&decimal(p.fee)&&BigInt(p.fee)>0n&&BigInt(p.fee)<=1000000n&&['reserved','signed','sent'].includes(p.phase)&&(p.phase==='reserved'?p.cbor===null:typeof p.cbor==='string'&&p.cbor.length<=500000&&/^(?:[a-f0-9]{2})+$/.test(p.cbor)),'v3-journal');}
 return j;
}
/*
 * One-shot beta runner; deliberately no auto-rebroadcast or recurring debit.
 * Store must implement exclusive lease plus CAS, persisted owner-only journal
 * and immutable encrypted archive; see docs. An uncertain result retains exact
 * candidate until independent confirmation/absence and never re-arms.
 */
export async function runV3Cycle({config,store,ledger,request,verifyDeployment,signWitness,submit,now=Date.now}){
 const scope=finiteScope(config.scope??V3);
 check(scope.origin!==payWalletPublicOrigin||config.firstCharge,'v3-public-finite-required');
 const {chain}=ledger;
 check(chain.terms.policy===scope.policy&&chain.terms.keeperPayment===scope.keeperPayment&&chain.terms.periodMs===scope.periodMs&&chain.terms.scriptAddress===scope.scriptAddress,'v3-policy');
 const lease=await store.acquire();if(!lease)return {state:'leased'};
 let validLease=true;
 const read=async()=>{check(validLease,'v3-fence');const r=await store.read(lease);check(r?.journal,'v3-journal-missing');return {...r,journal:checkJournal(r.journal,config,scope)};};
 let record;
 const save=async j=>{try{check(validLease,'v3-fence');record=await store.cas(lease,record.version,checkJournal(j,config,scope));check(record?.journal&&eq(record.journal,j),'v3-fence');}catch(e){validLease=false;throw e;}};
 const permission=async()=>{
  check(config.armed&&now()+30000<config.until&&typeof verifyDeployment==='function'&&await verifyDeployment(config.deployment,scope.origin)===true&&validLease,'v3-permission');
 };
 // Every discovery is scoped to pinned deployment/namespace. A one-shot armed
 // run looks up only explicit wallet id, opening tx, merchant and nonce.
 const discover=async()=>{
  let after=null;
  for(let i=0;i<16;i++){
   const page=validPageFor(scope,await request('keeper-vaults',{after,...(config.firstCharge?{firstChargePermitId:config.firstCharge.permitId}:{})}),config,after);
   if(config.firstCharge){check(after===null&&page.next===null&&page.wallets.length===1&&page.firstChargePermitId===config.firstCharge.permitId&&page.release===config.firstCharge.release&&page.wallets[0].walletId===config.walletId&&page.wallets[0].openTxHash===config.openTxHash,'v3-first-directory');}
   if(!config.walletId)return {page,count:page.wallets.length};
   const match=page.wallets.find(w=>w.walletId===config.walletId);
   if(match){check(match.openTxHash===config.openTxHash,'v3-opening');return {row:match,...(config.firstCharge?{use:page.firstChargeUse}:{})};}
   if(page.next===null)return {};
   after=page.next;
  }
  err('v3-directory-cap');
 };
 try{
  record=await read();
  const {pending}=record.journal;
  if(pending){
   check(pending.walletId===config.walletId&&pending.openTxHash===config.openTxHash&&pending.shop===config.shop&&pending.nonce===config.nonce,'v3-pending-scope');
   const head=await chain.clock(),h=await chain.observe(pending.walletId,head),first=h.entries[0],from=h.entries.find(e=>e.txHash===pending.fromTx),done=h.entries.find(e=>e.txHash===pending.hash);
   check(first?.confirmed&&first.txHash===pending.openTxHash&&from?.confirmed,'v3-history');
   if(done?.confirmed){
    // Recovery-only observer verifies structural charge payments but intentionally
    // hides HMAC-dependent payment. Validate successor/deduction from exact state.
    const m=from.state.mandates.find(x=>x.shop===pending.shop&&x.nonce===pending.nonce);
    check(m&&m.enabled&&done.coin===from.coin-BigInt(m.amount)-BigInt(pending.fee)&&eq(done.state,chargeSuccessor(from.state,m,timing.timeAt(pending.validUntil))),'v3-confirmation');
    if(config.firstCharge){const ack=await request('keeper-vaults',{after:null,settle:pending.hash});check(ack?.scheme===scope.scheme&&ack.network===scope.network&&ack.policy===scope.policy&&ack.txHash===pending.hash&&ack.state==='confirmed','v3-first-terminal');}
    const {firstChargeIntent:_,...rest}=record.journal;await save({...rest,pending:null});return {state:'confirmed',txHash:pending.hash};
   }
   if(config.firstCharge&&!done&&h.latest?.txHash===pending.fromTx&&h.latest.utxo?.input.outputIndex===config.firstCharge.mandateIndex){
    const invalid=await chain.verifyFirstChargeInvalid({txHash:pending.hash,source:h.latest,collateralRef:config.collateralRef,validFromSlot:pending.validUntil-120,expiresAtSlot:pending.validUntil,risk:pending.risk,fee:pending.fee},head);
    if(invalid){const ack=await request('keeper-vaults',{after:null,settle:pending.hash});check(ack?.scheme===scope.scheme&&ack.network===scope.network&&ack.policy===scope.policy&&ack.txHash===pending.hash&&ack.state==='confirmed-invalid','v3-first-terminal');const {firstChargeIntent:_,...rest}=record.journal;await save({...rest,pending:null});return {state:'confirmed-invalid',txHash:pending.hash};}
   }
   if(done||head.slot<=pending.validUntil+120)return {state:'awaiting-confirmation',txHash:pending.hash};
   // No rebroadcast or replacement. After TTL+120, prove exact tx absent
   // and confirmed original or competing successor. Never trust empty index.
   await chain.verifyAbsent(pending.hash);
   check(h.latest?.confirmed,'v3-history');
   if(config.firstCharge)check(h.latest.txHash===pending.fromTx&&h.latest.utxo?.input.outputIndex===config.firstCharge.mandateIndex,'v3-first-terminal');
   if(h.latest.txHash===pending.fromTx)await chain.verifyUnspent(h.latest);
   if(config.firstCharge){const ack=await request('keeper-vaults',{after:null,settle:pending.hash});check(ack?.scheme===scope.scheme&&ack.network===scope.network&&ack.policy===scope.policy&&ack.txHash===pending.hash&&ack.state==='expired-unconfirmed','v3-first-terminal');}
   const {firstChargeIntent:_,...rest}=record.journal;await save({...rest,pending:null});return {state:'expired-or-superseded',txHash:pending.hash};
  }
  if(record.journal.used){
   if(!config.firstCharge||!record.journal.firstChargeIntent)return {state:'one-shot-complete'};
   // We persisted an attempt before the very first quote HTTP request. An
   // HTTP loss cannot trigger a second quote. Recover only exact catalog
   // metadata, then the original chain reconciliation path; never sign.
   const {use}=await discover();
   if(!use)return {state:'quote-outcome-unknown'};
   check(Object.keys(use).length===6&&decimal(use.risk)&&BigInt(use.risk)>0n&&BigInt(use.risk)<=1500000n&&txid(use.txHash)&&use.fromTx===config.firstCharge.mandateTx&&safe(use.validUntil)&&decimal(use.fee)&&BigInt(use.fee)>0n&&BigInt(use.fee)<=1000000n&&['reserved','assembled','dispatch-authorized','confirmed','confirmed-invalid','expired-unconfirmed'].includes(use.phase),'v3-first-recovery');
   const pending={phase:'reserved',hash:use.txHash,walletId:config.walletId,openTxHash:config.openTxHash,fromTx:use.fromTx,shop:config.shop,nonce:config.nonce,validUntil:use.validUntil,fee:use.fee,risk:use.risk,cbor:null,firstChargePermitId:config.firstCharge.permitId};
   await save({...record.journal,pending});return {state:'awaiting-confirmation',txHash:pending.hash};
  }
  const head=await chain.clock(),found=await discover();
  if(!config.armed)return {state:'dry-run',listed:found.count??(found.row?1:0)};
  await permission();check(found.row,'v3-wallet-not-listed');
  const h=await chain.observe(found.row.walletId,head),latest=h.latest;
  check(h.entries[0]?.confirmed&&h.entries[0].txHash===found.row.openTxHash&&latest?.confirmed&&!latest.closed&&latest.utxo,'v3-history');
  const mandate=latest.state.mandates.find(m=>m.shop===config.shop&&m.nonce===config.nonce);
  if(!mandate?.enabled||head.now<mandate.nextDue)return {state:'not-due'};
  if(config.firstCharge){const f=config.firstCharge;check(latest.txHash===f.mandateTx&&latest.utxo.input.outputIndex===f.mandateIndex&&'00'+latest.state.owner+latest.state.refund.stake===f.ownerAddress&&mandate.paid===null&&mandate.revision===f.revision&&['sPlus','sPro','sUltra'][mandate.tier]===f.tier&&addr(mandate.recipient)===f.recipientAddress&&mandate.amount===f.lovelace&&!h.entries.some(e=>e.state.mandates.some(x=>x.shop===mandate.shop&&x.paid!==null)),'v3-first-scope');}
  const [collateral]=await Promise.all([ledger.collateral(config.collateralRef,head),chain.verifyUnspent(latest)]);
  await permission();
  if(config.firstCharge){
   // Catalog reservation occurs before its response. Fence the local journal
   // first too. If save or quote outcome is uncertain, never send another.
   await save({...record.journal,used:true,firstChargeIntent:{permitId:config.firstCharge.permitId,release:config.firstCharge.release}});await permission();
  }
  const quote=await request('charge-quote',{wallet:collateral.wallet,walletId:config.walletId,shop:config.shop,nonce:config.nonce});
  if(config.firstCharge)check(quote.firstChargePermitId===config.firstCharge.permitId&&quote.release===config.firstCharge.release,'v3-first-quote');
  const checked=guardChargeFor(scope,{quote,latest,mandate,head,collateral});
  check(typeof quote.ticket==='string'&&quote.ticket.length<=206000&&quote.ticket.length>0&&checked.validUntil>chain.wallSlot()+50,'v3-quote-stale');
  // Reserve journal intent BEFORE signing/assembly. A crash or lost assembly
  // response cannot cause a new quote or duplicate debit attempt.
  const next={phase:'reserved',hash:checked.txHash,walletId:config.walletId,openTxHash:config.openTxHash,fromTx:latest.txHash,shop:config.shop,nonce:config.nonce,validUntil:checked.validUntil,fee:checked.feeLovelace,cbor:null,...(config.firstCharge?{firstChargePermitId:config.firstCharge.permitId,risk:quote.collateralAtRiskLovelace}:{})};
  await save({...record.journal,used:true,pending:next});
  await permission();
  const authorize=async(phase,proofHead)=>checkChargeAuthorizationFor(scope,await request('charge-check',{ticket:quote.ticket,txHash:quote.txHash,phase}),{quote,mandate,latest,phase,head:proofHead,wallSlot:chain.wallSlot()});
  await authorize('before-sign',head);
  check(typeof signWitness==='function'&&checked.validUntil>chain.wallSlot()+(config.firstCharge?50:35),'v3-sign');
  const witness=await signWitness(checked.txHash,{quote,latest,mandate,head,collateral,pending:structuredClone(record.journal.pending)});
  check(typeof witness==='string'&&witness.length<=16000&&/^(?:[0-9a-f]{2})+$/.test(witness),'v3-witness');
  // Current catalog HMAC/offer/price is independently verified by this API
  // at assembly, CAS-reserving this exact witnessed body.
  await permission();
  const assembled=await request('assemble',{ticket:quote.ticket,witness});
  check(assembled?.scheme===scope.scheme&&assembled.action==='charge'&&assembled.walletId===config.walletId&&assembled.txHash===quote.txHash,'v3-assembly');
  guardChargeFor(scope,{quote,latest,mandate,head,collateral,cbor:assembled.signedCbor});
  exactWitnessFor(scope,quote.unsignedCbor,assembled.signedCbor,checked.txHash);
  const signed={...next,phase:'signed',cbor:assembled.signedCbor};
  await save({...record.journal,pending:signed});
  // Mandatory durable immutable exact readback; no payment if write uncertain.
  check(await store.archive(lease,record.version,structuredClone(record.journal))===true,'v3-archive');
  await permission();
  // Revalidate canonical discovery after slow backup I/O; current source and
  // exact small collateral must remain independently unspent/confirmed.
  check((await discover()).row,'v3-directory');
  const fresh=await chain.clock();await Promise.all([chain.verifyUnspent(latest),ledger.collateral(config.collateralRef,fresh)]);
  await permission();
  await authorize('before-submit',fresh);
  check(checked.validUntil>Math.max(fresh.slot,chain.wallSlot())+(config.firstCharge?50:15),'v3-submit-stale');
  await save({...record.journal,pending:{...signed,phase:'sent'}});
  check(validLease&&now()+10000<config.until&&checked.validUntil>chain.wallSlot()+(config.firstCharge?50:10),'v3-submit-stale');
  let accepted=false;try{accepted=await submit(signed.cbor,signed.hash,{quote,latest,mandate,head,dispatchHead:fresh,collateral,pending:structuredClone(record.journal.pending)})===signed.hash;}catch{}
  return {state:accepted?'submitted':'submission-uncertain',txHash:signed.hash};
 }finally{
  // CAS outcome uncertain: never clear or overwrite another worker's lease.
  if(validLease)await store.release(lease).catch(()=>{});
 }
}
