import * as sdk from '@vercel/blob';
import {getVercelOidcToken} from '@vercel/oidc';
import {verifyWalletProof} from '../../../gate/dyad-preprod-gate/api/wallet-proof.mjs';
import {inspectPlan,recoverListedPlan} from './merchant-setup.mjs';
import {checkDirectoryState,createDirectory} from './directory-core.mjs';
import {createRequestBlobStore} from './blob-cas.mjs';

export function privateStore(storeId,oidcToken,{path='dyad-preprod-catalog/catalog-v1.json',
  initial=()=>({version:1,entries:[],consumed:[]}),validate=checkDirectoryState}={}) {
  return createRequestBlobStore(sdk,{access:'private',storeId,oidcToken},{path,initial,validate});
}

const publicOrigin = 'https://stake-to-perk-preprod.vercel.app';
const directoryPath = '/api/v2/directory';
const offerPath=directoryPath+'/offer';
const readPath=path=>path===directoryPath||path===offerPath;
const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const unavailable = () => Response.json({code:'directory-unavailable'},{status:503,headers});
const readOnly = () => Response.json({code:'directory-read-only'},{status:405,headers:{...headers,Allow:'GET'}});

export async function sharedDirectory(req) {
  const url = new URL(req.url);
  const {VERCEL_ENV,DYAD_CATALOG_STORE_ID:storeId,DYAD_CATALOG_SIGNING_SECRET:secret} = process.env;
  if (VERCEL_ENV==='preview') {
    if (req.method!=='GET' || !readPath(url.pathname)) return readOnly();
    try {
      if(url.pathname===offerPath){
        const policy=url.searchParams.get('policy')??'';
        if(!/^[a-f0-9]{56}$/.test(policy)) return Response.json({code:'bad-request'},{status:400,headers});
        const upstream=await fetch(publicOrigin+offerPath+'?policy='+policy,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(25000)});
        const data=await upstream.json();
        return Response.json(data,{status:upstream.status,headers});
      }
      const upstream = await fetch(publicOrigin+directoryPath,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(5000)});
      if (!upstream.ok) return unavailable();
      const {network,listings} = await upstream.json();
      if (network!=='preprod' || !Array.isArray(listings) || listings.length>48) return unavailable();
      return Response.json({network,writable:false,listings:listings.map(({
        policy,publicationTxHash,publicationBlock,minimum,merchantId,merchantName,planName
      })=>({policy,publicationTxHash,publicationBlock,minimum,merchantId,merchantName,planName}))},{headers});
    } catch { return unavailable(); }
  }
  if (VERCEL_ENV!=='production' ||
      !/^(?:store_)?[A-Za-z0-9_-]{8,80}$/.test(storeId??'') || !/^[a-f0-9]{64}$/.test(secret??'') ||
      [process.env.BLOB_STORE_ID,process.env.DYAD_GATE_PUBLIC_STORE_ID,process.env.DYAD_GATE_PREVIEW_STORE_ID]
       .some(id=>id && id.replace(/^store_/,'')===storeId.replace(/^store_/,''))) return unavailable();
  if ((req.method!=='GET' || !readPath(url.pathname)) && url.origin!==publicOrigin) return readOnly();
  try {
    const oidcToken = await getVercelOidcToken();
    if (!oidcToken) return unavailable();
    const directory = createDirectory({store:privateStore(storeId,oidcToken),secret:Buffer.from(secret,'hex'),
      verifyProof:verifyWalletProof,inspectPlan,recoverListedPlan});
    const response=await directory(req);
    if (req.method!=='GET' || url.pathname!==directoryPath || !response.ok) return response;
    return Response.json({...await response.json(),writable:url.origin===publicOrigin},{headers});
  } catch { return unavailable(); }
}
