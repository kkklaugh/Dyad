import {evergreenChain} from './scripts/evergreen-chain.mjs';
import {walletIdentity,hash32} from './scripts/evergreen-policy.mjs';
import {resolveMerchants} from './scripts/evidence-api.mjs';
import {aggregateEvidence,registryUnit} from './scripts/membership-evidence.mjs';
export {registryFetch,buildRegistry} from './scripts/registry-tx.mjs';
export {aggregateEvidence,evergreenChain};
export {evidenceApi} from './scripts/evidence-api.mjs';
const chain=evergreenChain();
export const {publicPosition}=chain;

// Local observation only. No issuer, wallet challenge, legacy catalog or access grant.
export async function observeSelected({network,address,poolId,merchantId,outpoints}){
  const subject=walletIdentity(address);
  if(network!=='preprod'||!subject||subject.payment===subject.stake||
    !registryUnit(merchantId)||typeof poolId!=='string'||!/^pool1[0-9a-z]{51}$/.test(poolId)||
    !Array.isArray(outpoints)||!outpoints.length||outpoints.length>12)throw Error('invalid selection');
  const unique=new Map();
  for(const {txHash,outputIndex} of outpoints){
    if(typeof txHash!=='string'||!hash32.test(txHash)||!Number.isInteger(outputIndex)||
       outputIndex<0||outputIndex>65535)throw Error('invalid outpoint');
    unique.set(txHash+'#'+outputIndex,{txHash,outputIndex});
  }
  const observation=await chain.membershipEvidence(subject,[...unique.values()]);
  const positions=resolveMerchants(observation.positions);
  const {epoch,observedTipBlock}=observation;
  return {network,apiVersion:'1',scope:'selected-outpoints',ownershipVerified:false,subject,
    poolId,merchantId,epoch,observedTipBlock,positions,...aggregateEvidence({poolId,merchantId},epoch,positions)};
}
