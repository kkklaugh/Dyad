// Public STP protocol v1. Registry data and ledger facts are distinct.
// Do not return addresses, credential hashes, account-level balances or private catalog rows.
import {hash32,merchantId,meetsStakeOffer,stakeLovelace,tiers,walletIdentity} from './evergreen-policy.mjs';
export const registryAction=/^\/api\/protocol\/v1\/registry\/(quote|assemble|rewards|reward-receipt)$/;
export const subscriptionAction=/^\/api\/protocol\/v1\/subscriptions\/(quote|assemble)$/;
export const evidenceAction=/^\/api\/protocol\/v1\/evidence\/(challenge|verify)$/;
export const merchantAction=/^\/api\/protocol\/v1\/merchant\/(challenge|prove)$/;
export const protocolPath=/^\/api\/protocol\/v1(?:\/|$)/;
const poolPattern=/^pool1[0-9a-z]{51}$/;
const base={network:'preprod',apiVersion:'1',scheme:'dyad-evergreen-v1'};
const headers={'cache-control':'no-store','access-control-allow-origin':'*','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
export const merchantReject=(code,status=400)=>Response.json({...base,code},{
  status,headers:{...headers,'cache-control':'no-store, private'}
});
const preflightHeaders={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'Content-Type, Accept','access-control-max-age':'600','cache-control':'public, max-age=600','x-content-type-options':'nosniff','referrer-policy':'no-referrer'};
const respond=(data,status=200,cache=false)=>Response.json({...base,...data},{status,headers:{...headers,...(cache?{'cache-control':'public, max-age=5, s-maxage=5'}:{})}});
export const listedStake=s=>s.public===true&&s.offers.some(o=>o.enabled!==false);
const owner=s=>walletIdentity(s.address);
const projectMerchant=(shop,poolId)=>({
  merchantId:shop.id,name:shop.name,registrySource:'dyad-catalog',onChainRegistry:false,
  poolId:poolPattern.test(poolId??'')?poolId:null,
  activationFeeEnabled:shop.activationFee===true,
  offers:shop.offers.filter(o=>o.enabled!==false).map(o=>({offerId:o.id,...(o.name?{name:o.name}:{}),minimumLovelace:stakeLovelace(o),perks:o.perks}))
});
export function protocolPrecheck(req){
  const url=new URL(req.url),path=url.pathname;
  const action=registryAction.exec(path)?.[1]??merchantAction.exec(path)?.[1]??evidenceAction.exec(path)?.[1]??subscriptionAction.exec(path)?.[1];
  if(action){
    if(req.headers.has('authorization'))return {response:merchantReject('authorization',403)};
    if(url.search)return {response:merchantReject('invalid-query')};
    if(req.method==='OPTIONS')return {response:new Response(null,{status:204,headers:{...preflightHeaders,'access-control-allow-methods':'POST, OPTIONS'}})};
    if(req.method!=='POST')return {response:merchantReject('method-not-allowed',405)};
    const caller=req.headers.get('origin');
    if(url.protocol!=='https:'||
       caller!==null&&(!URL.canParse(caller)||new URL(caller).origin!==caller||!caller.startsWith('https://')))
      return {response:merchantReject('origin',403)};
    return {action};
  }
  if(req.method==='OPTIONS')return {response:new Response(null,{status:204,headers:preflightHeaders})};
  if(req.method!=='GET')return {response:respond({code:'method-not-allowed'},405)};
  if(url.search)return {response:respond({code:'invalid-query'},400)};
  const receipt=/^\/api\/protocol\/v1\/subscriptions\/receipts\/([a-f0-9]{64})\/([1-9]\d{0,10})$/.exec(path);
  if(receipt)return {receipt};
  if(/^\/api\/protocol\/v1\/subscriptions\/receipts(?:\/|$)/.test(path))
    return {response:respond({code:'invalid-receipt-ref'},400)};
  const list=path==='/api/protocol/v1/merchants';
  const detail=/^\/api\/protocol\/v1\/merchants\/([^/]+)$/.exec(path);
  const position=/^\/api\/protocol\/v1\/positions\/([^/]+)\/([^/]+)$/.exec(path);
  if(!list&&!detail&&!position)return {response:respond({code:'not-found'},404)};
  if(detail&&!merchantId.test(detail[1]))return {response:respond({code:'invalid-merchant-id'},400)};
  if(position&&(!hash32.test(position[1])||!/^(0|[1-9][0-9]{0,4})$/.test(position[2])||Number(position[2])>65535))return {response:respond({code:'invalid-position-ref'},400)};
  return {list,detail,position};
}
export function createProtocolApi({read,chain,clock=Date.now}){
  return async req=>{
    const checked=protocolPrecheck(req);
    if(checked.response)return checked.response;
    if(checked.action)return respond({code:'method-not-allowed'},405);
    const {list,detail,position}=checked;
    const observedAt=()=>new Date(clock()).toISOString();
    try{
      if(checked.receipt)return receiptResponse(checked.receipt,clock);
      if(position){
        const result=await chain.publicPosition(position[1],Number(position[2]));
        if(!result)return respond({code:'position-not-found'},404);
        // Only match published STP merchants. No private catalog data or addresses
        // are included in the response; the name/ID association is catalog evidence.
        const {state}=result.registry?{state:{shops:[]}}:await read();
        const match=state.shops.filter(listedStake).find(s=>{
          const id=owner(s);return id?.payment===result.owner.payment&&id?.stake===result.owner.stake;
        });
        const {txHash,outputIndex,tier,lovelace,creationEpoch,confirmedBlock,observedTipBlock,currentEpoch,
          confirmations,live,poolId,snapshotEpoch,snapshotPoolId,rewardStatus}=result;
        const matchedOffer=match
          ? (result.memberSelected?[{id:tier}]:tiers).findLast(t=>match.offers.some(o=>o.id===t.id&&o.enabled!==false&&meetsStakeOffer(result,o.id,BigInt(stakeLovelace(o)),BigInt(lovelace))))?.id??null
          : null;
        return respond({observedAt:observedAt(),position:{
          txHash,outputIndex,merchantId:result.registry?.registryId??match?.id??null,...(result.registry?{registry:result.registry}:{}),merchantBinding:result.registry?'cardano-registry':match?'dyad-catalog':'unlisted-or-unknown',
          offerId:tier,declaredOfferId:tier,declaredMinimumLovelace:result.minimumLovelace,currentOfferId:matchedOffer,meetsCurrentOffer:result.registry?null:matchedOffer!==null,
          ...(typeof result.terminal==='boolean'?{terminal:result.terminal}:{}),
          principalLovelace:lovelace,creationEpoch,confirmedBlock,observedTipBlock,currentEpoch,confirmations,
          status:!live?'spent':confirmations<2?'pending':'unspent',poolId,snapshotEpoch,snapshotPoolId,rewardStatus,
          evidenceSource:'cardano-ledger',ownershipVerified:false
        }},200,true);
      }
      const {state}=await read();
      let shops=state.shops.filter(listedStake);
      if(detail)shops=shops.filter(s=>s.id===detail[1]);
      if(detail&&!shops.length)return respond({code:'merchant-not-found'},404);
      const pools=await chain.publicMerchantPools(shops.map(owner));
      const merchants=shops.map(s=>projectMerchant(s,pools.get(owner(s).stake)));
      return respond({observedAt:observedAt(),...(detail?{merchant:merchants[0]}:{merchants})},200,true);
    }catch{return respond({code:'read-unavailable'},503);}
  };
}

export async function receiptResponse([,hash,slot],clock=Date.now){
  try{
    const result=await lookupReceipt(hash,Number(slot),clock);
    return respond(result,200,result.status==='included');
  }catch{return respond({code:'read-unavailable'},503);}
}

export async function lookupReceipt(hash,expiry,clock=Date.now,verifyIncluded){
  const query=async(path,options={})=>{
    const response=await fetch('https://preprod.koios.rest/api/v1/'+path,{
      ...options,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
    });
    if(!response.ok)throw Error();
    return response.json();
  };
  const [tips,rows]=await Promise.all([
    expiry?query('tip'):null,
    query('tx_info',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({_tx_hashes:[hash]})})
  ]);
  let pastWindow=false;
  if(expiry){
    const tip=Array.isArray(tips)&&tips.length===1?tips[0]:null;
    if(!tip||!Number.isSafeInteger(tip.abs_slot)||!Number.isSafeInteger(tip.block_time))throw Error();
    const age=clock()/1000-tip.block_time;
    pastWindow=age>=-10&&age<=120&&tip.abs_slot>=expiry+120;
  }
  if(Array.isArray(rows)&&!rows.length)return {txHash:hash,status:pastWindow?'expired':'awaiting-index'};
  if(!Array.isArray(rows)||rows.length!==1||rows[0].tx_hash!==hash||!Number.isSafeInteger(rows[0].block_height)||
    rows[0].block_height<1)throw Error();
  const {block_height:block,valid_contract:reported}=rows[0];
  // Only reward receipts verify the ledger validity bit and expose Phase-2 failures.
  if(!verifyIncluded&&reported===false)throw Error();
  const valid=verifyIncluded?await verifyIncluded(block):true;
  if(verifyIncluded&&reported!==undefined&&reported!==valid)throw Error('receipt mismatch');
  return {txHash:hash,status:valid?'included':'failed',block};
}

// Separate namespace. No legacy storage, identity session or catalog fallback.
export async function registryResponse(req,read,policy){
  const url=new URL(req.url);
  if(req.method!=='GET'||url.search)return protocolPrecheck(req).response;
  const match=/^\/api\/protocol\/v1\/registry\/merchants(?:\/([a-f0-9]{120}))?$/.exec(url.pathname);
  if(!match||match[1]&&!match[1].startsWith(policy))return respond({code:'invalid-registry-path'},400);
  try{
    const {entries,...source}=await read();
    if(!match[1])return respond({...source,entries},200,true);
    const entry=entries.find(e=>e.registryId===match[1]);
    return entry?respond({...source,entry},200,true):respond({code:'registry-not-found'},404);
  }catch{return respond({code:'registry-unavailable'},503)}
}

export async function jsonBody(req,limit=230000) {
  if (req.headers.get('content-type')?.split(';')[0] !== 'application/json' || !req.body) throw Error('body');
  const reader = req.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    if ((size += value.length) > limit) { await reader.cancel(); throw Error('body'); }
    parts.push(value);
  }
  const raw = JSON.parse(Buffer.concat(parts).toString('utf8'));
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('body');
  return raw;
}
