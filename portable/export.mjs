// Create a source distribution. Never copy an environment file or deployment tree.
import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const out=resolve(process.argv[2]);
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
function blueprint(file,sha){
  const bytes=readFileSync(file);
  if(createHash('sha256').update(bytes).digest('hex')!==sha)throw Error('Check blueprint version: '+file);
  return JSON.parse(bytes);
}
const main=blueprint('blueprint/plutus.json','7badafb93880497574f9f773175fe8401d9d2e1de9c50be63f107b5edfb8ca7f');
const reward=blueprint('experiments/reward-rights/plutus.json','eb87311bfb4272bf447d84848a3ae78ddadd8a31564bc99128bfc6244900029b');
mkdirSync(out);
for(const dir of ['scripts','src','worker-beta'])mkdirSync(out+'/'+dir);
function copy(from,files,to=''){
  for(const file of files.split(' '))copyFileSync(from+'/'+file,out+'/'+to+file);
}
copy('off-chain','package-lock.json');
const {name,version,type,dependencies,devDependencies,engines}=JSON.parse(readFileSync('off-chain/package.json'));
writeFileSync(out+'/package.json',JSON.stringify({name,version,type,dependencies,devDependencies,engines,private:true,scripts:{build:'node build.mjs',test:'node check.mjs'}}));
copy('off-chain/src','subscription.ts snapshot.ts contract.ts','src/');
copy('website/recovery/worker-beta','unsigned-preprod.ts evergreen-preprod.ts pay-preprod.ts','worker-beta/');
copy('off-chain/scripts','merchant-registry.mjs','scripts/');
copy('website/core/scripts','registry-tx.mjs reward-tx.mjs registry-position.mjs evergreen-policy.mjs evergreen-chain.mjs evergreen-volume-core.mjs protocol-api.mjs evidence-api.mjs membership-evidence.mjs registry-guard.mjs autopay-assemble-guard.mjs','scripts/');
copy('website/extras','merchant.registry.mjs merchant.protocol.mjs v2.subscription.mjs v2.evidence.mjs','scripts/');
copy('website','membership-evidence.schema.json');
copy('portable','build.mjs transport.mjs index.mjs check.mjs vectors.json');
writeFileSync(out+'/src/blueprint.generated.ts','export const bundledBlueprint='+JSON.stringify(main));
writeFileSync(out+'/scripts/registry-blueprint.mjs','export default '+JSON.stringify({validators:main.validators.filter(v=>v.title.startsWith('merchant_registry.'))}));
writeFileSync(out+'/scripts/reward-blueprint.mjs','export default '+JSON.stringify(reward.validators.filter(v=>['terminal.lifecycle.mint','terminal.routing.publish'].includes(v.title))));
