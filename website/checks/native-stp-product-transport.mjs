// Exact mounted shared S2S endpoint, only a separately admitted STP scope
// authorizes stp-* phases; Pay scope and malformed or browser calls fail.
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHmac,createHash,sign} from 'node:crypto';
import {createProductEndpoint} from '../core/scripts/native-pay-product-rail.mjs';
import {productParent,productSigner,productAudience,productHeader,productTransportVersion,productSignerSignatureBytes,productRequestMacBytes,productResponseMacBytes} from '../extras/v2.pay-product-transport.mjs';
const h=n=>String(n).repeat(64),now=1800000000000,owner='00'+'1'.repeat(112),key=h('a'),ed=generateKeyPairSync('ed25519'),rsa=generateKeyPairSync('rsa',{modulusLength:2048}),pub=ed.publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('hex'),jwk={...rsa.publicKey.export({format:'jwk'}),kid:'fixture',alg:'RS256',use:'sig'};
const pin={ownerSlug:'fixture',ownerId:'team_'+'T'.repeat(20),signerProjectId:'prj_hmy6aB9OSEPxGFx52cJes1zDKoQp',signerProjectSlug:'dyad-native-wallet-preprod',signerDeploymentId:'dpl_'+'B'.repeat(20),signerOrigin:productSigner,audience:productAudience,signerPublicKey:pub};
const pay={pin,key,ownerDigest:createHash('sha256').update(owner).digest('hex'),release:h('b'),status:true,writes:false,mode:'off'},stake={...pay,release:h('c'),recordDigest:h('d'),writes:true,mode:'active'};
let stp=null,seen=0;
const endpoint=createProductEndpoint({config:pay,current:async()=>pay,stpCurrent:async()=>stp,clock:()=>now,fetcher:async u=>{assert.equal(u,'https://oidc.vercel.com/fixture/.well-known/jwks');return Response.json({keys:[jwk]});},serviceFor:async({phase})=>async(p,x,g)=>{assert.equal(p,phase);await g();seen++;return {phase:p,release:x.release};}});
function jwt(){const iat=Math.floor(now/1000),p={iat,nbf:iat-1,exp:iat+300,iss:'https://oidc.vercel.com/fixture',aud:productAudience,sub:'owner:fixture:project:dyad-native-wallet-preprod:environment:production',owner:'fixture',owner_id:pin.ownerId,project:pin.signerProjectSlug,project_id:pin.signerProjectId,deployment_id:pin.signerDeploymentId,environment:'production'};const b=Buffer.from(JSON.stringify({typ:'JWT',alg:'RS256',kid:jwk.kid})).toString('base64url')+'.'+Buffer.from(JSON.stringify(p)).toString('base64url');return b+'.'+sign('RSA-SHA256',Buffer.from(b),rsa.privateKey).toString('base64url');}
async function call(phase,release,opts={}){
 const p={owner,credentialId:'c'.repeat(43),verificationVersion:'v'.repeat(43),sessionBinding:h('e'),release};
 const sig=sign(null,productSignerSignatureBytes(phase,now,p),ed.privateKey).toString('hex'),wire={version:productTransportVersion,phase,issuedAt:now,payload:{...p,signerSignature:opts.bad?'0'.repeat(128):sig}};
 wire.mac=createHmac('sha256',Buffer.from(key,'hex')).update(productRequestMacBytes(wire)).digest('hex');
 const r=await endpoint(new Request(productAudience,{method:'POST',body:JSON.stringify(wire),headers:{'content-type':'application/json',[productHeader]:jwt(),...(opts.browser?{origin:productParent}:{})}}));
 if(r.ok){const j=await r.json();assert.equal(j.mac,createHmac('sha256',Buffer.from(key,'hex')).update(productResponseMacBytes(j)).digest('hex'));assert.equal(j.requestMac,wire.mac);}
 return r.status;
}
assert.equal(await call('stp-quote',stake.release),403);stp=stake;
assert.equal(await call('stp-quote',pay.release),403);assert.equal(await call('quote',stake.release),403);
assert.equal(await call('stp-quote',stake.release,{bad:true}),403);
assert.equal(await call('stp-quote',stake.release,{browser:true}),403);
assert.equal(await call('stp-quote',stake.release),200);assert.equal(seen,1);
assert.equal(await call('quote',pay.release),403);
stp={...stake,mode:'off',writes:false};
assert.equal(await call('stp-quote',stake.release),403);
assert.equal(await call('stp-status',stake.release),200);assert.equal(seen,2);
console.log('PASS actual mounted shared JWT/JWKS+Ed25519+HMAC S2S endpoint: default off, separate STP release, cross-rail denial, browser/issuer denial, status while writes off.');

import {readFileSync} from 'node:fs';
const runtimeSrc=readFileSync(new URL('../google-src/src/native/runtime.generated.mjs',import.meta.url),'utf8');
const allowMatch=runtimeSrc.match(/opt\.timeoutMs !== void 0 && !\[([^\]]+)\]\.includes\(opt\.timeoutMs\)/);
assert(allowMatch,'createStrictProductHttps timeoutMs allowlist not found');
const allowedTimeouts=new Set(allowMatch[1].split(',').map(s=>Number(s.trim())));
assert(allowedTimeouts.has(15000)&&allowedTimeouts.has(30000)&&allowedTimeouts.has(35000),'createStrictProductHttps must allow 15e3, 30e3, and 35e3');
const transportMatch=runtimeSrc.match(/function productTransport[\s\S]*?(const timeoutMs = [^;]+;)/);
assert(transportMatch,'productTransport timeoutMs computation not found');
const usedTimeouts=(transportMatch[1].match(/\b\d+(?:e\d+)?\b/gi)??[]).map(Number);
assert(usedTimeouts.length>0,'no timeout literals found in productTransport');
for(const ms of usedTimeouts)assert(allowedTimeouts.has(ms),`productTransport timeoutMs ${ms} missing from createStrictProductHttps allowlist`);
console.log('PASS createStrictProductHttps timeout allowlist covers all productTransport timeoutMs values (including 30e3 and 35e3).');
