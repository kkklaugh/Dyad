// Local Scalus ledger with throwaway in-memory signing keys. No provider or wallet.
import {generateKeyPairSync, sign as edSign} from 'node:crypto'
import assert from 'node:assert/strict'
import {readFileSync, existsSync} from 'node:fs'
import {createRequire} from 'node:module'
import {merchantRegistry} from '../../off-chain/scripts/merchant-registry.mjs'
const require=createRequire(new URL('../../off-chain/package.json',import.meta.url))
const {TxBuilder,cst,applyParamsToScript,resolveScriptHash,mConStr0:C,mConStr1:T,
  spend,output,guard,mint,validity,collateral,collateralReturn,referenceInput,
  certificate,withdrawal}=require('@meshsdk/core')
function blueprint(path){
  const url=new URL(path,import.meta.url)
  if(!existsSync(url)){console.error('Build first: '+path);process.exit(1)}
  return JSON.parse(readFileSync(url))
}
const registry=merchantRegistry(blueprint('../../blueprint/plutus.json'))
assert.equal(registry.policyId,'9cdbcb9d2582090880706cf7ecea061b9687c53c237a0f32e51a9993')
const bp=blueprint('./plutus.json')
const script=(role,args=[])=>({version:'V3',code:applyParamsToScript(
  bp.validators.find(v=>v.title==='terminal.'+role).compiledCode,args)})
const hash=s=>resolveScriptHash(s.code,s.version)
const life=script('lifecycle.mint'),policy=hash(life)
assert.equal(policy,'18fe48d060e7b12bfc0dd7958ff944afd3dc4b00f9ce7e50ca69ea9f')
const mesh=require('@meshsdk/core')
const {Emulator,CardanoInfo,Utxo,Value}=require("scalus")
const info=CardanoInfo.preprod()
const byteCost=info.protocolParams.utxoCostPerByte
const params={...mesh.DEFAULT_PROTOCOL_PARAMETERS,coinsPerUtxoSize:Number(byteCost)}
const builder=new TxBuilder({network:'preprod',params,
  costModels:[1,2,3].map(i=>mesh['DEFAULT_V'+i+'_COST_MODEL_LIST'])})
const addr=hex=>cst.Address.fromBytes(hex).toBech32()
const key=n=>n.repeat(28)
const {blake2b}=require('@noble/hashes/blake2b')
const bytes=hex=>Buffer.from(hex,'hex')
const keys=new Map()
function ephemeral(){
  const {privateKey,publicKey}=generateKeyPairSync('ed25519')
  const pub=publicKey.export({type:'spki',format:'der'}).subarray(-32)
  const id=Buffer.from(blake2b(pub,{dkLen:28})).toString('hex')
  keys.set(id,tx=>new cst.VkeyWitness(pub.toString('hex'),edSign(null,bytes(tx),privateKey).toString('hex')))
  return id
}
const admin=ephemeral(),merchant=key('ee'),pool=key('cc'),stake=ephemeral()
const member=ephemeral(),base=key('77'),treasury=ephemeral()
const sponsor=ephemeral(),third=addr('60'+sponsor)
const shop=addr('00'+admin+stake),wallet=addr('00'+member+base)
const name='aa'.repeat(32),offer='bb'.repeat(16),minimum=10000000n
const terms=C([name,offer,1,pool,minimum,admin,merchant,300,treasury])
const redeemer={data:C([])}
const state=closed=>output({address:builder.scriptAddress(life),
  value:{lovelace:5000000n,[policy+name]:1n},
  datum:{type:'inline',data:C([terms,closed?T([]):C([])])}})
