import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHmac} from 'node:crypto';
import {issueWikiToken} from '../examples/team/issue-token.mjs';
const dir=await mkdtemp(join(tmpdir(),'radio-wiki-team-'));
let service,upstream,checks=0;
function ok(label){console.log('PASS '+label);checks++;}
async function start(){
  service=spawn(process.execPath,['dist/server.mjs'],{env:{...process.env,WIKI_DATA_DIR:dir,PORT:'18787',WIKI_ALLOW_LOCAL_UPSTREAM:'true',WIKI_ALLOWED_ORIGINS:'https://frontend.example'},stdio:['ignore','pipe','pipe']});
  let output='';service.stdout.on('data',b=>output+=b);service.stderr.on('data',b=>output+=b);
  await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(new Error(output||'Startup timeout')),10000);service.on('exit',code=>{clearTimeout(t);reject(new Error(`Startup exited ${code}: ${output}`));});service.stdout.on('data',()=>{if(output.includes('Radio Wiki ready')){clearTimeout(t);resolve();}});});
}
async function stop(){const p=service;if(p&&!p.killed){await new Promise(resolve=>{p.once('exit',resolve);p.kill('SIGTERM');});}}
const base='http://127.0.0.1:18787/api/wiki/';
async function call(path,body,token,method,headers={}){
  const response=await fetch(base+path,{method:method||(body===undefined?'GET':'POST'),headers:{...(body===undefined?{}:{'Content-Type':'application/json'}),...(token?{Authorization:'Bearer '+token}:{}),...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const data=response.status===204?{}:await response.json();return {status:response.status,data,headers:response.headers};
}
try{
  await start();
  const conf=JSON.parse(await readFile(join(dir,'runtime.json'),'utf8')),admin=conf.WIKI_ADMIN_TOKEN,rag=conf.WIKI_RAG_TOKEN;
  const jwt=role=>issueWikiToken({sub:'qa-'+role,name:'Test '+role,role},conf.WIKI_JWT_SECRET);
  const editor=jwt('editor'),reviewer=jwt('reviewer'),viewer=jwt('viewer');
  assert.equal((await call('snapshot')).status,401);
  assert.equal((await call('snapshot',undefined,undefined,undefined,{'oai-authenticated-user-id':'spoof','oai-authenticated-user-email':'fake@example.com'})).status,401);ok('Independent auth rejects missing tokens and spoofed ChatGPT headers');
  assert.equal((await call('snapshot',undefined,admin)).status,200);assert.equal((await call('auth/me',undefined,editor)).data.user.role,'editor');ok('Admin token and standard HS256 team JWT authenticate without ChatGPT');
  const wrong=issueWikiToken({sub:'x',role:'admin'},'x'.repeat(32));assert.equal((await call('snapshot',undefined,wrong)).status,401);
  const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
  const expiredInput=enc({alg:'HS256',typ:'JWT'})+'.'+enc({sub:'x',role:'admin',aud:'radio-wiki',iat:1,exp:2});
  const expired=expiredInput+'.'+createHmac('sha256',conf.WIKI_JWT_SECRET).update(expiredInput).digest('base64url');
  assert.equal((await call('snapshot',undefined,expired)).status,401);ok('Wrong signatures and expired JWTs rejected');
  const login=await call('auth/session',{token:admin});assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/HttpOnly/);assert.match(login.headers.get('set-cookie'),/SameSite=Lax/);
  assert.equal((await call('snapshot',undefined,undefined,undefined,{Cookie:login.headers.get('set-cookie').split(';')[0]})).status,200);ok('Standalone login establishes HttpOnly session cookie');
  assert.equal((await call('snapshot',undefined,rag)).status,403);assert.equal((await call('settings',{},editor,'PUT')).status,403);assert.equal((await call('documents',{},viewer)).status,403);ok('RAG, editor and viewer scopes enforced server-side');
  assert.equal((await call('snapshot',undefined,admin,undefined,{Origin:'https://evil.example'})).status,403);
  const cors=await call('snapshot',undefined,undefined,'OPTIONS',{Origin:'https://frontend.example'});assert.equal(cors.status,204);assert.equal(cors.headers.get('access-control-allow-origin'),'https://frontend.example');
  assert.equal((await call('snapshot',undefined,editor,undefined,{Origin:'https://frontend.example'})).status,200);ok('Exact-origin CORS preflight and authenticated cross-origin access');
  const source={id:'reg-001',title:'Integration test source',content:'这是联调测试资料，不是真实法规。设备参数和适用条件必须依据完整原文进行核验。',country:'测试地区',kind:'测试原文',sourceUrl:'https://official.example/rule',version:'v1',effectiveDate:'2026-01-01'};
  const sync=await call('sources/sync',{namespace:'qa-regulations',documents:[source]},editor);assert.equal(sync.status,200);let doc=sync.data.documents[0];assert.equal(doc.externalId,'reg-001');assert.equal(doc.reviewStatus,'pending');
  assert.equal((await call('documents',{...doc,reviewStatus:'verified'},editor)).status,403);
  doc=(await call('documents',{...doc,reviewStatus:'verified'},reviewer)).data;
  const again=await call('sources/sync',{namespace:'qa-regulations',documents:[source]},editor);assert.equal(again.data.documents[0].id,doc.id);assert.equal(again.data.documents[0].reviewStatus,'verified');ok('Backend push preserves source IDs and idempotent sync keeps review state');
  let page=(await call('pages',{title:'QA Wiki',content:'这个专题只用于测试模块集成，不是任何国家的正式法规结论。[1]',country:'测试地区',topic:'测试',citations:[{sourceId:doc.id,quote:'设备参数和适用条件必须依据完整原文进行核验。',section:'正文'}]},editor)).data;
  assert.equal((await call('knowledge',undefined,rag)).data.records.length,0);
  assert.equal((await call('pages',{...page,expectedRevision:page.revision,status:'published'},editor)).status,403);
  page=(await call('pages',{...page,expectedRevision:page.revision,status:'published'},reviewer)).data;assert.equal(page.status,'published');
  const full=await call('knowledge?limit=1',undefined,rag);assert.equal(full.status,200);assert.equal(full.data.records[0].citations[0].document_id,'reg-001');assert.equal(full.data.records[0].citations[0].source_namespace,'qa-regulations');
  assert.equal((await call('knowledge/'+page.id,undefined,rag)).status,200);let cursor=full.data.snapshot_cursor;ok('Only reviewed, verified knowledge exports with stable original citations');
  const rev=page.revision;
  page=(await call('pages',{...page,expectedRevision:page.revision,status:'archived'},editor)).data;
  const changes=await call('knowledge/changes?cursor='+cursor+'&limit=1',undefined,rag);assert.equal(changes.data.changes[0].operation,'remove');assert.equal(changes.data.changes[0].id,'wiki:'+page.id);cursor=changes.data.next_cursor;
  assert.equal((await call('knowledge/'+page.id,undefined,rag)).status,404);ok('Archive emits durable remove and hides detail from RAG');
  const conflict=await call('pages',{...page,expectedRevision:rev},editor);assert.equal(conflict.status,409);ok('Optimistic revision locking prevents overwriting teammate edits');
  page=(await call('pages',{...page,expectedRevision:page.revision,status:'published'},reviewer)).data;
  assert.equal((await call('knowledge/changes?cursor='+cursor,undefined,rag)).data.changes.at(-1).operation,'upsert');
  cursor=(await call('knowledge',undefined,rag)).data.snapshot_cursor;
  doc=(await call('documents',{...doc,content:doc.content+'原文现已发生版本变化。',reviewStatus:'verified'},reviewer)).data;assert.equal(doc.reviewStatus,'pending');
  const stale=await call('knowledge/changes?cursor='+cursor,undefined,rag);assert.equal(stale.data.changes.at(-1).operation,'remove');assert.equal(stale.data.changes.at(-1).reason,'source_updated');assert.equal((await call('knowledge',undefined,rag)).data.records.length,0);ok('Source changes atomically invalidate RAG knowledge and emit removal');
  assert.equal((await call('knowledge/changes?cursor=999999',undefined,rag)).status,409);assert.equal((await call('knowledge?limit=0',undefined,rag)).status,400);ok('Invalid cursors and limits fail safely');
  // Exercise a non-GPT model over real HTTP, not a local fake response in the Wiki service.
  let sawAuthorization=false;
  upstream=createServer(async(req,res)=>{let raw='';for await(const c of req)raw+=c;sawAuthorization=req.headers.authorization==='Bearer mock-provider-key';const input=JSON.parse(raw);const task=input.messages.find(m=>m.role==='user').content;let output='OK';if(task.startsWith('{')){const p=JSON.parse(task),s=p.sources[0];output=JSON.stringify({content:'这是由其他兼容模型接口返回的联调草稿，仅用于验证系统流程，不是正式法律结论。[1]',citations:[{sourceId:s.sourceId,quote:'设备参数和适用条件必须依据完整原文进行核验。',section:'正文'}]});}res.setHeader('Content-Type','application/json');res.end(JSON.stringify({choices:[{message:{content:output}}]}));});
  await new Promise(resolve=>upstream.listen(18788,'127.0.0.1',resolve));
  const config=await call('settings',{model:{baseUrl:'http://127.0.0.1:18788/v1',model:'other-vendor-model',apiKey:'mock-provider-key',temperature:0.2}},admin,'PUT');assert.equal(config.status,200);assert.equal(config.data.model.keyConfigured,true);assert(!JSON.stringify(config.data).includes('mock-provider-key'));
  assert.equal((await call('model/test',{},admin)).status,200);
  const generated=await call('generate',{title:'Other model draft',sourceIds:[doc.id]},editor);assert.equal(generated.status,200);assert.equal(generated.data.status,'draft');assert(sawAuthorization);ok('Custom non-GPT compatible API performs real model call and validates generated citations');
  const recordCount=(await call('snapshot',undefined,admin)).data.pages.length;
  await stop();await start();assert.equal((await call('snapshot',undefined,admin)).data.pages.length,recordCount);ok('Database, encrypted settings and credentials survive restart');
  assert.equal((await call('model/test',{},admin)).status,200);ok('Saved provider secret decrypts after restart');
  const snapshot=JSON.stringify((await call('snapshot',undefined,admin)).data);for(const secret of [admin,rag,conf.WIKI_JWT_SECRET,conf.WIKI_ENCRYPTION_KEY,'mock-provider-key'])assert(!snapshot.includes(secret));ok('No service or provider secrets leak through snapshot');
  doc=(await call('documents',{...doc,reviewStatus:'verified'},reviewer)).data;
  async function makePage(id){const p=(await call('pages',{id,title:'Pagination '+id,content:'这是用于测试分页和同步游标的专题内容，不是正式法规结论。[1]',country:'测试地区',topic:'测试',citations:[{sourceId:doc.id,quote:'设备参数和适用条件必须依据完整原文进行核验。',section:'正文'}]},editor)).data;return (await call('pages',{...p,expectedRevision:p.revision,status:'published'},reviewer)).data;}
  const p1=await makePage('page-a'),p2=await makePage('page-b');
  const first=(await call('knowledge?limit=1',undefined,rag)).data;assert(first.next_cursor);const watermark=first.snapshot_cursor;
  const p0=await makePage('page-0'); // New ID before the scan cursor must still arrive via the feed.
  const second=(await call('knowledge?limit=1&cursor='+encodeURIComponent(first.next_cursor),undefined,rag)).data;assert.equal(second.snapshot_cursor,watermark);assert.equal(second.records[0].page_id,p2.id);
  const after=(await call('knowledge/changes?cursor='+watermark,undefined,rag)).data;assert(after.changes.some(c=>c.operation==='upsert'&&c.record.page_id===p0.id));ok('Full pagination holds watermark and replays concurrent insertions before scan cursor');
  const scope=(await call('knowledge?country='+encodeURIComponent('测试地区'),undefined,rag)).data;
  let moved=(await call('pages',{...p1,expectedRevision:p1.revision,country:'其他地区',status:'published'},reviewer)).data;assert.equal(moved.status,'draft');
  moved=(await call('pages',{...moved,expectedRevision:moved.revision,status:'published'},reviewer)).data;
  const scopedChanges=(await call('knowledge/changes?cursor='+scope.snapshot_cursor+'&country='+encodeURIComponent('测试地区'),undefined,rag)).data;assert(scopedChanges.changes.some(c=>c.id==='wiki:'+p1.id&&c.operation==='remove'));ok('Country changes require review and remove records from former RAG scope');
  cursor=(await call('knowledge',undefined,rag)).data.snapshot_cursor;
  await call('documents',{...doc,reviewStatus:'pending'},reviewer);
  const revoked=(await call('knowledge/changes?cursor='+cursor,undefined,rag)).data;assert(revoked.changes.length>=3);assert(revoked.changes.every(c=>c.operation==='remove'));ok('Revoking source verification invalidates every referencing exported page');
  const consumerEnv={...process.env,WIKI_API_URL:base.slice(0,-1),WIKI_RAG_TOKEN:rag,RAG_STATE_FILE:join(dir,'rag-index.json')};
  execFileSync(process.execPath,['examples/team/rag-sync.mjs'],{env:consumerEnv});
  assert.equal(Object.keys(JSON.parse(await readFile(join(dir,'rag-index.json'),'utf8')).records).length,0);
  await call('documents',{...doc,reviewStatus:'verified'},reviewer);
  execFileSync(process.execPath,['examples/team/rag-sync.mjs'],{env:consumerEnv});
  assert.equal(Object.keys(JSON.parse(await readFile(join(dir,'rag-index.json'),'utf8')).records).length,3);ok('Runnable RAG consumer rebuilds and incrementally applies upserts/removals');
  console.log(`\n${checks} integration checks passed.`);
}finally{await stop();if(upstream)await new Promise(resolve=>upstream.close(resolve));await rm(dir,{recursive:true,force:true});}
