import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cst,serializeData,mConStr0} from '@meshsdk/core';
import {merchantRegistry,metadataHash,registryDatum} from './merchant-registry.mjs';

assert.equal(merchantRegistry(null),null);
const blueprint=JSON.parse(readFileSync(new URL('../../blueprint/plutus.json',import.meta.url)));
const admin='11'.repeat(28),stake='22'.repeat(28),txHash='aa'.repeat(32);
const offerId='34'.repeat(16),bytes=Buffer.from('{"name":"Studio"}');
const initial={admin,payment:admin,stake,pool:'33'.repeat(28),rulesVersion:1,
  offers:[{offerId,minimumLovelace:'10000000',enabled:true}],
  metadataHash:metadataHash(bytes),uriHex:'',active:true,revision:0};
const seed={txHash,outputIndex:0,address:cst.serializeAddress({pubKeyHash:admin,stakeCredentialHash:stake},0),value:{lovelace:20000000n}};
let rows=[];
const api=merchantRegistry(blueprint,{async fetchAddressUTxOs(){return rows}});
const deposit=10000000n;
const first=api.register(seed,initial,deposit);
assert.equal(first.unit,api.policyId+txHash);
assert.throws(()=>api.register({...seed,outputIndex:1},initial,deposit));
const meshSeed={input:{txHash,outputIndex:0},output:{address:seed.address,amount:[{unit:'lovelace',quantity:'20000000'}]}};
assert.deepEqual(api.register(meshSeed,initial,deposit).actions,first.actions);
assert.throws(()=>api.register({...seed,address:api.address},initial,deposit),/Invalid registration/);
function observe(plan){
  rows=[{input:{txHash:'bb'.repeat(32),outputIndex:1},output:{address:api.address,
    amount:[{unit:'lovelace',quantity:String(deposit)},{unit:plan.unit,quantity:'1'}],
    plutusData:plan.actions.at(-1).output.plutus_data.value.hex}}];
}
observe(first);
assert.deepEqual((await api.read(txHash,bytes)).state,initial);
await assert.rejects(api.read(txHash,Buffer.from('changed')),/Metadata mismatch/);
for(const bad of [null,[],1])await assert.rejects(api.update(txHash,0,bad,deposit),/Invalid patch/);
const [good]=rows;
const wrong={...good,output:{...good.output,address:seed.address}};
rows.push(wrong);
await assert.rejects(api.read(txHash),/one current/);
rows.pop();
for(const change of [
  {address:seed.address},{scriptRef:'aa'},{plutusData:undefined,dataHash:'00'.repeat(32)},
  {amount:[...good.output.amount,{unit:'ab'.repeat(28),quantity:'1'}]},
  {amount:[good.output.amount[0],{unit:first.unit,quantity:'2'}]},
  {amount:[{unit:'lovelace',quantity:'0'},good.output.amount[1]]},
]){
  rows=[{...good,output:{...good.output,...change}}];
  await assert.rejects(api.read(txHash),/registry output|inline datum/);
}
rows=[{...good,input:{txHash,outputIndex:-1}}];
await assert.rejects(api.read(txHash),/Invalid outpoint/);
for(const [i,bad] of [[4,'01'],[5,0],[5,[mConStr0([])]],[8,1],[9,9007199254740992n]]){
  const datum=registryDatum(initial);
  datum.fields[i]=bad;
  rows=[{...good,output:{...good.output,plutusData:serializeData(datum)}}];
  await assert.rejects(api.read(txHash),/Invalid (integer|offers|record|flag)/);
}
rows=[good];
await assert.rejects(api.update(txHash,0,{admin:stake},deposit),/Immutable/);
observe(await api.update(txHash,0,{offers:[{...initial.offers[0],minimumLovelace:'12000000'}]},deposit));
await assert.rejects(api.update(txHash,0,{active:false},deposit),/Stale/);
observe(await api.update(txHash,1,{active:false},deposit));
const {state}=await api.read(txHash);
assert.equal(state.revision,2);
assert.equal(state.active,false);
assert.deepEqual(state.offers,[{offerId,minimumLovelace:'12000000',enabled:true}]);
rows.push(rows[0]);
await assert.rejects(api.read(txHash),/one current/);
rows.pop();rows[0].output.amount[1].unit='ff'.repeat(60);
await assert.rejects(api.read(txHash),/Invalid registry output/);
console.log('Mesh registry plans and simulated provider passed',api.policyId);