const coin=(address,lovelace)=>output({address,value:{lovelace}})
const fund=(id,address)=>({txHash:id.repeat(32),outputIndex:0,address,value:{lovelace:30000000n}})
const sign=keyHash=>guard.pubKey({keyHash})
const ref=utxo=>referenceInput({utxo})
async function build(label,actions,payer){
  const changeAddress=payer.address
  const tx=await builder.build([...actions,validity({invalidHereafter:100001000}),
    collateral({utxo:fund(changeAddress===wallet?'98':changeAddress===third?'97':'99',changeAddress)}),collateralReturn({address:changeAddress})],
    {payer:{changeAddress,utxos:payer.txHash?[payer]:[]},topUpCollateral:false})
  const body=cst.Transaction.fromCbor(tx.tx).body()
  const outputs=body.outputs().map((o,outputIndex)=>{
    const min=BigInt(160+o.toCbor().length/2)*byteCost
    assert(o.amount().coin()>=min)
    return {txHash:tx.txHash,outputIndex,address:o.address().toBech32(),
      value:{lovelace:o.amount().coin(),...Object.fromEntries(o.amount().multiasset()??[])},
      datum:o.datum()?{type:'inline',data:{type:'CBOR',content:o.datum().asInlineData().toCbor()}}:undefined}
  })
  console.log(label,body.fee(),tx.redeemers.map(r=>r.tag))
  const required=label==='tiny-open'?[admin,sponsor]:label==='pair'?[admin,stake,treasury]:[changeAddress===wallet?member:changeAddress===third?sponsor:admin]
  const signed=bytes(cst.addVKeyWitnessesToTransaction(tx.tx,required.map(k=>keys.get(k)(tx.txHash))))
  return {body,outputs,signed,unsigned:bytes(tx.tx),id:tx.txHash}
}
const plan=registry.register(fund('aa',shop),{admin,payment:merchant,stake,pool,rulesVersion:1,
  offers:[{offerId:offer,minimumLovelace:String(minimum),enabled:true}],
  metadataHash:name,active:true,revision:0},5000000n)
const paired=await build('pair',[...plan.actions,sign(treasury),mint.plutus({script:life,redeemer,assets:{[name]:1n}}),state(false)],fund('ab',shop))
const [entry,open]=paired.outputs
assert.equal(entry.value[registry.policyId+name],1n)
assert.equal(open.value[policy+name],1n)
const seed=fund('44',wallet)
const route=script('routing.publish',[C([terms,member,C([base]),C([seed.txHash,0])])])
const principal=addr('20'+member+hash(route))
const receiptUnit=hash(route)+hash(route)
const receiptData=C([1,1,C([seed.txHash,0]),hash(route),member,member,C([base]),2000000n])
const proof=lovelace=>output({address:builder.scriptAddress(route),value:{lovelace,[receiptUnit]:1n},
  datum:{type:'inline',data:receiptData}})
const minimumReceipt=mesh.minCoin(proof(1n),params)
const enroll=amount=>build('join',[ref(entry),ref(open),sign(member),
  certificate.stakeVoteRegistrationAndDelegation({stake:'f0'+hash(route),pool,drep:'alwaysAbstain',
    deposit:2000000n,witness:{plutus:route,redeemer}}),coin(principal,12345678n),
  mint.plutus({script:route,redeemer,assets:{[hash(route)]:1n}}),proof(amount)],seed)
const join=await enroll(minimumReceipt)
assert.equal(minimumReceipt,BigInt(160+join.body.outputs()[1].toCbor().length/2)*byteCost)
const close=await build('close',[spend.plutus({utxo:open,script:life,redeemer}),sign(admin),state(true)],fund('55',shop))
const [closed]=close.outputs
const drain=(label,utxo,id,final)=>build(label,[ref(utxo),
  withdrawal.plutus({script:route,redeemer,amount:150000001n}),
  ...final?[coin(wallet,150000001n)]:[sign(admin),coin(addr('60'+merchant),145500001n),coin(addr('60'+treasury),4500000n)]],
  fund(id,final?third:shop))
const before=await drain('before',open,'66',false)
const after=await drain('after',closed,'88',true)
const initial=['aa','ab','45','44','55','66','87','88','97','98','99'].map(id=>
  new Utxo(id.repeat(32),0,['44','98'].includes(id)?wallet:['87','88','97'].includes(id)?third:id==='45'?wallet:shop,new Value(30000000n)))
const ledger=Emulator.create(info,{utxos:initial,slot:100000000,poolRegistrations:[{poolId:pool}]})
function apply(l,tx){
  const result=l.submitTx(tx.signed)
  assert(result.isSuccess,result.error)
  assert.equal(result.txHash,tx.id)
}
const missingVault=bytes(cst.addVKeyWitnessesToTransaction(Buffer.from(paired.unsigned).toString('hex'),
  [admin,stake].map(k=>keys.get(k)(paired.id))))
