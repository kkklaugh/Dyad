// Read-only test plan. No keys, signatures, submission or production imports.
import {verify} from 'node:crypto'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {merchantRegistry,metadataHash,registryPolicy} from '../../off-chain/scripts/merchant-registry.mjs'
const require=createRequire(new URL('../../off-chain/package.json', import.meta.url))
require('tsx/cjs')
const {parseProtocol,parseTip}=require('../website/recovery/worker-beta/unsigned-preprod.ts')
const {TxBuilder,cst,applyParamsToScript,resolveScriptHash,mConStr0:C,spend,output,guard,
  mint,validity,collateral,collateralReturn,referenceInput,certificate,minCoin}=require('@meshsdk/core')
const {Cardano}=require('@cardano-sdk/core')
const blueprint=path=>JSON.parse(readFileSync(new URL(path,import.meta.url)))
const registry=merchantRegistry(blueprint('../../blueprint/plutus.json'))
assert.equal(registry.policyId,registryPolicy)
const bp=blueprint('./plutus.json')
const script=(role,args=[])=>({version:'V3',code:applyParamsToScript(
  bp.validators.find(v=>v.title==='terminal.'+role).compiledCode,args)})
const hash=s=>resolveScriptHash(s.code,s.version)
const life=script('lifecycle.mint'),policy=hash(life)
assert.equal(policy,'18fe48d060e7b12bfc0dd7958ff944afd3dc4b00f9ce7e50ca69ea9f')
const addr=h=>cst.Address.fromBytes(h).toBech32()
const alfa='pool13la5erny3srx9u4fz9tujtl2490350f89r4w4qjhk0vdjmuv78v'
const args=process.argv.slice(2)
const option=name=>args.find(a=>a.startsWith('--'+name+'='))?.split('=')[1]
const demo=args.includes('--illustrative')
const roles=['admin','stake','vault'].map(role=>demo
  ?metadataHash(Buffer.from('not-a-key:'+role)).slice(0,56):option(role))
assert(roles.every(k=>/^[0-9a-f]{56}$/.test(k)),'provide three independent public test key hashes or --illustrative')
const [admin,stake,vault]=roles
assert.equal(bp.validators.find(v=>v.title==='terminal.routing.publish').hash,
  'e9a53d881e26b1b229cd98ad25f62e5413ecf885cb1ad61182507b62')
