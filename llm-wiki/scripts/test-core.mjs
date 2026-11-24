import { build } from 'esbuild';
import fs from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
await fs.mkdir('.test-output/tests',{recursive:true});
await build({entryPoints:['tests/wiki-core.test.ts'],outfile:'.test-output/tests/wiki-core.test.mjs',bundle:true,platform:'node',format:'esm',packages:'external'});
const r=spawnSync(process.execPath,['--test','.test-output/tests/wiki-core.test.mjs'],{stdio:'inherit'});
process.exitCode=r.status??1;
