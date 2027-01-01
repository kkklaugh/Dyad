import {build} from 'esbuild';
await build({entryPoints:['index.mjs'],outfile:'stp.mjs',platform:'node',format:'esm',bundle:true,
  packages:'external',inject:['transport.mjs']});
