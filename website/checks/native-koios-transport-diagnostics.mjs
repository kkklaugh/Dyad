import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {diagnoseNativeKoiosTransport} from '../core/scripts/native-koios-transport-diagnostics.mjs';

let time=0,fetches=0,opened=0;
const response=()=>Response.json([{block_time:1655684200,abs_slot:1000}]);
const fetcher=async (url,init)=>{
 assert.equal(url,'https://preprod.koios.rest/api/v1/tip');
 assert.deepEqual([init.method,init.cache,init.credentials,init.redirect],['GET','no-store','omit','error']);
 fetches++;time+=5;return response();
};
const request=(opts,onResponse)=>{
 assert.equal(opts.hostname,'preprod.koios.rest');
 assert.equal(opts.path,'/api/v1/tip');assert.equal(opts.agent,false);assert.equal(opts.method,'GET');
 opened++;const req=new EventEmitter();
 req.end=()=>{
  const socket=new EventEmitter();
  req.emit('socket',socket);
  time+=1;socket.emit('lookup',null);
  time+=2;socket.emit('connect');
  time+=3;socket.emit('secureConnect');
  const res=new EventEmitter();res.statusCode=200;res.headers={'content-type':'application/json'};
  time+=4;onResponse(res);res.emit('data',Buffer.from('[]'));
  time+=5;res.emit('end');
 };
 return req;
};
const common={budgetMs:8000,fetcher,request,now:()=>time,wall:()=>1655684201000};
const direct=await diagnoseNativeKoiosTransport({...common,env:{}});
assert.deepEqual(direct.socket,{result:'ok',status:200,lookupMs:1,tcpMs:3,tlsMs:6,headersMs:10,totalMs:15});
assert.equal(direct.first.tipAgeSeconds,1);
assert(direct.repeat);
const proxied=await diagnoseNativeKoiosTransport({...common,env:{HTTPS_PROXY:'fixture://no-direct-request'}});
assert.equal(proxied.socket.result,'proxy-attribution-unavailable');
assert.equal(opened,1);
assert.equal(fetches,4);
const timeout=await diagnoseNativeKoiosTransport({...common,env:{HTTPS_PROXY:'set'},fetcher:async(_url,{signal})=>{
 await new Promise(resolve=>{const keepLoopAlive=setTimeout(resolve,1500);signal.addEventListener('abort',()=>{clearTimeout(keepLoopAlive);resolve();},{once:true});});
 signal.throwIfAborted();
},budgetMs:1000});
assert.equal(timeout.first.result,'timeout');
assert.equal(timeout.first.headersMs,null);
assert.equal(timeout.repeat,null);
assert.deepEqual(await diagnoseNativeKoiosTransport({...common,budgetMs:500}),{result:'insufficient-budget'});
console.log('Native Koios transport diagnostics: fixed GET, socket milestones, no direct request with proxy, fetch header timeout, fixed budget.');
