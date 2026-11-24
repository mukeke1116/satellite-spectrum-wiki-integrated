import {build} from 'esbuild';
import {cp, mkdir} from 'node:fs/promises';
await mkdir('dist', {recursive:true});
await build({entryPoints:{server:'server/index.ts',imports:'server/imports.ts'},outdir:'dist',outExtension:{'.js':'.mjs'},platform:'node',target:'node24',bundle:true,format:'esm',packages:'external'});
await cp('drizzle','dist/migrations',{recursive:true});
