// Experimental Preprod Mesh instructions. The caller controls funding and signing.
import {createHash} from 'node:crypto';
import {applyParamsToScript,cst,toUtxo,deserializeDatum,guard,mConStr0,mConStr1,
  mint,output,resolveScriptHash,spend,TxBuilder} from '@meshsdk/core';

const need=(condition,reason)=>{if(!condition)throw Error(reason)};
const hex=(s,n)=>typeof s==='string'&&s.length===2*n&&/^[a-f0-9]+$/.test(s);
const flag=b=>b?mConStr1([]):mConStr0([]);
export function metadataHash(bytes){
  need(bytes instanceof Uint8Array,'Expected exact metadata bytes');
  return createHash('sha256').update(bytes).digest('hex');
}

export function registryDatum(r){
  const {admin,payment,stake,pool,rulesVersion,offers,metadataHash:hash,uriHex='',active,revision}=r;
  need([admin,payment,stake,pool].every(x=>hex(x,28))&&hex(hash,32)&&
    typeof uriHex==='string'&&/^(?:[a-f0-9]{2}){0,256}$/.test(uriHex),'Invalid credentials or metadata');
  need(rulesVersion===1&&Number.isSafeInteger(revision)&&revision>=0&&typeof active==='boolean','Invalid version');
  need(Array.isArray(offers)&&offers.length<=24&&(!active||offers.some(o=>o.enabled))&&
    new Set(offers.map(o=>o.offerId)).size===offers.length,'Invalid menu');
  const rows=offers.map(({offerId,minimumLovelace:min,enabled})=>{
    need(hex(offerId,16)&&typeof min==='string'&&/^[1-9][0-9]{0,12}$/.test(min)&&
      BigInt(min)>=2000000n&&BigInt(min)<=1000000000000n&&typeof enabled==='boolean','Invalid rule');
    return mConStr0([offerId,BigInt(min),flag(enabled)]);
  });
  return mConStr0([admin,payment,stake,pool,1,rows,hash,uriHex,flag(active),revision]);
}

function decode(cbor){
  function fields(x,n){
    need(x?.constructor===0n&&Array.isArray(x.fields)&&x.fields.length===n,'Invalid record');
    return x.fields;
  }
  function bool(x){
    need([0n,1n].includes(x?.constructor)&&Array.isArray(x.fields)&&x.fields.length===0,'Invalid flag');
    return x.constructor===1n;
  }
  function integer(x){
    need(typeof x?.int==='bigint'&&x.int>=0n&&x.int<=BigInt(Number.MAX_SAFE_INTEGER),'Invalid integer');
    return Number(x.int);
  }
  let data;
  try{data=deserializeDatum(cbor)}catch{throw Error('Invalid datum CBOR')}
  const [a,p,s,pool,v,rows,h,u,on,rev]=fields(data,10);
  need(Array.isArray(rows?.list)&&rows.list.length<=24,'Invalid offers');
  need(typeof u?.bytes==='string','Missing URI bytes');
  const state={admin:a?.bytes,payment:p?.bytes,stake:s?.bytes,pool:pool?.bytes,rulesVersion:integer(v),
    offers:rows.list.map(o=>{
      const [id,min,enabled]=fields(o,3);
      return {offerId:id?.bytes,minimumLovelace:String(integer(min)),enabled:bool(enabled)};
    }),metadataHash:h?.bytes,uriHex:u?.bytes,active:bool(on),revision:integer(rev)};
  registryDatum(state);
  return state;
}

