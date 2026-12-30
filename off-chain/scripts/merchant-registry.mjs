// Experimental Preprod Mesh instructions. The caller controls funding and signing.
import {createHash} from 'node:crypto';
import {applyParamsToScript,deserializeAddress,deserializeDatum,guard,mConStr0,mConStr1,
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
    need(x.constructor===0n&&x.fields.length===n,'Invalid record');
    return x.fields;
  }
  function bool(x){
    need([0n,1n].includes(x.constructor)&&x.fields.length===0,'Invalid flag');
    return x.constructor===1n;
  }
  const [a,p,s,pool,v,rows,h,u,on,rev]=fields(deserializeDatum(cbor),10);
  need(typeof u.bytes==='string','Missing URI bytes');
  const state={admin:a.bytes,payment:p.bytes,stake:s.bytes,pool:pool.bytes,rulesVersion:Number(v.int),
    offers:rows.list.map(o=>{
      const [id,min,enabled]=fields(o,3);
      return {offerId:id.bytes,minimumLovelace:String(min.int),enabled:bool(enabled)};
    }),metadataHash:h.bytes,uriHex:u.bytes,active:bool(on),revision:Number(rev.int)};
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
    const rows=(await provider.fetchAddressUTxOs(address,unit)).filter(({output:o})=>
      o.address===address&&o.amount.some(a=>a.unit===unit&&a.quantity==='1'));
    need(rows.length===1,'Expected one current state');
    const [utxo]=rows,state=decode(utxo.output.plutusData);
    if(bytes!==undefined)need(state.metadataHash===metadataHash(bytes),'Metadata mismatch');
    return {unit,utxo,state};
  }
  function plan(seed,state,deposit,actions){
    need(typeof deposit==='bigint'&&deposit>0n,'Supply min-ADA funding');
    const unit=unitFor(seed);
    return {unit,state,actions:[...actions,guard.pubKey({keyHash:state.admin}),
      output({address,value:{lovelace:deposit,[unit]:1n},datum:{type:'inline',data:registryDatum(state)}})]};
  }
  function register(seed,state,deposit){
    const owner=deserializeAddress(seed.address);
    need(seed.outputIndex===0&&seed.address.startsWith('addr_test1')&&owner.pubKeyHash===state.admin&&
      owner.stakeCredentialHash===state.stake&&state.active&&state.revision===0,'Invalid registration');
    return plan(seed.txHash,state,deposit,[spend.pubKey({utxo:seed}),guard.pubKey({keyHash:state.stake}),
      mint.plutus({script,redeemer:{data:mConStr0([])},assets:{[seed.txHash]:1n}})]);
  }
  async function update(seed,expectedRevision,patch,deposit){
    const {state,utxo}=await read(seed);
    need(state.revision===expectedRevision,'Stale revision');
    need(Object.keys(patch).every(k=>['pool','offers','metadataHash','uriHex','active'].includes(k)),'Immutable field');
    return plan(seed,{...state,...patch,revision:expectedRevision+1},deposit,
      [spend.plutus({utxo,script,redeemer:{data:mConStr0([])}})]);
  }
  return {policyId,address,read,register,update};
}
