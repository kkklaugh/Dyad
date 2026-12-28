// Parent runtime uses the actual evergreen Mesh join/exit builder and
// independent Koios proof. No server witness/submit capability.
import {createNativeStpReads} from '../../google-src/src/native/stp-reads.mjs';
import {createStpProductVerifier,stpQuoteFromBuilder} from '../../google-src/src/native/stp-product-policy.mjs';
import {createWalletPreparationLedger} from './wallet-preparation-ledger.mjs';
import {createNativeHandoffSnapshot} from './native-handoff-snapshot.mjs';
import {stpMarkerVerifier,stpParentTerms} from './native-stp-product-proof.mjs';
import {stpProductValiditySlots} from '../../extras/v2.stp-product-wire.mjs';
import {getTier,walletIdentity,stakeLovelace} from './evergreen-policy.mjs';
const need=x=>{if(!x)throw Error('native-stp-product-parent-runtime-denied');};
const base='https://preprod.koios.rest/api/v1/';
export function createNativeStpParentRuntime({chain,secret,fetcher=fetch,clock=Date.now}={}){
 if(!chain||![chain.join,chain.exit,chain.registered,chain.hasPosition].every(f=>typeof f==='function'))return null;
 let genesisPromise=null;
 const readGenesis=()=>{
  if(!genesisPromise)genesisPromise=(async()=>{
   const r=await fetcher(base+'genesis',{cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(8000)});
   need(r.ok);const g=await r.json();need(Array.isArray(g)&&g.length===1&&String(g[0].networkmagic)==='1'&&g[0].networkid==='Testnet'&&Number(g[0].systemstart)===1654041600);
   return g;
  })().catch(e=>{genesisPromise=null;throw e;});
  return genesisPromise;
 };
 const genesisFetcher=async(url,opt)=>url===base+'genesis'?Response.json(await readGenesis()):fetcher(url,opt);
 const ledger=createWalletPreparationLedger(fetcher,clock),snapshot=createNativeHandoffSnapshot(genesisFetcher,clock,{parallel:true}),verifyMarker=stpMarkerVerifier(secret);
 const verifiedHead=async()=>{
  const [,h]=await Promise.all([readGenesis(),ledger.tip()]);
  return {...h,network:'preprod'};
 };
 const joinAvailable=async(i,owner)=>{
  const o=walletIdentity(i.merchantAddress),m=walletIdentity(owner);
  need(o&&m);const [reg,has]=await Promise.all([chain.registered(o.stake),chain.hasPosition(o,m)]);need(reg&&!has);
 };
 async function buildQuote({state,identity,intent:i}){
  let built,t,live;
  if(i.action==='join'){
   stpParentTerms({state,intent:i,owner:identity.owner,activationMode:i.activationFee?'waived':'disabled',activationLovelace:'0'});
   [live]=await Promise.all([snapshot(identity.owner),joinAvailable(i,identity.owner)]);
   const wallet={networkId:0,changeAddress:identity.owner,utxos:live.utxos};
   built=await chain.join(wallet,walletIdentity(i.merchantAddress),{...getTier(i.tier),lovelace:i.principalLovelace},i.activationFee,true);
   t=stpParentTerms({state,intent:i,owner:identity.owner,activationMode:built.activationMode,activationLovelace:built.activationLovelace});
  }else{
   live=await snapshot(identity.owner);
   const wallet={networkId:0,changeAddress:identity.owner,utxos:live.utxos};
   built=await chain.exit(wallet,i.position.txHash,i.position.outputIndex,true);
   t=stpParentTerms({state,intent:i,owner:identity.owner,activationMode:'none',activationLovelace:'0'});
  }
  need(Number.isSafeInteger(built.issuedAtSlot)&&built.expiresAtSlot-built.issuedAtSlot===stpProductValiditySlots);
  return stpQuoteFromBuilder({built,intent:i,terms:t,owner:identity.owner});
 }
 let protocolMemo=null;
 const cachedLedger={
  tip:()=>ledger.tip(),
  proof:(...args)=>ledger.proof(...args),
  protocol:async h=>{
   const t=clock();
   if(protocolMemo&&protocolMemo.epoch===h.epoch&&t-protocolMemo.at<60000)return protocolMemo.value;
   const value=await ledger.protocol(h);
   protocolMemo={epoch:h.epoch,at:clock(),value};
   return value;
  }
 };
 async function verifyFresh({state,identity,scope,scopeDigest,quote,ticket}){
  const i=quote.intent;
  let joinCheckMemo=null;
  const checkJoinOnce=j=>{if(!joinCheckMemo)joinCheckMemo=joinAvailable(j,identity.owner);return joinCheckMemo;};
  const reads=createNativeStpReads({clock,productValiditySlots:stpProductValiditySlots,fetcher:async(url,opt)=>{
   if(url==='/api/native-wallet/stp-terms')return Response.json({listings:state.shops.filter(s=>s.public===true).map(s=>({id:s.id,name:s.name,stakeRecipientAddress:s.address,activationFee:s.activationFee===true,offers:s.offers.filter(x=>x.enabled!==false).map(x=>({id:x.id,perks:x.perks,enabled:true,lovelace:stakeLovelace(x)}))}))});
   if(url===base+'genesis')return Response.json(await readGenesis());
   const u=new URL(url);need(u.origin==='https://preprod.koios.rest'&&u.pathname.startsWith('/api/v1/'));return fetcher(url,opt);
  }});
  const verify=createStpProductVerifier({ledger:cachedLedger,verifiedHead,clock,verifyMarker,merchantLookup:reads.merchantLookup,positionLookup:reads.positionLookup,
   termsLookup:async(j,mark)=>{
    if(j.action==='exit')return stpParentTerms({state,intent:j,owner:identity.owner,activationMode:'none',activationLovelace:'0'});
    need(Array.isArray(mark)&&await verifyMarker(mark,identity.owner));await checkJoinOnce(j);
    return stpParentTerms({state,intent:j,owner:identity.owner,activationLovelace:mark[8],activationMode:j.activationFee?(mark[8]==='0'?'waived':'charged'):'disabled'});
   }});
  return verify.verify({identity,scope,scopeDigest,quote,ticket,snapshot:await snapshot(identity.owner)});
 }
 return Object.freeze({buildQuote,verifyFresh});
}
