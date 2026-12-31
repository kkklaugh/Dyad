import {createNativeStpProductParent} from './native-stp-product-parent.mjs';
import {createNativeStpParentRuntime} from './native-stp-product-runtime.mjs';
import {firstChargeRoute,firstChargeOperatorPin} from './native-pay-first-charge.mjs';
import {createNativeProductParent} from './native-pay-product-parent.mjs';
import {productPath,productParent} from './native-pay-product-rail.mjs';
import {createProductReleaseParent,productReleaseRoute} from './native-pay-product-release-parent.mjs';
import {productReleasePath,productTermsPath,productReleaseOperatorPin} from '../../extras/v2.pay-product-release.mjs';
import {createNativeManualOwnerApi} from './native-manual-owner.mjs';
import {createNativeManualQuoteReads,probeNativeManualQuoteReadiness} from './native-manual-quote-reads.mjs';
import {diagnoseNativeKoiosTransport} from './native-koios-transport-diagnostics.mjs';
import {nativeManualEndpointMode} from './native-manual-owner-endpoint.mjs';
import {manualDigest,manualOwner,manualHash,manualJournalDigest} from './native-manual-owner-wire.mjs';
import {createNativeOwnerTerminal} from './native-owner-terminal.mjs';
import {nativeHandoffScope,nativeHandoffParentIssuer,nativeHandoffStpPreviewPath} from './native-handoff.mjs';
import {createNativeHandoffSnapshot} from './native-handoff-snapshot.mjs';
import {createNativeHandoffSnapshot as createNativeProductSnapshot} from './native-product-snapshot.mjs';
import {timingSafeEqual} from 'node:crypto';
import {nativeTermsStageAccess,nativeTermsPublicAccess} from './native-terms-scope.mjs';
import {nativeStakeQuoteScope} from './parent-chain-read.mjs';
import {createWalletPreparationRuntime} from './wallet-preparation-runtime.mjs';
import {createPayWalletChain,payWalletPolicyFor} from './pay-wallet-chain.mjs';
import {reviewedPreviewPayWalletPin,reviewedPublicFinitePayWalletPin,validReviewedPublicFinitePayWalletPin} from './pay-wallet-v3-pins.mjs';
import {stpOperatorPin} from '../../extras/v2.stp-product-release.mjs';
import {createPublicPayWalletHealth,hasReviewedPublicPayWalletCutover,validPublicPayWalletCapabilities} from './pay-wallet-v3-public.mjs';
import {payWalletPath} from './pay-wallet-api.mjs';
import {createAutopayChain,memberFeeScheme} from './autopay-chain.mjs';
import {canonicalPreprod,evergreenAutopayScope,requireMonthlyCatalog,canOpenWithHeartbeat,freezeReadOnlyRequest} from './autopay-scope.mjs';
import {createAutopayHealth,createAutopayHealthBridge} from './autopay-health.mjs';
import {parsePartnerConfig,partnerPath,partnerPrecheck} from './partner-api.mjs';
import {registryDirectory,koiosRegistrySnapshot,registryPolicy} from './merchant-registry.mjs';
import {registryTransaction} from './registry-tx.mjs';
import {registryResponse,registryAction} from './protocol-api.mjs';
import {receiptResponse,protocolPath,protocolPrecheck,merchantAction,evidenceAction,subscriptionAction,merchantReject} from './protocol-api.mjs';
import {getVercelOidcToken} from '@vercel/oidc';
import {verifyWalletProof,verifyStakeProof} from '../../../gate/dyad-preprod-gate/api/wallet-proof.mjs';
import {privateStore} from './shared-directory.mjs';
import {checkEvergreenState,createEvergreen,emptyEvergreen} from './evergreen-core.mjs';
import {evergreenChain} from './evergreen-chain.mjs';
import {observesStake,walletIdentity} from './evergreen-policy.mjs';

const canonical = canonicalPreprod;
const storeId = value => /^(?:store_)?[A-Za-z0-9_-]{8,80}$/.test(value??'') ? value.replace(/^store_/,'') : null;
function unavailableStore(){throw Error('directory-store');}
const keeperToken = /^[a-f0-9]{64}$/;
const disabledStore = {read:unavailableStore,write:unavailableStore};