// Public detached proofs only. No private keys, signing or signing requests.
const domain=['Dyad Preprod only',policy,alfa,...roles].join('|')
if(!demo){
  const {blake2b}=require('@noble/hashes/blake2b')
  const proofs=JSON.parse(readFileSync(option('proofs'),'utf8'))
  for(const [i,role] of ['admin','stake','vault'].entries()){
    const {publicKey,signature}=proofs[role]
    assert(/^[0-9a-f]{64}$/.test(publicKey)&&/^[0-9a-f]{128}$/.test(signature))
    assert.equal(Buffer.from(blake2b(Buffer.from(publicKey,'hex'),{dkLen:28})).toString('hex'),roles[i])
    const key={format:'der',type:'spki',key:Buffer.from('302a300506032b6570032100'+publicKey,'hex')}
    assert(verify(null,Buffer.from(domain+'|'+role),key,Buffer.from(signature,'hex')),'invalid '+role+' proof')
  }
}
const confirmed=option('confirmed')?.split(',')??[]
assert(confirmed.length<=3&&confirmed.every(h=>/^[0-9a-f]{64}$/.test(h))&&(!demo||!confirmed.length))
const refs=[
 'b37c09d89521ab4740e6fd4274df6ac8d8948bf67baa18ce47d42bcb9b3070a4#1',
 '00e83e61fd973d9ff0072b35bfb80d870933972f1f86a5d1f62346208959d962#1',
 'e93bbf503a414508504506e8a3be08893e8cc8a125fd46d8d92bf610434771c0#1',
 '5931734875b9601a68a796b429290f370c5ab77e7b85f0f8407b45ab21f1e64d#0'
]
async function read(path,data){
  const res=await fetch('https://preprod.koios.rest/api/v1/'+path,{
    signal:AbortSignal.timeout(12000),cache:'no-store',redirect:'error',
    ...(data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})})
  assert(res.ok,path+' '+res.status)
  const rows=await res.json()
  assert(Array.isArray(rows),'missing provider evidence')
  return rows
}
async function account(address,projected=false){
  const rows=await read('account_info',{_stake_addresses:[address]})
  if(projected&&rows.length===0)return {status:'unknown'}
  assert(rows.length===1&&rows[0].stake_address===address,'unknown account')
  return rows[0]
}
const now=()=>Math.floor(Date.now()/1000)-1655683200
async function quote(){
  const tips=await read('tip')
  const {slot,epoch}=parseTip(tips)
  assert(tips[0].block_time===slot+1655683200&&slot<=now()+5&&now()-slot<180,'stale tip')
  const expires=now()+240
  const [rows,utxos]=await Promise.all([read('epoch_params?_epoch_no='+epoch),
    read('utxo_info',{_utxo_refs:refs,_extended:true})])
  const params=parseProtocol(rows,epoch)
  assert.equal(String(rows[0].key_deposit),'2000000')
  const costModels=[1,2,3].map(n=>rows[0].cost_models['PlutusV'+n])
  assert(costModels.every(m=>Array.isArray(m)&&m.length>=100&&m.every(Number.isSafeInteger)))
  const builder=new TxBuilder({network:'preprod',params,costModels})
  const [a,b,funder,user]=refs.map((ref,index)=>{
    const u=utxos.find(x=>x.tx_hash+'#'+x.tx_index===ref)
    assert(u&&u.is_spent===(confirmed.length>(index===3?1:0))&&u.asset_list?.length===0&&u.datum_hash===null&&
      u.inline_datum===null&&u.reference_script===null,'missing ordinary input')
    const raw=cst.Address.fromBech32(u.address).toBytes()
    assert(/^00[0-9a-f]{112}$/.test(raw)&&u.stake_address===addr('e0'+raw.slice(58)))
    return {txHash:u.tx_hash,outputIndex:u.tx_index,address:u.address,value:{lovelace:BigInt(u.value)},
      key:raw.slice(2,58),stake:raw.slice(58),reward:u.stake_address}
  })
  assert(a.address===funder.address&&b.address===funder.address)
  assert(new Set([...roles,funder.key,funder.stake,user.key,user.stake]).size===7,'role collision')
  const shop={address:addr('00'+admin+stake),key:admin,stake,reward:addr('e0'+stake)}
  const owner=await account(shop.reward,true)
  if(confirmed.length)assert(owner.status==='registered'&&owner.delegated_pool===alfa,'wait for ALFA delegation')
  else assert(['unknown','not registered'].includes(owner.status),'never redelegate')
  const [p]=await read('pool_info',{_pool_bech32_ids:[alfa]})
  const pool=Cardano.PoolId.toKeyHash(alfa)
  assert(p?.pool_id_hex===pool&&p.pool_status==='registered'&&p.retiring_epoch===null&&p.margin===0,'pool unavailable')
  const history=await read('pool_history?_pool_bech32='+alfa+'&order=epoch_no.desc&limit=1')
  assert(history.length===1&&history[0].epoch_no>=epoch-4&&history[0].block_cnt>0&&BigInt(history[0].member_rewards)>0n,'no recent rewards')
  const prior=confirmed.length?await read('tx_cbor',{_tx_hashes:confirmed}):[]
  const plan=[]
  const coin=(address,lovelace)=>output({address,value:{lovelace}})
  const pub=utxo=>spend.pubKey({utxo})
  const ref=utxo=>referenceInput({utxo})
  const sign=keyHash=>guard.pubKey({keyHash})
  const redeemer={data:C([])}
  async function build(action,address,actions,inputs,reserve,expected=[]){
    const id=confirmed[plan.length]
    const previous=prior.find(row=>row.tx_hash===id)
    if(id)assert(previous?.block_height>0,'missing prior transaction')
    const ttl=id?Number(cst.Transaction.fromCbor(previous.cbor).body().ttl()):expires
    const parts=[...actions,validity({invalidHereafter:ttl}),
      ...reserve?[collateral({utxo:reserve}),collateralReturn({address})]:[]]
    // Same fee-floor rebalance as registry-tx.mjs, no fallback inputs.
    let built,fee=BigInt(params.minFeeB)
    for(let i=0;i<5;i++){
      try{built=await builder.build(parts,{payer:{changeAddress:address,utxos:[]},topUpCollateral:false,fee});break}
      catch(e){if(e.code!=='FEE_TOO_LOW'||i===4)throw e
        fee=e.details.minFee}
    }
    const tx=cst.Transaction.fromCbor(built.tx),body=tx.body()
    assert.equal(tx.getId(),built.txHash)
    assert.equal(Number(body.ttl()),ttl)
    if(id){
      const accepted=cst.Transaction.fromCbor(previous.cbor)
      assert(accepted.isValid()&&accepted.getId()===id&&built.txHash===id,'confirmed body differs, stop')
    }
    if(action==='pair')assert(body.toCore().requiredExtraSignatures.includes(vault))
    assert(body.fee()>0n&&body.fee()<=800000n&&!tx.witnessSet().vkeys())
    const outs=body.outputs().map((o,outputIndex)=>{
      const floor=BigInt(160+o.toCbor().length/2)*BigInt(params.coinsPerUtxoSize)
      assert(o.amount().coin()>=floor)
      return {txHash:built.txHash,outputIndex,address:o.address().toBech32(),floor,
        value:{lovelace:o.amount().coin(),...Object.fromEntries(o.amount().multiasset()??[])},
        datum:o.datum()?{type:'inline',data:{type:'CBOR',content:o.datum().asInlineData().toCbor()}}:undefined}
    })
    const key=u=>u.txHash+'#'+u.outputIndex
    const ids=set=>set?.values().map(x=>x.transactionId()+'#'+x.index()).sort()??[]
    assert.deepEqual(ids(body.inputs()),inputs.map(key).sort())
    assert.deepEqual(ids(body.collateral()),reserve?[key(reserve)]:[])
    assert.deepEqual(built.redeemers.map(r=>r.tag).sort(),expected)
    assert(built.redeemers.every(r=>r.exUnits.mem>0n&&r.exUnits.steps>0n))
    if(reserve){
      assert(!inputs.some(u=>key(u)===key(reserve))&&reserve.address===address)
      assert(body.totalCollateral()<=1500000n&&body.collateralReturn().address().toBech32()===address)
      assert.equal(body.collateralReturn().amount().coin()+body.totalCollateral(),reserve.value.lovelace)
    }
    if(action==='join')assert.deepEqual(ids(body.referenceInputs()),[key(entry),key(open)].sort())
    assert.equal(outs.at(-1).address,address)
    const sum=us=>us.reduce((v,u)=>v+u.value.lovelace,0n)
    assert.equal(sum(inputs),sum(outs)+body.fee()+(['prepare-shop','join'].includes(action)?2000000n:0n))
    const observed=action.startsWith('prepare-')||plan.length===confirmed.length
    if(observed&&!id&&reserve){
      const needed=[...inputs,reserve,...action==='join'?[entry,open]:[]]
      const live=await read('utxo_info',{_utxo_refs:needed.map(key),_extended:true})
      for(const u of needed)assert(live.some(x=>x.tx_hash+'#'+x.tx_index===key(u)&&x.is_spent===false&&
        x.address===u.address&&BigInt(x.value)===u.value.lovelace),'stale dependency')
    }
    plan.push({action,source:id?'confirmed':observed?'observed':'projected',
      inputs:inputs.map(key),collateral:reserve?key(reserve):null,txHash:built.txHash,fee:body.fee(),
      collateralRisk:body.totalCollateral()??0n,outputs:outs.map(o=>[o.value.lovelace,o.floor]),unsignedCbor:id?undefined:built.tx})
    return outs
  }
  const [seed,shopReserve]=await build('prepare-shop',shop.address,[pub(a),pub(b),pub(funder),
    sign(admin),sign(stake),certificate.stakeVoteRegistrationAndDelegation({stake:shop.reward,pool,
      drep:'alwaysAbstain',deposit:2000000n}),coin(shop.address,6500000n)],[a,b,funder])
  const [funds,userReserve]=await build('prepare-user',user.address,[pub(user),coin(user.address,9800000n)],[user])
  const name=seed.txHash,offer='ab'.repeat(16),minimum=3000000n,principal=4000000n
  const terms=C([name,offer,1,pool,minimum,shop.key,shop.key,300,vault])
  const state=(closed,lovelace=lifeLock)=>output({address:builder.scriptAddress(life),value:{lovelace,[policy+name]:1n},
    datum:{type:'inline',data:C([terms,closed?require('@meshsdk/core').mConStr1([]):C([])])}})
  const lifeLock=minCoin(state(false,1n),params)
  const manifest=JSON.stringify({name:'Preprod dry run',offers:[{offerId:offer,name:'Test'}]})
  const register=deposit=>registry.register(seed,{admin:shop.key,payment:shop.key,stake:shop.stake,pool,rulesVersion:1,
    offers:[{offerId:offer,minimumLovelace:String(minimum),enabled:true}],
    metadataHash:metadataHash(Buffer.from(manifest)),active:true,revision:0},deposit)
  const pair=register(minCoin(register(1n).actions.at(-1),params))
  const [entry,open,change]=await build('pair',shop.address,[...pair.actions,sign(vault),
    mint.plutus({script:life,redeemer,assets:{[name]:1n}}),state(false)],[seed],shopReserve,['MINT','MINT'])
  assert.equal(entry.value.lovelace,entry.floor)
  assert.equal(open.value.lovelace,open.floor)
  assert.equal(entry.value[pair.unit],1n)
  assert.equal(open.value[policy+name],1n)
  const seedRef=C([funds.txHash,0])
  const route=script('routing.publish',[C([terms,user.key,C([user.stake]),seedRef])])
  const h=hash(route),unit=h+h
  const rewards=await account(addr('f0'+h),true)
  assert(['unknown','not registered'].includes(rewards.status),'already registered, never adopt')
  const receipt=lovelace=>output({address:builder.scriptAddress(route),value:{lovelace,[unit]:1n},
    datum:{type:'inline',data:C([1,1,seedRef,h,user.key,user.key,C([user.stake]),2000000n])}})
  const locked=minCoin(receipt(1n),params)
  const hybrid=addr('20'+user.key+h)
  const [position,proof]=await build('join',user.address,[pub(funds),ref(entry),ref(open),sign(user.key),
    certificate.stakeVoteRegistrationAndDelegation({stake:'f0'+h,pool,drep:'alwaysAbstain',
      deposit:2000000n,witness:{plutus:route,redeemer}}),coin(hybrid,principal),
    mint.plutus({script:route,redeemer,assets:{[h]:1n}}),receipt(locked)],[funds],userReserve,['CERT','MINT'])
  assert.equal(position.address,hybrid)
  assert.equal(position.value.lovelace,principal)
  assert.equal(proof.value[unit],1n)
  assert.equal(proof.floor,locked)
  const [closed]=await build('close',shop.address,[pub(change),spend.plutus({utxo:open,script:life,redeemer}),
    sign(shop.key),state(true)],[change,open],shopReserve,['SPEND'])
  assert.deepEqual(closed.value,open.value)
  const [refund]=await build('exit',user.address,[pub(position)],[position])
  assert.equal(refund.value.lovelace,principal-plan.at(-1).fee)
  assert(expires-now()>90,'stale preview')
  const unavailable=entry.floor+lifeLock+locked+4000000n
  return {unavailable,exceedsOriginalCap:unavailable>8000000n,network:'preprod',slot,epoch,expires,pool,margin:p.margin,merchantAccount:owner.status,
    poolHistory:history[0].epoch_no,illustrative:demo,vault:addr('60'+vault),control:demo?'unverified-fixture':'detached-proofs',vaultWitness:confirmed.length===3?'confirmed':'required',
    merchantDeposit:'2000000',initialFees:plan.slice(0,4).reduce((n,t)=>n+t.fee,0n),
    stakeDeposit:'2000000',receipt:locked,registry:entry.floor,lifecycle:lifeLock,principal,
    exitNet:refund.value.lovelace,networkFees:plan.reduce((n,t)=>n+t.fee,0n),
    scriptAccount:rewards.status,withdrawal:'blocked-no-confirmed-account',signable:false,manifest,plan}
}
const result=await quote()
if(!process.argv.includes('--cbor'))for(const tx of result.plan)delete tx.unsignedCbor
console.log(JSON.stringify(result,(_,v)=>typeof v==='bigint'?String(v):v,2))
