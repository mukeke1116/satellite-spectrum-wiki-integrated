import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

export async function startDemo(environment={},live=false) {
  const data=await mkdtemp(join(tmpdir(),'satellite-wiki-test-'));
  const reservations=[createServer(),createServer()];
  await Promise.all(reservations.map(server=>new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))));
  const [wikiPort,ragPort]=reservations.map(server=>server.address().port);
  await Promise.all(reservations.map(server=>new Promise(resolve=>server.close(resolve))));
  const env={...process.env};
  if(!live)for(const key of Object.keys(env))if(['DEEPSEEK_','KIMI_','MOONSHOT_','OPENAI_','SATELLITE_MODEL_','SATELLITE_EFFECTIVE_'].some(prefix=>key.startsWith(prefix)))delete env[key];
  const child=spawn(process.execPath,[fileURLToPath(new URL('../server/index.mjs',import.meta.url)),'--dev'],{env:{...env,PORT:'0',WIKI_PORT:String(wikiPort),RAG_PORT:String(ragPort),WIKI_DATA_DIR:data,...(!live?{WIKI_SKIP_ENV_FILE:'true'}:{}),...environment},stdio:['ignore','pipe','pipe']});
  let errors='';child.stderr.on('data',chunk=>errors+=chunk.toString());
  async function close(){if(child.exitCode===null){await new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');setTimeout(()=>{child.kill('SIGKILL');resolve();},5000).unref();});}await rm(data,{recursive:true,force:true});}
  try {
    const base=await new Promise((resolve,reject)=>{let output='';const timer=setTimeout(()=>reject(new Error('Demo 启动超时。'+errors)),15000);child.once('error',reject);child.once('exit',()=>{clearTimeout(timer);reject(new Error('Demo 启动失败。'+errors));});child.stdout.on('data',chunk=>{output+=chunk.toString();const match=output.match(/卫星频规：(http:\/\/127\.0\.0\.1:\d+)/);if(match){clearTimeout(timer);resolve(match[1]);}});});
    return {base,wikiPort,ragPort,close};
  } catch(error){await close();throw error;}
}
export async function request(base,path,body,headers={}) {
  const form=body instanceof FormData;
  const response=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{...(body===undefined||form?{}:{'Content-Type':'application/json'}),...headers},body:body===undefined?undefined:form?body:JSON.stringify(body)});
  return {status:response.status,data:await response.json()};
}
