import {walletStakeDirectoryPath,createWalletStakeDirectory} from './wallet-stake-directory.mjs';
import {firstChargeRoute} from './native-pay-first-charge.mjs';
import {productPath} from './native-pay-product-rail.mjs';
import {productReleaseRoute,productReleaseStage} from './native-pay-product-release-parent.mjs';
import {productReleasePath} from '../../extras/v2.pay-product-release.mjs';
import {nativeManualPath} from './native-manual-owner-wire.mjs';
import {nativeManualDeploymentScope,nativeManualOrdinaryBlocked} from './native-manual-owner-isolation.mjs';
import {nativeHandoffRoute} from './native-handoff.mjs';
import {createBootstrapParent,recordBootstrapParentFailure,PATH as nativeBootstrapProbePath} from './native-bootstrap-probe.mjs';
import {reviewedBootstrapParentPin} from './native-bootstrap-probe-pins.mjs';
import {parentChainReadPath,createParentChainRead,nativeEvergreenRoute} from './parent-chain-read.mjs';
import {walletPreparationPath} from './wallet-preparation-api.mjs';
import {payWalletPath} from './pay-wallet-api.mjs';
import {autopayPath} from './autopay-api.mjs';
import {partnerPath} from './partner-api.mjs';
import {lookupReceipt,protocolPath} from './protocol-api.mjs';

import {portfolio} from './portfolio.mjs';
import {volume,remember,confirm} from './volume.mjs';
import showcase from '../dist/server/showcase.mjs';
import member from './wallet-beta-runtime.mjs';
import {creatorOnDemo} from './creator-wrapper.mjs';
import {plans} from './plans.mjs';
import {memberPosition} from './member-position.mjs';
import {merchantSetup} from './merchant-setup.mjs';
import {sharedDirectory} from './shared-directory.mjs';
import {evergreen} from './evergreen.mjs';
const noStore={"Cache-Control":"no-store"};
export default {async fetch(req,env,ctx){
 const url=new URL(req.url);
 const productRoute=productReleaseRoute(url,req.method,process.env);
 if(url.pathname===productPath||url.pathname===productReleasePath)return productRoute?evergreen(req):Response.json({code:'native-pay-product-paused'},{status:404,headers:{'cache-control':'no-store'}});
 if(!productRoute&&nativeManualOrdinaryBlocked(url,req.method,nativeManualDeploymentScope(process.env)))return Response.json({code:'native-manual-isolation-paused'},{status:503,headers:{'cache-control':'no-store'}});
 if(url.pathname===nativeManualPath)return evergreen(req);
 if(url.pathname===nativeBootstrapProbePath){
  const proof=createBootstrapParent({env:process.env,pin:reviewedBootstrapParentPin,diagnostic:recordBootstrapParentFailure});
  return proof?proof(req):Response.json({code:'probe-off'},{status:404,headers:{'cache-control':'no-store'}});
 }
 if(url.pathname===walletStakeDirectoryPath)return createWalletStakeDirectory()(req);
 if(url.pathname===parentChainReadPath)return createParentChainRead()(req);
 if(nativeHandoffRoute.test(url.pathname)||nativeEvergreenRoute.test(url.pathname))return evergreen(req);
 if(protocolPath.test(url.pathname)||walletPreparationPath.test(url.pathname)||payWalletPath.test(url.pathname)||partnerPath.test(url.pathname)||autopayPath.test(url.pathname))return evergreen(req);
 
 if (/^\/api\/v2\/evergreen(?:\/(?:challenge|prove|position|positions|quote|assemble|access-check|merchant-revenue|public-profile|pay-(?:quote|assemble|confirm|status|positions|access-check|portfolio-revoke)))?$/.test(url.pathname)) return evergreen(req);
 if (/^\/api\/v2\/directory(?:\/(?:challenge|update|offer))?$/.test(url.pathname)) return sharedDirectory(req);
 const setup=/^\/api\/v2\/merchant\/(register|plan)$/.exec(url.pathname);
 if (setup && ['preview','production'].includes(process.env.VERCEL_ENV)) return merchantSetup(req,setup[1]);
 if(url.pathname==='/api/v2/member-position')return memberPosition(req);
 if(url.pathname==='/api/creator-projects')return portfolio(req);
 if(url.pathname==='/v1/plans'||url.pathname.startsWith('/v1/plans/'))return plans(req,url.pathname);
 if(url.pathname==='/api/stake-exchange'&&req.method==='GET')return volume(env.DB);
 if(url.pathname==="/api/demo-creator")return creatorOnDemo(req);
 const tx=/^\/api\/demo-receipt\/([a-f0-9]{64})$/.exec(url.pathname);
 if(tx){
   if(req.method!=="GET")return new Response(null,{status:405});
   try{
    const rawExpiry=url.searchParams.get("expires");
    const expiry=rawExpiry&&/^\d{1,11}$/.test(rawExpiry)?Number(rawExpiry):null;
    const result=await lookupReceipt(tx[1],expiry);
    return Response.json({network:"preprod",...result},{headers:result.status==='included'?{"cache-control":"public,max-age=10"}:noStore});
   }catch{return Response.json({network:"preprod",status:"unavailable"},{status:503,headers:noStore});}
 }
 if(url.pathname.startsWith("/api/wallet-beta/")){
   const headers=new Headers(req.headers),raw=headers.get("X-Dyad-Plan");
   headers.delete("X-Dyad-Plan");
   if(raw&&raw.length>3800)return Response.json({error:"Plan configuration is too large."},{status:400,headers:noStore});
   const result=await member.fetch(new Request(req,{headers}),{
     ...env,DYAD_BETA_ORIGIN:url.origin,
     ...(raw?{DYAD_BETA_PLAN:raw}:{})
   });
   if(result.ok&&url.pathname==='/api/wallet-beta/unsigned'){
    try{await remember(env.DB,await result.clone().json())}catch{console.warn('Volume recording unavailable')}
   }
   return result;
 }
 if(url.pathname==="/demo" ||url.pathname==="/demo.html"){
  url.pathname="/demo.html";
  return showcase.fetch(new Request(url,req),env,ctx);
 }
 return showcase.fetch(req,env,ctx);
}};
