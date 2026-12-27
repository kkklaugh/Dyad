import assert from 'node:assert/strict';
import {createStpLegacyFence} from '../core/scripts/native-stp-legacy-fence.mjs';
const member={payment:'m'},state={shops:[{id:'listed',address:'merchantA'},{id:'historic',address:'merchantB',public:false}],joins:[{key:'historic:m',txHash:'historicalHash',until:100}]};
let proof=true,calls=0;
const fence=createStpLegacyFence({joinKey:(s,m)=>s+':'+m.payment,walletIdentity:x=>x==='merchantB'?{payment:'merchantB'}:null,verifyRetainedJoin:async(r,o,m)=>{calls++;assert.equal(r,state.joins[0]);assert.equal(o.payment,'merchantB');assert.equal(m.payment,'m');if(proof==='error')throw Error('provider');return proof;}});
assert.equal(await fence(state,member),false);assert.equal(calls,1);
for(const p of [false,undefined,'error',1]){proof=p;assert.equal(await fence(state,member),true);}
assert.equal(await fence(state,{payment:'other'}),false);
console.log('PASS retained unlisted historical confirmed join no longer blocks; unverified/absent/provider-outage legacy reservation still blocks.');
// Actual evergreen history validator against deterministic Koios fixture.
if(process.env.DYAD_STP_ASSEMBLED==='1'){
 const {evergreenChain}=await import('../.work/off-chain/scripts/evergreen-chain.mjs');
 const {Cardano}=await import('../google-src/node_modules/@cardano-sdk/core/dist/cjs/index.js');
 const m={payment:'11'.repeat(28),stake:'12'.repeat(28)},o={payment:'21'.repeat(28),stake:'22'.repeat(28)},bech=x=>Cardano.Address.fromBytes(x).toBech32();
 const hash='33'.repeat(32),block='44'.repeat(32),now=1800000000000,slot=now/1000-1655683200;
 let tx={tx_hash:hash,epoch_no:333,block_height:100,absolute_slot:slot-10,tx_timestamp:now/1000-10,block_hash:block,native_scripts:[],plutus_contracts:[],collateral_inputs:[],collateral_output:null,valid_contract:true,metadata:{'674':{msg:['dyad-evergreen-v1','preprod',o.payment,o.stake,'sPlus']}},inputs:[{payment_addr:{bech32:bech('00'+m.payment+m.stake)}}],outputs:[{tx_hash:hash,tx_index:0,payment_addr:{bech32:bech('00'+m.payment+o.stake)},value:'10000000',asset_list:[],datum_hash:null,inline_datum:null,reference_script:null}]};
 let height=106;const original=tx;
 const chain=evergreenChain(async u=>{if(u.endsWith('/tip'))return Response.json([{block_no:height,epoch_no:333,abs_slot:slot,block_time:now/1000,hash:block}]);if(u.endsWith('/tx_info'))return Response.json(tx?[tx]:[]);throw Error('unexpected provider path');},()=>now);
 const r={txHash:hash,until:slot+100};assert.equal(await chain.verifyRetainedJoin(r,o,m),true);
 height=105;assert.equal(await chain.verifyRetainedJoin(r,o,m),false);height=106;
 tx=null;assert.equal(await chain.verifyRetainedJoin(r,o,m),false);tx=original;
 assert.equal(await chain.verifyRetainedJoin(r,o,{...m,payment:'99'.repeat(28)}),false);
 assert.equal(await chain.verifyRetainedJoin(r,{...o,stake:'99'.repeat(28)},m),false);
 assert.equal(await chain.verifyRetainedJoin({...r,until:slot-11},o,m),false);
 tx={...original,collateral_output:{}};assert.equal(await chain.verifyRetainedJoin(r,o,m),false);
 console.log('PASS actual retained historical join chain validator with exact owner/merchant/outpoint, six blocks, interval, key-only; six negative fixtures.');
}