let nativePreflightAfter=0;
function nativeReadPreflight(env,mode) {
 if(!mode||(env.DYAD_NATIVE_READ_PREFLIGHT_ENABLED!=='1'&&env.DYAD_NATIVE_READ_DIAGNOSTICS_ENABLED!=='1'))return undefined;
 return async owner=>{
  if(!manualOwner(owner)||manualDigest(owner)!==mode.pin.ownerDigest||Date.now()<nativePreflightAfter)return;
  nativePreflightAfter=Date.now()+60000;
  const region=/^[a-z]{3}[1-9]$/.test(env.VERCEL_REGION??'')?env.VERCEL_REGION:'unknown';
  if(env.DYAD_NATIVE_READ_DIAGNOSTICS_ENABLED==='1'){
   // One isolated diagnostic sample, in preference to adding concurrent
   // requests on top of static warming. No monetary flags are changed.
   const result=await diagnoseNativeKoiosTransport({budgetMs:8000});
   console.info('native-koios-transport',JSON.stringify({region,...result}));
  }else{
   // Same global fetch object as the actual quote scope. Only successful,
   // schema-checked genesis and epoch-specific protocol can survive this call.
   const result=await probeNativeManualQuoteReadiness();
   console.info('native-koios-static-warmup',JSON.stringify({region,...result}));
  }
 };
}