// Supply a trusted local CIP-57 build and a provider pinned to magic 1.
export function merchantRegistry(blueprint,provider){
  const find=role=>blueprint?.validators?.find(v=>v.title==='merchant_registry.merchant_registry.'+role);
  const policy=find('mint'),validator=find('spend');
  if(!policy||!validator)return null;
  const script={code:applyParamsToScript(policy.compiledCode,[]),version:'V3'};
  const policyId=resolveScriptHash(script.code,script.version);
  need(policyId===policy.hash&&policyId===validator.hash&&policy.compiledCode===validator.compiledCode,'Blueprint mismatch');
  const address=new TxBuilder({network:'preprod'}).scriptAddress(script);
  const unitFor=seed=>{need(hex(seed,32),'Invalid seed');return policyId+seed};
  async function read(seed,bytes){
    const unit=unitFor(seed);
    const rows=await provider.fetchAddressUTxOs(address,unit);
    need(Array.isArray(rows)&&rows.length===1,'Expected one current state');
    return readState(rows[0],address,unit,bytes);
  }
  function plan(seed,state,deposit,actions){
    need(typeof deposit==='bigint'&&deposit>0n,'Supply min-ADA funding');
    const unit=unitFor(seed);
    return {unit,state,actions:[...actions,guard.pubKey({keyHash:state.admin}),
      output({address,value:{lovelace:deposit,[unit]:1n},datum:{type:'inline',data:registryDatum(state)}})]};
  }
  function register(input,state,deposit){
    const seed=toUtxo(input);
    need(seed.outputIndex===0&&hex(state.admin,28)&&hex(state.stake,28)&&
      seed.address===cst.serializeAddress({pubKeyHash:state.admin,stakeCredentialHash:state.stake},0)&&
      state.active===true&&state.revision===0,'Invalid registration');
    return plan(seed.txHash,state,deposit,[spend.pubKey({utxo:seed}),guard.pubKey({keyHash:state.stake}),
      mint.plutus({script,redeemer:{data:mConStr0([])},assets:{[seed.txHash]:1n}})]);
  }
  async function update(seed,expectedRevision,patch,deposit){
    need(patch&&typeof patch==='object'&&!Array.isArray(patch),'Invalid patch');
    const {state,utxo}=await read(seed);
    need(state.revision===expectedRevision,'Stale revision');
    need(Object.keys(patch).every(k=>['pool','offers','metadataHash','uriHex','active'].includes(k)),'Immutable field');
    return plan(seed,{...state,...patch,revision:expectedRevision+1},deposit,
      [spend.plutus({utxo,script,redeemer:{data:mConStr0([])}})]);
  }
  return {policyId,address,read,register,update};
}

export function readState(utxo,address,unit,bytes){
  const {input,output:o}=utxo??{};
  need(hex(input?.txHash,32)&&Number.isSafeInteger(input.outputIndex)&&input.outputIndex>=0,'Invalid outpoint');
  need(o?.address===address&&!o.scriptRef&&Array.isArray(o.amount)&&o.amount.length===2&&
    o.amount.some(a=>a?.unit===unit&&a.quantity==='1')&&
    o.amount.some(a=>a?.unit==='lovelace'&&typeof a.quantity==='string'&&/^[1-9][0-9]*$/.test(a.quantity)),
    'Invalid registry output');
  need(typeof o.plutusData==='string'&&/^(?:[a-f0-9]{2})+$/i.test(o.plutusData),'Missing inline datum');
  const state=decode(o.plutusData);
  if(bytes!==undefined)need(state.metadataHash===metadataHash(bytes),'Metadata mismatch');
  return {unit,utxo,state};
}

export const registryPolicy='9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993';
export const registryAddress='addr_test1wzwdhjuaykpqjzyqwpk00m82qcdedp798s3h5reju5dfnyclxjcpd';

// Never dereference an arbitrary merchant URL from the server.
export async function presentation(state,resolveMetadata){
  let uri,bytes;
  try{uri=new TextDecoder('utf8',{fatal:true}).decode(Buffer.from(state.uriHex,'hex'))}
  catch{return {status:'invalid'}}
  const prefix='data:application/json;base64,';
  if(uri.startsWith(prefix)){
    const payload=uri.slice(prefix.length);
    bytes=Buffer.from(payload,'base64');
    if(!payload||bytes.toString('base64')!==payload)return {status:'invalid'};
  }else{
    try{bytes=await resolveMetadata?.(state.metadataHash,uri)}catch{}
  }
  if(!(bytes instanceof Uint8Array))return {status:'unavailable'};
  if(bytes.byteLength>32768)return {status:'invalid'};
  if(metadataHash(bytes)!==state.metadataHash)return {status:'mismatch'};
  try{
    const {name,offers=[]}=JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(bytes));
    function label(x,optional=false){
      need(typeof x==='string'&&!/[\p{Cc}\p{Cf}]/u.test(x),'Invalid characters');
      const text=x.normalize('NFC').trim();
      need((optional||text)&&[...text].length<=(optional?500:100),'Invalid length');
      return text;
    }
    need(Array.isArray(offers)&&offers.length<=24&&new Set(offers.map(o=>o.offerId)).size===offers.length,'Invalid labels');
    return {status:'verified',name:label(name),offers:offers.map(({offerId,name,description=''})=>{
      need(state.offers.some(o=>o.offerId===offerId),'Invalid offer label');
      return {offerId,name:label(name),description:label(description,true)};
    })};
  }catch{return {status:'invalid'}}
}

