import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {createRequire} from 'node:module';
import {mkdtempSync,copyFileSync,symlinkSync,rmSync,mkdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createEvergreen,emptyEvergreen,checkEvergreenState} from '../core/scripts/evergreen-core.mjs';
import {parsePartnerConfig,partnerPrecheck} from '../core/scripts/partner-api.mjs';

const root=resolve(new URL('..',import.meta.url).pathname);
const require=createRequire(join(root,'google-src/package.json'));
const cbor=require('cbor');
const {blake2b}=require('@noble/hashes/blake2b');
mkdirSync(join(root,'.work'),{recursive:true});
const dir=mkdtempSync(join(root,'.work/partner-api-'));
try{
  copyFileSync(join(root,'gate/dyad-preprod-gate/api/wallet-proof.mjs'),join(dir,'wallet-proof.mjs'));
  symlinkSync(join(root,'google-src/node_modules'),join(dir,'node_modules'),'dir');
  const {verifyWalletProof}=await import(pathToFileURL(join(dir,'wallet-proof.mjs')).href);
  function makeWallet(){
    const {privateKey,publicKey}=generateKeyPairSync('ed25519');
    const pub=publicKey.export({format:'der',type:'spki'}).subarray(-32);
    const payment=Buffer.from(blake2b(pub,{dkLen:28})).toString('hex');
    const address='00'+payment+randomBytes(28).toString('hex');
    return {address,sign(hex,addressOverride=address){
      const message=Buffer.from(hex,'hex');
      const header=cbor.encode(new Map([[1,-8],['address',Buffer.from(addressOverride,'hex')]]));
      const signature=sign(null,cbor.encode(['Signature1',header,Buffer.alloc(0),message]),privateKey);
      return {signature:cbor.encode([header,new Map([['hashed',false]]),message,signature]).toString('hex'),
        key:cbor.encode(new Map([[1,1],[3,-8],[-1,6],[-2,pub]])).toString('hex')};
    }};
  }
  const member=makeWallet(),attacker=makeWallet(),owner=makeWallet(),otherOwner=makeWallet();
  const shopId='1'.repeat(32),shop2='2'.repeat(32);
  const currentExpectedPool='pool1'+'q'.repeat(51), wrongPool='pool1'+'a'.repeat(51);
  const bearer=randomBytes(32).toString('hex'),otherKey=randomBytes(32).toString('hex');
  const h=value=>createHash('sha256').update(value).digest('hex');
  const config=parsePartnerConfig(JSON.stringify([{id:'partner-one',shop:shopId,keyHash:h(bearer),pool:currentExpectedPool},{id:'partner-two',shop:shop2,keyHash:h(otherKey)}]));
  assert.throws(()=>parsePartnerConfig(JSON.stringify([config[0],{...config[0],id:'bad'}])));
  const shops=[{id:shopId,address:owner.address,name:'SPO fixture',public:true,activationFee:true,offers:[{id:'sPro',perks:'A perk'}]},
    {id:shop2,address:otherOwner.address,name:'Other fixture',public:true,offers:[{id:'sPlus',perks:'Other perk'}]}];
  let state=checkEvergreenState({...emptyEvergreen(),shops}),revision=0,now=1_800_000_000_000;
  let plan=null;
  let live=true, confirmed=true, pool=currentExpectedPool, down=false, snapshot=false, instant=false, activePool=currentExpectedPool, activationLovelace=null, reads=0;
  const store={async read(){reads++;return {state:structuredClone(state),version:revision};},
    async write(expected,next){if(expected!==revision)return false;state=checkEvergreenState(structuredClone(next));revision++;return true;}};
  const chain={
    async delegatedPool(){if(down)throw Error('upstream');return pool;},
    async observe(o,m){
      assert.equal(o.payment,owner.address.slice(2,58));assert.equal(m.payment,member.address.slice(2,58));
      if(down)throw Error('upstream');
      return {currentlyDelegated:!!pool,currentEpoch:200,activeEpoch:snapshot?200:null,activeStake:snapshot?'50000000':null,activePool,
        positions:live?[{live,confirmed,transactionConfirmed:confirmed,instantVerified:instant,legacy:false,tier:plan??'sPro',memberSelected:!!plan,lovelace:'50000000',epoch:197,
          block:100,txHash:'3'.repeat(64),outputIndex:0,activationLovelace}]:[]};
    }
  };
  const handler=createEvergreen({store,secret:randomBytes(32),verifyProof:verifyWalletProof,chain,clock:()=>now,partnerConfig:config});
  const http=(action,input,key=bearer,additional={},host='https://fixture.invalid',method='POST')=>handler(new Request(host+'/api/partner/v1/'+action,
    {method,headers:{authorization:'Bearer '+key,'content-type':'application/json',...additional},...(method==='POST'?{body:JSON.stringify(input)}:{})}));
  const challenge=async()=>{
    const r=await http('challenge',{subject:'member_01',address:member.address});
    assert.equal(r.status,200);return r.json();
  };
  const proof=(c,w=member,subject='member_01',key=bearer)=>http('verify',{subject,challenge:c.challenge,signature:w.sign(c.message)},key);
  assert.equal((await http('challenge',{subject:'member_01',address:member.address},'bad')).status,401);
  assert.equal((await http('challenge',{subject:'member_01',address:member.address},bearer,{origin:'https://fixture.invalid'})).status,403);
  assert.equal((await http('challenge',{},bearer,{},'https://fixture.invalid','GET')).status,405);
  assert.equal(partnerPrecheck(new Request('https://fixture.invalid/api/partner/v1/challenge',{method:'POST'}),config).response.status,401);
  assert.equal(partnerPrecheck(new Request('https://fixture.invalid/api/partner/v1/challenge',{method:'POST',headers:{authorization:'Bearer '+bearer}}),[]).response.status,503);
  assert.equal(reads,0);
  assert.equal((await http('challenge',{subject:123,address:member.address})).status,400);
  const c=await challenge();
  assert.equal((await proof(c,attacker)).status,403);
  assert.equal((await proof(c,member,'other')).status,403);
  assert.equal((await proof(c,member,'member_01',otherKey)).status,403);
  const write=store.write;
  store.write=async()=>{throw Error('fixture outage');};
  const outage=await proof(c);
  assert.equal(outage.status,503);
  assert.equal(outage.headers.get('cache-control'),'no-store, private');
  assert.deepEqual(await outage.json(),{network:'preprod',apiVersion:'1',code:'chain-or-directory-unavailable',eligible:false});
  store.write=write;
  const approvals=await Promise.all([proof(c),proof(c)]);
  assert.deepEqual(approvals.map(r=>r.status).sort(),[200,409]);
  const replay=approvals.find(r=>r.status===409);
  assert.equal(replay.headers.get('cache-control'),'no-store, private');
  assert.equal(replay.headers.get('referrer-policy'),'no-referrer');
  assert.deepEqual(await replay.json(),{network:'preprod',apiVersion:'1',code:'used',eligible:false});
  let result=await approvals.find(r=>r.ok).json();
  assert.equal(result.status,'pending');assert.equal(result.eligible,false);assert.equal(result.accessBasis,null);assert.ok(result.session);
  const {session}=result;
  const check=(subject='member_01',key=bearer,host='https://fixture.invalid')=>http('check',{session,subject},key,{},host);
  assert.equal((await check('other')).status,403);
  assert.equal((await check('member_01',otherKey)).status,403);
  assert.equal((await check('member_01',bearer,'https://wrong.invalid')).status,403);
  snapshot=true;result=await (await check()).json();
  assert.equal(result.status,'active');assert.equal(result.eligible,true);assert.equal(result.eligibleLovelace,'50000000');assert.equal(result.accessBasis,'snapshot');
  assert.equal(result.evidence.snapshotEpoch,200);assert.equal(Date.parse(result.validUntil),now+30000);
  const previous=state.shops[0].offers;
  plan='ab'.repeat(16);
  state.shops[0].offers=[{id:plan,name:'Club',perks:'',lovelace:'10000000'}];
  result=await (await check()).json();
  assert.equal(result.tier,plan);assert.equal(result.accessBasis,'snapshot');
  plan=null;state.shops[0].offers=previous;
  activePool=wrongPool;result=await (await check()).json();assert.equal(result.status,'pending');assert.equal(result.accessBasis,null);
  instant=true;result=await (await check()).json();assert.equal(result.status,'active');assert.equal(result.evidence.snapshotEpoch,null);assert.equal(result.accessBasis,'instant-waived');
  activationLovelace='0';result=await (await check()).json();assert.equal(result.accessBasis,'instant-waived');
  activationLovelace='1500000';result=await (await check()).json();assert.equal(result.accessBasis,'activation-paid');
  activationLovelace=null;instant=false;
  activePool=currentExpectedPool;pool=wrongPool;result=await (await check()).json();assert.equal(result.status,'wrong_pool');assert.equal(result.accessBasis,null);
  pool=currentExpectedPool;live=false;result=await (await check()).json();assert.equal(result.status,'inactive');assert.equal(result.accessBasis,null);
  live=true;down=true;assert.equal((await check()).status,503);down=false;
  state.shops[0].public=false;assert.equal((await check()).status,404);state.shops[0].public=true;
  const expired=await challenge();now+=91_000;assert.equal((await proof(expired)).status,403);
  now+=900_000;assert.equal((await check()).status,403);
  console.log('Partner API: real CIP-8 signature, tenant/subject/origin binding, CAS replay protection and error format, accessBasis, zero-read prechecks, pending/active/pool change/exit/provider outage/unlist/expiry passed.');
}finally{rmSync(dir,{recursive:true,force:true});}
