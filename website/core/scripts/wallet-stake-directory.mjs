// Public Preprod ledger read-only directory. No credentials, transaction or writes.
import { cst } from '@meshsdk/core';
export const walletStakeDirectoryPath='/api/v2/wallet/stake-directory';
const base='https://preprod.koios.rest/api/v1/';
const owner=/^00[a-f0-9]{112}$/;
const pool=/^pool1[023456789acdefghjklmnpqrstuvwxyz]{51}$/;
const drep=/^drep1[023456789acdefghjklmnpqrstuvwxyz]{45,54}$/;
const pageSize=25;
const response=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer'}});
const check=x=>{if(!x)throw Error('invalid-ledger-response');};
const keys=(x,k)=>x&&Object.getPrototypeOf(x)===Object.prototype&&Object.keys(x).sort().join(',')===k;
async function boundedJson(stream,limit){
 const reader=stream?.getReader();check(reader);let total=0;const chunks=[];
 try{for(;;){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>limit){await reader.cancel();throw Error();}chunks.push(value);}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));}finally{reader.releaseLock();}
}
function statusBody(x){return keys(x,'address,kind')&&x.kind==='status'&&owner.test(x.address);}
function listBody(x){return keys(x,'kind,page,search')&&['pool','drep'].includes(x.kind)&&Number.isSafeInteger(x.page)&&x.page>=0&&x.page<=19&&typeof x.search==='string'&&x.search.length<=58&&/^[a-zA-Z0-9]*$/.test(x.search);}
function cleanDrep(v){return v===null||v==='drep_always_abstain'||v==='drep_always_no_confidence'||drep.test(v);}
export function createWalletStakeDirectory({fetcher=fetch,clock=Date.now,rewardAddress=hash=>String(cst.keyHashToRewardAddress(hash,0))}={}){
 async function query(path,body){
  const r=await fetcher(base+path,{method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{}),headers:{accept:'application/json',...(body?{'content-type':'application/json'}:{})},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
  check(r.ok);const rows=await boundedJson(r.body,64*1024);check(Array.isArray(rows));return rows;
 }
 return async req=>{
  const u=new URL(req.url);
  if(u.pathname!==walletStakeDirectoryPath||u.search||req.method!=='POST'||req.headers.get('origin')!==u.origin||req.headers.get('sec-fetch-site')!=='same-origin'||!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')??''))return response({code:'wallet-stake-read-denied'},403);
  let x;try{x=await boundedJson(req.body,512);check(statusBody(x)||listBody(x));}catch{return response({code:'wallet-stake-read-invalid'},400);}
  try{
   if(x.kind==='status'){
    // Address from connected wallet only; ledger data is public and not proof of ownership.
    const stakeAddress=rewardAddress(x.address.slice(58));
    const rows=await query('account_info',{_stake_addresses:[stakeAddress]});
    check(rows.length<=1);const r=rows[0];
    if(r)check(r.stake_address===stakeAddress&&['registered','not registered','deregistered'].includes(r.status)&&(r.delegated_pool===null||pool.test(r.delegated_pool))&&cleanDrep(r.delegated_drep));
    const registered=r?.status==='registered';
    return response({network:'preprod',kind:x.kind,stakeAddress,registered,poolId:registered?r.delegated_pool:null,drepId:registered?r.delegated_drep:null,observedAt:clock()});
   }
   const isPool=x.kind==='pool',q=new URLSearchParams({limit:String(pageSize+1),offset:String(x.page*pageSize),order:isPool?'pool_id_bech32.asc':'drep_id.asc',select:isPool?'pool_id_bech32,ticker,pool_status,retiring_epoch':'drep_id,registered'});
   if(isPool){q.set('pool_status','eq.registered');q.set('retiring_epoch','is.null');if(x.search)q.set(x.search.toLowerCase().startsWith('pool')?'pool_id_bech32':'ticker','ilike.'+x.search+'*');}
   else {q.set('registered','eq.true');if(x.search)q.set('drep_id','ilike.'+x.search+'*');}
   const rows=await query((isPool?'pool_list':'drep_list')+'?'+q);
   check(rows.length<=pageSize+1);const seen=new Set();
   const items=rows.map(r=>{
    const id=isPool?r.pool_id_bech32:r.drep_id;
    check((isPool?pool:drep).test(id)&&!seen.has(id)&&(isPool?r.pool_status==='registered'&&r.retiring_epoch===null:r.registered===true));seen.add(id);
    const ticker=isPool&&typeof r.ticker==='string'&&/^[a-zA-Z0-9]{1,8}$/.test(r.ticker)?r.ticker:null;
    return {id,label:ticker??id};
   });
   return response({network:'preprod',kind:x.kind,items:items.slice(0,pageSize),nextPage:items.length>pageSize&&x.page<19?x.page+1:null,observedAt:clock()});
  }catch{return response({code:'wallet-stake-read-unavailable'},503);}
 };
}
