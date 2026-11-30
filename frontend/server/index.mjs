import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile, stat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve, dirname, extname, sep} from 'node:path';
import {loadEnvFile} from 'node:process';
import {randomBytes} from 'node:crypto';
import {parseFile,parseURL,MAX_FILE_BYTES} from '@satellite/llm-wiki/imports';
import {requestRag} from '@satellite/rag';
import {resolveModelConfig} from './model-config.mjs';

const frontend=resolve(dirname(fileURLToPath(import.meta.url)),'..'),root=resolve(frontend,'..');
if(existsSync(resolve(root,'.env.local'))&&process.env.WIKI_SKIP_ENV_FILE!=='true')loadEnvFile(resolve(root,'.env.local'));
const modelConfig=resolveModelConfig(process.env);
const dev=process.argv.includes('--dev'),port=Number(process.env.PORT||5173),wikiPort=Number(process.env.WIKI_PORT||8787),ragPort=Number(process.env.RAG_PORT||8790);
const dataDir=resolve(process.env.WIKI_DATA_DIR||resolve(root,'llm-wiki/.wiki-data'));
const childEnv={...process.env};
for(const key of ['DEEPSEEK_API_KEY','KIMI_API_KEY','MOONSHOT_API_KEY','OPENAI_API_KEY','SATELLITE_EFFECTIVE_API_KEY'])delete childEnv[key];
const wiki=spawn(process.execPath,[resolve(root,'llm-wiki/dist/server.mjs')],{cwd:resolve(root,'llm-wiki'),env:{...childEnv,PORT:String(wikiPort),HOST:'127.0.0.1',WIKI_DATA_DIR:dataDir,
  SATELLITE_EFFECTIVE_MODEL:'true',SATELLITE_EFFECTIVE_PROVIDER:modelConfig.provider,SATELLITE_EFFECTIVE_BASE_URL:modelConfig.baseUrl,
  SATELLITE_EFFECTIVE_MODEL_NAME:modelConfig.model,SATELLITE_EFFECTIVE_API_KEY:modelConfig.apiKey},stdio:['ignore','pipe','pipe']});
