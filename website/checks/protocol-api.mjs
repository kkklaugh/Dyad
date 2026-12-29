import assert from 'node:assert/strict';
import {createProtocolApi} from '../core/scripts/protocol-api.mjs';
import {createEvergreen,emptyEvergreen} from '../core/scripts/evergreen-core.mjs';
const address='00'+'a'.repeat(56)+'b'.repeat(56),id='1'.repeat(32),hidden='2'.repeat(32),hash='f'.repeat(64),pool='pool1'+'q'.repeat(51);
const shops=[
 {id,address,name:'Public fixture',public:true,activationFee:true,offers:[{id:'sPlus',perks:'Starter',lovelace:'12000000'},{id:'sPro',perks:'Hidden offer',enabled:false}],payOffers:[{id:'sPlus',perks:'Pay only',lovelace:'2000000'}]},
 {id:hidden,address:'00'+'c'.repeat(56)+'d'.repeat(56),name:'Hidden fixture',public:false,offers:[{id:'sPlus',perks:'Hidden'}]}
];
let health=true,live=true,depth=3,rewardStatus='pending',found=true;
const chain={
 publicMerchantPools:async owners=>{assert.deepEqual(owners.map(o=>o.stake),['b'.repeat(56)]);if(!health)throw Error();return new Map([['b'.repeat(56),pool]]);},
 publicPosition:async(h,i)=>{assert.equal(h,hash);assert.equal(i,0);if(!health)throw Error();return found?{txHash:h,outputIndex:i,owner:{payment:'a'.repeat(56),stake:'b'.repeat(56)},tier:'sPlus',lovelace:'12000000',creationEpoch:330,confirmedBlock:100,observedTipBlock:100+depth,currentEpoch:333,confirmations:depth,live,poolId:pool,snapshotEpoch:rewardStatus==='snapshot-verified'?333:null,snapshotPoolId:rewardStatus==='snapshot-verified'?pool:null,rewardStatus}:null;}
};
const clock=()=>1800000000000;
const store={read:async()=>({state:{...emptyEvergreen(),shops}}),write:()=>{throw Error('read-only')}};
const api=createProtocolApi({read:store.read,chain,clock});
const entry=createEvergreen({store,chain,clock,secret:Buffer.alloc(32),verifyProof:()=>{throw Error('not used')}});
const base='https://stake-to-perk-preprod.vercel.app/api/protocol/v1/';
const req=(path,method='GET')=>new Request(base+path,{method});
const get=async(path,status=200,method='GET',target=api)=>{
 const res=await target(req(path,method));assert.equal(res.status,status,path);assert.equal(res.headers.get('access-control-allow-origin'),'*');return res.json();
};
const list=await get('merchants');
assert.equal(list.merchants.length,1);assert.equal(list.merchants[0].merchantId,id);assert.equal(list.merchants[0].offers[0].minimumLovelace,'12000000');assert.equal(list.merchants[0].offers.length,1);
assert.equal(list.merchants[0].onChainRegistry,false);assert.equal(list.merchants[0].poolId,pool);
assert.ok(!JSON.stringify(list).includes(address));assert.ok(!JSON.stringify(list).includes('Hidden'));assert.ok(!JSON.stringify(list).includes('Pay only'));
const single=await get('merchants/'+id,200,'GET',entry);assert.deepEqual(single.merchant,list.merchants[0]);
await get('merchants/'+hidden,404);await get('merchants/nope',400);await get('merchants',405,'POST');await get('merchants?x=1',400);
const pos='positions/'+hash+'/0';
let p=(await get(pos,200,'GET',entry)).position;assert.equal(p.status,'unspent');assert.equal(p.ownershipVerified,false);assert.equal(p.merchantId,id);assert.equal(p.snapshotEpoch,null);assert.ok(!('owner'in p));
depth=1;p=(await get(pos)).position;assert.equal(p.status,'pending');
depth=5;rewardStatus='snapshot-verified';p=(await get(pos)).position;assert.equal(p.snapshotEpoch,333);assert.equal(p.rewardStatus,'snapshot-verified');
live=false;rewardStatus='spent';p=(await get(pos)).position;assert.equal(p.status,'spent');
found=false;await get(pos,404);await get('positions/'+hash+'/65536',400);
health=false;await get('merchants',503);await get(pos,503);
console.log('protocol-api: 13 route checks passed (public list/detail/position, pending/spent, bad reference, no writes, outage, no private fields)');
