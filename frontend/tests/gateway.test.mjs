import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {startDemo,request} from './helpers.mjs';

test('页面无登录、预览不写库、导入构建与引用接口可用',async t=>{
  const demo=await startDemo();t.after(demo.close);
  const snapshot=await request(demo.base,'/api/wiki/snapshot');assert.equal(snapshot.status,200);assert.equal(snapshot.data.documents.length,0);assert.equal(snapshot.data.settings.model.keyConfigured,false);
  assert.equal((await fetch(demo.base)).status,200);
  assert.equal((await fetch(`http://127.0.0.1:${demo.wikiPort}/api/wiki/snapshot`)).status,401);
  assert.equal((await request(demo.base,'/api/wiki/snapshot',undefined,{Origin:'https://other.example'})).status,403);
  assert.equal((await request(demo.base,'/api/wiki/model/test',{})).status,409);
  const form=new FormData();form.set('file',new File([await readFile(new URL('../../llm-wiki/tests/fixtures/satellite.docx',import.meta.url))],'satellite.docx'));
  const preview=await request(demo.base,'/api/import/file',form);assert.equal(preview.status,200);assert.match(preview.data.content,/14 GHz/);
  assert.equal((await request(demo.base,'/api/wiki/snapshot')).data.documents.length,0);
  const source=await request(demo.base,'/api/wiki/documents',preview.data);assert.equal(source.status,200);
  const page=await request(demo.base,'/api/wiki/pages',{title:'卫星终端',content:'卫星终端工作频率为14 GHz，带宽为36 MHz，均记录在原始资料中。[1]',citations:[{sourceId:source.data.id,quote:'终端工作频率为 14 GHz，带宽为 36 MHz。',section:'正文'}]});assert.equal(page.status,200);
  const emptyChat=await request(demo.base,'/api/wiki/chat',{messages:[{role:'user',content:'恐龙化石'}]});assert.equal(emptyChat.status,200);assert.equal(emptyChat.data.message.citations.length,0);
  assert.equal((await request(demo.base,'/api/wiki/chat',{messages:[{role:'user',content:'卫星终端频率'}]})).status,409);
  const retrieval=await request(demo.base,'/api/rag/retrieve',{query:'卫星终端频率'});assert.equal(retrieval.status,200);assert.ok(retrieval.data.results.length>0);
  const rag=await request(demo.base,'/api/rag/chat',{messages:[{role:'user',content:'卫星终端频率'}]});assert.equal(rag.status,503);assert.match(rag.data.error,/API Key/);
  assert.equal((await fetch(`http://127.0.0.1:${demo.ragPort}/api/rag/status`)).status,403);
  assert.equal((await request(demo.base,'/api/import/url',{url:'http://127.0.0.1/private'})).status,400);
  assert.equal((await request(demo.base,'/api/wiki/snapshot')).data.pages.length,1);
});
