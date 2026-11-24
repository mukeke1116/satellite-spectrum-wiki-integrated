import {mkdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';

const root=resolve(fileURLToPath(new URL('..',import.meta.url)),'rag/hxrag');
const build=resolve(root,'build');
await mkdir(build,{recursive:true});
function run(command,args) {
  const result=spawnSync(command,args,{cwd:root,stdio:'inherit'});
  if(result.error||result.status!==0) {
    console.error(`RAG 构建失败：${result.error?.message||`退出码 ${result.status}`}`);
    process.exit(1);
  }
}
if(process.platform==='win32') {
  run('cmake',['-S',root,'-B',build]);
  run('cmake',['--build',build,'--config','Release']);
} else {
  run(process.env.CXX||'c++',['-std=c++17','-O2','-pthread','-Isrc','-Ithird_party',
    'src/main.cpp','src/config.cpp','src/http_client_posix.cpp','src/rag.cpp','src/server.cpp','-lcurl','-o',resolve(build,'hxrag')]);
}
console.log('RAG 构建完成。');