assert(ledger.ledgerFailures(missingVault).includes('MissingVKeyWitnessesUTXOW'))
apply(ledger,paired)
// Separate history with an overfunded receipt under the NEW script.
const rich=ledger.snapshot()
const over=await enroll(3000000n)
apply(rich,over)
const cash=fund('45',wallet)
const resize=next=>build('recover',[sign(member),spend.plutus({utxo:over.outputs[1],script:route,redeemer}),
  spend.pubKey({utxo:cash}),next],{address:wallet})
const forged=C([1,1,C([seed.txHash,0]),hash(route),member,admin,C([base]),2000000n])
await assert.rejects(resize(output({address:builder.scriptAddress(route),
  value:{lovelace:minimumReceipt,[receiptUnit]:1n},datum:{type:'inline',data:forged}})),
  e=>e.code==='EVALUATION_FAILED'&&e.message.includes('Spend['))
const recover=await resize(proof(minimumReceipt))
assert.equal(recover.outputs[0].datum.data.content,over.outputs[1].datum.data.content)
assert.equal(recover.outputs[0].value[receiptUnit],1n)
const surplus=3000000n-minimumReceipt
assert.equal(recover.outputs[1].value.lovelace,cash.value.lovelace+surplus-recover.body.fee())
assert.equal(recover.outputs[1].address,wallet)
const unauthorized=bytes(cst.addVKeyWitnessesToTransaction(Buffer.from(recover.unsigned).toString('hex'),[keys.get(admin)(recover.id)]))
assert(rich.ledgerFailures(unauthorized).includes('MissingVKeyWitnessesUTXOW'))
// Move one lovelace from the proof to change, preserving value and signing again.
const short=cst.Transaction.fromCbor(Buffer.from(recover.unsigned).toString('hex'))
const body=short.body()
const outs=body.outputs()
for(const [index,delta] of [[0,-1n],[1,1n]]){
  const value=outs[index].amount()
  value.setCoin(value.coin()+delta)
  const o=new cst.TransactionOutput(outs[index].address(),value)
  if(index===0)o.setDatum(outs[index].datum())
  outs[index]=o
}
body.setOutputs(outs)
short.setBody(body)
const below=bytes(cst.addVKeyWitnessesToTransaction(short.toCbor(),[keys.get(member)(short.getId())]))
assert.deepEqual(rich.ledgerFailures(below),['BabbageOutputTooSmallUTxO'])
apply(rich,recover)
const holders=rich.getUtxos().filter(u=>u.value.assets.some(a=>a.unit===receiptUnit))
assert.equal(holders.length,1)
assert.equal(holders[0].txHash,recover.id)
assert.equal(holders[0].value.coin,minimumReceipt)
assert.equal(Buffer.from(holders[0].inlineDatum).toString('hex'),over.outputs[1].datum.data.content)
assert(rich.ledgerFailures(recover.signed).includes('BadInputsUTxO'))
assert(rich.getUtxos().some(u=>u.txHash===over.id&&u.outputIndex===0&&u.value.coin===12345678n))
assert.equal(rich.getAccount(addr('f0'+hash(route))).deposit,2000000n)
console.log({minimumReceipt,surplus,net:surplus-recover.body.fee()})
const lateJoin=ledger.snapshot()
apply(lateJoin,close)
assert(lateJoin.ledgerFailures(join.signed).includes('BadInputsUTxO'))
assert(ledger.ledgerFailures(join.unsigned).includes('MissingVKeyWitnessesUTXOW'))
const taken=Emulator.create(info,{utxos:initial,slot:100000000,
  poolRegistrations:[{poolId:pool}],stakeRegistrations:[{credentialType:'script',credentialHash:hash(route),rewards:0n}]})