export async function evergreen(req) {
  const env=process.env;
  const preview=env.VERCEL_ENV==='preview';
  const live=env.VERCEL_ENV==='production';
  const normalPreview=preview&&env.VERCEL_GIT_COMMIT_REF==='staging-normal';
  const v3Preview=preview&&env.VERCEL_GIT_COMMIT_REF==='staging-pay-wallet-v3';
  const feePreview=preview&&env.VERCEL_GIT_COMMIT_REF==='staging-member-fee';
  const {origin,protocol,pathname:requestPath}=new URL(req.url);
  const protocolAction=registryAction.exec(requestPath)?.[1]??merchantAction.exec(requestPath)?.[1]??evidenceAction.exec(requestPath)?.[1]??subscriptionAction.exec(requestPath)?.[1];
  const unavailable=(code='directory-unavailable')=>protocolAction?merchantReject(code,503):
    Response.json({code},{status:503,headers:{'cache-control':'no-store'}});
  const scope=evergreenAutopayScope(env,origin);if(!scope.allowed)return unavailable();
  const finitePublic=live&&origin===canonical&&env.VERCEL_PROJECT_ID==='prj_EYivUZaVUygMTVNrrihY5OFMLzhj'&&env.VERCEL_GIT_COMMIT_REF==='main'&&scope.migrated&&!scope.readOnly&&
      env.DYAD_PAY_WALLET_V3_PUBLIC_UI==='1'&&env.DYAD_PAY_WALLET_V3_PUBLIC_WRITES==='0'&&env.DYAD_PAY_WALLET_V3_PUBLIC_CHARGES==='0'&&
      env.DYAD_PAY_WALLET_V3_PUBLIC_ORIGIN===canonical&&validReviewedPublicFinitePayWalletPin(reviewedPublicFinitePayWalletPin)&&
      env.DYAD_PAY_WALLET_V3_PUBLIC_KEEPER_PAYMENT===reviewedPublicFinitePayWalletPin?.keeperPayment&&env.DYAD_PAY_WALLET_V3_PUBLIC_POLICY===reviewedPublicFinitePayWalletPin?.policy&&env.DYAD_PAY_WALLET_V3_PUBLIC_SCRIPT_ADDRESS===reviewedPublicFinitePayWalletPin?.scriptAddress;
  const v3Public=scope.walletV3?.mode==='public'||finitePublic;
  if (protocol!=='https:' || (live ? origin!==canonical : !preview || origin===canonical)) return unavailable();

  if(scope.readOnly&&!freezeReadOnlyRequest(req))return unavailable('maintenance');
  if(registryAction.test(requestPath)){
    const {response,action}=protocolPrecheck(req);
    return response??registryTransaction(req,action);
  }
  if(requestPath.startsWith('/api/protocol/v1/registry/'))return registryResponse(req,readRegistrySnapshot,registryPolicy);
  const key=v3Preview?env.DYAD_PAY_WALLET_V3_PREVIEW_SECRET:feePreview?env.DYAD_EVERGREEN_MEMBER_FEE_PREVIEW_SECRET:normalPreview?env.DYAD_EVERGREEN_NORMAL_PREVIEW_SECRET:preview?env.DYAD_EVERGREEN_PREVIEW_SECRET:env.DYAD_EVERGREEN_SECRET;
  if (!/^[a-f0-9]{64}$/.test(key??'') || key===env.DYAD_CATALOG_SIGNING_SECRET ||
      (preview && key===env.DYAD_EVERGREEN_SECRET) || (normalPreview&&key===env.DYAD_EVERGREEN_PREVIEW_SECRET) || (feePreview&&(key===env.DYAD_EVERGREEN_NORMAL_PREVIEW_SECRET||key===env.DYAD_EVERGREEN_PREVIEW_SECRET)) || (v3Preview&&[env.DYAD_EVERGREEN_MEMBER_FEE_PREVIEW_SECRET,env.DYAD_EVERGREEN_NORMAL_PREVIEW_SECRET,env.DYAD_EVERGREEN_PREVIEW_SECRET].includes(key)) || env.BLOB_READ_WRITE_TOKEN) return unavailable();

  // Production reuses the independently authorized catalog store under a separate path.
  // Preview requires that canonical ID for comparison and never inherits it for writes.
  const productionId=storeId(env.DYAD_CATALOG_STORE_ID);
  const id=preview ? storeId(env.DYAD_EVERGREEN_PREVIEW_STORE_ID) : productionId;
  const other=[env.BLOB_STORE_ID,env.DYAD_GATE_PUBLIC_STORE_ID,env.DYAD_GATE_PREVIEW_STORE_ID].map(storeId);
  if (preview) other.push(productionId);
  const isProtocol=protocolPath.test(requestPath);
  if(isProtocol){
    const early=protocolPrecheck(req);
    if(early.response)return early.response;
    if(early.receipt)return receiptResponse(early.receipt);
  }
  const isPartner=partnerPath.test(requestPath);
  let partnerConfig=[];
  if(isPartner){
    try{partnerConfig=parsePartnerConfig(v3Preview?env.DYAD_PARTNER_PAY_WALLET_V3_PREVIEW_CONFIG:feePreview?env.DYAD_PARTNER_MEMBER_FEE_PREVIEW_CONFIG:normalPreview?env.DYAD_PARTNER_NORMAL_PREVIEW_CONFIG:preview?env.DYAD_PARTNER_PREVIEW_CONFIG:env.DYAD_PARTNER_CONFIG);}
    catch{return unavailable();}
    const early=partnerPrecheck(req,partnerConfig);
    if(early.response)return early.response;
  }
  try {
    const oidc = protocolAction!=='challenge' && productionId && id && !other.includes(id) && await getVercelOidcToken();
    // The first signed write can create the path with allowOverwrite:false.
    // Once present, privateStore updates it only with the observed ETag.
    const store = oidc ? privateStore(id,oidc,{path:scope.path,
      initial:scope.migrated?unavailableStore:emptyEvergreen,
      validate:state=>requireMonthlyCatalog(checkEvergreenState(state),scope)}) : disabledStore;
    // All routes, including independent keeper and cancellation, use a validated
    // migrated catalog; no missing-file fallback or unvalidated first write.
    // These routes perform their own validated fresh read immediately;
    // don't bill a second identical bootstrap GET. Other branches retain
    // the old migration marker admission, including static terms/challenges.
    const readsOwnCatalog=requestPath===productPath||requestPath===productReleasePath||
      requestPath===productTermsPath||isProtocol||isPartner||
      req.method==='GET'&&requestPath==='/api/v2/evergreen';
    if(scope.migrated&&!readsOwnCatalog)await store.read();
    const secret=Buffer.from(key,'hex');
    const chain=evergreenChain(fetch,Date.now,secret);
    // The short clock can only be selected in the isolated Preview environment.
    const autopayFactory=scope.enabled ?
      mac=>createAutopayChain({period:scope.periodMs,...(scope.memberFee?{version:memberFeeScheme}:{}),tip:chain.tip,mac}) : undefined;
    const legacyAutopayFactory=scope.enabled&&scope.memberFee ? mac=>createAutopayChain({period:scope.periodMs,tip:chain.tip,mac}) : undefined;
    let walletPin;
    if(scope.walletV3){
      if(v3Public){
        // The immutable reviewed public pin still supports accounting and owner
        // exits while runtime flags/health are paused. A malformed/uncompiled
        // public pin never enables new work or breaks existing V2 routes.
        try{
          const reviewed=scope.walletV3.pin,derived=payWalletPolicyFor(reviewed.keeperPayment);
          if(derived.policy===reviewed.policy&&derived.scriptAddress===reviewed.scriptAddress)walletPin=reviewed;
        }catch{}
      }else{
        const pin=reviewedPreviewPayWalletPin;
        if(env.DYAD_PAY_WALLET_V3_KEEPER_PAYMENT!==pin.keeperPayment||env.DYAD_PAY_WALLET_V3_POLICY!==pin.policy||env.DYAD_PAY_WALLET_V3_SCRIPT_ADDRESS!==pin.scriptAddress)throw Error('wallet-policy-pin');
        walletPin=pin;
      }
    }
    if(finitePublic){const d=payWalletPolicyFor(reviewedPublicFinitePayWalletPin.keeperPayment);if(d.policy!==reviewedPublicFinitePayWalletPin.policy||d.scriptAddress!==reviewedPublicFinitePayWalletPin.scriptAddress)throw Error('wallet-policy-pin');walletPin=reviewedPublicFinitePayWalletPin;}
    const walletFactory=walletPin?mac=>createPayWalletChain({tip:chain.tip,mac,keeperPayment:walletPin.keeperPayment,expectedPolicy:walletPin.policy,expectedAddress:walletPin.scriptAddress}):undefined;
    const walletToken=v3Public?env.DYAD_PAY_WALLET_V3_PUBLIC_KEEPER_TOKEN:env.DYAD_PAY_WALLET_V3_PREVIEW_KEEPER_TOKEN;
    const walletKeeperOrigin=v3Public?env.DYAD_PAY_WALLET_V3_PUBLIC_ORIGIN:env.DYAD_PAY_WALLET_V3_PREVIEW_ORIGIN;
    const walletKeeperAccess=walletPin&&oidc&&(!v3Public||finitePublic||scope.walletV3?.matched&&validPublicPayWalletCapabilities(env))&&origin===walletKeeperOrigin&&keeperToken.test(walletToken??'')&&
      ![key,env.DYAD_EVERGREEN_SECRET,env.DYAD_EVERGREEN_PREVIEW_SECRET,env.DYAD_EVERGREEN_NORMAL_PREVIEW_SECRET,
        env.DYAD_EVERGREEN_MEMBER_FEE_PREVIEW_SECRET,env.DYAD_CATALOG_SIGNING_SECRET,env.DYAD_AUTOPAY_KEEPER_TOKEN,
        env.DYAD_AUTOPAY_NORMAL_PREVIEW_KEEPER_TOKEN,env.DYAD_AUTOPAY_MEMBER_FEE_PREVIEW_KEEPER_TOKEN,env.DYAD_AUTOPAY_PUBLIC_KEEPER_TOKEN,
        env.DYAD_AUTOPAY_HEALTH_TOKEN,env.DYAD_AUTOPAY_HEALTH_REDIS_READ_TOKEN,env.DYAD_PAY_WALLET_V3_PUBLIC_HEALTH_TOKEN,env.DYAD_PAY_WALLET_V3_PREVIEW_SECRET,
        v3Public?env.DYAD_PAY_WALLET_V3_PREVIEW_KEEPER_TOKEN:env.DYAD_PAY_WALLET_V3_PUBLIC_KEEPER_TOKEN].includes(walletToken)?
      (request,requestOrigin)=>{const supplied=request.headers.get('x-dyad-keeper-token');return requestOrigin===origin&&keeperToken.test(supplied??'')&&
        timingSafeEqual(Buffer.from(supplied,'hex'),Buffer.from(walletToken,'hex'));}:undefined;
    const token=live?env.DYAD_AUTOPAY_PUBLIC_KEEPER_TOKEN:feePreview?env.DYAD_AUTOPAY_MEMBER_FEE_PREVIEW_KEEPER_TOKEN:normalPreview?env.DYAD_AUTOPAY_NORMAL_PREVIEW_KEEPER_TOKEN:env.DYAD_AUTOPAY_KEEPER_TOKEN;
    const keeperAccess=(!scope.walletV3||v3Public) && scope.enabled && oidc && origin===env.DYAD_AUTOPAY_KEEPER_ORIGIN &&
      keeperToken.test(token??'') && token!==key && token!==env.DYAD_EVERGREEN_SECRET && token!==env.DYAD_EVERGREEN_PREVIEW_SECRET && token!==env.DYAD_EVERGREEN_NORMAL_PREVIEW_SECRET && token!==env.DYAD_EVERGREEN_MEMBER_FEE_PREVIEW_SECRET && token!==env.DYAD_CATALOG_SIGNING_SECRET &&
      (!live||token!==env.DYAD_AUTOPAY_KEEPER_TOKEN&&token!==env.DYAD_AUTOPAY_NORMAL_PREVIEW_KEEPER_TOKEN) &&
      (!normalPreview||token!==env.DYAD_AUTOPAY_KEEPER_TOKEN) && (!feePreview||token!==env.DYAD_AUTOPAY_NORMAL_PREVIEW_KEEPER_TOKEN&&token!==env.DYAD_AUTOPAY_KEEPER_TOKEN&&token!==env.DYAD_AUTOPAY_PUBLIC_KEEPER_TOKEN) ?
      (request,requestOrigin)=>{
        const supplied=request.headers.get('x-dyad-keeper-token');
        return requestOrigin===origin && keeperToken.test(supplied??'') &&
          timingSafeEqual(Buffer.from(supplied,'hex'),Buffer.from(token,'hex'));
      } : undefined;
    // Worker alone writes readiness/journal; app must receive only a true
    // provider read-only token. Never give it the writer token or AES key.
    const keeperPayment=env.DYAD_AUTOPAY_KEEPER_PAYMENT;
    const healthConfig={namespace:scope.namespace,journalNamespace:env.DYAD_AUTOPAY_HEALTH_JOURNAL_NAMESPACE};
    const bridgeRequested=env.DYAD_AUTOPAY_HEALTH_ENDPOINT!==undefined||env.DYAD_AUTOPAY_HEALTH_TOKEN!==undefined;
    const healthToken=env.DYAD_AUTOPAY_HEALTH_TOKEN;
    const distinctHealthToken=healthToken!==token&&healthToken!==key&&healthToken!==env.DYAD_EVERGREEN_PREVIEW_SECRET&&
      healthToken!==env.DYAD_EVERGREEN_NORMAL_PREVIEW_SECRET&&healthToken!==env.DYAD_CATALOG_SIGNING_SECRET&&
      healthToken!==env.DYAD_AUTOPAY_MEMBER_FEE_PREVIEW_KEEPER_TOKEN&&healthToken!==env.DYAD_EVERGREEN_MEMBER_FEE_PREVIEW_SECRET&&healthToken!==env.DYAD_AUTOPAY_KEEPER_TOKEN&&healthToken!==env.DYAD_AUTOPAY_NORMAL_PREVIEW_KEEPER_TOKEN&&
      healthToken!==env.DYAD_AUTOPAY_HEALTH_REDIS_READ_TOKEN;
    // Explicit bridge config is fail closed; a malformed or unavailable bridge
    // must not silently switch to an older Redis path.
    const health=scope.migrated&&oidc?(bridgeRequested?
      (distinctHealthToken?createAutopayHealthBridge({...healthConfig,endpoint:env.DYAD_AUTOPAY_HEALTH_ENDPOINT,token:healthToken}):null):
      createAutopayHealth({...healthConfig,url:env.DYAD_AUTOPAY_HEALTH_REDIS_URL,readToken:env.DYAD_AUTOPAY_HEALTH_REDIS_READ_TOKEN})):null;
    const enrollmentAllowed=scope.migrated?async terms=>{
      if(!health||!keeperAccess)return false;
      try{return canOpenWithHeartbeat(await health.read(),scope,terms,Date.now(),keeperPayment);}catch{return false;}
    }:()=>scope.enrollment;
    let walletConfig=walletPin?(finitePublic?{mode:'public',finiteOwnerOnly:true,uiEnabled:true,writesEnabled:false,chargesEnabled:false}:scope.walletV3):undefined;
    if(v3Public&&walletConfig&&!finitePublic){
      const v3HealthToken=env.DYAD_PAY_WALLET_V3_PUBLIC_HEALTH_TOKEN,journalNamespace=env.DYAD_PAY_WALLET_V3_PUBLIC_JOURNAL_NAMESPACE;
      const distinct=![key,walletToken,token,env.DYAD_EVERGREEN_PREVIEW_SECRET,env.DYAD_EVERGREEN_NORMAL_PREVIEW_SECRET,
        env.DYAD_EVERGREEN_MEMBER_FEE_PREVIEW_SECRET,env.DYAD_CATALOG_SIGNING_SECRET,env.DYAD_AUTOPAY_KEEPER_TOKEN,
        env.DYAD_AUTOPAY_NORMAL_PREVIEW_KEEPER_TOKEN,env.DYAD_AUTOPAY_MEMBER_FEE_PREVIEW_KEEPER_TOKEN,
        env.DYAD_AUTOPAY_PUBLIC_KEEPER_TOKEN,env.DYAD_AUTOPAY_HEALTH_TOKEN,env.DYAD_AUTOPAY_HEALTH_REDIS_READ_TOKEN,
        env.DYAD_PAY_WALLET_V3_PREVIEW_KEEPER_TOKEN,env.DYAD_PAY_WALLET_V3_PREVIEW_SECRET].includes(v3HealthToken);
      const publicHealth=distinct&&walletKeeperAccess&&journalNamespace!==env.DYAD_AUTOPAY_HEALTH_JOURNAL_NAMESPACE&&
        (walletConfig.writesRequested||walletConfig.chargesRequested)?
        createPublicPayWalletHealth({pin:walletPin,endpoint:env.DYAD_PAY_WALLET_V3_PUBLIC_HEALTH_ENDPOINT,token:v3HealthToken,
          namespace:scope.namespace,journalNamespace,deploymentSha:env.VERCEL_GIT_COMMIT_SHA}):null;
      const publicHealthRead=async()=>{
        if(!publicHealth)return null;
        try{
          const {state}=await store.read();
          return hasReviewedPublicPayWalletCutover(state,scope)?await publicHealth.read():null;
        }catch{return null;}
      };
      // Never put a worker health fetch on existing V2/Stake reads or exits.
      const route=payWalletPath.exec(new URL(req.url).pathname),action=route?.[1];
      const healthState=['terms','open-quote','topup-quote','mandate-quote','charge-quote','charge-check','assemble'].includes(action)?await publicHealthRead():null;
      walletConfig={...walletConfig,publicHealthRead,
        writesEnabled:walletConfig.writesRequested&&healthState?.status==='ready',
        chargesEnabled:walletConfig.chargesRequested&&['ready','processing-known'].includes(healthState?.status)};
    }
    // Only the isolated signer gets the separately scoped listing read
    // capability. Neither Vercel OIDC admission nor public directory access
    // is an application-level native signer credential.
    const termsOpts={env,origin,walletConfig,scope,knownTokens:[key,walletToken,token,healthToken,env.DYAD_NATIVE_PAY_PRODUCT_TRANSPORT_SECRET]};
    const stageTermsAccess=nativeTermsStageAccess(termsOpts);
    const handoffIssuer=oidc&&nativeHandoffScope(env,origin,scope)?nativeHandoffParentIssuer(env):null;
    const manualMode=oidc&&walletConfig?.mode==='preview'?nativeManualEndpointMode(env,origin,scope):null;
    const nativeHandoffConfig=handoffIssuer?{issuer:handoffIssuer,snapshot:createNativeHandoffSnapshot(fetch,Date.now),productHints:{stake:!!productReleaseOperatorPin&&!!stpOperatorPin&&env.DYAD_NATIVE_STP_PRODUCT_STATUS_ENABLED==='1',pay:!!productReleaseOperatorPin&&validReviewedPublicFinitePayWalletPin(reviewedPublicFinitePayWalletPin)&&env.DYAD_NATIVE_PAY_PRODUCT_STATUS_ENABLED==='1'},
      preflight:nativeReadPreflight(env,manualMode),
      // Estimate requests use the existing chain runtime, not the private
      // signer release resolver or its database; no new write capability.
      stpPreview:new URL(req.url).pathname===nativeHandoffStpPreviewPath?createNativeStpParentRuntime({chain,secret})?.preview:undefined}:undefined;
    // The pinned signer deployment is the issuer of the freshly verified
    // Passkey/session and actual local journal statement; the parent also
    // independently verifies owner CIP8 for consent and chain/body evidence.
    // No browser bearer or read-only portfolio proof enables this path.
    const manualOwnerBound=p=>manualOwner(p.owner)&&manualDigest(p.owner)===manualMode?.pin.ownerDigest&&manualHash(p.sessionBinding);
    const nativeManualConfig=manualMode?{mode:manualMode,createOwnerApi:createNativeManualOwnerApi,snapshot:createNativeProductSnapshot(fetch,Date.now),proveTerminal:createNativeOwnerTerminal({fetcher:fetch,now:Date.now}),
      measureQuoteRead:env.DYAD_NATIVE_READ_DIAGNOSTICS_ENABLED==='1'?row=>console.info('native-koios-quote-read',JSON.stringify(row)):undefined,
      quoteFactory:({mac,deadline,observe,measure})=>{const scoped=createNativeManualQuoteReads({fetcher:fetch,now:Date.now,deadline,observe,measure});const chain=evergreenChain(scoped.fetch,Date.now,secret);const snapshot=createNativeProductSnapshot(scoped.fetch,Date.now,{parallel:true,manualQuote:true});return {walletChain:createPayWalletChain({tip:chain.tip,mac,fetcher:scoped.fetch,nativeQuotePayerReads:snapshot.payerReads,keeperPayment:walletPin.keeperPayment,expectedPolicy:walletPin.policy,expectedAddress:walletPin.scriptAddress}),snapshot,close:scoped.close};},
      authorize:(phase,p)=>!!nativeManualEndpointMode(env,origin,scope)&&manualOwnerBound(p)&&(['status','pending-status','cancel-unreserved'].includes(phase)||env.DYAD_NATIVE_MANUAL_OWNER_ENABLED==='1'),
      currentSigner:(_phase,p)=>manualOwnerBound(p),
      verifyLocalJournalAttestation:p=>manualOwnerBound(p)&&p.journalDigest===manualJournalDigest(p)}:undefined;
    const finiteCharge=finitePublic&&firstChargeRoute(req); // Signed finite permit required; never global charge.
    const productRelease=oidc&&live&&scope.migrated&&!scope.readOnly&&origin===productParent&&(productReleaseRoute(new URL(req.url),req.method,env)||finiteCharge||finitePublic&&req.method==='GET'&&new URL(req.url).pathname==='/api/v3/pay-wallet/terms')?createProductReleaseParent({env,origin,store}):null;
    if(new URL(req.url).pathname===productReleasePath)return productRelease?productRelease.release(req):Response.json({code:'product-release-paused'},{status:404,headers:{'cache-control':'no-store'}});
    const releaseAccess=await productRelease?.resolve();
    if(productReleaseRoute(new URL(req.url),req.method,env)&&!releaseAccess)return Response.json({code:'product-release-paused'},{status:403,headers:{'cache-control':'no-store'}});
    const productConfig=()=>{
      const p=releaseAccess?.config;
      return p&&oidc&&live&&origin===productParent&&scope.migrated&&!scope.readOnly&&scope.namespace===p.namespace&&scope.path==='dyad-evergreen-autopay-production/'+p.namespace+'/catalog-v1.json'&&(releaseAccess.payAccess===false||walletConfig?.mode==='public'&&walletConfig.writesEnabled!==true&&walletConfig.chargesEnabled!==true)?p:null;
    };
    const nativeProductConfig=productConfig()?{stpOnly:releaseAccess.payAccess===false,current:productConfig,refresh:async()=>releaseAccess.payAccess===true&&await releaseAccess.check('status')?productConfig():null,check:releaseAccess.check,createOwnerApi:createNativeProductParent,stpCurrent:productRelease.stpResolve,createStpOwnerApi:createNativeStpProductParent,stpRuntime:createNativeStpParentRuntime({chain,secret}),snapshot:createNativeProductSnapshot(fetch,Date.now),
      quoteFactory:({mac,deadline})=>{const scoped=createNativeManualQuoteReads({fetcher:fetch,now:Date.now,deadline});const chain=evergreenChain(scoped.fetch,Date.now,secret);const snapshot=createNativeProductSnapshot(scoped.fetch,Date.now,{parallel:true,manualQuote:true});return {walletChain:createPayWalletChain({tip:chain.tip,mac,fetcher:scoped.fetch,nativeQuotePayerReads:snapshot.payerReads,keeperPayment:walletPin.keeperPayment,expectedPolicy:walletPin.policy,expectedAddress:walletPin.scriptAddress}),snapshot,close:scoped.close};},
      proveTerminal:createNativeOwnerTerminal({fetcher:fetch,now:Date.now})}:undefined;
    // Only the exact first-charge request receives this callback. Re-read
    // independently signed release on every keeper phase; no flag-only route.
    const firstChargeRuntime=finiteCharge?async()=>{
      if(!productRelease||!oidc||!finitePublic||origin!==productParent||walletConfig?.mode!=='public'||walletConfig.writesEnabled!==false||walletConfig.chargesEnabled!==false)return null;
      const a=await productRelease.resolve(),c=a?.config,m=a?.record?.manifest;
      if(!a?.payAccess||!c||!m||scope.path!=='dyad-evergreen-autopay-production/'+c.namespace+'/catalog-v1.json'||scope.namespace!==c.namespace||!await a.check('status'))return null;
      return {release:c.release,ownerDigest:c.ownerDigest,namespace:c.namespace,parentDeploymentId:m.parentDeploymentId,parentCommitSha:m.parentCommitSha,mode:c.mode,status:c.status,writes:c.writes};
    }:undefined;
    const productTermsGuard=new URL(req.url).pathname===productTermsPath?await productRelease?.terms(req,releaseAccess):null;
    const nativeTermsAccess=stageTermsAccess??(productTermsGuard?nativeTermsPublicAccess(termsOpts):undefined);
    return createEvergreen({store,partnerConfig,nativeProductConfig,firstChargeRuntime,firstChargePin:firstChargeOperatorPin,productReadIdentity:false,productTermsGuard,nativeManualConfig,nativeHandoffConfig,nativeTermsAccess,nativeStakeQuoteAllowed:nativeStakeQuoteScope(env,origin,walletConfig),secret,verifyProof:verifyWalletProof,verifyStakeProof,chain,autopayFactory,legacyAutopayFactory,keeperAccess,keeperNamespace:scope.namespace,enrollmentAllowed,walletFactory,walletConfig,walletKeeperAccess,walletDeploymentSha:walletConfig?env.VERCEL_GIT_COMMIT_SHA:undefined,preparationRuntime:walletConfig?.mode==='preview'?createWalletPreparationRuntime(fetch):undefined})(req);
  } catch { return unavailable(); }
}

