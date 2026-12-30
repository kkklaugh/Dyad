import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {createRequire} from 'node:module';
import {emptyEvergreen,checkEvergreenState} from '../core/scripts/evergreen-core.mjs';
import {canonicalPreprod,legacyCatalogPath,normalPeriodMs} from '../core/scripts/autopay-scope.mjs';
import {merchantOperation,newStakeOfferId} from '../extras/merchant.protocol.mjs';
const require=createRequire(new URL('../google-src/package.json',import.meta.url));
const cbor=require('cbor'),{blake2b}=require('@noble/hashes/blake2b');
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
const {gateway}=await import('./protocol-gateway.mjs');
const ns='1'.repeat(32),caller='https://shop.example',prefix='/api/protocol/v1/merchant/';
globalThis.location={origin:caller};
for(const production of [true,false]){
  const base=production?canonicalPreprod:'https://fixture.invalid';
  process.env={VERCEL_URL:new URL(base).host,DYAD_CATALOG_STORE_ID:'fixtureCatalog',...(production?
    {VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',DYAD_AUTOPAY_RELEASE_MODE:'monthly',DYAD_AUTOPAY_ENABLED:'1',
     DYAD_AUTOPAY_CATALOG_NAMESPACE:ns,DYAD_EVERGREEN_SECRET:'a'.repeat(64)}:
    {VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'staging',DYAD_EVERGREEN_PREVIEW_SECRET:'b'.repeat(64),DYAD_EVERGREEN_PREVIEW_STORE_ID:'fixturePreview'})};
  let state=emptyEvergreen(),version=0,proof=false,delegated=true,last;
  if(production)state.releaseMigration={version:1,network:'preprod',namespace:ns,periodMs:normalPeriodMs,sourcePath:legacyCatalogPath,sourceSha256:'a'.repeat(64),sourceETag:'abc'};
  globalThis.fixtureStore={read:async()=>({state:structuredClone(state),version}),write:async(v,next)=>{
    if(v!==version)return false;
    state=checkEvergreenState(structuredClone(next));version++;return true;
  }};
  const owner=makeWallet(),attacker=makeWallet();
  globalThis.oidcCalls=0;
  let poolReads=0;
  globalThis.fixtureChain={verifyMerchant:o=>proof&&o.stake===owner.address.slice(58),registered:()=>{poolReads++;return delegated;},publicMerchantPools:()=>new Map()};
  async function send(path,init={},origin=caller){
    const url=new URL(path,base);
    url.searchParams.append('__dyad_path',url.pathname);
    return gateway.fetch(new Request(url,{...init,headers:{origin,...init.headers}}));
  }
  const post=(action,body,origin)=>send(prefix+action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)},origin);
  globalThis.fetch=async(url,init)=>{
    assert.equal(init.credentials,'omit');
    const pre=await send(url,{method:'OPTIONS',headers:{'access-control-request-method':'POST','access-control-request-headers':'content-type'}});
    assert.equal(pre.status,204);
    assert.equal(pre.headers.get('cache-control'),'public, max-age=600');
    assert.equal(pre.headers.get('referrer-policy'),'no-referrer');
    assert.match(pre.headers.get('access-control-allow-methods'),/POST/);
    assert.match(pre.headers.get('access-control-allow-headers'),/content-type/i);
    const res=await send(url,init);
    assert.equal(res.headers.get('access-control-allow-origin'),'*');
    assert.equal(res.headers.get('cache-control'),'no-store, private');
    assert.equal(res.headers.get('referrer-policy'),'no-referrer');
    assert.equal((await res.clone().json()).apiVersion,'1');
    if(url.endsWith('/prove'))last=JSON.parse(init.body);
    return res;
  };
  const wallet={getNetworkId:async()=>0,getChangeAddress:async()=>owner.address,signData:async(a,m)=>owner.sign(m,a)};
  const run=(operation,params={})=>merchantOperation(wallet,{operation,...params},base);
  async function checkError(res,status,code){
    assert.equal(res.status,status);
    assert.equal(res.headers.get('access-control-allow-origin'),'*');
    assert.equal(res.headers.get('cache-control'),'no-store, private');
    assert.equal(res.headers.get('referrer-policy'),'no-referrer');
    const body=await res.json();
    assert.equal(body.apiVersion,'1');assert.equal(body.network,'preprod');assert.equal(body.code,code);
  }
  for(const action of ['challenge','prove']){
    await checkError(await send(prefix+action,{method:'POST',headers:{authorization:'Bearer fixture','content-type':'application/json'},
      body:JSON.stringify({operation:'profile',address:owner.address})}),403,'authorization');
  }
  assert.equal((await post('challenge',{operation:'profile',address:owner.address})).status,200);
  assert.equal(globalThis.oidcCalls,0);
  const name='Fixture Café';
  await assert.rejects(run('register',{name}),/merchant-proof/);
  proof=true;
  const reg=await run('register',{name});
  assert.equal(reg.public,false);
  const replay=await post('prove',last);
  await checkError(replay,409,'used');
  assert.equal((await post('prove',last,'https://other.example')).status,403);
  assert.deepEqual(await run('profile'),reg);
  const concurrent=await (await post('challenge',{operation:'profile',address:owner.address})).json();
  const oneProof={challenge:concurrent.challenge,signature:owner.sign(concurrent.message)};
  const attempts=await Promise.all([post('prove',oneProof),post('prove',oneProof)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const ref=p=>({merchantId:p.merchantId,revision:p.revision});
  const offers=['sPlus','sPro','sUltra'].map((id,i)=>({id,lovelace:String((i+1)*12000001),perks:id+' 會員'}));
  const detail='/api/protocol/v1/merchants/'+reg.merchantId;
  const edit={operation:'configure',address:owner.address,...ref(reg),offers};
  const foreign=await post('challenge',{...edit,address:attacker.address});
  assert.equal(foreign.status,200);
  const other=await foreign.json();
  await checkError(await post('prove',{challenge:other.challenge,signature:attacker.sign(other.message)}),403,'proof');
  await assert.rejects(run('publish',ref(reg)),/no-offers/);
  assert.equal(poolReads,0);
  for(const invalid of [{merchantId:'invalid'},{merchantId:[reg.merchantId]},{name:'Rename'},{offers:[{...offers[0],lovelace:12000001}]}])
    assert.equal((await post('challenge',{...edit,...invalid})).status,400);
  const expired=await (await post('challenge',edit)).json();
  const realNow=Date.now;
  try{
    Date.now=()=>expired.expires;
    assert.equal((await post('prove',{challenge:expired.challenge,signature:owner.sign(expired.message)})).status,403);
  }finally{Date.now=realNow;}
  const c=await (await post('challenge',edit)).json();
  const signed={challenge:c.challenge,signature:owner.sign(c.message)};
  assert.equal((await post('prove',{...signed,signature:attacker.sign(c.message)})).status,403);
  assert.equal((await post('prove',{...signed,offers:[]})).status,403);
  const [payload,mac]=signed.challenge.split('.');
  const forged=JSON.parse(Buffer.from(payload,'base64url'));
  forged.request.offers[0].lovelace='2000000';
  assert.equal((await post('prove',{...signed,challenge:Buffer.from(JSON.stringify(forged)).toString('base64url')+'.'+mac})).status,403);
  const changed=await (await post('challenge',{...edit,offers:offers.slice(1)})).json();
  assert.equal((await post('prove',{...signed,challenge:changed.challenge})).status,403);
  assert.equal((await post('prove',signed,'https://other.example')).status,403);
  assert.equal((await send('/api/v2/evergreen/prove',{method:'POST'})).status,403);
  const legacy=await send('/api/v2/evergreen/prove',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(signed)},base);
  assert.equal(legacy.status,403);
  assert.equal((await post('challenge',edit,'null')).status,403);
  const explicit=await gateway.fetch(new Request(base+'/api/dyad?__dyad_path='+prefix+'challenge',{
    method:'POST',headers:{origin:caller,'content-type':'application/json'},body:JSON.stringify(edit)}));
  assert.equal(explicit.status,200);
  assert.equal((await send(detail+'?ignored=1')).status,400);
  assert.equal((await send(detail+'?__dyad_path='+detail)).status,400);
  const draft=await run('configure',{...ref(reg),offers});
  await checkError(await post('prove',last),409,'used');
  assert.equal(draft.public,false);
  assert.equal((await send(detail)).status,404);
  const beforeStale=poolReads;
  const stale=await post('prove',signed);
  assert.equal(poolReads,beforeStale);
  assert.equal(stale.status,409);
  assert.equal((await stale.json()).code,'changed');
  delegated=false;
  await assert.rejects(run('publish',ref(draft)),/stake-registration/);
  delegated=true;
  const listed=await run('publish',ref(draft));
  assert.equal(listed.public,true);
  const read=async()=> (await (await send(detail)).json()).merchant;
  assert.deepEqual((await read()).offers.map(o=>o.minimumLovelace),offers.map(o=>o.lovelace));
  const view=await read();
  assert.equal(listed.metadataHash,createHash('sha256').update(JSON.stringify(['dyad-stp-v1','preprod',view.merchantId,view.name,
    view.activationFeeEnabled,view.offers.map(o=>[o.offerId,o.minimumLovelace,o.perks])])).digest('hex'));
  offers[0].lovelace='10000000';
  const updated=await run('configure',{...ref(listed),offers});
  assert.notEqual(updated.metadataHash,listed.metadataHash);
  assert.equal((await read()).offers[0].minimumLovelace,'10000000');
  const hidden=await run('unlist',ref(updated));
  assert.equal(hidden.merchantId,reg.merchantId);
  assert.equal(hidden.public,false);
  assert.equal((await send(detail)).status,404);
  assert.deepEqual(await run('profile'),hidden);
  // The official form publishes terms and the activation setting in one approval.
  const publish={operation:'publish',address:owner.address,...ref(hidden),offers,activationFee:true};
  for(const invalid of [{activationFee:'true'},{scope:'stake'},{payOffers:[]},{offers:[]}]){
    assert.equal((await post('challenge',{...publish,...invalid})).status,400);
  }
  const approval=await (await post('challenge',publish)).json();
  const proofBody={challenge:approval.challenge,signature:owner.sign(approval.message)};
  await checkError(await post('prove',{...proofBody,activationFee:false}),403,'proof');
  const republished=await run('publish',{...ref(hidden),offers,activationFee:true});
  assert.equal((await read()).activationFeeEnabled,true);
  const edited=await run('configure',{...ref(republished),offers,activationFee:false});
  assert.equal(edited.activationFee,false);
  // Existing Pay forms use the same wallet via V2. Preserve the signed revision between modes.
  const v2=async(action,data)=>send('/api/v2/evergreen/'+action,{method:'POST',
    headers:{'content-type':'application/json'},body:JSON.stringify(data)},base);
  const payOffers=[{id:'sPlus',lovelace:'3400000',perks:'Pay fixture',enabled:true}];
  const payChallenge=await (await v2('challenge',{operation:'publish',address:owner.address,name,payOffers})).json();
  const payResult=await (await v2('prove',{challenge:payChallenge.challenge,signature:owner.sign(payChallenge.message)})).json();
  const combined=await run('profile',{includePay:true});
  assert.equal(combined.revision,payResult.profile.revision);
  assert.deepEqual(combined.payOffers,payOffers);
  assert.equal((await run('profile')).payOffers,undefined);
  assert.equal((await post('challenge',{operation:'unlist',address:owner.address,...ref(combined),scope:'pay'})).status,400);
  const stakeOnly=await run('unlist',{...ref(combined),scope:'stake'});
  assert.equal(stakeOnly.public,true);
  assert.ok(stakeOnly.offers.every(o=>!o.enabled));
  assert.deepEqual(stakeOnly.offers.map(o=>o.lovelace),offers.map(o=>o.lovelace));
  assert.equal((await send(detail)).status,404);
  const retained=(await (await send('/api/v2/evergreen')).json()).listings[0];
  assert.equal(retained.payOffers[0].lovelace,payOffers[0].lovelace);
  assert.equal(retained.offers.length,0);
  assert.deepEqual((await run('profile',{includePay:true})).payOffers,payOffers);
  const plans=['9000000','2000000','9000000','5000000'].map((lovelace,i)=>({
    id:newStakeOfferId(),name:'Studio 方案 '+i,lovelace
  }));
  const capped=Array.from({length:24},()=>({id:newStakeOfferId(),name:'Studio',perks:'',lovelace:'9000000'}));
  const catalog=emptyEvergreen();
  catalog.shops=[{id:'a'.repeat(32),address:'00'+'b'.repeat(112),name:'Studio',public:true,offers:capped}];
  checkEvergreenState(catalog);
  capped.push({...capped[0],id:newStakeOfferId()});
  assert.throws(()=>checkEvergreenState(catalog));
  const single=await run('publish',{...ref(stakeOnly),offers:plans.slice(0,1)});
  assert.equal(single.offers[0].perks,'');
  assert.equal((await read()).offers.length,1);
  const many=await run('configure',{...ref(single),offers:plans});
  assert.deepEqual((await read()).offers.map(o=>o.offerId),plans.map(o=>o.id));
  await assert.rejects(run('configure',{...ref(many),offers:[{...plans[0],name:''}]}),/bad-request/);
  await assert.rejects(run('configure',{...ref(many),offers:[plans[0],plans[0]]}),/bad-request/);
  plans[0].name='改名';
  const renamed=await run('configure',{...ref(many),offers:plans});
  assert.notEqual(renamed.metadataHash,many.metadataHash);
  plans[1].enabled=false;
  await run('configure',{...ref(renamed),offers:plans});
  const active=(await read()).offers;
  assert.equal(active.length,3);
  assert.equal(active[0].offerId,plans[0].id);
  assert.equal(active[0].name,'改名');
  assert.deepEqual((await run('profile',{includePay:true})).payOffers,payOffers);
  if(production){
    process.env.DYAD_AUTOPAY_RELEASE_MODE='freeze';
    delete process.env.DYAD_AUTOPAY_ENABLED;delete process.env.DYAD_AUTOPAY_CATALOG_NAMESPACE;
    await checkError(await post('challenge',edit),503,'maintenance');
    assert.equal((await post('prove',signed)).status,503);
  }
  console.log(process.env.VERCEL_ENV,'merchant gateway lifecycle passed');
}