apply(taken,paired)
assert(taken.ledgerFailures(join.signed).includes('StakeKeyRegisteredDELEG'))
apply(ledger,join)
assert(ledger.ledgerFailures(join.signed).includes('BadInputsUTxO'))
const reward=addr('f0'+hash(route))
assert.equal(ledger.getAccount(reward).deposit,2000000n)
assert.equal(seed.value.lovelace-join.outputs[0].value.lovelace-join.outputs[1].value.lovelace-join.outputs[2].value.lovelace-join.body.fee(),2000000n)
const small=ledger.snapshot()
ledger.addRewards(reward,150000001n)
const race=ledger.snapshot()
apply(ledger,before)
apply(ledger,close)
apply(race,close)
assert(race.ledgerFailures(before.signed).includes('BadInputsUTxO'))
apply(race,after)
assert.equal(race.getStakeReward(reward),0n)
assert(race.ledgerFailures(after.signed).includes('BadInputsUTxO'))
assert.equal(ledger.getStakeReward(reward),0n)
ledger.addRewards(reward,150000001n)
const expired=ledger.snapshot()
expired.setSlot(100001000)
assert(expired.ledgerFailures(after.signed).includes('OutsideValidityIntervalUTxO'))
apply(ledger,after)
assert.equal(ledger.getDelegation(reward).poolId,pool)
assert.equal(ledger.getStakeReward(reward),0n)
const live=ledger.getUtxos()
function check(tx,index,address,amount){
  const u=live.find(x=>x.txHash===tx.id&&x.outputIndex===index)
  assert.equal(u.address,address)
  assert.equal(u.value.coin,amount)
}
check(join,0,principal,12345678n)
check(join,1,builder.scriptAddress(route),minimumReceipt)
assert.equal(Buffer.from(live.find(u=>u.txHash===join.id&&u.outputIndex===1).inlineDatum).toString('hex'),
  join.outputs[1].datum.data.content)
check(before,0,addr('60'+merchant),145500001n)
check(before,1,addr('60'+treasury),4500000n)
check(after,0,wallet,150000001n)
for(const [unit,id] of [[receiptUnit,join.id],[policy+name,close.id],[registry.policyId+name,paired.id]]){
  const holders=live.filter(u=>u.value.assets.some(a=>a.unit===unit))
  assert.equal(holders.length,1)
  assert.equal(holders[0].txHash,id)
  assert.equal(holders[0].value.assets[0].quantity,1n)
}


// Independent sponsor pays exactly the serialized output shortfalls and fee.
const floor=address=>BigInt(160+new cst.TransactionOutput(cst.Address.fromBech32(address),
  new cst.Value(1000000n)).toCbor().length/2)*byteCost
const gross=100000n,cut=gross*300n/10000n
const payee=addr('60'+merchant),vault=addr('60'+treasury)
for(const final of [false,true]){
  if(final)apply(small,close)
  small.addRewards(reward,gross)
  const dest=final?wallet:payee
  const a=floor(dest)-(final?gross:gross-cut),b=final?0n:floor(vault)-cut
  const tx=await build(final?'tiny-closed':'tiny-open',[ref(final?closed:open),sign(sponsor),
    withdrawal.plutus({script:route,redeemer:{data:T([a,b])},amount:gross}),
    coin(dest,floor(dest)),...final?[]:[sign(admin),coin(vault,floor(vault))]],fund(final?'87':'88',third))
  assert.equal(tx.outputs.at(-1).value.lovelace,30000000n-a-b-tx.body.fee())
  const wrong=bytes(cst.addVKeyWitnessesToTransaction(Buffer.from(tx.unsigned).toString('hex'),[keys.get(member)(tx.id)]))
  assert(small.ledgerFailures(wrong).includes('MissingVKeyWitnessesUTXOW'))
  apply(small,tx)
  assert.equal(small.getStakeReward(reward),0n)
  assert(small.ledgerFailures(tx.signed).includes('BadInputsUTxO'))
}
// Even the deposit payer cannot deregister at zero balance after closure.
assert.equal(small.getAccount(reward).deposit,2000000n)
await assert.rejects(build('refund',[ref(closed),sign(member),certificate.stakeDeregistration({
  stake:'f0'+hash(route),refund:2000000n,witness:{plutus:route,redeemer}})],join.outputs[2]),
  e=>e.code==='EVALUATION_FAILED' && e.message.includes('Cert[0] failed'))
small.addRewards(reward,1n)
assert.equal(small.getStakeReward(reward),1n)
console.log('Scalus offline ledger OK')
