// Public, read-only STP protocol v1. Registry data and ledger facts are distinct.
// Do not return addresses, credential hashes, account-level balances or private catalog rows.
import {hash32,merchantId,stakeLovelace,tiers,walletIdentity} from './evergreen-policy.mjs';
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
const listed=s=>s.public===true&&s.offers.some(o=>o.enabled!==false);
const owner=s=>walletIdentity(s.address);
const projectMerchant=(shop,poolId)=>({
  merchantId:shop.id,name:shop.name,registrySource:'dyad-catalog',onChainRegistry:false,
  poolId:poolPattern.test(poolId??'')?poolId:null,
  activationFeeEnabled:shop.activationFee===true,
  offers:shop.offers.filter(o=>o.enabled!==false).map(o=>({offerId:o.id,minimumLovelace:stakeLovelace(o),perks:o.perks}))
});
export function protocolPrecheck(req){
  const url=new URL(req.url),path=url.pathname;
  const action=merchantAction.exec(path)?.[1];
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
      if(position){
        const result=await chain.publicPosition(position[1],Number(position[2]));
        if(!result)return respond({code:'position-not-found'},404);
        // Only match published STP merchants. No private catalog data or addresses
        // are included in the response; the name/ID association is catalog evidence.
        const {state}=await read();
        const match=state.shops.filter(listed).find(s=>{
          const id=owner(s);return id?.payment===result.owner.payment&&id?.stake===result.owner.stake;
        });
        const {txHash,outputIndex,tier,lovelace,creationEpoch,confirmedBlock,observedTipBlock,currentEpoch,
          confirmations,live,poolId,snapshotEpoch,snapshotPoolId,rewardStatus}=result;
        const matchedOffer=match
          ? tiers.findLast(t=>match.offers.some(o=>o.id===t.id&&o.enabled!==false&&BigInt(stakeLovelace(o))<=BigInt(lovelace)))?.id??null
          : null;
        return respond({observedAt:observedAt(),position:{
          txHash,outputIndex,merchantId:match?.id??null,merchantBinding:match?'dyad-catalog':'unlisted-or-unknown',
          offerId:tier,declaredOfferId:tier,currentOfferId:matchedOffer,meetsCurrentOffer:matchedOffer!==null,
          principalLovelace:lovelace,creationEpoch,confirmedBlock,observedTipBlock,currentEpoch,confirmations,
          status:!live?'spent':confirmations<2?'pending':'unspent',poolId,snapshotEpoch,snapshotPoolId,rewardStatus,
          evidenceSource:'cardano-ledger',ownershipVerified:false
        }},200,true);
      }
      const {state}=await read();
      let shops=state.shops.filter(listed);
      if(detail)shops=shops.filter(s=>s.id===detail[1]);
      if(detail&&!shops.length)return respond({code:'merchant-not-found'},404);
      const pools=await chain.publicMerchantPools(shops.map(owner));
      const merchants=shops.map(s=>projectMerchant(s,pools.get(owner(s).stake)));
      return respond({observedAt:observedAt(),...(detail?{merchant:merchants[0]}:{merchants})},200,true);
    }catch{return respond({code:'read-unavailable'},503);}
  };
}
