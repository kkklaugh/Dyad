import {registerHooks} from 'node:module';
const moduleURL=source=>({url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true});
// Exercise both gateway wrappers, live-entry, production admission, request handling and CAS.
// Replace generated assets, storage and provider dependencies only in this test process.
registerHooks({resolve(s,ctx,next){
  if(s==='./registry-tx.mjs')return {url:new URL('../.work/off-chain/registry-tx.mjs',import.meta.url).href,shortCircuit:true};
  if(s==='./merchant-registry.mjs')return {url:new URL('../../off-chain/scripts/merchant-registry.mjs',import.meta.url).href,shortCircuit:true};
  if(s==='../dist/index.js')return {url:new URL('../core/scripts/live-entry.mjs',import.meta.url).href,shortCircuit:true};
  if(s.endsWith('/wallet-proof.mjs'))return {url:new URL('../gate/dyad-preprod-gate/api/wallet-proof.mjs',import.meta.url).href,shortCircuit:true};
  if(ctx.parentURL?.endsWith('/wallet-proof.mjs'))return next(s,{...ctx,parentURL:new URL('../google-src/package.json',import.meta.url).href});
  if(s==='./wallet-stake-directory.mjs')return moduleURL('export const walletStakeDirectoryPath=null,createWalletStakeDirectory=null');
  if(['./native-pay-product-parent.mjs','./native-stp-product-parent.mjs','./native-manual-owner.mjs','./native-product-snapshot.mjs','./native-handoff-snapshot.mjs'].includes(s))return moduleURL('export const createNativeProductParent=null,createNativeStpProductParent=null,createNativeManualOwnerApi=null,createNativeHandoffSnapshot=null');
  if(s==='./native-manual-quote-reads.mjs')return moduleURL('export const createNativeManualQuoteReads=null,probeNativeManualQuoteReadiness=null');
  if(s==='@vercel/oidc')return moduleURL('export const getVercelOidcToken=()=>++globalThis.oidcCalls');
  if(s==='./shared-directory.mjs')return moduleURL('export const sharedDirectory=null,privateStore=()=>globalThis.fixtureStore');
  if(s==='./evergreen-chain.mjs')return moduleURL('export const evergreenChain=()=>globalThis.fixtureChain');
  if(['./autopay-chain.mjs','./pay-wallet-chain.mjs','./wallet-preparation-runtime.mjs','./native-stp-product-runtime.mjs'].includes(s))
    return moduleURL('export const createAutopayChain=()=>({}),memberFeeScheme=null,createPayWalletChain=null,payWalletPolicyFor=null,createWalletPreparationRuntime=null,createNativeStpParentRuntime=null');
  if(['../server/member-gate.mjs','../server/google-api.cjs','./portfolio.mjs','./volume.mjs','../dist/server/showcase.mjs','./wallet-beta-runtime.mjs','./creator-wrapper.mjs','./plans.mjs','./member-position.mjs','./merchant-setup.mjs'].includes(s))
    return moduleURL('export default {};export const realGate=null,portfolio=null,volume=null,remember=null,confirm=null,creatorOnDemo=null,plans=null,memberPosition=null,merchantSetup=null');
  return next(s,ctx);
}});
export const gateway=(await import('../api/dyad.mjs')).default;
