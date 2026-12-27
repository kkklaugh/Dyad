import {stpCapability,stpSelection,stpAddress,stpStatusQuery,stpReceipt,stpPending} from '../../../extras/v2.stp-product-wire.mjs';
import {nativePin} from './pins.mjs';
const requestId=/^[a-f0-9]{48}$/;
const allowed=new Set(['getNetworkId','getChangeAddress','getUsedAddresses','getUtxos','getBalance','signTx','signData','submitTx','quotePayProduct','executePayProduct','payProductStatus','payProductPending','executeStpProduct','stpProductPending','stpProductStatus']);
import {productCapability,productOwner,payProductPendingRecord,payProductIntent,payProductQuote,payProductEnvelope,payProductStatusQuery,payProductReceipt} from '../../../extras/v2.pay-receipt-wire.mjs';
export function nativeRpc({getApi,lock,onPhase=()=>{},payProduct=()=>null,stpProduct=()=>null,pin=nativePin,typedOnly=false,target=window}){
 if(!pin.enabled||target.location.origin!==pin.signer)return ()=>{};
 const opener=target.opener;
 if(!opener)return ()=>{};
 let channel=null,requestedRail=null,active=null,connectionProduct=null,connectionStp=null,flight=false;const seen=new Set();
 function send(data){opener.postMessage({...data,channel},pin.parent);}
 function offerReady(){
  if(channel===null)return;
  const api=getApi();if(!api)return;
  const product=payProduct(),stake=stpProduct();
  const productReady=productCapability(product)&&['quotePayProduct','executePayProduct','payProductStatus','payProductPending'].every(k=>typeof api[k]==='function');
  const stakeReady=stpCapability(stake)&&['executeStpProduct','stpProductStatus','stpProductPending'].every(k=>typeof api[k]==='function');
  if(typedOnly&&(requestedRail==='stake'?!stakeReady:requestedRail==='pay'?!productReady:!productReady&&!stakeReady)){
   send({type:'dyad-native-unavailable'});onPhase('product-unavailable');return;
  }
  const first=active===null;
  if(first){
   active=api;
   if(stakeReady)connectionStp=Object.freeze({...stake});
   if(productReady)connectionProduct=Object.freeze({...product});
  }
  if(active!==api)return;
  send({type:'dyad-native-ready',...(connectionProduct?{nativePayProduct:connectionProduct,nativePayProductStatusEnabled:true}:{}),...(connectionStp?{nativeStpProduct:connectionStp,nativeStpProductStatusEnabled:true}:{})});
  if(first)onPhase('connected');
 }
 async function listen(event){
  if(event.source!==opener||event.origin!==pin.parent)return;
  const d=event.data;
  if(!d||typeof d!=='object'||!requestId.test(d.channel))return;
  if(d.type==='dyad-native-hello'){
   if(typedOnly&&d.rail!==undefined&&!['stake','pay'].includes(d.rail))return;
   if(!typedOnly&&!getApi())return;
   // The exact-origin opener may be suspended while the OS Passkey prompt
   // is active. Retain its first channel without granting any authority;
   // publish ready explicitly when the authenticated handle becomes usable.
   const rail=typedOnly?(d.rail??null):null;
   if(channel!==null&&(channel!==d.channel||requestedRail!==rail))return;
   if(channel===null){channel=d.channel;requestedRail=rail;if(typedOnly)onPhase('transaction-channel');}
   offerReady();return;
  }
  if(d.type!=='dyad-native-request'||d.channel!==channel||!requestId.test(d.id)||!allowed.has(d.method)||!Array.isArray(d.args))return;
  if(!active||seen.has(d.id)||seen.size>=256||flight||active!==getApi()){send({type:'dyad-native-result',id:d.id,ok:false});return;}
  seen.add(d.id);flight=true;
  try{
   const args=d.args;if(JSON.stringify(args).length>350000)throw Error('rpc-size');
   if(['getNetworkId','getChangeAddress','getUsedAddresses','getUtxos','getBalance'].includes(d.method)&&args.length!==0||
    d.method==='signData'&&(args.length!==2||typeof args[0]!=='string'||typeof args[1]!=='string')||
    d.method==='submitTx'&&(args.length!==1||typeof args[0]!=='string')||
    d.method==='signTx'&&(args.length!==3||typeof args[0]!=='string'||args[1]!==true||!args[2]))throw Error('invalid-rpc');
   if(typedOnly&&['signData','signTx','submitTx'].includes(d.method)||(connectionProduct||connectionStp)&&['signTx','submitTx'].includes(d.method)||d.method==='signTx'&&args[2]?.kind==='pay-wallet-v3')throw Error('receipt-only');
   if(d.method==='quotePayProduct'&&(args.length!==2||!connectionProduct||!payProductIntent(args[0])||!productOwner(args[1])))throw Error('invalid-rpc');
   if(d.method==='executePayProduct'&&(args.length!==1||!payProductEnvelope(args[0],connectionProduct,args[0]?.quote?.nativeProduct?.owner)))throw Error('invalid-rpc');
   if(d.method==='payProductPending'&&(args.length!==0||!connectionProduct||typeof active.payProductPending!=='function'))throw Error('invalid-rpc');
   if(d.method==='payProductStatus'&&(args.length!==1||!connectionProduct||!payProductStatusQuery(args[0])))throw Error('invalid-rpc');
   if(d.method==='executeStpProduct'&&(args.length!==2||!connectionStp||!stpSelection(args[0])||!stpAddress(args[1])))throw Error('invalid-rpc');
   if(d.method==='stpProductPending'&&(args.length!==0||!connectionStp))throw Error('invalid-rpc');
   if(d.method==='stpProductStatus'&&(args.length!==1||!connectionStp||!stpStatusQuery(args[0])))throw Error('invalid-rpc');
   if(d.method==='getUtxos')onPhase('chain-check');
   if(d.method==='signData')onPhase('message-review');
   if(['stpProductPending','payProductPending'].includes(d.method))onPhase('receipt-check');
   if(['executeStpProduct','executePayProduct','quotePayProduct'].includes(d.method))onPhase('product-review-preparing');
   const value=await active[d.method](...args);
   if(d.method==='stpProductPending'&&!stpPending(value))throw Error('invalid-receipt');
   if(d.method==='executeStpProduct'&&(!stpReceipt(value)||value.action!==args[0].action||!['submitted','pending','declined'].includes(value.status)))throw Error('invalid-receipt');
   if(d.method==='stpProductStatus'&&(!stpReceipt(value)||value.action!==args[0].action||value.txHash!==args[0].txHash||['submitted','declined'].includes(value.status)))throw Error('invalid-receipt');
   if(d.method==='payProductPending'&&!payProductPendingRecord(value))throw Error('invalid-receipt');
   if(d.method==='executePayProduct'||d.method==='payProductStatus'){
    const status=d.method==='payProductStatus',x=args[0];
    const q=status?x:{kind:x.kind,txHash:x.quote.txHash,action:x.intent.action};
    if(!payProductReceipt(value,q,status))throw Error('invalid-receipt');
   }
   if(d.method==='quotePayProduct'&&!payProductQuote(value,args[0],connectionProduct,args[1]))throw Error('invalid-quote');
   if(active!==getApi())throw Error('wallet-changed');
   send({type:'dyad-native-result',id:d.id,ok:true,value});
   if(d.method==='getUtxos')onPhase('chain-ready');
   if(d.method==='signData')onPhase('message-ready');
   if(typedOnly&&['executeStpProduct','executePayProduct','stpProductStatus','payProductStatus'].includes(d.method))onPhase(value.status==='submitted'?'product-submitted':value.status==='declined'?'product-declined':value.status==='pending'?'product-pending':'product-status-ready');
  }catch(e){
   // Only fixed operation-safe classes cross the origin boundary. Never
   // expose arbitrary exception text, wallet identity, or provider payloads.
   const messages=[e?.message,e?.cause?.message],names=[e?.name,e?.cause?.name];
   const has=xs=>messages.some(m=>xs.includes(m));
   const currentIssue=messages.find(m=>["native-stp-current-precheck","native-stp-current-postcheck","native-stp-current-hidden","native-stp-current-aborted","native-stp-current-session","native-stp-current-binding","native-stp-current-owner","native-stp-current-capability"].includes(m));
   const code=currentIssue?currentIssue.replace('native-stp-current-','wallet-current-'):has(['native-chain-read-unavailable','unverified-preprod','wallet-preparation-ledger','koios-unavailable','koios-response','koios-tip'])?'chain-read-unavailable':
    has(['native-stp-server-time-unavailable','native-stp-server-time-rollback'])?'wallet-clock-unavailable':
    has(['native-wallet-service-unavailable','native-stp-product-unavailable','native-pay-product-unavailable'])?'wallet-service-unavailable':
    names.some(n=>n==='TimeoutError')?'wallet-service-timeout':
    has(['native-wallet-service-denied','native-stp-product-denied','native-pay-product-denied','request-denied'])?'wallet-service-denied':undefined;
   send({type:'dyad-native-result',id:d.id,ok:false,...(code?{code}:{})});
  }finally{flight=false;}
 }
 target.addEventListener('message',listen);
 const stop=()=>{target.removeEventListener('message',listen);lock();};
 stop.ready=offerReady;
 return stop;
}