// The adapter supplies a complete current UTxO set, never a list of claimed merchants.
export async function registryDirectory(snapshot,resolveMetadata){
  const {networkMagic,utxos,observedTipBlock=null}=await snapshot(registryAddress);
  need(networkMagic===1&&Array.isArray(utxos),'Expected Preprod snapshot');
  const observedAt=new Date(Date.now()).toISOString();
  const seen=new Set(),entries=[];
  for(const row of utxos){
    need(row?.output?.address===registryAddress,'Wrong script address');
    const assets=row.output.amount;
    need(Array.isArray(assets)&&assets.length&&assets.every(a=>typeof a.unit==='string'),'Missing assets');
    const token=assets.find(a=>a.unit.startsWith(registryPolicy));
    if(!token)continue; // unrelated donations
    const registryId=token.unit;
    need(hex(registryId,60),'Invalid token name');
    const {state}=readState(row,registryAddress,registryId);
    const {txHash,outputIndex}=row.input,ref=txHash+'#'+outputIndex;
    need(!seen.has(registryId)&&!seen.has(ref),'Ambiguous state');
    seen.add(registryId);
    seen.add(ref);
    entries.push({registryId,onChainRegistry:true,registrySource:'cardano-registry',txHash,outputIndex,
      depositLovelace:assets.find(a=>a.unit==='lovelace').quantity,inlineDatum:row.output.plutusData,
      state,metadata:await presentation(state,resolveMetadata)});
  }
  // Preprod has already minted a state. This policy has no burn path.
  need(entries.length>0,'Missing registry states');
  return {network:'preprod',networkMagic,observedAt,observedTipBlock,apiVersion:'1',policyId:registryPolicy,address:registryAddress,entries};
}

export async function koiosRegistrySnapshot(address){
  const base='https://preprod.koios.rest/api/v1/',signal=AbortSignal.timeout(10000);
  async function get(path,body){
    const res=await fetch(base+path,{signal,redirect:'error',cache:'no-store',...(body&&{
      method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)})});
    need(res.status===200,'Incomplete ledger response');
    return res.json();
  }
  const filter=encodeURIComponent(JSON.stringify([{policy_id:registryPolicy}]));
  const [genesis,tips,rows]=await Promise.all([get('genesis'),get('tip'),get('address_utxos?limit=101&asset_list=cs.'+filter,{_addresses:[address],_extended:true})]);
  need(genesis.length===1&&genesis[0].networkid==='Testnet'&&String(genesis[0].networkmagic)==='1','Wrong network');
  need(Array.isArray(rows)&&rows.length<=100,'Incomplete directory');
  const tip=tips?.[0],age=Date.now()/1000-tip?.block_time;
  need(Array.isArray(tips)&&tips.length===1&&Number.isSafeInteger(tip?.block_no)&&tip.block_no>=0&&
    Number.isSafeInteger(tip.block_time)&&age>=-15&&age<=180,'Invalid or stale tip');
  return {networkMagic:1,observedTipBlock:tip.block_no,utxos:rows.map(r=>{
    need(r.address===address&&r.is_spent===false&&Array.isArray(r.asset_list)&&r.reference_script!==undefined,'Invalid ledger row');
    return {input:{txHash:r.tx_hash,outputIndex:r.tx_index},output:{
      address,scriptRef:r.reference_script,plutusData:r.inline_datum?.bytes,
      amount:[{unit:'lovelace',quantity:r.value},...r.asset_list.map(a=>{
        need(hex(a.policy_id,28)&&typeof a.asset_name==='string','Invalid asset');
        return {unit:a.policy_id+a.asset_name,quantity:a.quantity};
      })]}};
  })};
}
