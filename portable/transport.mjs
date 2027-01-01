// One provider per process, including epoch parameter caches. Never rewrite SDK calls.
const prefix='https://preprod.koios.rest/api/v1/';
const base=new URL(process.env.STP_KOIOS_BASE||prefix);
if(base.protocol!=='https:'||!base.pathname.endsWith('/')||base.search||base.hash)throw Error('Invalid provider');
export function fetch(url,init){
  if(!String(url).startsWith(prefix))throw Error('Unexpected provider request');
  return globalThis.fetch(base.href+String(url).slice(prefix.length),init);
}
