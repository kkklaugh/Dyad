// Shared exact source-only signer/parent wire. Browser never holds HMAC or issuer keys.
export const productParent='https://stake-to-perk-preprod.vercel.app';
export const productSigner='https://dyad-native-wallet-preprod.vercel.app';
export const productPath='/api/v2/evergreen/native-pay-product';
export const productAudience=productParent+productPath;
export const productHeader='x-dyad-native-pay-product-oidc';
export const productTransportVersion='dyad-native-pay-product-s2s-v1';
export const productPhases=Object.freeze(['quote','ticket','challenge','reserve','attempt','attempt-check','status','stp-quote','stp-ticket','stp-challenge','stp-reserve','stp-attempt','stp-attempt-check','stp-status']);
export const productIdentityKeys=Object.freeze(['owner','credentialId','verificationVersion','sessionBinding','release']);
const need=x=>{if(!x)throw Error('native-pay-product-wire-denied');};
const bytes=x=>new TextEncoder().encode(productCanonical(x));
export function productCanonical(x,depth=0){
 need(depth<24);
 if(x===null||typeof x==='string'||typeof x==='boolean'||Number.isSafeInteger(x))return JSON.stringify(x);
 if(Array.isArray(x))return '['+x.map(v=>productCanonical(v,depth+1)).join(',')+']';
 need(x&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype);
 return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+productCanonical(x[k],depth+1)).join(',')+'}';
}
export const productSignerSignatureBytes=(phase,issuedAt,payload)=>bytes(['dyad-native-pay-product-signer-v1',phase,issuedAt,payload]);
export const productRequestMacBytes=({version,phase,issuedAt,payload})=>bytes([version,phase,issuedAt,payload]);
export const productResponseMacBytes=({version,phase,issuedAt,requestMac,result})=>bytes([version,phase,issuedAt,requestMac,result]);
export const productConsentBytes=({scopeDigest,displayDigest,challengeDigest})=>bytes(['dyad-native-pay-product-consent-v1','preprod',productParent,productSigner,scopeDigest,displayDigest,challengeDigest]);
