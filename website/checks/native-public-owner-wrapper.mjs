// Actual assembled public wrapper, synthetic env with no credentials, no network.
import assert from 'node:assert/strict';
const parent='https://stake-to-perk-preprod.vercel.app';
for(const key of Object.keys(process.env))if(/^(?:DYAD_|BLOB_|VERCEL_)/.test(key))delete process.env[key];
Object.assign(process.env,{VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_PROJECT_ID:'prj_EYivUZaVUygMTVNrrihY5OFMLzhj'});
const {default:app}=await import('../dist/index.js');
const call=async(path,method='GET')=>{const r=await app.fetch(new Request(parent+path,{method,headers:method==='POST'?{'content-type':'application/json',origin:parent}:{},...(method==='POST'?{body:'{}'}:{})}),{},{});return {http:r.status,body:await r.json()};};
const typed=await call('/api/v2/evergreen/native-pay-product','POST');assert([403,404,503].includes(typed.http));assert(['native-pay-product-paused','product-release-paused','directory-unavailable'].includes(typed.body.code));
const release=await call('/api/v2/evergreen/native-pay-product-release','POST');assert([403,404,503].includes(release.http));assert(['native-pay-product-paused','product-release-paused','directory-unavailable'].includes(release.body.code));
for(const path of ['/api/v2/evergreen','/api/v2/evergreen/challenge','/api/partner/v1/check']){
 const x=await call(path,path.endsWith('challenge')||path.endsWith('check')?'POST':'GET');assert.notEqual(x.body.code,'native-manual-isolation-paused');assert.notEqual(x.body.code,'native-pay-product-paused');
}
console.log('PASS assembled canonical public wrapper keeps native typed release default off; ordinary V2/Partner routes never frozen by product isolation, no live credentials or network.');

// Actual outer Vercel production entry, not just the assembled inner app.
// Without real catalog credentials originless typed requests reach the
// exact downstream denial; browser and wrong-origin routes remain denied.
const {default:outer}=await import('../runtime/production.mjs');
for(const path of ['/api/v2/evergreen/native-pay-product','/api/v2/evergreen/native-pay-product-release']){
 const x=await outer.fetch(new Request(parent+path,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}));assert([403,404,503].includes(x.status));const body=await x.json();assert(['directory-unavailable','product-release-paused','native-pay-product-paused'].includes(body.code));
 const browser=await outer.fetch(new Request(parent+path,{method:'POST',headers:{'content-type':'application/json',origin:parent},body:'{}'}));assert.equal(browser.status,403);assert.equal((await browser.json()).code,'native-pay-product-denied');
 const wrong=await outer.fetch(new Request('https://immutable.vercel.app'+path,{method:'POST',headers:{'content-type':'application/json'},body:'{}'}));assert.equal(wrong.status,403);
}
console.log('PASS actual outer production wrapper admits only exact canonical originless typed routes to inner authentication.');
