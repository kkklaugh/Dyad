// Actual assembled public wrapper, synthetic env with no credentials, no network.
import assert from 'node:assert/strict';
const parent='https://stake-to-perk-preprod.vercel.app';
for(const key of Object.keys(process.env))if(/^(?:DYAD_|BLOB_|VERCEL_)/.test(key))delete process.env[key];
Object.assign(process.env,{VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_PROJECT_ID:'prj_EYivUZaVUygMTVNrrihY5OFMLzhj'});
const {default:app}=await import('../dist/index.js');
const call=async(path,method='GET')=>{const r=await app.fetch(new Request(parent+path,{method,headers:method==='POST'?{'content-type':'application/json',origin:parent}:{},...(method==='POST'?{body:'{}'}:{})}),{},{});return {http:r.status,body:await r.json()};};
const typed=await call('/api/v2/evergreen/native-pay-product','POST');assert.equal(typed.http,404);assert.equal(typed.body.code,'native-pay-product-paused');
const release=await call('/api/v2/evergreen/native-pay-product-release','POST');assert.equal(release.http,404);
for(const path of ['/api/v2/evergreen','/api/v2/evergreen/challenge','/api/partner/v1/check']){
 const x=await call(path,path.endsWith('challenge')||path.endsWith('check')?'POST':'GET');assert.notEqual(x.body.code,'native-manual-isolation-paused');assert.notEqual(x.body.code,'native-pay-product-paused');
}
console.log('PASS assembled canonical public wrapper keeps native typed release default off; ordinary V2/Partner routes never frozen by product isolation, no live credentials or network.');