let vite,server,rag,stopping=false;
async function stop(code=0) {
  if(stopping)return;stopping=true;
  server?.close();server?.closeAllConnections();
  await vite?.close();
  await Promise.all([wiki,rag].filter(Boolean).map(child=>child.exitCode===null?new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM');setTimeout(()=>{child.kill('SIGKILL');resolve();},3000).unref();}):undefined));
  process.exitCode=code;
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>void stop());
try {
  await new Promise((resolveReady,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Wiki 服务启动超时。')),10000);let output='';
    wiki.once('error',reject);wiki.once('exit',code=>{clearTimeout(timer);reject(new Error(`Wiki 服务启动失败（${code}）。`));});
    wiki.stdout.on('data',chunk=>{output+=chunk.toString();if(output.includes('Radio Wiki ready')){clearTimeout(timer);resolveReady();}});
    wiki.stderr.on('data',chunk=>process.stderr.write(chunk));
  });
  const config=JSON.parse(await readFile(resolve(dataDir,'runtime.json'),'utf8'));
  const token=process.env.WIKI_ADMIN_TOKEN||config.WIKI_ADMIN_TOKEN;
  wiki.on('exit',()=>{if(!stopping){console.error('Wiki 服务已停止。');void stop(1);}});
  const ragToken=randomBytes(32).toString('hex'),ragRoot=resolve(root,'rag/hxrag');
  const ragBinary=process.platform==='win32'
    ? [resolve(ragRoot,'build/Release/hxrag.exe'),resolve(ragRoot,'build/hxrag.exe')].find(existsSync)
    : resolve(ragRoot,'build/hxrag');
  if(!ragBinary||!existsSync(ragBinary))throw new Error('RAG 尚未构建，请先运行 npm run build。');
  rag=spawn(ragBinary,['--config',resolve(dataDir,'rag.json'),'serve'],{cwd:ragRoot,env:{...childEnv,
    RAG_PORT:String(ragPort),RAG_DATA_DIR:process.env.RAG_DATA_DIR||resolve(dataDir,'rag-local'),RAG_SERVICE_TOKEN:ragToken,
    RAG_INCLUDE_SOURCES:'true',WIKI_BASE_URL:`http://127.0.0.1:${wikiPort}/api/wiki`,WIKI_RAG_TOKEN:token,
    RAG_MODEL_PROVIDER:modelConfig.provider,MOONSHOT_API_KEY:modelConfig.apiKey,KIMI_BASE_URL:modelConfig.baseUrl,KIMI_MODEL:modelConfig.model
  },stdio:['ignore','pipe','pipe']});
  await new Promise((resolveReady,reject)=>{
    const timer=setTimeout(()=>reject(new Error('RAG 服务启动超时。')),30000);let output='';
    rag.once('error',reject);rag.once('exit',code=>{clearTimeout(timer);reject(new Error(`RAG 服务启动失败（${code}）。`));});
    rag.stdout.on('data',chunk=>{output+=chunk.toString();if(output.includes('HXrag 已启动')){clearTimeout(timer);resolveReady();}});
    rag.stderr.on('data',chunk=>process.stderr.write(chunk));
  });
  rag.on('exit',()=>{if(!stopping){console.error('RAG 服务已停止。');void stop(1);}});
  const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
  async function body(req,limit=MAX_FILE_BYTES+1024*1024) {
    const chunks=[];let size=0;
    for await(const chunk of req){size+=chunk.length;if(size>limit)throw Object.assign(new Error(limit===MAX_FILE_BYTES+1024*1024?'文件超过 20 MB。':'请求过大。'),{status:413});chunks.push(chunk);}
    return Buffer.concat(chunks);
  }
  const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
  server=createServer(async(req,res)=>{
    try {
      const host=req.headers.host||'';
      if(!/^((127\.0\.0\.1|localhost)(:\d+)?)$/.test(host))return json(res,{error:'请求地址无效。'},403);
      const origin=`http://${host}`,url=new URL(req.url,origin);
      if(url.pathname.startsWith('/api/')) {
        if(req.headers.origin&&req.headers.origin!==origin)return json(res,{error:'请求来源无效。'},403);
        if(url.pathname.startsWith('/api/wiki/')) {
          const headers={'Authorization':`Bearer ${token}`};
          if(req.headers['content-type'])headers['Content-Type']=req.headers['content-type'];
          const upstream=await fetch(`http://127.0.0.1:${wikiPort}${url.pathname}${url.search}`,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:await body(req,2000000)}:{}),signal:AbortSignal.timeout(['/api/wiki/generate','/api/wiki/chat'].includes(url.pathname)?400000:150000),redirect:'error'});
          res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type')||'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
          return res.end(Buffer.from(await upstream.arrayBuffer()));
        }
        if((url.pathname==='/api/rag/status'&&req.method==='GET')||
          (['/api/rag/chat','/api/rag/retrieve','/api/rag/sync'].includes(url.pathname)&&req.method==='POST')) {
          const payload=req.method==='POST'?await body(req,2000000):undefined;
          let upstream;
          try {
            upstream=await requestRag({port:ragPort,token:ragToken,path:url.pathname,method:req.method,payload});
          } catch {throw Object.assign(new Error('无法连接 RAG 服务。'),{status:502});}
          res.writeHead(upstream.status,{'Content-Type':upstream.headers.get('content-type')||'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
          return res.end(Buffer.from(await upstream.arrayBuffer()));
        }
        if(url.pathname==='/api/import/file'&&req.method==='POST') {
          const request=new Request(origin+url.pathname,{method:'POST',headers:{'Content-Type':req.headers['content-type']||''},body:await body(req)});
          let form;try{form=await request.formData();}catch{return json(res,{error:'文件格式不正确。'},400);}
          const file=form.get('file');if(!file||typeof file==='string')return json(res,{error:'请选择文件。'},400);
          return json(res,await parseFile(Buffer.from(await file.arrayBuffer()),file.name,file.type));
        }
        if(url.pathname==='/api/import/url'&&req.method==='POST') {
          let input;try{input=JSON.parse((await body(req,10000)).toString());}catch{return json(res,{error:'链接格式不正确。'},400);}
          if(typeof input.url!=='string'||input.url.length>4000)return json(res,{error:'请输入完整链接。'},400);
          return json(res,await parseURL(input.url));
        }
        return json(res,{error:'接口不存在。'},404);
      }
      if(url.pathname==='/healthz')return json(res,{ok:true});
      if(dev)return vite.middlewares(req,res,()=>json(res,{error:'页面不存在。'},404));
      if(!['GET','HEAD'].includes(req.method))return json(res,{error:'页面不存在。'},404);
      const directory=resolve(frontend,'dist'),file=resolve(directory,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));
      if(!file.startsWith(directory+sep))return json(res,{error:'页面不存在。'},404);
      try {if(!(await stat(file)).isFile())throw new Error();const content=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':file.endsWith('.html')?'no-cache':'public, max-age=3600'});res.end(req.method==='HEAD'?undefined:content);}
      catch {json(res,{error:'页面不存在。'},404);}
    } catch(error) {if(!res.headersSent)json(res,{error:error.status?error.message:'操作失败，请重试。'},Number(error.status)||500);else res.end();}
  });
  server.requestTimeout=200000;
  if(dev){const {createServer:createViteServer}=await import('vite');vite=await createViteServer({root:frontend,server:{middlewareMode:true,hmr:{server}},appType:'spa'});}
  await new Promise((resolveReady,reject)=>{server.once('error',reject);server.listen(port,'127.0.0.1',resolveReady);});
  console.log(`卫星频规：http://127.0.0.1:${server.address().port}`);
} catch(error) {console.error(error.message);await stop(1);}
