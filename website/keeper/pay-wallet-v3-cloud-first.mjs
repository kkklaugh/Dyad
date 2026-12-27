// SOURCE ONLY: existing dedicated keeper project; finite Preprod charge only.
// No shared legacy V2 key, journal, health record, or submit/retry path.
import {createCipheriv,createDecipheriv,createHash,createPrivateKey,createPublicKey,randomBytes,randomUUID,sign} from 'node:crypto';
import {createRequire} from 'node:module';
import {V3,publicFiniteScope,configV3,newJournalV3,guardChargeFor,scopedRequestFor,createReadOnlyV3For,runV3Cycle} from './pay-wallet-v3-keeper.mjs';
import {createOneShotSubmit,verifyV3PaymentWitness} from './pay-wallet-v3-acceptance.mjs';
const require=createRequire(new URL('../../off-chain/package.json',import.meta.url));
const {blake2b}=require('@noble/hashes/blake2b');
const h=(n,v)=>typeof v==='string'&&v.length===n&&/^[a-f0-9]+$/.test(v),uid=v=>typeof v==='string'&&/^[0-9a-f-]{36}$/.test(v);
const ok=(cond,code)=>{if(!cond)throw Error('v3-cloud-'+code);};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const storePath=/^dyad-private-keeper\/v3-first-v1\/preprod\/[0-9a-f]{32}\/journal-v1[.]json$/;
const casLua="local old=redis.call('GET',KEYS[1]); if old then local x=cjson.decode(old); if x.version~=ARGV[1] then return 0 end elseif ARGV[1]~='' then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1";
const leaseMs=180000;
const legacyPayment='e67612e3ad4afeaa7bac864cdf169e37fd0ccc7e43a76d84cf44725b';
function seal(key,aad,record){
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);c.setAAD(Buffer.from(aad));
 const raw=Buffer.from(JSON.stringify(record));ok(raw.length<=800000,'size');
 return {iv:iv.toString('hex'),tag:null,data:Buffer.concat([c.update(raw),c.final()]).toString('base64'),getTag:()=>c.getAuthTag().toString('hex')};
}
function envelope(key,aad,record,version){const s=seal(key,aad,record);return JSON.stringify({version,iv:s.iv,tag:s.getTag(),data:s.data});}
function open(key,aad,o){ok(h(24,o.iv)&&h(32,o.tag)&&typeof o.data==='string'&&o.data.length<=1100000,'envelope');const d=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),Buffer.from(o.iv,'hex'));d.setAAD(Buffer.from(aad));d.setAuthTag(Buffer.from(o.tag,'hex'));return JSON.parse(Buffer.concat([d.update(Buffer.from(o.data,'base64')),d.final()]).toString());}
export function firstCloudStore({url,token,keyHex,path,namespace,archive,fetcher=fetch,now=Date.now,scope=V3}){
 const u=new URL(url);ok(u.protocol==='https:'&&u.hostname.endsWith('.upstash.io')&&u.pathname==='/'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&typeof token==='string'&&token.length>=32&&h(64,keyHex)&&storePath.test(path)&&path.split('/')[3]===namespace&&typeof archive==='function','store-config');
 const command=async args=>{const r=await fetcher(u.origin,{method:'POST',headers:{Authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(args),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)});ok(r.ok,'redis');const a=await r.json();ok(!a.error&&Object.hasOwn(a,'result'),'redis');return a.result;};
 const raw=async()=>{const v=await command(['GET',path]);if(v===null)return null;ok(typeof v==='string'&&v.length<=1200000,'envelope');const x=JSON.parse(v);ok(uid(x.version),'envelope');const state=open(keyHex,path+'\n'+x.version,x);ok(state?.namespace===namespace&&Number.isSafeInteger(state.fence)&&state.fence>=0&&Number.isSafeInteger(state.until)&&(state.owner===null||uid(state.owner))&&state.journal?.namespace===namespace,'journal');return {version:x.version,state};};
 const write=async(v,s)=>{const next=randomUUID(),cipher=envelope(keyHex,path+'\n'+next,s,next);const r=await command(['EVAL',casLua,1,path,v??'',cipher]);ok(r===0||r===1,'redis');return r===1?next:null;};
 const exact=async(lease)=>{const r=await raw();ok(r&&r.state.owner===lease.owner&&r.state.fence===lease.fence&&r.state.until===lease.until&&r.state.until>now()+30000,'lease');return r;};
 return {
  async initialize(){const initial={namespace,fence:0,owner:null,until:0,journal:newJournalV3(namespace,scope)};return await write(null,initial)?'initialized':'already-initialized';},
  async acquire(){const r=await raw();ok(r,'journal-missing');if(r.state.owner!==null&&r.state.until>now())return null;const owner=randomUUID(),fence=r.state.fence+1,until=now()+leaseMs;ok(Number.isSafeInteger(fence),'fence');return await write(r.version,{...r.state,owner,fence,until})?{owner,fence,until}:null;},
  async read(lease){const r=await exact(lease);return {version:r.version,journal:r.state.journal};},
  async cas(lease,version,journal){const r=await exact(lease);ok(r.version===version,'fence');const next=await write(version,{...r.state,journal});ok(next,'fence');return {version:next,journal};},
  async archive(lease,version,journal){const r=await exact(lease);ok(r.version===version&&eq(r.state.journal,journal),'archive-fence');if(await archive({version,journal,path,fence:lease.fence})!==true)return false;const after=await exact(lease);return after.version===version&&eq(after.state.journal,journal);},
  async release(lease){const r=await raw();if(!r||r.state.owner!==lease.owner||r.state.fence!==lease.fence||r.state.until<=now())return false;return !!await write(r.version,{...r.state,owner:null,until:0});}
 };
}
export function firstCloudArchive({provider,storeId,oidcToken,keyHex,path}){
 ok(provider&&typeof provider.put==='function'&&typeof provider.get==='function'&&storeId==='store_cOpAHR4i7tPqtGhC'&&typeof oidcToken==='string'&&oidcToken.length>0&&h(64,keyHex)&&storePath.test(path),'archive-config');
 return async({version,journal,path:scope,fence})=>{
  ok(scope===path&&uid(version)&&Number.isSafeInteger(fence)&&fence>0&&journal?.namespace===path.split('/')[3]&&journal.pending?.phase==='signed'&&h(64,journal.pending.hash)&&h(64,journal.pending.firstChargePermitId),'archive-scope');
  const name=path.replace(/journal-v1[.]json$/,'archive/v1/'+fence+'-'+journal.pending.hash+'.json'),record={version,journal,path,fence},bytes=envelope(keyHex,name,record,version),connection={access:'private',storeId,oidcToken},signal=()=>AbortSignal.timeout(6000);
  await provider.put(name,bytes,{...connection,allowOverwrite:false,addRandomSuffix:false,contentType:'application/json',abortSignal:signal()});
  const r=await provider.get(name,{...connection,useCache:false,headers:{'Accept-Encoding':'identity'},abortSignal:signal()});ok(r?.statusCode===200&&r.stream,'archive-readback');
  const u=new URL(r.blob?.url??'');ok(u.protocol==='https:'&&u.hostname.endsWith('.private.blob.vercel-storage.com')&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&u.pathname==='/'+name&&r.blob.pathname===name,'archive-location');
  const reader=r.stream.getReader(),chunks=[];let n=0;try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;ok(n<=1200000,'archive-size');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
  const recovered=Buffer.concat(chunks).toString();ok(createHash('sha256').update(recovered).digest('hex')===createHash('sha256').update(bytes).digest('hex')&&eq(open(keyHex,name,JSON.parse(recovered)),record),'archive-readback');return true;
 };
}
export function firstCloudSigner({pem,config,now=Date.now,scope=V3}){
 ok(typeof pem==='string'&&pem.length<=1024&&config.firstCharge&&scope.keeperPayment!==legacyPayment,'signer-config');
 const key=createPrivateKey(pem.replaceAll('\\n','\n'));ok(key.asymmetricKeyType==='ed25519','signer-type');
 const der=createPublicKey(key).export({format:'der',type:'spki'});ok(der.length===44&&der.subarray(0,12).toString('hex')==='302a300506032b6570032100','signer-type');
 const pub=der.subarray(12);ok(Buffer.from(blake2b(pub,{dkLen:28})).toString('hex')===scope.keeperPayment,'signer-pin');
 let attempted=false;
 return async(hash,ctx)=>{
  const p=ctx?.pending,q=ctx?.quote;
  ok(!attempted&&config.armed===true&&now()+10000<config.until&&h(64,hash)&&p?.phase==='reserved'&&p.hash===hash&&p.firstChargePermitId===config.firstCharge.permitId&&p.walletId===config.walletId&&p.openTxHash===config.openTxHash&&p.shop===config.shop&&p.nonce===config.nonce&&p.fromTx===config.firstCharge.mandateTx&&ctx.collateral?.ref===config.collateralRef&&q?.txHash===hash&&q.firstChargePermitId===config.firstCharge.permitId&&q.release===config.firstCharge.release,'signer-scope');
  guardChargeFor(scope,ctx);attempted=true;
  const witness='a10081825820'+pub.toString('hex')+'5840'+sign(null,Buffer.from(hash,'hex'),key).toString('hex');ok(verifyV3PaymentWitness(witness,hash,scope),'signature');return witness;
 };
}
export async function cloudFirstCycle({env=process.env,provider,oidcToken,fetcher=fetch,now=Date.now}){
 // Default disabled, separate flag; never use legacy key or worker config.
 if(env.DYAD_V3_KEEPER_CLOUD_MODE!=='first-public-preprod')return {state:'disabled'};
 const scope=publicFiniteScope();
 ok(env.VERCEL_ENV==='production'&&env.DYAD_V3_KEEPER_FIRST_CHARGE==='1'&&scope.keeperPayment!==legacyPayment ,'runtime-scope');
 const config=configV3(env,now(),scope),ns=env.DYAD_V3_KEEPER_CLOUD_JOURNAL_NAMESPACE,path='dyad-private-keeper/v3-first-v1/preprod/'+ns+'/journal-v1.json';
 const journalKey=env.DYAD_V3_KEEPER_CLOUD_JOURNAL_AES_KEY,backupKey=env.DYAD_V3_KEEPER_CLOUD_ARCHIVE_AES_KEY;
 ok(h(32,ns)&&ns!==config.namespace&&ns!==env.DYAD_KEEPER_JOURNAL_NAMESPACE&&ns!==env.DYAD_KEEPER_CATALOG_NAMESPACE&&h(64,journalKey)&&h(64,backupKey)&&journalKey!==backupKey&&![env.DYAD_KEEPER_JOURNAL_AES_KEY,env.DYAD_KEEPER_RECOVERY_AES_KEY,env.DYAD_KEEPER_TOKEN,config.token].includes(journalKey)&&![env.DYAD_KEEPER_JOURNAL_AES_KEY,env.DYAD_KEEPER_RECOVERY_AES_KEY,env.DYAD_KEEPER_TOKEN,config.token].includes(backupKey),'runtime-namespaces');
 // Local journal namespace is distinct from catalog; runner validates namespace
 // against catalog, so retain the exact catalog namespace inside its journal.
 const archive=firstCloudArchive({provider,storeId:env.DYAD_V3_KEEPER_CLOUD_ARCHIVE_STORE_ID,oidcToken,keyHex:backupKey,path});
 const store=firstCloudStore({url:env.DYAD_KEEPER_REDIS_REST_URL||env.KV_REST_API_URL,token:env.DYAD_KEEPER_REDIS_REST_TOKEN||env.KV_REST_API_TOKEN,keyHex:journalKey,path,namespace:ns,archive,fetcher,now,scope});
 // Adapter maps only journal namespace, not any wallet/payment/permit field.
 const map=j=>({...j,namespace:ns}),unmap=j=>({...j,namespace:config.namespace});
 const runnerStore={...store,read:async l=>{const r=await store.read(l);return {...r,journal:unmap(r.journal)};},cas:async(l,v,j)=>{const r=await store.cas(l,v,map(j));return {...r,journal:unmap(r.journal)};},archive:(l,v,j)=>store.archive(l,v,map(j))};
 if(env.DYAD_V3_KEEPER_CLOUD_INITIALIZE==='1'){ok(!config.armed,'bootstrap-armed');return {state:await store.initialize()};}
 const request=scopedRequestFor(scope,{config,fetcher});
 let provenAt=0;
 // Operator confirms Vercel main deployment before signed permit. This is a
 // read-only exact protected TLS response; all later routes re-pin SHA too.
 const verifyDeployment=async(expected,origin)=>{
  if(expected!==config.deployment||origin!==scope.origin)return false;
  if(provenAt&&now()-provenAt<=10000)return true;
  const p=await request('keeper-vaults',{after:null,firstChargePermitId:config.firstCharge.permitId});
  const yes=p?.scheme===scope.scheme&&p.policy===scope.policy&&p.periodMs===scope.periodMs&&p.namespace===config.namespace&&p.firstChargePermitId===config.firstCharge.permitId&&p.release===config.firstCharge.release&&p.next===null&&p.wallets?.length===1&&p.wallets[0].walletId===config.walletId&&p.wallets[0].openTxHash===config.openTxHash;
  if(yes)provenAt=now();return yes;
 };
 ok(config.firstCharge&&typeof oidcToken==='string'&&await verifyDeployment(config.deployment,scope.origin)===true,'deployment');
 const signWitness=config.armed?firstCloudSigner({pem:env.DYAD_V3_KEEPER_CLOUD_PRIVATE_KEY_PEM,config,now,scope}):undefined;
 return runV3Cycle({config,store:runnerStore,ledger:createReadOnlyV3For(scope,{fetcher,now}),request,verifyDeployment,signWitness,submit:createOneShotSubmit({config,verifyDeployment,fetcher,now,scope}),now});
}