// Server-side aggregate only; merchant wallet credentials never leave this endpoint.
export async function evergreenSubscriptionVolume(){
  const env=process.env;
  const id=storeId(env.DYAD_CATALOG_STORE_ID);
  const forbidden=[env.BLOB_STORE_ID,env.DYAD_GATE_PUBLIC_STORE_ID,env.DYAD_GATE_PREVIEW_STORE_ID].map(storeId);
  if(env.VERCEL_ENV!=='production'||!id||forbidden.includes(id)||env.BLOB_READ_WRITE_TOKEN)throw Error('volume store');
  const oidc=await getVercelOidcToken();
  if(!oidc)throw Error('volume store');
  const scope=evergreenAutopayScope(env,canonical);
  if(!scope.allowed)throw Error('volume scope');
  const store=privateStore(id,oidc,{path:scope.path,initial:scope.migrated?unavailableStore:emptyEvergreen,
    validate:state=>requireMonthlyCatalog(checkEvergreenState(state),scope)});
  const {state}=await store.read();
  const owners=state.shops.filter(observesStake).map(shop=>walletIdentity(shop.address));
  return evergreenChain().volume(owners);
}

// Share only successful public reads across list and detail requests.
let registryPending,registryCache;
function readRegistrySnapshot(){
  if(registryCache?.until>Date.now())return registryCache.data;
  return registryPending??=registryDirectory(koiosRegistrySnapshot).then(data=>{
    registryCache={data,until:Date.now()+5000};
    return data;
  }).finally(()=>{registryPending=undefined});
}
