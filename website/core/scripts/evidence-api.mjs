import {randomBytes} from 'node:crypto';
import {hash32,merchantId,walletIdentity} from './evergreen-policy.mjs';
import {listedStake,merchantReject as reject} from './protocol-api.mjs';
import {aggregateEvidence,registryUnit} from './membership-evidence.mjs';

const purpose='membership-evidence-v1';
const message=claim=>Buffer.from(JSON.stringify([purpose,claim]));
const reply=data=>Response.json({network:'preprod',apiVersion:'1',...data},{headers:{
  'cache-control':'no-store, private','access-control-allow-origin':'*','referrer-policy':'no-referrer','x-content-type-options':'nosniff'}});
export async function evidenceApi(action,input,{origin,caller,clock,seal,open,consume,verifyProof,verifyStakeProof,chain}){
  if(action==='challenge'){
    const {address,poolId,merchantId:id,outpoints}=input;
    if(input.network!=='preprod'||!walletIdentity(address)||address.slice(2,58)===address.slice(58)||typeof poolId!=='string'||!/^pool1[0-9a-z]{51}$/.test(poolId)||
       typeof id!=='string'||(!merchantId.test(id)&&!registryUnit(id))||Object.keys(input).length!==5||
       !Array.isArray(outpoints)||!outpoints.length||outpoints.length>12)return reject('invalid-evidence');
    const refs=new Map();
    for(const ref of outpoints){
      if(typeof ref?.txHash!=='string'||!hash32.test(ref.txHash)||!Number.isInteger(ref.outputIndex)||
         ref.outputIndex<0||ref.outputIndex>65535||Object.keys(ref).length!==2)return reject('invalid-outpoint');
      refs.set(ref.txHash+'#'+ref.outputIndex,{txHash:ref.txHash,outputIndex:ref.outputIndex});
    }
    const claim={origin,caller,network:'preprod',address,poolId,merchantId:id,outpoints:[...refs.values()],
      nonce:randomBytes(16).toString('base64url'),expires:clock()+90000};
    return reply({challenge:seal(purpose,claim),message:message(claim).toString('hex'),nonce:claim.nonce,expires:claim.expires});
  }
  if(Object.keys(input).length!==3||!['challenge','paymentProof','stakeProof'].every(k=>Object.hasOwn(input,k)))return reject('invalid-evidence');
  const claim=open(purpose,input.challenge,origin);
  if(!claim||claim.caller!==caller)return reject('invalid-challenge',403);
  const member=walletIdentity(claim.address),payload=message(claim);
  if(await verifyProof(input.paymentProof,claim.address,payload)!==true||
     await verifyStakeProof(input.stakeProof,'e0'+member.stake,payload)!==true)return reject('proof',403);
  // Commit the single-use nonce before provider work. Only metadata can retry.
  const listed=await consume(claim,shops=>{
    const snapshot=shops.filter(listedStake);
    if(!registryUnit(claim.merchantId)&&!snapshot.some(s=>s.id===claim.merchantId))return {error:'not-listed'};
    return {reply:snapshot};
  },reject,'evidenceConsumed');
  if(!Array.isArray(listed))return listed;
  const {epoch,observedTipBlock,positions}=await chain.membershipEvidence(member,claim.outpoints);
  if(clock()>=claim.expires)return reject('expired',409);
  const rows=resolveMerchants(positions,listed);
  return reply({scope:'selected-outpoints',ownershipVerified:true,subject:member,
    nonce:claim.nonce,poolId:claim.poolId,merchantId:claim.merchantId,epoch,observedTipBlock,
    positions:rows,...aggregateEvidence(claim,epoch,rows)});
}

// A chain-only reader has no legacy listing to bind an owner to a catalog ID.
export function resolveMerchants(positions,listed=[]){
  return positions.map(({owner,...row})=>{
    if(row.registry)return {...row,merchantId:row.registry.registryId};
    if(!owner)return row;
    const matches=listed.filter(s=>{
      const id=walletIdentity(s.address);
      return id?.payment===owner.payment&&id.stake===owner.stake;
    });
    return matches.length===1?{...row,merchantId:matches[0].id}:{...row,status:'unknown'};
  });
}
