// Existing native Preprod verified snapshot algorithm; no signing/submit.
import {Cardano} from '@cardano-sdk/core';
import {createWalletPreparationLedger} from './wallet-preparation-ledger.mjs';
const base='https://preprod.koios.rest/api/v1/';
const hash=/^[0-9a-f]{64}$/;
const addr=/^00[0-9a-f]{112}$/;
const amount=/^(0|[1-9][0-9]{0,15})$/;
const check=x=>{if(!x)throw Error('unverified-preprod');};
function uint(value){
 const n=BigInt(value);
 if(n<0n||n>18446744073709551615n)throw Error('coin-range');
 if(n<=23n)return n.toString(16).padStart(2,'0');
 for(const [limit,tag,bytes] of [[255n,'18',2],[65535n,'19',4],[4294967295n,'1a',8],[18446744073709551615n,'1b',16]])if(n<=limit)return tag+n.toString(16).padStart(bytes,'0');
}
export function createNativeHandoffSnapshot(fetcher=fetch,now=Date.now,{parallel=false,manualQuote=false}={}){
 // The capability is instance-local (one authenticated quote), not a cache
 // of dynamic provider responses. Only this snapshot can register a proof.
 const payerProofs=new WeakMap();
 const ledger=createWalletPreparationLedger(fetcher,now);
 async function query(path,body){
  check(['genesis','address_info'].includes(path));
  const r=await fetcher(base+path,{method:body?'POST':'GET',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000),...(body?{headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{})});
  check(r.ok&&/^application\/json(?:\s*;|$)/i.test(r.headers.get('content-type')??''));const n=r.headers.get('content-length');check(n===null||/^\d+$/.test(n)&&Number(n)<=2097152);const reader=r.body?.getReader();check(reader);let size=0;const parts=[];try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2097152){await reader.cancel();throw Error('unverified-preprod');}parts.push(value);}}finally{reader.releaseLock();}const rows=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,size)));check(Array.isArray(rows));return rows;
 }
 async function genesis(){
  const rows=await query('genesis');const g=rows[0];
  check(rows.length===1&&String(g.networkmagic)==='1'&&g.networkid==='Testnet'&&Number(g.systemstart)===1654041600);
 }
 async function snapshot(address){
  check(addr.test(address));const owner=Cardano.Address.fromBytes(address).toBech32();
  let head,rows;
  if(parallel){const [g,h,r]=await Promise.all([genesis(),ledger.tip(),query('address_info',{_addresses:[owner]})]);head=h;rows=r;}
  else{await genesis();head=await ledger.tip();rows=await query('address_info',{_addresses:[owner]});}
  if(!rows.length)return {network:'preprod',verifiedPreprod:true,address,balanceCbor:'00',utxos:[]};
  check(rows.length===1);const x=rows[0];
  check(x.address===owner&&x.script_address===false&&amount.test(x.balance)&&Array.isArray(x.utxo_set)&&x.utxo_set.length<=64);
  let sum=0n;const plain=[],seen=new Set();
  for(const u of x.utxo_set){
   check(hash.test(u.tx_hash)&&Number.isSafeInteger(u.tx_index)&&u.tx_index>=0&&u.tx_index<=65535&&amount.test(u.value)&&Array.isArray(u.asset_list));
   if(manualQuote){
    // Preserve the original payer decoder's strict bounds for all indexed
    // assets, not just the pure outputs selected for the transaction.
    check(u.asset_list.length<=64);const units=new Set();
    for(const a of u.asset_list){check(a&&typeof a.policy_id==='string'&&/^[0-9a-f]{56}$/.test(a.policy_id)&&typeof a.asset_name==='string'&&/^(?:[0-9a-f]{2}){0,32}$/.test(a.asset_name)&&amount.test(a.quantity)&&a.quantity!=='0');const unit=a.policy_id+a.asset_name;check(!units.has(unit));units.add(unit);}
   }
   const ref=u.tx_hash+'#'+u.tx_index;check(!seen.has(ref));seen.add(ref);sum+=BigInt(u.value);
   if(!u.asset_list.length&&!u.datum_hash&&!u.inline_datum&&!u.reference_script)plain.push({txHash:u.tx_hash,outputIndex:u.tx_index,lovelace:u.value});
  }
  check(sum===BigInt(x.balance)&&plain.length<=32);
  const verified=plain.length?await ledger.proof(plain,owner,head):[];
  check(verified.length===plain.length&&plain.every(p=>verified.some(v=>v.txHash===p.txHash&&v.outputIndex===p.outputIndex&&v.lovelace===p.lovelace)));
  const utxos=plain.map(u=>'82825820'+u.txHash+uint(u.outputIndex)+'825839'+address+uint(u.lovelace));
  const result={network:'preprod',verifiedPreprod:true,address,balanceCbor:uint(x.balance),utxos};
  if(manualQuote&&verified.length){
   const wallet=Object.freeze({networkId:0,changeAddress:address,utxos:Object.freeze([...utxos])});
   // Each row has already passed independent tx_info + unspent proof,
   // exact owner/value/ref, confirmation depth and no asset/datum/script.
   payerProofs.set(wallet,{owner,head:Object.freeze({...head}),created:now(),rows:verified.map(v=>Object.freeze({txHash:v.txHash,outputIndex:v.outputIndex,lovelace:v.lovelace}))});
   result.manualWallet=wallet;
  }
  return result;
 }
 if(manualQuote)Object.defineProperty(snapshot,'payerReads',{value:(wallet,head)=>{
  const proof=payerProofs.get(wallet);
  // Consume even on a mismatch; no replay across owners/quotes/epochs.
  if(proof)payerProofs.delete(wallet);
  check(proof&&head&&Number.isSafeInteger(head.epoch)&&Number.isSafeInteger(head.slot)&&Number.isSafeInteger(head.height)&&head.epoch===proof.head.epoch&&head.slot<=proof.head.slot&&head.height<=proof.head.height&&now()>=proof.created&&now()-proof.created<=35000);
  let used=false;
  return Object.freeze({utxos:async addresses=>{
   const available=!used;used=true;check(available&&Array.isArray(addresses)&&addresses.length===1&&addresses[0]===proof.owner);
   // The unchanged Mesh payer verifier still checks every exact ref/value,
   // pure-output predicate and payment key against these independent rows.
   return new Map([[proof.owner,proof.rows.map(v=>({input:{txHash:v.txHash,outputIndex:v.outputIndex},output:{address:proof.owner,amount:[{unit:'lovelace',quantity:v.lovelace}]}}))]]);
  }});
 }});
 return snapshot;
}
