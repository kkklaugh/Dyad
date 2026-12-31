import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {registryAddress,registryPolicy,registryDirectory,registryDatum,metadataHash} from '../../off-chain/scripts/merchant-registry.mjs';
import {readRegistry} from '../extras/merchant.protocol.mjs';
import {canonicalPreprod} from '../core/scripts/autopay-scope.mjs';
import {gateway} from './protocol-gateway.mjs';
const {serializeData}=createRequire(new URL('../../off-chain/package.json',import.meta.url))('@meshsdk/core');
const key='ab'.repeat(28),seed='cd'.repeat(32),offerId='ef'.repeat(16);
const bytes=Buffer.from(JSON.stringify({name:'Studio',offers:[{name:'Pass',offerId}]}));
const state={uriHex:'',admin:key,payment:key,stake:key,pool:key,metadataHash:metadataHash(bytes),rulesVersion:1,
  offers:[{offerId,minimumLovelace:'10000000',enabled:true}],active:true,revision:0};
const datum=()=>serializeData(registryDatum(state));
const token={policy_id:registryPolicy,asset_name:seed,quantity:'1'};
const row={tx_hash:'aa'.repeat(32),tx_index:0,value:'2500000',address:registryAddress,
  reference_script:null,asset_list:[token],is_spent:false};
let rows=[row],magic=1;
process.env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',DYAD_AUTOPAY_RELEASE_MODE:'monthly',
  DYAD_AUTOPAY_ENABLED:'1',DYAD_AUTOPAY_CATALOG_NAMESPACE:'1'.repeat(32)};
globalThis.fetch=async(url,init)=>{
  if(url.startsWith('https://preprod.koios.rest/api/v1/')){
    if(url.endsWith('/genesis'))return Response.json([{networkid:'Testnet',networkmagic:magic}]);
    assert.deepEqual(JSON.parse(init.body),{_addresses:[registryAddress],_extended:true});
    return Response.json(rows);
  }
  const u=new URL(url);
  u.searchParams.append('__dyad_path',u.pathname);
  return gateway.fetch(new Request(u,{...init,headers:{origin:'https://shop.example'}}));
};
const id=registryPolicy+seed,base=canonicalPreprod;
for(const revision of [0,1,2]){
  state.revision=revision;
  state.active=revision!==2;
  if(revision)state.offers[0].minimumLovelace='12000000';
  row.inline_datum={bytes:datum()};
  const {entries}=await readRegistry(base);
  assert.deepEqual(entries[0].state,state);
  assert.equal(entries[0].metadata.status,'unavailable');
  assert.deepEqual((await readRegistry(base,id)).entry,entries[0]);
}
const path=base+'/api/protocol/v1/registry/merchants';
assert.equal((await fetch(path,{method:'OPTIONS'})).status,204);
assert.equal((await fetch(path+'/bad')).status,400);
assert.equal((await fetch(path+'/'+registryPolicy+'00'.repeat(32))).status,404);
for(const bad of [null,[],[row,row],[{...row,is_spent:true}],[{...row,asset_list:[{...token,quantity:'2'}]}],[{...row,inline_datum:null}]]){
  rows=bad;
  await assert.rejects(readRegistry(base),{status:503});
}
rows=[row];magic=2;
await assert.rejects(readRegistry(base),{status:503});
const snapshot=()=>({networkMagic:1,utxos:[{input:{txHash:seed,outputIndex:0},output:{address:registryAddress,
  amount:[{unit:id,quantity:'1'},{unit:'lovelace',quantity:'2500000'}],plutusData:datum()}}]});
assert.equal((await registryDirectory(snapshot,()=>bytes)).entries[0].metadata.name,'Studio');
assert.equal((await registryDirectory(snapshot,()=>Buffer.from('bad'))).entries[0].metadata.status,'mismatch');
console.log('Registry SDK, rewrite, lifecycle and provider checks passed');
