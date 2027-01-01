import {registryPolicy,registryAddress,readState} from './merchant-registry.mjs';
import {cst,deserializeAddress} from '@meshsdk/core';

export function binding(entry){
 const {registryId,txHash,outputIndex,state:{revision,metadataHash}}=entry;
 return {registryId,txHash,outputIndex,revision,metadataHash};
}
export function marker(entry,offer,amount){
 const b=binding(entry);
 return ['registry-v1','preprod',registryPolicy,b.registryId.slice(56),b.txHash,String(b.outputIndex),
   String(b.revision),b.metadataHash,offer.offerId,offer.minimumLovelace,amount];
}
// The ledger checked the CIP-31 reference at inclusion. Never consult today's listing.
export function assignedRegistry(tx,index,member){
 const msg=tx?.metadata?.['674']?.msg;
 if(!Array.isArray(msg)||msg[0]!=='registry-v1')return null;
 try{
  const [r]=tx.reference_inputs;
  if(tx.reference_inputs.length!==1||tx.valid_contract===false||tx.assets_minted?.length||
     tx.plutus_contracts?.length||tx.collateral_inputs?.length||!tx.inputs.length)return null;
  const registryId=registryPolicy+msg[3];
  if(!/^[a-f0-9]{120}$/.test(registryId))return null;
  const entry=registryReference(r,registryId),{state}=entry;
  const offer=state.offers.find(o=>o.enabled&&o.offerId===msg[8]);
  const amount=msg[10],address=cst.serializeAddress({pubKeyHash:member.payment,stakeCredentialHash:state.stake},0);
  const outs=tx.outputs.filter(o=>o.payment_addr.bech32===address),o=outs[0];
  if(!state.active||!offer||member.payment===state.admin||member.payment===state.payment||member.stake===state.stake||
     !tx.inputs.every(i=>{
       const a=deserializeAddress(i.payment_addr.bech32);
       return a.pubKeyHash===member.payment&&a.stakeCredentialHash&&a.stakeCredentialHash!==state.stake&&
         i.payment_addr.bech32===tx.inputs[0].payment_addr.bech32;
     })||outs.length!==1||o.tx_hash!==tx.tx_hash||o.tx_index!==index||o.value!==amount||
     o.datum_hash||o.inline_datum||o.reference_script||o.asset_list.length||typeof amount!=='string'||
     !/^[1-9][0-9]{0,12}$/.test(amount)||BigInt(amount)<BigInt(offer.minimumLovelace)||BigInt(amount)>1000000000000n||
     JSON.stringify(msg)!==JSON.stringify(marker(entry,offer,amount)))return null;
  return {registry:binding(entry),owner:{payment:state.payment,stake:state.stake},tier:offer.offerId,
    minimumLovelace:offer.minimumLovelace,lovelace:amount,epoch:tx.epoch_no,createdAt:tx.tx_timestamp,block:tx.block_height};
 }catch{return null}
}

export function registryReference(r,registryId){
  const {state}=readState({input:{txHash:r.tx_hash,outputIndex:r.tx_index},output:{
    address:r.payment_addr.bech32,scriptRef:r.reference_script,plutusData:r.inline_datum.bytes,
    amount:[{unit:'lovelace',quantity:r.value},...r.asset_list.map(a=>({unit:a.policy_id+a.asset_name,quantity:a.quantity}))]}},
    registryAddress,registryId);
  return {registryId,state,txHash:r.tx_hash,outputIndex:r.tx_index};
}
